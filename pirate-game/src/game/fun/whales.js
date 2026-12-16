// «تماشای نهنگ» — out on the open, deep sea a whale mother and her calf now and then surface beside the ship:
// they blow spouts, dive with their flukes in the air and, when you are close, leap right out of the water.
// Sail along with them (stay within ~90 m) and after a while they sing for you and leave a gift.
import * as THREE from 'three';
import { clamp, damp, lerp, wrapAngle } from '../../core/util.js';
import { fa } from './util.js';
import { moreOf } from './more-data.js';

const FOLLOW_NEED = 40; // seconds of sailing alongside for the song
const SURF = -1.3; // body pivot below the water line while cruising at the surface (the back shows ~0.6 m)
const NEAR = 90;
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const ease = (t) => t * t * (3 - 2 * t);

export class Whales {
  constructor(fun) {
    this.fun = fun; this.g = fun.game; this.key = 'whales'; this.btns = [];
    this.pod = null; this.wait = 70; this.pillKey = null; this.gen = 0;
  }
  get D() { return moreOf(this.fun).whale; }
  init() {
    const A = this.g.opts.animals; if (!A?.Whale) return;
    const mk = (s) => { const w = new A.Whale(); w.group.scale.setScalar(s); w.group.visible = false; this.g.scene.add(w.group); return w; };
    this.mother = mk(0.9); this.calf = mk(0.42);
  }
  reset() { this.clear(); this.wait = 70; }
  load() { this.clear(); this.wait = 70; }
  clear() { this.pod = null; this.gen++; if (this.mother) { this.mother.group.visible = false; this.calf.group.visible = false; } this.fun.setPill('whale', null); this.pillKey = null; }
  wants() { return false; }
  markers() { const p = this.pod; return p && !p.leaving ? [{ x: p.x, z: p.z, icon: '🐋', label: 'نهنگ‌ها' }] : []; }

  // open deep water around the ship, calm enough, no battle
  // on (or towed behind) the ship
  atSea() { const m = this.g.mode; return m === 'ship' || m === 'spy' || m === 'shanty' || m === 'board'; }
  ok() {
    const g = this.g; if (!this.atSea()) return false; if (g.inInterior || g.sys.combat?.inBattle?.()) return false;
    if (g.weather.storm > 0.5) return false; const s = g.ship.pos; const near = g.terrain.nearestIsland(s.x, s.z); if (near.dist < 160) return false;
    return g.ocean.heightAt(s.x, s.z) - g.terrain.heightAt(s.x, s.z) > 20;
  }
  depth(x, z) { return this.g.ocean.heightAt(x, z) - this.g.terrain.heightAt(x, z); }
  spawn(force = false) {
    const g = this.g; if (!this.mother || this.pod) return false; if (!force && !this.ok()) return false;
    const s = g.ship; let x = 0, z = 0, found = false; const side = Math.random() < 0.5 ? 1 : -1;
    for (let k = 0; k < 12 && !found; k++) {
      const a = s.heading + side * (0.7 + k * 0.18) * (k % 2 ? -1 : 1); const d = 115 + (k % 3) * 15;
      x = s.pos.x + Math.sin(a) * d; z = s.pos.z + Math.cos(a) * d; found = this.depth(x, z) > 18;
    }
    if (!found && !force) return false;
    const heading = s.heading + (Math.random() - 0.5) * 0.6;
    this.pod = { x, z, heading, speed: 4.2, t: 0, phase: 'rise', pt: 0, cycles: 0, follow: 0, gift: false, leaving: false, blows: 0, breach: false, crashed: false, turn: 0 };
    this.mother.group.visible = true; this.calf.group.visible = true; this.D.pods++;
    // tell the player which side to look
    const dx = x - s.pos.x, dz = z - s.pos.z; const right = dx * -Math.cos(s.heading) + dz * Math.sin(s.heading) > 0;
    const ahead = dx * Math.sin(s.heading) + dz * Math.cos(s.heading) > 0;
    const where = `${ahead ? 'جلو' : 'عقب'}، سمت ${right ? 'راست' : 'چپ'} کشتی`;
    if (!this.fun.tip('whales', `نگاه کن! 🐋 فواره‌ی نهنگ، ${where}! برو کنارشون و همراهشون دریانوردی کن؛ شاید برات آواز بخونن!`, 7)) g.say(`نهنگ! 🐋 ${where}!`, 4);
    g.audio.play('whale', { pos: _v.set(x, 0, z), vol: 0.9 });
    return true;
  }

