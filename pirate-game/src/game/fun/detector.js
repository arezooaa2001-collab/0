// «فلزیاب» — a metal detector bought at the market. Switch it on while walking on an island: it beeps faster
// (sound + HUD meter + vibration) the closer you get to something buried. Every island hides a few quiet
// trinket spots (coins, keys, rings...) that only the detector finds; found spots are remembered in the save.
import * as THREE from 'three';
import { clamp, lerp, rng } from '../../core/util.js';
import { colorGeo, mtx, fa } from './util.js';
import { TRINKETS } from './data.js';

export class Detector {
  constructor(fun) { this.fun = fun; this.g = fun.game; this.on = false; this.beepT = 0; this.str = 0; this.scanT = 0; this.near = null; this.dist = 99; this.t = 0; this.blinkT = 0; this.wasHere = false; }
  init() {
    const g = this.g; const T = g.terrain; const tr = g.sys.treasure; if (!tr) return;
    // quiet buried spots (no sparkles) on every island
    const inKeep = (isl, x, z) => (isl.keep || []).some((k) => {
      if (k.seg) { const [x1, z1, x2, z2] = k.seg; const dx = x2 - x1, dz = z2 - z1; const t = clamp(((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t)) < k.r + 2; }
      return Math.hypot(x - k.x, z - k.z) < k.r + 2;
    });
    this.spots = [];
    for (const isl of g.islands) {
      if (isl.type === 'port' || isl.type === 'port2' || isl.hidden || isl.id === 'secret') continue;
      const r = rng((isl.seed || 1) * 53 + 11); const n = isl.r > 200 ? 4 : isl.r > 110 ? 3 : 2; let made = 0;
      for (let k = 0; k < 90 && made < n; k++) {
        const a = r() * 6.28, d = (0.12 + r() * 0.68) * isl.r; const x = isl.x + Math.sin(a) * d, z = isl.z + Math.cos(a) * d; const h = T.heightAt(x, z);
        if (h < 0.7 || h > Math.min(20, isl.h * 0.7)) continue; if (T.normalAt(x, z).y < 0.84) continue; if (inKeep(isl, x, z)) continue;
        if (tr.sites.some((s) => Math.hypot(s.x - x, s.z - z) < 14)) continue;
        const site = { id: `${isl.id}_b${made}`, x, z, y: h, kind: 'buried', quiet: true, table: 'trinket_' + TRINKETS[Math.floor(r() * TRINKETS.length)], island: isl.id, onDig: () => this.found() };
        tr.addSite(site); this.spots.push(site); made++;
      }
    }
    // the gadget in the hero's hand: grip, stick, control box with a light, search coil
    const geo = colorGeo([
      { geo: new THREE.CylinderGeometry(0.028, 0.028, 0.16, 6), color: 0x3a2a1c, m: mtx(0, -0.06, 0) },
      { geo: new THREE.CylinderGeometry(0.016, 0.016, 1.0, 6), color: 0xaab3bd, m: mtx(0, -0.55, 0) },
      { geo: new THREE.BoxGeometry(0.09, 0.12, 0.07), color: 0xffc83a, m: mtx(0, -0.26, 0.05) },
      { geo: new THREE.CylinderGeometry(0.16, 0.16, 0.035, 14), color: 0x2f3a46, m: mtx(0, -1.04, 0.02, 0.75, 0, 0) },
      { geo: new THREE.TorusGeometry(0.16, 0.018, 5, 16), color: 0xffc83a, m: mtx(0, -1.04, 0.02, 0.75 - Math.PI / 2, 0, 0) },
    ]);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 })); this.mesh.castShadow = true; this.mesh.visible = false;
    this.led = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff3b2f })); this.led.position.set(0, -0.22, 0.09); this.mesh.add(this.led);
    this.ledOff = new THREE.Color(0x5a1410); this.ledOn = new THREE.Color(0xff3b2f); this.ledHot = new THREE.Color(0x6bff6b);
  }
  reset() { this.setOn(false); }
  load() { this.setOn(false); }
  found() {
    const S = this.fun.S; S.detFound++; this.fun.ach('detect1'); if (S.detFound >= 10) this.fun.ach('detect10');
    if (this.on) this.g.toast(`📡 فلزیاب راست می‌گفت! (${fa(S.detFound)} گنج کوچک)`, 'green');
  }
  setOn(v) {
    const g = this.g; if (v === this.on) return; this.on = v; g.touch.setOn('detector', v);
    if (!this.mesh) return;
    if (v) { g.player.char.handR.add(this.mesh); this.mesh.visible = true; this.beepT = 0.3; this.scanT = 0; }
    else { this.mesh.visible = false; this.mesh.removeFromParent(); this.fun.setPill('det', null); this.pillKey = -1; g.touch.setGlow('dig', false); }
  }
  toggle() {
    const g = this.g;
    if (!this.fun.owns('detector')) { g.toast('📡 فلزیاب نداری! از بازار بندر بخرش.', 'info'); g.audio.play('error'); return; }
    if (g.inInterior || this.fun.swimming()) { g.audio.play('error'); return; }
    this.setOn(!this.on); g.audio.play(this.on ? 'funBeep' : 'click', { vol: 0.6 });
    if (this.on) this.fun.tip('detector', 'فلزیاب روشن شد! 📡 هرچی بوقش تندتر بزنه، به گنج زیر خاک نزدیک‌تری. وقتی پشت‌سرهم بوق زد، همونجا حفاری کن ⛏️', 6.5);
  }
  update(dt, blocked) {
    const g = this.g; const I = g.input; const p = g.player; this.t += dt;
    if (!blocked && g.mode === 'foot' && I.pressed.has('detector')) this.toggle();
    if (!this.on) return;
    if (g.mode !== 'foot' || g.inInterior) { this.setOn(false); return; }
    const hold = this.fun.swimming() || p.busy() || g.sys.fishing?.active || !p.onGround && p.state !== 'air';
    this.mesh.visible = !hold && !p.char.tool;
    if (hold) { this.fun.setPill('det', '📡 …', 'fp-det'); this.pillKey = -1; return; }
    // nearest undug spot (hidden sparkles, quiet buried trinkets and revealed map spots)
    this.scanT -= dt;
    if (this.scanT <= 0) {
      this.scanT = 0.2; let best = null, bd = 46; const tr = g.sys.treasure;
      for (const s of tr.sites) { if (s.kind === 'story' || tr.isDone(s.id)) continue; const d = Math.hypot(s.x - p.pos.x, s.z - p.pos.z); if (d < bd) { bd = d; best = s; } }
      this.near = best; this.dist = bd;
    }
    const tgt = this.near ? clamp(1 - (this.dist - 1.2) / 40, 0, 1) : 0; this.str += (tgt - this.str) * Math.min(1, dt * 6);
    const here = this.near && this.dist < (this.near.kind === 'hidden' ? 2.1 : 2.8);
    // swing the coil over the ground
    const ch = p.char; ch.shR.rotation.x = -0.72; ch.shR.rotation.y = Math.sin(this.t * 2.6) * 0.4; ch.elR.rotation.x = -0.2;
    // beeps
    this.beepT -= dt; this.blinkT -= dt;
    if (this.beepT <= 0) {
      const s = this.str; this.beepT = s > 0.02 ? lerp(1.5, 0.09, Math.pow(s, 0.85)) : 2.4;
      g.audio.play('funBeep', { vol: s > 0.02 ? 0.35 + s * 0.45 : 0.15, pitch: 0.8 + s * 0.9 }); this.blinkT = 0.07;
      if (s > 0.5 && this.t - (this.vibT || 0) > 0.4) { this.vibT = this.t; g.vibrate(Math.round(10 + s * 22)); }
    }
    this.led.material.color.copy(this.blinkT > 0 ? (here ? this.ledHot : this.ledOn) : this.ledOff);
    const pct = Math.round(this.str * 20) * 5; const blink = this.blinkT > 0; const key = pct * 4 + (here ? 2 : 0) + (blink ? 1 : 0);
    if (key !== this.pillKey) { this.pillKey = key; this.fun.setPill('det', `📡 <span class="det-bar"><i style="width:${pct}%"></i></span> ${here ? 'همینجاست! ⛏️' : pct > 70 ? 'خیلی نزدیکه!' : pct > 30 ? 'گرم‌تر...' : 'سرد'}`, here ? (blink ? 'fp-det fp-hot fp-blink' : 'fp-det fp-hot') : blink ? 'fp-det fp-blink' : 'fp-det'); }
    g.touch.setGlow('dig', !!here);
    if (here !== this.wasHere) { this.wasHere = here; if (here) this.fun.tip('detHere', 'بوق بوق بوق! 📡 همینجاست! حالا حفاری کن ⛏️', 3.5); }
  }
}
