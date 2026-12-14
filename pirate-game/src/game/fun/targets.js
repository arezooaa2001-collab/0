// «تیراندازی به هدف» — cannon target practice in front of the main port. Sail up to the 🎯 raft and start a
// 60-second round: hit floating rubber ducks (10), balloons (15) and the rare golden duck (40) with your
// broadside cannons (gentle aim help included). Best score is saved; rounds pay a little gold.
import * as THREE from 'three';
import { clamp } from '../../core/util.js';
import { colorGeo, mtx, el, fa, puff } from './util.js';

const START = { x: 92, z: 120 }, CENTER = { x: 165, z: 42 }, RING = 78, ROUND = 60, LIVE = 6;
const TS = 1.6; // targets are big and friendly: easy to spot from the deck
const KIND = { duck: { pts: 10, r: 2.7, h: 1.0 }, balloon: { pts: 15, r: 2.4, h: 0 }, gold: { pts: 40, r: 2.7, h: 1.0 } };
const BALLOON_COLS = [0xff4d6d, 0x4cc9f0, 0x80ed99, 0xb388eb, 0xffa94d];
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const FEATHER = { tile: 8, color: 0xffe066, size: 0.5, life: 1.4, gravity: 3, drag: 1.5, spin: 6, alpha: 1 };
const SHINE = { additive: true, tile: 11, color: 0xfff3a0, size: 0.7, life: 0.8, alpha: 1 };

