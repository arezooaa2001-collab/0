// «چتر پرواز» — a paraglider bought at the market: jump from anything high (cliffs, the lighthouse, the ship's
// mast) and press jump again mid-air to open it. Glide down with the wind, steer with the stick, land with a roll.
import * as THREE from 'three';
import { clamp, damp, dampAngle, wrapAngle, easeOutBack } from '../../core/util.js';
import { puff, fa } from './util.js';

const _v = new THREE.Vector3();
const STRIPES = [0xff5d5d, 0xffb347, 0xffe25c, 0x6fdc7f, 0x55b8ff, 0xb27cff];
const DUST = { tile: 13, color: 0xe6d3a3, size: 0.6, life: 0.8, grow: 2.2, alpha: 0.6, drag: 2 };
const STREAK = { tile: 1, color: 0xffffff, size: 0.35, life: 0.5, grow: 2, alpha: 0.25 };

export class Glider {
  constructor(fun) {
    this.fun = fun; this.g = fun.game; this.mode = 'glide'; this.on = false; this.t = 0; this.open = 0;
    this.speed = 0; this.sink = 0; this.roll = 0; this.turn = 0; this.start = new THREE.Vector3(); this.gustT = 0; this.trail = 0;
    this.rollT = -1; this.eligible = false; this.fromMast = false; this.hinted = false;
  }
  init() {
    // canopy: a striped arc wing (one draw call) + suspension lines (one draw call)
    const R = 3.6, N = 12; const geo = new THREE.CylinderGeometry(R, R, 2.1, N, 1, true, Math.PI - 1.15, 2.3).toNonIndexed();
    geo.rotateX(Math.PI / 2); geo.scale(1, 0.42, 1);
    const pos = geo.attributes.position; const col = new Float32Array(pos.count * 3); const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 3) {
      const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3; const k = clamp(Math.floor(((cx / R) * 0.5 + 0.5) * STRIPES.length), 0, STRIPES.length - 1);
      c.set(STRIPES[k]); for (let j = 0; j < 3; j++) { col[(i + j) * 3] = c.r; col[(i + j) * 3 + 1] = c.g; col[(i + j) * 3 + 2] = c.b; }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const wing = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7 }));
    wing.position.set(0, 4.6 - R * 0.42, 0.2); wing.castShadow = true;
    const lp = []; const top = 4.6 - R * 0.42;
    for (let i = 0; i <= 6; i++) { const a = Math.PI - 1.1 + (2.2 * i) / 6; const x = Math.sin(a) * R, y = -Math.cos(a) * R * 0.42 + top; for (const z of [-0.6, 0.9]) lp.push(x, y, z + 0.2, x > 0 ? 0.32 : -0.32, 2.05, 0.15); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x3b2a1a, transparent: true, opacity: 0.75 }));
    this.rig = new THREE.Group(); this.rig.add(wing, lines); this.rig.visible = false; this.wing = wing;
  }
  reset() { this.close(true); }
  abort() { this.close(true); }

  // high enough above the ground/water to open the wing
  heightAbove() {
    const p = this.g.player; const gr = p.groundAt(p.pos.x, p.pos.z, p.pos.y); const w = this.g.ocean.heightAt(p.pos.x, p.pos.z);
    return p.pos.y - Math.max(gr, w - 0.3);
  }
  canOpen() {
    const g = this.g; const p = g.player;
    return g.mode === 'foot' && !g.inInterior && p.state === 'air' && !p.rope && this.fun.owns('paraglider') && p.vy < 3 && this.heightAbove() > 3.2;
  }
  canMastJump() {
    const g = this.g; return g.mode === 'ship' && this.fun.owns('paraglider') && Math.abs(g.ship.speed) < 3 && !g.sys.combat?.inBattle?.() && !g.locks && !g.sys.fishing?.active;
  }

  update(dt, blocked) {
    const g = this.g; const I = g.input; const p = g.player;
    // landing roll finishing on foot
    if (this.rollT >= 0) this.updateRoll(dt);
    if (g.mode === 'foot' && this.rollT < 0) {
      const can = this.canOpen();
      if (can !== this.eligible) { this.eligible = can; g.touch.setIcon('jump', can ? '🪂' : '🦘'); g.touch.setLabel('jump', can ? 'چتر' : 'پرش'); g.touch.setGlow('jump', can); }
      if (can && !this.hinted && this.heightAbove() > 5) { this.hinted = true; this.fun.tip('glideNow', this.fun.touchy() ? 'الان! 🪂 دوباره دکمه‌ی پرش رو بزن تا چترت باز شه!' : 'الان! 🪂 دوباره Space رو بزن تا چترت باز شه!', 4); }
      if (can && !blocked && (I.pressed.has('jump') || I.pressed.has('space'))) this.openWing(false);
    } else if (this.eligible) { this.eligible = false; if (g.mode === 'foot' || g.touch.els.jump) { g.touch.setIcon('jump', '🦘'); g.touch.setLabel('jump', 'پرش'); g.touch.setGlow('jump', false); } }
    if (g.mode === 'ship' && !blocked && (I.pressed.has('mastJump') || I.pressed.has('jump')) && this.canMastJump()) this.mastJump();
    if (this.on && g.mode === this.mode) this.updateGlide(dt, blocked);
  }

  openWing(fromMast) {
    const g = this.g; const p = g.player;
    this.on = true; this.t = 0; this.open = 0; this.fromMast = fromMast; this.start.copy(p.pos); this.speed = Math.max(6, p.speed); this.sink = Math.max(-2, -p.vy * 0.4); this.roll = 0; this.turn = 0;
    this.fun.enterMode(this, 'glide'); p.state = 'air'; p.vel.set(0, 0); p.action = null; p.char.setTool?.(null);
    p.group.add(this.rig); this.rig.visible = true; this.rig.scale.setScalar(0.2);
    g.audio.play('funGlide'); g.vibrate(25); g.cameraCtl.zoom *= 1.45; this.zoomed = true; this.eligible = false;
    const S = this.fun.S; S.glides++;
    this.fun.ach('glide1');
    this.fun.tip('glide', this.fun.touchy() ? 'داری پرواز می‌کنی! 🪂 با جوی‌استیک بچرخ؛ جلو بکشی تندتر میری، عقب بکشی آروم‌تر. باد هم هلت میده!' : 'داری پرواز می‌کنی! 🪂 با A و D بچرخ، W تندتر، S آروم‌تر. Space چتر رو می‌بنده.', 6.5);
  }
  close(force = false) {
    const g = this.g; const p = g.player; if (!this.on) { if (force) this.rig?.removeFromParent(); return; }
    this.on = false; this.rig.visible = false; this.rig.removeFromParent();
    if (this.zoomed) { g.cameraCtl.zoom /= 1.45; this.zoomed = false; }
    p.group.rotation.set(0, p.heading, 0);
    if (force) return;
  }
  updateGlide(dt, blocked) {
    const g = this.g; const I = g.input; const p = g.player; this.t += dt;
    this.open = Math.min(1, this.open + dt / 0.45); this.rig.scale.setScalar(Math.max(0.2, easeOutBack(this.open)));
    let mx = 0, mz = 0, mag = 0;
    if (!blocked) { const mv = I.move(); const yaw = g.cameraCtl.yaw; mx = -Math.cos(yaw) * mv.x + Math.sin(yaw) * mv.y; mz = Math.sin(yaw) * mv.x + Math.cos(yaw) * mv.y; mag = mv.mag; }
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const fwd = mag > 0.15 ? (mx * fx + mz * fz) : 0;
    const prev = p.heading; if (mag > 0.15) { const want = Math.atan2(mx, mz); const dh = clamp(wrapAngle(want - p.heading), -1, 1); p.heading += dh * Math.min(1, dt * 1.6) * (Math.abs(fwd) < 0.2 && Math.abs(dh) > 0.9 ? 1.4 : 1); }
    this.turn = damp(this.turn, wrapAngle(p.heading - prev) / Math.max(dt, 1e-3), 5, dt);
    const tSpeed = 8.5 + Math.max(0, fwd) * 3.5 - Math.max(0, -fwd) * 2.8; const tSink = 1.6 + Math.max(0, fwd) * 1.2 - Math.max(0, -fwd) * 0.5 + Math.abs(this.turn) * 0.6;
    this.speed = damp(this.speed, tSpeed, 1.5, dt); this.sink = damp(this.sink, this.open < 1 ? 3.5 : tSink, 2.2, dt);
    const w = g.weather.wind; const wk = 1.6;
    p.pos.x += (fx * this.speed + w.x * wk) * dt; p.pos.z += (fz * this.speed + w.z * wk) * dt; p.pos.y -= this.sink * dt;
    g.outdoorSpace?.bounds?.(p.pos);
    const C = g.world.colliders; if (C) C.push(p.pos, 0.4, 1.7, 0.3);
    p.speed = this.speed; p.vy = -this.sink;
    // body: legs dangling, hands on the brakes, gentle bank into turns
    p.char.play('jump'); p.char.update(dt, 0);
    const ch = p.char; ch.hipL.rotation.x = -0.25 + Math.sin(this.t * 2) * 0.1; ch.hipR.rotation.x = -0.25 - Math.sin(this.t * 2) * 0.1; ch.kneeL.rotation.x = 0.35; ch.kneeR.rotation.x = 0.35;
    ch.shL.rotation.x = -2.6; ch.shR.rotation.x = -2.6; ch.shL.rotation.z = 0.25 + Math.max(0, -this.turn) * 0.25; ch.shR.rotation.z = -0.25 - Math.max(0, this.turn) * 0.25;
    this.roll = damp(this.roll, clamp(-this.turn * 0.5, -0.45, 0.45), 3, dt);
    p.group.position.copy(p.pos); p.group.rotation.set(0.08, p.heading, this.roll, 'YXZ');
    this.wing.rotation.z = Math.sin(this.t * 1.3) * 0.03;
    // wind sounds & air streaks
    this.gustT -= dt; if (this.gustT <= 0) { this.gustT = 2.6 + Math.random() * 2.5; g.audio.play('gust', { vol: 0.35 + Math.min(0.4, this.speed * 0.03) }); }
    this.trail -= dt; if (this.trail <= 0 && g.particles.scale > 0.3) { this.trail = 0.12; for (const s of [-1, 1]) puff(g.particles, STREAK, p.pos.x + Math.cos(p.heading) * 3.4 * s, p.pos.y + 2.6, p.pos.z - Math.sin(p.heading) * 3.4 * s, -fx * 2, 0, -fz * 2); }
    // status
    const h = this.heightAbove(); const hm = Math.max(0, Math.round(h)), dm = Math.round(Math.hypot(p.pos.x - this.start.x, p.pos.z - this.start.z));
    if (hm * 100000 + dm !== this.pillKey) { this.pillKey = hm * 100000 + dm; this.fun.setPill('glide', `🪂 ارتفاع ${fa(hm)} متر، پرواز ${fa(dm)} متر`); }
    // fold (jump again) or land
    if (!blocked && this.t > 0.4 && (I.pressed.has('fold') || I.pressed.has('jump') || I.pressed.has('space'))) { this.land(false); return; }
    if (h <= 0.05) this.land(true);
  }
  land(touched) {
    const g = this.g; const p = g.player; const dist = Math.hypot(p.pos.x - this.start.x, p.pos.z - this.start.z);
    const S = this.fun.S; S.glideBest = Math.max(S.glideBest, Math.round(dist)); if (dist >= 200) this.fun.ach('glideFar');
    this.close(); this.fun.setPill('glide', null); this.pillKey = -1;
    const w = g.ocean.heightAt(p.pos.x, p.pos.z); const gr = p.groundAt(p.pos.x, p.pos.z, p.pos.y + 0.5);
    const heading = p.heading;
    if (!touched) { // folded in the air: fall from here
      p.state = 'air'; p.onGround = false; p.vy = -1; p.vel.set(Math.sin(heading) * this.speed * 0.6, Math.cos(heading) * this.speed * 0.6); p.fallStart = p.pos.y;
      this.fun.exitMode('foot'); g.audio.play('funFold'); return;
    }
    if (w - gr > 1.2) { // splash down
      p.setPos(p.pos.x, w - 1.12, p.pos.z, heading); p.enterSwim(); this.fun.exitMode('foot');
      g.particles.splash(_v.set(p.pos.x, w, p.pos.z), 1); g.toast(dist > 60 ? `🪂 شالاپ! ${Math.round(dist)} متر پرواز کردی!`.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]) : '🪂 شالاپ! فرود توی آب!', 'green');
      return;
    }
    p.setPos(p.pos.x, gr, p.pos.z, heading); this.fun.exitMode('foot');
    if (this.fromMast) this.dinghyHome();
    g.audio.play('land'); for (let i = 0; i < 8; i++) puff(g.particles, DUST, p.pos.x, gr + 0.1, p.pos.z, (Math.random() - 0.5) * 3, Math.random() * 1.2, (Math.random() - 0.5) * 3);
    if (this.speed > 5) { this.rollT = 0; this.rollV = Math.min(this.speed, 9); p.seq = (dt) => void dt; } // roll handled in updateRoll
    if (dist > 60) g.toast(`🪂 فرود عالی! ${Math.round(dist)} متر پرواز کردی!`.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]), 'green');
  }
  // jumped off the mast and landed ashore: leave the little rowboat on the beach facing the ship (like going ashore)
  dinghyHome() {
    const g = this.g; const s = g.ship; const p = g.player; if (!g.placeDinghy || !g.world.landingSpot) return;
    const isl = g.terrain.islandAt(p.pos.x, p.pos.z); if (!isl || Math.hypot(s.pos.x - p.pos.x, s.pos.z - p.pos.z) > 400) return;
    try { const land = g.world.landingSpot(isl, s.pos.x, s.pos.z); g.placeDinghy(land.water.x, land.water.z); } catch (e) { console.warn('dinghy', e); return; }
    this.fun.tip('mastDinghy', 'ملوان‌ها یه قایق کوچیک 🚣 برات کنار ساحل گذاشتن تا هر وقت خواستی برگردی کشتی!', 5);
  }
  // forward roll on landing: the hero curls up and tumbles around his middle
  updateRoll(dt) {
    const g = this.g; const p = g.player; this.rollT += dt; const D = 0.6; const u = Math.min(1, this.rollT / D);
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading); const v = this.rollV * (1 - u);
    const nx = p.pos.x + fx * v * dt, nz = p.pos.z + fz * v * dt; const gr = p.groundAt(nx, nz, p.pos.y + 0.6);
    if (gr - p.pos.y < 0.6) { p.pos.x = nx; p.pos.z = nz; p.pos.y = gr; }
    const a = u * Math.PI * 2; const c = 0.55;
    p.char.play('jump'); p.char.update(dt, 0); const ch = p.char; ch.hipL.rotation.x = -1.7; ch.hipR.rotation.x = -1.7; ch.kneeL.rotation.x = 2.0; ch.kneeR.rotation.x = 2.0; ch.spine.rotation.x = 0.7; ch.neck.rotation.x = 0.5;
    p.group.rotation.set(a, p.heading, 0, 'YXZ');
    p.group.position.set(p.pos.x - fx * Math.sin(a) * c, p.pos.y + c - Math.cos(a) * c, p.pos.z - fz * Math.sin(a) * c);
    if (u >= 1) { this.rollT = -1; p.seq = null; p.group.rotation.set(0, p.heading, 0); p.group.position.copy(p.pos); p.doAction('cheer', 1.2); g.audio.play('land'); }
  }
  // from the ship: climb to the crow's nest / mast top and leap off the side
  mastJump() {
    const g = this.g; const s = g.ship; const m = s.model; const p = g.player;
    let top = m.crowsNest; if (!top && m.mastTops?.length) top = m.mastTops.reduce((a, b) => (b.y > a.y ? b : a)).clone().setY(m.mastTops.reduce((a, b) => (b.y > a.y ? b : a)).y - 2.2);
    if (!top) return;
    const w = s.deckWorld(_v.copy(top), _v); s.anchored = true; s.sailTarget = 0;
    const side = Math.sin(g.cameraCtl.yaw - s.heading) > 0 ? 1 : -1; const h = s.heading + side * Math.PI / 2;
    g.detachPlayer(); p.setPos(w.x + Math.sin(h) * 1.2, w.y + 0.4, w.z + Math.cos(h) * 1.2, h); p.state = 'air'; p.onGround = false;
    g.cameraCtl.snapBehind(h, 0.35); g.audio.play('rope');
    this.openWing(true); this.speed = 7; this.sink = -1.5;
    this.fun.tip('mastJump', 'از بالای دکل پریدی! 🪂 کشتی لنگر انداخت و منتظرت می‌مونه. هر وقت خواستی شنا کن یا با قایق برگرد.', 6);
  }
  save(S) { void S; }
}
