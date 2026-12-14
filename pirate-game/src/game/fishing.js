// Fishing: cast from shore, pier or a slow ship; bobber bobs, nibbles, bites; reel with a tension minigame
// (hold 🎣 / T to reel, release to ease the line). Catches depend on region (cold, deep, default).
import * as THREE from 'three';
import { clamp, lerp } from '../core/util.js';
import { ITEMS, FISH_TABLES } from '../world/data.js';

const _v = new THREE.Vector3();
function fa(n) { return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]); }
function pick(table) { let tot = 0; for (const [, w] of table) tot += w; let r = Math.random() * tot; for (const [id, w] of table) { r -= w; if (r <= 0) return id; } return table[0][0]; }

export class Fishing {
  constructor(game) {
    this.name = 'fishing'; this.game = game; this.active = false; this.phase = null; this.t = 0;
    const g = new THREE.Group(); const red = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8, 0, 6.29, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe8352b, roughness: 0.4 }));
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8, 0, 6.29, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.25, 6), new THREE.MeshStandardMaterial({ color: 0xffd23a })); stick.position.y = 0.2; g.add(red, white, stick);
    this.bobber = g;
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 12), 3));
    this.line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xf5f5f5, transparent: true, opacity: 0.8 })); this.line.frustumCulled = false;
    // DOM: tension minigame
    const el = document.createElement('div'); el.className = 'fish-ui hidden';
    el.innerHTML = '<div class="fish-title">🎣 <span class="ft">نگه دار تا قرقره بچرخه!</span></div><div class="fish-bar"><div class="zone"></div><div class="needle"></div></div><div class="fish-prog"><div class="fill"></div></div><div class="fish-hint">دکمه‌ی 🎣 را نگه دار • رها کن تا نخ پاره نشه</div>';
    game.uiRoot.appendChild(el); this.el = el; this.needle = el.querySelector('.needle'); this.fill = el.querySelector('.fill'); this.ft = el.querySelector('.ft');
  }
  canFish() {
    const g = this.game;
    if (g.mode === 'ship') { if (Math.abs(g.ship.speed) > 2) return 'اول سرعت کشتی رو کم کن (لنگر ⚓)'; return null; }
    if (g.mode !== 'foot' || g.inInterior) return 'اینجا نمی‌شه ماهیگیری کرد';
    const p = g.player; if (p.state !== 'ground') return 'روی خشکی یا اسکله بایست';
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    for (let d = 2; d <= 10; d += 1) { const x = p.pos.x + fx * d, z = p.pos.z + fz * d; if (g.ocean.heightAt(x, z) - g.terrain.heightAt(x, z) > 1.0) return null; }
    return 'رو به آب بایست و دوباره امتحان کن 🌊';
  }
  toggle() {
    const g = this.game;
    if (this.active) { if (this.phase === 'wait' || this.phase === 'nibble') this.stop('نخ را جمع کردی'); return; }
    const why = this.canFish(); if (why) { g.toast(why, 'red'); g.audio.play('error'); return; }
    this.start();
  }
  start() {
    const g = this.game; this.active = true; this.phase = 'cast'; this.t = 0; this.usedBait = g.removeItem('bait', 1);
    if (!this.usedBait) g.toast('طعمه نداری؛ شانس صید کمتره 🪱', 'info');
    const holder = this.holder();
    holder.char.setTool('rod'); holder.char.play('fish', true);
    const f = this.facing(); const d = 9 + Math.random() * 4; this.target = { x: f.x + f.fx * d, z: f.z + f.fz * d };
    this.game.scene.add(this.bobber); this.game.scene.add(this.line); this.bobber.visible = false;
    g.audio.play('rope'); g.sys.quests?.onEvent?.('fishStart');
  }
  holder() { const g = this.game; return g.player; }
  facing() {
    const g = this.game; const p = g.player; const w = p.group.getWorldPosition(_v);
    if (g.mode === 'ship') { const s = g.ship; const yaw = g.cameraCtl.yaw; const side = Math.sin(yaw - s.heading) > 0 ? 1 : -1; const sx = Math.cos(s.heading) * side, sz = -Math.sin(s.heading) * side; return { x: w.x + sx * s.model.beam * 0.5, z: w.z + sz * s.model.beam * 0.5, y: w.y, fx: sx, fz: sz }; }
    return { x: w.x, z: w.z, y: w.y, fx: Math.sin(p.heading), fz: Math.cos(p.heading) };
  }
  rodTip(out) { const p = this.game.player; const t = p.char.tools.rod; if (t) { t.updateMatrixWorld(true); return t.localToWorld(out.set(0, 0.55, 1.75)); } return p.group.getWorldPosition(out).add(new THREE.Vector3(0, 2, 0)); }
  region() {
    const g = this.game; const p = g.mode === 'ship' ? g.ship.pos : g.player.pos; const ice = g.world.islandById('ice');
    if (ice && Math.hypot(p.x - ice.x, p.z - ice.z) < ice.r * 2.6) return 'cold';
    if (g.terrain.heightAt(p.x, p.z) < -25 && g.terrain.nearestIsland(p.x, p.z).dist > 250) return 'deep';
    return 'default';
  }
  cancel() { if (this.active) this.stop(); }
  stop(msg) {
    const g = this.game; this.active = false; this.phase = null; this.el.classList.add('hidden');
    g.scene.remove(this.bobber); g.scene.remove(this.line); g.player.char.setTool(null); if (g.mode !== 'ship') g.player.char.play('idle'); else g.attachPlayerToHelm();
    if (msg) g.toast(msg);
  }
  update(dt) {
    if (!this.active) return; const g = this.game; const I = g.input; this.t += dt;
    if (g.mode === 'ship' && Math.abs(g.ship.speed) > 3) { this.stop('کشتی راه افتاد؛ ماهیگیری تمام شد'); return; }
    const p = g.player; p.char.update(dt, 0);
    const bx = this.target.x, bz = this.target.z; const wy = g.ocean.heightAt(bx, bz);
    const tip = this.rodTip(new THREE.Vector3());
    if (this.phase === 'cast') {
      const u = clamp((this.t - 0.45) / 0.7, 0, 1); this.bobber.visible = this.t > 0.45;
      const f = this.facing(); const sx = tip.x, sz = tip.z;
      this.bobber.position.set(lerp(sx, bx, u), lerp(tip.y, wy, u) + Math.sin(u * Math.PI) * 4, lerp(sz, bz, u));
      if (u >= 1) { this.phase = 'wait'; this.t = 0; this.wait = 2 + Math.random() * (this.usedBait ? 4 : 8); g.particles.splash(_v.set(bx, wy, bz), 0.4); g.audio.play('splash', { volume: 0.4 }); }
      void f;
    } else if (this.phase === 'wait' || this.phase === 'nibble') {
      let dip = 0; if (this.t > this.wait - 1.6) { this.phase = 'nibble'; dip = Math.max(0, Math.sin(this.t * 14)) * 0.08; }
      this.bobber.position.set(bx, wy - dip, bz); this.bobber.rotation.z = Math.sin(this.t * 2) * 0.1;
      if (this.t > this.wait) { this.phase = 'bite'; this.t = 0; g.particles.splash(_v.set(bx, wy, bz), 0.6); g.audio.play('fishBite'); g.vibrate(80); g.ui.hud?.prompt?.('ماهی گرفت! حالا 🎣 را بزن!', '❗'); this.fish = pick(FISH_TABLES[this.region()]); }
      if (I.pressed.has('fish') && this.phase === 'wait') { /* toggle handled */ }
    } else if (this.phase === 'bite') {
      this.bobber.position.set(bx + Math.sin(this.t * 30) * 0.08, wy - 0.25, bz);
      if (I.pressed.has('fish') || I.pressed.has('interact') || I.pressed.has('space')) { this.phase = 'reel'; this.t = 0; this.tension = 0.3; this.prog = 0; this.pull = 0; this.el.classList.remove('hidden'); g.audio.play('reel'); p.char.play('reel'); const it = ITEMS[this.fish]; this.strength = it ? clamp(0.35 + (it.value || 10) / 120, 0.35, 1.2) : 0.5; }
      else if (this.t > 1.4) { this.phase = 'wait'; this.t = 0; this.wait = 2 + Math.random() * 4; g.toast('ماهی فرار کرد! سریع‌تر بزن 🐟💨'); }
    } else if (this.phase === 'reel') {
      const hold = I.held.has('fish') || I.held.has('interact') || I.held.has('space');
      this.pull += (Math.random() - 0.5) * dt * 6; this.pull = clamp(this.pull, -1, 1);
      const fishPull = (0.25 + Math.max(0, Math.sin(this.t * 2.3 + this.pull * 3)) * 0.6) * this.strength;
      this.tension += (hold ? 0.55 + fishPull * 0.7 : -0.75 + fishPull * 0.35) * dt;
      this.tension = clamp(this.tension, 0, 1.05);
      const good = this.tension > 0.25 && this.tension < 0.82;
      if (hold && good) this.prog += dt * (0.32 / this.strength); else if (!hold) this.prog -= dt * 0.04;
      this.prog = clamp(this.prog, 0, 1);
      this.needle.style.left = `${clamp(this.tension, 0, 1) * 100}%`; this.fill.style.width = `${this.prog * 100}%`;
      this.el.classList.toggle('danger', this.tension > 0.82);
      this.bobber.position.set(bx + Math.sin(this.t * 9) * 0.3, wy - 0.15, bz + Math.cos(this.t * 7) * 0.3);
      if (Math.random() < dt * 5) g.particles.splash(_v.set(this.bobber.position.x, wy, this.bobber.position.z), 0.3);
      if (hold && Math.random() < dt * 3) g.audio.play('reel', { volume: 0.4 });
      // move bobber toward the player as progress grows
      const f = this.facing(); this.target.x = lerp(this.target.x, f.x + f.fx * 3, dt * this.prog * 0.5); this.target.z = lerp(this.target.z, f.z + f.fz * 3, dt * this.prog * 0.5);
      if (this.tension >= 1.0) { this.el.classList.add('hidden'); g.audio.play('rope'); this.stop('نخ پاره شد! 😅 آروم‌تر قرقره کن'); return; }
      if (this.prog >= 1) this.catch();
    }
    // fishing line
    const pos = this.line.geometry.attributes.position; const b = this.bobber.position;
    for (let i = 0; i < 12; i++) { const u = i / 11; const sag = Math.sin(u * Math.PI) * (this.phase === 'reel' ? 0.2 : 1.2); pos.setXYZ(i, lerp(tip.x, b.x, u), lerp(tip.y, b.y + 0.15, u) - sag, lerp(tip.z, b.z, u)); }
    pos.needsUpdate = true;
  }
  catch() {
    const g = this.game; const id = this.fish; const it = ITEMS[id]; this.el.classList.add('hidden');
    const b = this.bobber.position.clone(); g.particles.splash(b, 1.2); g.audio.play('fishCatch');
    if (id === 'boot') { g.toast('👢 یک چکمه‌ی کهنه! هاهاها', 'info'); g.say('این که ماهی نیست! 😂 یک چکمه‌ست!', 3); }
    // show the catch flying to the player
    const model = g.opts.animals?.fishModel ? g.opts.animals.fishModel(id) : null;
    if (model) {
      g.scene.add(model); const from = b.clone(); const to = g.player.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 2.2, 0)); let t = 0;
      g.sys.treasure.fades = g.sys.treasure.fades || [];
      g.sys.treasure.fades.push((dt) => { t += dt; const u = clamp(t / 0.8, 0, 1); model.position.lerpVectors(from, to, u); model.position.y += Math.sin(u * Math.PI) * 3; model.rotation.z = Math.sin(t * 20) * 0.5; model.rotation.y += dt * 6; if (t > 1.6) { g.scene.remove(model); return true; } return false; });
    }
    if (it && id !== 'boot') { g.addItem(id, 1); if (id === 'goldfish') g.state.stats.goldfish = (g.state.stats.goldfish || 0) + 1; g.stat('fish'); g.addXP(10 + (it.value || 0) * 0.4); }
    else if (id === 'boot') g.addXP(3);
    const cook = g.state.crew.find((c) => c.role === 'cook'); if (cook) g.sys.combat?.crewXp(cook, 1);
    g.sys.quests?.onEvent?.('fish', id);
    this.stop(null); if (g.mode !== 'ship') g.player.doAction('cheer', 1.6);
    void fa;
  }
}