export class Targets {
  constructor(fun) { this.fun = fun; this.g = fun.game; this.on = false; this.t = 0; this.score = 0; this.list = []; this.seen = new WeakSet(); this.claim = new Map(); this.claimT = 0; this.hinted = false; this.floats = []; this.fi = 0; }
  init() {
    const g = this.g; const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }); this.mat = mat;
    const duck = (body, beak) => colorGeo([
      { geo: new THREE.SphereGeometry(1, 14, 10), color: body, m: mtx(0, 0.45, 0, 0, 0, 0, 1.05, 0.72, 1.35) },
      { geo: new THREE.SphereGeometry(0.62, 12, 9), color: body, m: mtx(0, 1.35, 0.72) },
      { geo: new THREE.ConeGeometry(0.42, 0.9, 8), color: body, m: mtx(0, 0.95, -1.15, -2.2, 0, 0) },
      { geo: new THREE.SphereGeometry(0.3, 10, 6), color: beak, m: mtx(0, 1.22, 1.3, 0, 0, 0, 1.1, 0.45, 1.2) },
      { geo: new THREE.SphereGeometry(0.11, 8, 6), color: 0x1a1a1a, m: mtx(0.3, 1.52, 1.18) }, { geo: new THREE.SphereGeometry(0.11, 8, 6), color: 0x1a1a1a, m: mtx(-0.3, 1.52, 1.18) },
    ]);
    this.geos = { duck: duck(0xffd23f, 0xff8c1a), gold: duck(0xffc21a, 0xff6a00) };
    this.balloonGeos = BALLOON_COLS.map((c) => colorGeo([
      { geo: new THREE.SphereGeometry(1.15, 14, 10), color: c, m: mtx(0, 0, 0, 0, 0, 0, 1, 1.18, 1) },
      { geo: new THREE.ConeGeometry(0.18, 0.3, 6), color: c, m: mtx(0, -1.42, 0, Math.PI, 0, 0) },
      { geo: new THREE.CylinderGeometry(0.02, 0.02, 3.2, 3), color: 0xf5f5f5, m: mtx(0, -3.1, 0) },
      { geo: new THREE.SphereGeometry(0.25, 8, 6), color: 0xffffff, m: mtx(0.45, 0.5, 0.75) },
    ]));
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(this.geos.duck, mat); m.visible = false; m.castShadow = true; g.scene.add(m); this.list.push({ m, on: false, kind: 'duck', x: 0, z: 0, y: 0, a: 0, t: 0, pop: 0, ang: 0, rad: 0, cx: 0, cz: 0, spd: 0 }); }
    // the start raft with a big target board and a flag
    const raft = colorGeo([
      { geo: new THREE.BoxGeometry(6, 0.6, 6), color: 0x8a5a32 }, { geo: new THREE.CylinderGeometry(0.5, 0.5, 0.9, 10), color: 0xd23a2a, m: mtx(2.6, 0.3, 2.6) }, { geo: new THREE.CylinderGeometry(0.5, 0.5, 0.9, 10), color: 0xd23a2a, m: mtx(-2.6, 0.3, -2.6) },
      { geo: new THREE.CylinderGeometry(0.12, 0.14, 6, 6), color: 0x6b4426, m: mtx(0, 3.2, 0) },
      { geo: new THREE.CylinderGeometry(1.9, 1.9, 0.18, 24), color: 0xffffff, m: mtx(0, 5, 0.2, Math.PI / 2, 0, 0) }, { geo: new THREE.CylinderGeometry(1.4, 1.4, 0.2, 24), color: 0xd23a2a, m: mtx(0, 5, 0.21, Math.PI / 2, 0, 0) },
      { geo: new THREE.CylinderGeometry(0.9, 0.9, 0.22, 24), color: 0xffffff, m: mtx(0, 5, 0.22, Math.PI / 2, 0, 0) }, { geo: new THREE.CylinderGeometry(0.45, 0.45, 0.24, 20), color: 0xd23a2a, m: mtx(0, 5, 0.23, Math.PI / 2, 0, 0) },
      { geo: new THREE.BoxGeometry(1.4, 0.8, 0.05), color: 0xffd23f, m: mtx(0.75, 6.7, 0) },
    ]);
    this.raft = new THREE.Mesh(raft, mat); this.raft.position.set(START.x, 0, START.z); this.raft.rotation.y = Math.atan2(-START.x + 40, -START.z + 200); this.raft.castShadow = true; g.scene.add(this.raft);
    g.world.addInteract({ id: 'targetRange', x: START.x, y: 0, z: START.z, r: 34, dy: 60, modes: ['ship'], label: 'شروع تمرین تیراندازی', icon: '🎯', enabled: () => !this.on, use: () => this.start() });
    this.timer = el('div', 'game-timer fun-timer hidden'); this.fun.layer.appendChild(this.timer);
    for (let i = 0; i < 4; i++) { const f = el('div', 'fun-float hidden'); this.fun.layer.appendChild(f); this.floats.push(f); }
  }
  reset() { this.stop(true); }
  load() { this.stop(true); }
  markers() { return [{ x: START.x, z: START.z, icon: '🎯', label: 'تمرین تیراندازی' }]; }

  start() {
    const g = this.g; if (this.on) return;
    if (g.sys.combat?.inBattle?.()) { g.toast('الان وسط نبردیم! 💣 بعداً تمرین کن.', 'red'); g.audio.play('error'); return; }
    this.on = true; this.t = ROUND; this.score = 0; this.hits = 0; this.spawnT = 0;
    for (const o of this.list) { o.on = false; o.m.visible = false; }
    for (let i = 0; i < LIVE; i++) this.spawn(i === 3 ? 'balloon' : null);
    this.timer.classList.remove('hidden'); this.drawTimer();
    g.ui.hud?.banner?.('🎯 تمرین تیراندازی!', `${fa(ROUND)} ثانیه وقت داری؛ هرچی می‌تونی بزن!`); g.audio.play('bell');
    this.fun.tip('targets', this.fun.touchy() ? 'اردک‌ها و بادکنک‌ها رو با دکمه‌های 💣 شلیک چپ و راست بزن! اردک طلایی ۴۰ امتیاز داره! 🦆' : 'اردک‌ها و بادکنک‌ها رو با Z و C (یا Space) بزن! اردک طلایی ۴۰ امتیاز داره! 🦆', 6);
  }
  stop(silent = false, msg = null) {
    const g = this.g; const was = this.on; this.on = false; this.timer?.classList.add('hidden');
    for (const o of this.list) if (o.on) { o.on = false; o.pop = 0; o.m.visible = false; }
    if (!was || silent) return;
    if (msg) { g.toast(msg, 'red'); return; }
    const S = this.fun.S; const best = this.score > S.targetBest; S.targetRounds++; if (best) S.targetBest = this.score;
    const gold = 10 + Math.floor(this.score / 5); g.addGold(gold);
    g.ui.hud?.banner?.(`🎯 امتیاز: ${fa(this.score)}`, best && this.score > 0 ? `🏆 رکورد تازه! (+${fa(gold)} سکه)` : `بهترین رکورد: ${fa(S.targetBest)}، +${fa(gold)} سکه`);
    g.audio.play(best ? 'achievement' : 'cheer'); if (best) g.particles.confetti(_v.copy(g.ship.pos).setY(6), 1);
    this.fun.ach('target1'); if (this.score >= 250) this.fun.ach('targetPro');
  }
  spawn(kind) {
    const g = this.g; const o = this.list.find((q) => !q.on); if (!o) return;
    kind = kind || (Math.random() < 0.12 ? 'gold' : Math.random() < 0.45 ? 'balloon' : 'duck');
    let x = CENTER.x, z = CENTER.z;
    for (let k = 0; k < 20; k++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * RING; x = CENTER.x + Math.sin(a) * d; z = CENTER.z + Math.cos(a) * d;
      if (Math.hypot(x - g.ship.pos.x, z - g.ship.pos.z) < 32) continue; if (this.list.some((q) => q.on && Math.hypot(q.x - x, q.z - z) < 14)) continue; if (g.terrain.heightAt(x, z) > -3) continue; break;
    }
    o.on = true; o.kind = kind; o.x = x; o.z = z; o.t = Math.random() * 10; o.pop = 0; o.cx = x; o.cz = z; o.rad = kind === 'balloon' ? 0 : 4 + Math.random() * 5; o.ang = Math.random() * 6.28; o.spd = (kind === 'gold' ? 0.5 : 0.22) * (Math.random() < 0.5 ? -1 : 1);
    o.m.geometry = kind === 'balloon' ? this.balloonGeos[Math.floor(Math.random() * this.balloonGeos.length)] : this.geos[kind];
    o.m.scale.setScalar(0.01); o.m.visible = true; o.lift = kind === 'balloon' ? 5.5 + Math.random() * 3 : 0;
  }
  drawTimer() { const s = `🎯 ${fa(this.score)}   ⏱️ ${fa(Math.ceil(this.t))}`; if (s !== this.tText) { this.tText = s; this.timer.textContent = s; } this.timer.classList.toggle('low', this.t < 10); }
  floatText(text, x, y, z) {
    const cam = this.g.camera; _v.set(x, y, z).project(cam); if (_v.z > 1) return;
    const f = this.floats[this.fi++ % this.floats.length]; f.textContent = text; f.classList.remove('hidden', 'go'); void f.offsetWidth; f.classList.add('go');
    f.style.left = ((_v.x * 0.5 + 0.5) * innerWidth).toFixed(0) + 'px'; f.style.top = ((-_v.y * 0.5 + 0.5) * innerHeight).toFixed(0) + 'px';
  }
  update(dt) {
    const g = this.g;
    // first visit: point the range out
    if (!this.hinted && g.mode === 'ship' && !this.fun.S.tips.range && Math.hypot(g.ship.pos.x - START.x, g.ship.pos.z - START.z) < 110) { this.hinted = true; this.fun.tip('range', this.fun.touchy() ? 'اون قایق 🎯 رو می‌بینی؟ میدان تمرین تیراندازیه! برو کنارش و دکمه‌ی ✋ رو بزن.' : 'اون قایق 🎯 رو می‌بینی؟ میدان تمرین تیراندازیه! برو کنارش و کلید E رو بزن.', 6); }
    const c = g.camera.position; if (Math.abs(c.x - START.x) + Math.abs(c.z - START.z) < 700) { this.raft.position.y = g.ocean.heightAt(START.x, START.z) - 0.25; this.raft.rotation.z = Math.sin(g.time * 0.9) * 0.04; }
    if (!this.on) return;
    // end conditions
    if (g.mode !== 'ship' && g.mode !== 'spy') { this.stop(false, '🎯 تمرین تیراندازی نیمه‌کاره موند!'); return; }
    if (g.sys.combat?.inBattle?.()) { this.stop(false, '🎯 دزدان دریایی اومدن! تمرین تموم شد.'); return; }
    if (Math.hypot(g.ship.pos.x - CENTER.x, g.ship.pos.z - CENTER.z) > RING + 190) { this.stop(false, '🎯 از میدان تیراندازی خیلی دور شدی!'); return; }
    this.t -= dt; this.drawTimer();
    if (this.t <= 0) { this.stop(); return; }
    // targets bob, paddle and drift; popped ones shrink away
    let live = 0;
    for (const o of this.list) {
      if (!o.on) continue; o.t += dt;
      if (o.pop > 0) { o.pop += dt; const s = Math.max(0.01, 1 - o.pop * 4) * TS; o.m.scale.setScalar(s); if (o.pop > 0.3) { o.on = false; o.m.visible = false; } continue; }
      live++; o.m.scale.setScalar(Math.min(TS, o.m.scale.x + dt * 4));
      if (o.rad > 0) { o.ang += o.spd * dt * (6 / o.rad); o.x = o.cx + Math.cos(o.ang) * o.rad; o.z = o.cz + Math.sin(o.ang) * o.rad; }
      const w = g.ocean.heightAt(o.x, o.z); o.y = o.kind === 'balloon' ? w + o.lift + Math.sin(o.t * 1.3) * 0.5 : w - 0.15;
      o.m.position.set(o.x, o.y, o.z); o.m.rotation.set(o.kind === 'balloon' ? Math.sin(o.t * 0.9) * 0.08 : Math.sin(o.t * 2) * 0.06, o.rad > 0 ? -o.ang + (o.spd > 0 ? 0 : Math.PI) : o.t * 0.3, Math.cos(o.t * 1.7) * 0.06);
      if (o.kind === 'gold' && Math.random() < dt * 6) puff(g.particles, SHINE, o.x + (Math.random() - 0.5) * 3, o.y + 1 + Math.random() * 1.5, o.z + (Math.random() - 0.5) * 3, 0, 0.8, 0);
    }
    this.spawnT -= dt; if (live < LIVE && this.spawnT <= 0) { this.spawnT = 0.7; this.spawn(); }
    this.balls(dt);
  }
  // our cannonballs: a little aim help toward targets on that side, then hit tests
  balls(dt) {
    const g = this.g; const C = g.sys.combat; if (!C) return; const ship = g.ship;
    this.claimT -= dt; if (this.claimT <= 0) { this.claimT = 0.8; this.claim.clear(); }
    for (let i = C.balls.length - 1; i >= 0; i--) {
      const b = C.balls[i]; if (b.owner !== ship) continue;
      if (!this.seen.has(b)) { this.seen.add(b); this.aim(b); }
      // segment test (last step and the coming one: combat drops balls that dip under the water first)
      _a.copy(b.pos).addScaledVector(b.vel, -dt); _b.copy(b.pos).addScaledVector(b.vel, dt);
      for (const o of this.list) {
        if (!o.on || o.pop > 0) continue; const K = KIND[o.kind]; _v.set(o.x, o.y + K.h, o.z);
        if (segDist(_a, _b, _v) < K.r) { this.hit(o); C.killBall(i); break; }
      }
    }
  }
  aim(b) {
    const g = this.g; const hx = b.vel.x, hz = b.vel.z; const hl = Math.hypot(hx, hz) || 1; let best = null, bs = -1;
    for (const o of this.list) {
      if (!o.on || o.pop > 0) continue; const dx = o.x - b.pos.x, dz = o.z - b.pos.z; const d = Math.hypot(dx, dz); if (d > 185 || d < 8) continue;
      const cos = (dx * hx + dz * hz) / (d * hl); if (cos < 0.55) continue; const n = this.claim.get(o) || 0; const sc = cos * 2 - d / 185 - n * 1.5; if (sc > bs) { bs = sc; best = o; }
    }
    if (!best) return; this.claim.set(best, (this.claim.get(best) || 0) + 1);
    // ballistic elevation to where the target will be when the ball arrives (paddling ducks move)
    const K = KIND[best.kind]; const v = 62, G = 9.8; let tx = best.x, tz = best.z, el = 0, dx = 0, dz = 0, d = 1;
    for (let it = 0; it < 3; it++) {
      const dy = best.y + K.h - b.pos.y; dx = tx - b.pos.x; dz = tz - b.pos.z; d = Math.hypot(dx, dz) || 1;
      const k = (G * d * d) / (2 * v * v); const disc = d * d - 4 * k * (k + dy); if (disc < 0) return;
      el = Math.atan((d - Math.sqrt(disc)) / (2 * k)); const tf = d / (v * Math.cos(el));
      if (best.rad > 0) { const a = best.ang + best.spd * tf * (6 / best.rad); tx = best.cx + Math.cos(a) * best.rad; tz = best.cz + Math.sin(a) * best.rad; } else break;
    }
    el += (Math.random() - 0.5) * 0.004;
    b.vel.set((dx / d) * Math.cos(el) * v, Math.sin(el) * v, (dz / d) * Math.cos(el) * v); void g;
  }
  hit(o) {
    const g = this.g; const K = KIND[o.kind]; o.pop = 0.001; this.score += K.pts; this.hits++;
    const p = _v.set(o.x, o.y + (o.kind === 'balloon' ? 0 : 1.5), o.z);
    if (o.kind === 'balloon') { g.particles.confetti(p, 0.6); g.audio.play('funPop', { pos: p }); }
    else { for (let i = 0; i < 14; i++) puff(g.particles, FEATHER, p.x, p.y, p.z, (Math.random() - 0.5) * 8, 3 + Math.random() * 5, (Math.random() - 0.5) * 8); g.particles.splash(_a.set(o.x, o.y + 0.2, o.z), 0.7); g.audio.play('funQuack', { pos: p }); if (o.kind === 'gold') { g.particles.coins(p, 16); g.audio.play('coins'); } }
    this.floatText(`+${fa(K.pts)}${o.kind === 'gold' ? ' ✨' : ''}`, p.x, p.y + 2, p.z); g.vibrate(20);
  }
}
function segDist(a, b, p) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z; const l2 = abx * abx + aby * aby + abz * abz || 1;
  const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / l2, 0, 1);
  return Math.hypot(a.x + abx * t - p.x, a.y + aby * t - p.y, a.z + abz * t - p.z);
}