  update(dt) {
    const g = this.g; if (!this.mother) return;
    if (!this.pod) {
      if (this.ok() && Math.abs(g.ship.speed) > 1.5) { this.wait -= dt; if (this.wait <= 0) { this.wait = 120 + Math.random() * 120; if (!this.spawn()) this.wait = 25; } }
      return;
    }
    const p = this.pod; p.t += dt; p.pt += dt; const s = g.ship;
    // swim: gentle wandering, away from shallows
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    if (this.depth(p.x + fx * 90, p.z + fz * 90) < 22) p.turn = damp(p.turn, 0.35, 2, dt); else p.turn = damp(p.turn, Math.sin(p.t * 0.05) * 0.06, 1, dt);
    p.heading = wrapAngle(p.heading + p.turn * dt);
    const sp = p.phase === 'deep' ? p.speed * 1.25 : p.speed; p.x += Math.sin(p.heading) * sp * dt; p.z += Math.cos(p.heading) * sp * dt;
    const dShip = Math.hypot(s.pos.x - p.x, s.pos.z - p.z);
    if (!p.leaving && (dShip > 430 || p.t > 170 || p.cycles >= 5 || g.weather.storm > 0.6 || g.sys.combat?.inBattle?.() || !this.atSea())) p.leaving = true;
    this.phases(dt, p, dShip);
    if (!this.pod) return;
    this.pose(this.mother, p, 0, dt); this.pose(this.calf, p, 1, dt);
    // sailing alongside
    const along = this.atSea() && dShip < NEAR && !p.leaving;
    if (along && !p.gift) { p.follow += dt; if (p.follow >= FOLLOW_NEED) this.song(p); }
    const pct = Math.min(100, Math.round((p.follow / FOLLOW_NEED) * 100));
    const show = dShip < 220 && !p.leaving && !p.gift && g.mode === 'ship'; // (the wakeboard shows its score instead)
    const key = show ? pct * 10 + (along ? 1 : 0) : -1;
    if (key !== this.pillKey) { this.pillKey = key; this.fun.setPill('whale', show ? `🐋 همراهی با نهنگ‌ها <span class="det-bar"><i style="width:${pct}%"></i></span> ${fa(pct)}٪${along ? '' : ' — نزدیک‌تر برو!'}` : null, 'fp-whale'); }
  }
  // rise → surface (blows) → breach? → dive (flukes up) → deep; repeat
  phases(dt, p, dShip) {
    const g = this.g; const T = p.pt;
    if (p.phase === 'rise') { if (T > 3) this.next(p, 'surface'); }
    else if (p.phase === 'surface') {
      if ((p.blows === 0 && T > 0.8) || (p.blows === 1 && T > 6)) { p.blows++; this.blow(this.mother, 1); setTimeoutSafe(this, 0.6, () => this.blow(this.calf, 0.45)); }
      if (T > 11) this.next(p, p.leaving ? 'dive' : (Math.random() < (dShip < 170 ? 0.55 : 0.2) ? 'breach' : 'dive'));
    } else if (p.phase === 'breach') {
      if (!p.crashed && T > 1.75) {
        p.crashed = true; const pos = this.mother.group.position; const w = g.ocean.heightAt(pos.x, pos.z);
        g.particles.bigSplash?.(_v.set(pos.x + Math.sin(p.heading) * 3, w, pos.z + Math.cos(p.heading) * 3), 3.2); g.particles.splash(_v, 2.5);
        g.audio.play('bigSplash', { pos: _v, vol: 1.3 }); g.audio.play('whale', { pos: _v, vol: 0.7 });
        if (dShip < 200) { g.cameraCtl.shake(clamp(0.5 - dShip / 500, 0.05, 0.4)); g.vibrate(40); if (!this.fun.S.tips.breachSeen) this.fun.tip('breachSeen', 'وااااای! 🐋 دیدی چطوری پرید؟!', 4); else g.toast('🐋 شالاپ!', 'info'); this.fun.ach('whaleSeen'); }
      }
      if (T > 3.4) this.next(p, 'deep');
    } else if (p.phase === 'dive') { if (T > 5.5) this.next(p, 'deep'); }
    else if (p.phase === 'deep') {
      if (T > 9) { if (p.leaving) { this.clear(); return; } p.cycles++; this.next(p, 'rise'); }
    }
  }
  next(p, ph) { p.phase = ph; p.pt = 0; p.blows = 0; p.crashed = false; }
  blow(w, k) { const g = this.g; if (!this.pod || !w.group.visible) return; w.group.updateMatrixWorld(true); const b = w.blowhole; if (!b) return; b.getWorldPosition(_w); _w.y = Math.max(_w.y, g.ocean.heightAt(_w.x, _w.z) + 0.3); g.particles.spout(_w); if (k > 0.6) g.audio.play('splash', { pos: _w, vol: 0.6 }); }
  // body motion of one whale for the current phase (calf: smaller hops, swims beside its mother)
  pose(w, p, calf, dt) {
    const g = this.g; w._tick(dt); const T = p.pt; const t = w.t;
    const ox = calf ? Math.cos(p.heading) * -8 + Math.sin(p.heading) * -2 : 0, oz = calf ? -Math.sin(p.heading) * -8 + Math.cos(p.heading) * -2 : 0;
    const x = p.x + ox, z = p.z + oz; const wl = g.ocean.heightAt(x, z);
    let y = SURF + Math.sin(t * 0.5) * 0.1, pitch = Math.sin(t * 0.37) * 0.02, roll = 0, t1 = Math.sin(t * 0.8) * 0.08, t2 = Math.sin(t * 0.8 - 0.8) * 0.11, fk = Math.sin(t * 0.8 - 1.5) * 0.12, vis = true;
    if (p.phase === 'rise') { const d = clamp(T / 3, 0, 1); const e = 1 - (1 - d) ** 2; y = lerp(-9, SURF, e); pitch = lerp(-0.4, 0, ease(d)); vis = d > 0.35; }
    else if (p.phase === 'breach') {
      if (calf) { const d = clamp(T / 1.4, 0, 1); y = SURF + Math.sin(d * Math.PI) * 2.4; pitch = -Math.cos(d * Math.PI) * 0.5; }
      else if (T < 0.35) { y = lerp(SURF, -7, T / 0.35); pitch = lerp(0, -0.5, T / 0.35); }
      else if (T < 1.2) { const d = (T - 0.35) / 0.85; y = lerp(-7, 4.2, 1 - (1 - d) ** 2); pitch = lerp(-0.5, -1.15, d); roll = d * 0.6; t1 = -0.2; t2 = -0.15; fk = -0.2; }
      else if (T < 1.75) { const d = (T - 1.2) / 0.55; y = lerp(4.2, 0.5, d * d); pitch = lerp(-1.15, -0.35, d); roll = lerp(0.6, 1.6, d); }
      else { const d = clamp((T - 1.75) / 1.6, 0, 1); y = lerp(0.5, -8, d); pitch = lerp(-0.35, 0.2, d); roll = 1.6; vis = d < 0.8; }
    } else if (p.phase === 'dive') {
      const d = clamp(T / 5.5, 0, 1); pitch = 1.05 * ease(d); y = SURF - 10 * Math.pow(d, 1.6);
      const arch = Math.sin(Math.PI * Math.min(1, d * 1.15)); t1 = 0.34 * arch; t2 = 0.3 * arch; fk = 0.4 * Math.sin(Math.PI * Math.min(1, d * 1.05)); vis = d < 0.88;
      if (!calf && d > 0.55 && !p.slap) { p.slap = true; w.flukes?.getWorldPosition(_w); if (_w.y > wl - 1) { g.particles.splash(_w.setY(wl), 1.4); g.audio.play('splash', { pos: _w, vol: 0.8 }); } }
    } else if (p.phase === 'deep') { y = -12; vis = false; p.slap = false; }
    if (p.leaving && p.phase === 'surface') y -= Math.min(4, T * 0.4);
    w.group.visible = vis; if (!vis) return;
    w.group.position.set(x, wl, z); w.group.rotation.set(0, p.heading, 0);
    const B = w.body; if (B) { B.position.set(0, (y * (calf ? 0.55 : 1)) / w.group.scale.x, 0); B.rotation.set(pitch, 0, roll); }
    if (w.tail1) w.tail1.rotation.x = t1; if (w.tail2) w.tail2.rotation.x = t2; if (w.flukes) w.flukes.rotation.x = fk;
    if (w.fins) for (const f of w.fins) { f.fp.rotation.z = f.sd * (Math.sin(t * 0.7) * 0.12 + 0.05 + (p.phase === 'breach' ? 0.5 : 0)); }
    w.blinker?.apply(w.lids, dt);
  }
  song(p) {
    const g = this.g; const D = this.D; p.gift = true; D.friends++;
    g.audio.play('funWhaleSong', { vol: 1 }); this.fun.ach('whaleFriend'); g.addGold(60); g.addXP?.(60);
    const gift = D.friends === 1 || Math.random() < 0.5; if (gift) g.addItem('ambergris', 1);
    g.ui.hud?.banner?.('🎶 نهنگ‌ها برات آواز خوندن!', gift ? 'یه تیکه عنبر نهنگ 🪨 کنار کشتی شناوره؛ هدیه‌ی دوستی!' : 'دوستی با نهنگ‌ها: +۶۰ سکه');
    g.sys.crew?.cheer?.(5); this.fun.setPill('whale', null); this.pillKey = null;
  }
}
// small delayed effect tied to the current pod (a load / new game in between drops it)
function setTimeoutSafe(self, sec, fn) { const gen = self.gen; setTimeout(() => { if (self.gen === gen && self.pod) fn(); }, sec * 1000); }
