// «دوربین شکاری» — a spyglass view (on foot or from the ship's mast): pan with the stick or by dragging,
// zoom with ➕➖ / pinch / mouse wheel. Islands, floating treasure, marked digs, rare animals and pirate ships
// get labels even far away; spotting rare animals and far islands earns achievements.
import * as THREE from 'three';
import { clamp, damp } from '../../core/util.js';
import { RARE_ANIMALS } from '../../world/data.js';
import { el, fa } from './util.js';

const _v = new THREE.Vector3(), _d = new THREE.Vector3();
const NL = 16;
const ANIMAL_ICON = { whale: '🐋', dolphin: '🐬', penguin: '🐧', goldTurtle: '🐢', rainbowFish: '🌈', monkey: '🐒', crab: '🦀', turtle: '🐢' };

export class Spyglass {
  constructor(fun) { this.fun = fun; this.g = fun.game; this.mode = 'spy'; this.on = false; this.zoom = 3; this.zoomT = 3; this.yaw = 0; this.pitch = 0; this.prev = 'foot'; this.eye = new THREE.Vector3(); this.seenT = 0; }
  init() {
    const g = this.g;
    this.view = el('div', 'spy-view hidden', '<div class="spy-ring"></div><div class="spy-cross"></div><div class="spy-zoom"></div><div class="spy-labels"></div>');
    const layer = this.fun.layer; layer.insertBefore(this.view, layer.firstChild);
    this.zoomEl = this.view.querySelector('.spy-zoom'); this.labWrap = this.view.querySelector('.spy-labels');
    this.labels = []; for (let i = 0; i < NL; i++) { const l = el('div', 'spy-lab hidden'); this.labWrap.appendChild(l); this.labels.push({ el: l, text: null, vis: false }); }
  }
  reset() { this.close(true); }
  abort() { this.close(true); }
  onBack() { if (!this.on) return false; this.close(); return true; }
  canUse() {
    const g = this.g; const p = g.player; if (!this.fun.owns('spyglass') || g.inInterior) return false;
    if (g.mode === 'ship') return !g.locks;
    return g.mode === 'foot' && p.state !== 'swim' && p.state !== 'dive' && !p.busy() && !g.sys.fishing?.active;
  }
  update(dt, blocked) {
    const g = this.g; const I = g.input;
    if (!this.on) {
      if (!blocked && I.pressed.has('spy') && (g.mode === 'foot' || g.mode === 'ship')) {
        if (this.canUse()) this.open();
        else if (!this.fun.owns('spyglass')) { g.toast('🔭 دوربین شکاری نداری! از بازار بندر بخرش.', 'info'); g.audio.play('error'); }
        else g.audio.play('error');
      }
      return;
    }
    if (g.mode !== this.mode) return;
    const c = g.cameraCtl;
    // reuse the camera drag/pinch deltas (the orbit camera already consumed them), then put the orbit back
    const k = 1 / this.zoom;
    this.yaw += (c.yaw - this.cy) * k * 0.9; this.pitch = clamp(this.pitch - (c.pitch - this.cp) * k * 1.1, -0.6, 0.9);
    if (Math.abs(c.zoom / this.cz - 1) > 1e-4) this.zoomT = clamp(this.zoomT / Math.pow(c.zoom / this.cz, 1.6), 1.5, 12);
    c.yaw = this.cy; c.pitch = this.cp; c.zoom = this.cz;
    if (!blocked) {
      const mv = I.move(); this.yaw -= mv.x * 1.25 * k * dt * 2; this.pitch = clamp(this.pitch + mv.y * 0.9 * k * dt * 2, -0.6, 0.9);
      if (I.pressed.has('spyIn')) this.zoomT = Math.min(12, this.zoomT * 1.6);
      if (I.pressed.has('spyOut')) this.zoomT = Math.max(1.5, this.zoomT / 1.6);
      if (I.pressed.has('spyClose') || I.pressed.has('spy')) { this.close(); return; }
    }
    this.zoom = damp(this.zoom, this.zoomT, 6, dt);
    const zt = '🔭 ×' + fa(Math.round(this.zoom * 10) / 10); if (zt !== this.zText) { this.zText = zt; this.zoomEl.textContent = zt; }
    g.touch.setEnabled('spyIn', this.zoomT < 11.9); g.touch.setEnabled('spyOut', this.zoomT > 1.55);
    // the hero keeps the glass to his eye (seen when looking from the mast)
    if (this.prev === 'ship') { g.player.char.play('spyglass'); g.player.char.update(dt, 0); }
  }
  open() {
    const g = this.g; const p = g.player; const c = g.cameraCtl;
    this.on = true; this.prev = g.mode; this.zoom = 1.2; this.zoomT = 3;
    this.yaw = c.yaw; this.pitch = 0.02; this.saved = { yaw: c.yaw, pitch: c.pitch, zoom: c.zoom };
    this.cy = c.yaw; this.cp = 0.5; this.cz = 1; c.pitch = 0.5; c.zoom = 1;
    if (this.prev === 'foot') { p.vel.set(0, 0); p.group.visible = false; this.yaw = p.heading; } else { p.char.setTool('spyglass'); }
    this.fun.enterMode(this, 'spy'); this.view.classList.remove('hidden'); this.resize(); g.ui.hud?.layer?.classList.add('spying'); g.uiRoot?.classList.add('spying');
    g.audio.play('funSpy');
    this.fun.tip('spy', this.fun.touchy() ? '🔭 دوربین شکاری! با جوی‌استیک یا کشیدن انگشت نگاه کن و با ➕ و ➖ بزرگ‌نمایی کن. چیزهای جالب برچسب می‌گیرن!' : '🔭 دوربین شکاری! با موس یا WASD نگاه کن، با چرخ موس یا + و - بزرگ‌نمایی کن. Esc می‌بندتش.', 6.5);
  }
  close(force = false) {
    if (!this.on) return; const g = this.g; const p = g.player; const c = g.cameraCtl; this.on = false;
    this.view.classList.add('hidden'); g.ui.hud?.layer?.classList.remove('spying'); g.uiRoot?.classList.remove('spying'); for (const l of this.labels) { l.vis = false; l.el.classList.add('hidden'); }
    p.group.visible = true; if (this.saved) { c.yaw = this.yaw; c.pitch = 0.3; c.zoom = this.saved.zoom; }
    if (this.prev === 'ship') { p.char.setTool(null); p.char.play('steer'); }
    g.camera.fov = 55; g.camera.updateProjectionMatrix();
    if (!force) { this.fun.exitMode(this.prev === 'ship' ? 'ship' : 'foot'); g.audio.play('funSpy', { vol: 0.5 }); }
  }
  resize() { const r = Math.min(innerWidth, innerHeight) * 0.46; this.R = r; this.view.style.setProperty('--sr', r + 'px'); }
  eyePos(out) {
    const g = this.g;
    if (this.prev === 'ship') {
      const m = g.ship.model; let x = 0, y = (m.dm?.deck || 2) + 4, z = 0;
      if (m.crowsNest) { x = m.crowsNest.x; y = m.crowsNest.y + 1.7; z = m.crowsNest.z; }
      else if (m.mastTops?.length) { let t = m.mastTops[0]; for (const q of m.mastTops) if (q.y > t.y) t = q; x = t.x; y = t.y + 0.9; z = t.z; }
      g.ship.deckWorld(out.set(x, y, z), out); // lean out past the mast so it doesn't fill the glass
      return out.set(out.x + Math.sin(this.yaw) * 1.1, out.y, out.z + Math.cos(this.yaw) * 1.1);
    }
    const p = g.player; return out.set(p.pos.x + Math.sin(this.yaw) * 0.25, p.pos.y + 1.62, p.pos.z + Math.cos(this.yaw) * 0.25);
  }
  // camera override: first person through the glass
  camera(dt, ctx) {
    void ctx; if (!this.on || this.g.mode !== this.mode) return false;
    const g = this.g; const cam = g.camera; this.eyePos(this.eye);
    const cp = Math.cos(this.pitch); _d.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    cam.position.copy(this.eye); cam.lookAt(_v.copy(this.eye).add(_d));
    const fov = 58 / this.zoom; if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    this.updateLabels(dt);
    return true;
  }
  // ---------- labels ----------
  updateLabels(dt) {
    const g = this.g; const cam = g.camera; const S = this.fun.S; const W = innerWidth, H = innerHeight; const R = this.R || 200;
    if (Math.abs(Math.min(W, H) * 0.46 - R) > 1) this.resize();
    let n = 0; const z = this.zoom; this.seenT -= dt;
    const add = (x, y, zz, text, cls, onCenter) => {
      if (n >= NL) return; const cx = x - cam.position.x, cy = y - cam.position.y, cz = zz - cam.position.z;
      if (cx * _d.x + cy * _d.y + cz * _d.z <= 1) return; // behind the glass (far points lie past the far plane: no z test)
      const dist = Math.hypot(cx, cy, cz); _v.set(x, y, zz).project(cam);
      const sx = (_v.x * 0.5 + 0.5) * W, sy = (-_v.y * 0.5 + 0.5) * H; const dc = Math.hypot(sx - W / 2, sy - H / 2); if (dc > R * 0.92) return;
      const L = this.labels[n++]; const t = text + ' · ' + fa(Math.round(dist)) + ' متر';
      if (L.text !== t) { L.text = t; L.el.textContent = t; } if (L.cls !== cls) { L.cls = cls; L.el.className = 'spy-lab ' + cls; }
      L.el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`; if (!L.vis) { L.vis = true; }
      if (onCenter && dc < R * 0.4) onCenter(dist);
    };
    // islands
    for (const isl of g.islands) {
      if (isl.hidden && !g.state.found[isl.id]) continue;
      const d = Math.hypot(isl.x - cam.position.x, isl.z - cam.position.z); if (d < isl.r * 0.9 || d > 3600 || d > 380 * z + 600) continue;
      const known = !!g.state.found[isl.id];
      add(isl.x, Math.max(6, isl.h * 0.75) + 6, isl.z, known ? '🏝️ ' + isl.name : '❓ جزیره‌ی ناشناخته', 'isl', (dist) => {
        if (!S.spied[isl.id]) { S.spied[isl.id] = 1; if (!known) g.toast('🔭 یه جزیره‌ی ناشناخته اون دور دیدی! بریم ببینیم چیه؟', 'info'); }
        if (dist > 1200) this.fun.ach('spyFar');
      });
    }
    // treasure
    const T = g.sys.treasure; const reach = 160 * z + 120;
    if (T) {
      for (const b of T.floaters) if (Math.hypot(b.x - cam.position.x, b.z - cam.position.z) < reach) add(b.x, 1.6, b.z, '🎁 صندوق شناور', 'tre');
      for (const b of T.bottles) if (Math.hypot(b.x - cam.position.x, b.z - cam.position.z) < reach) add(b.x, 1.4, b.z, '🍾 بطری پیام', 'tre');
      for (const s of T.sites) {
        if (T.isDone(s.id)) continue; const marked = s.kind === 'map' || (s.kind === 'story' && s.marked?.()); const dd = Math.hypot(s.x - cam.position.x, s.z - cam.position.z);
        if (marked && dd < reach * 2) add(s.x, (s.y || 0) + 1.6, s.z, '❌ جای گنج', 'tre');
        else if (s.kind === 'hidden' && dd < 70 * z) add(s.x, (s.y || 0) + 1, s.z, '✨ یه برق روی ماسه', 'tre');
      }
    }
    // rare animals (wildlife keeps a list of photo subjects near the camera)
    for (const a of g.sys.wildlife?.subjects?.() || []) {
      const p = a.pos; const dd = Math.hypot(p.x - cam.position.x, p.z - cam.position.z); if (dd > 140 * z + 80) continue;
      const name = RARE_ANIMALS[a.kind] || (a.kind === 'turtle' ? 'لاک‌پشت' : null); if (!name) continue;
      add(p.x, p.y + 2.5, p.z, (ANIMAL_ICON[a.kind] || '🐾') + ' ' + name, 'ani', () => {
        if (S.spyRare[a.kind] || this.seenT > 0) return; S.spyRare[a.kind] = 1; this.seenT = 1.5; this.fun.ach('spyRare');
        g.toast(`🔭 آفرین! یه ${name} دیدی! ${ANIMAL_ICON[a.kind] || ''}`, 'gold'); g.audio.play('unlock'); g.addXP?.(15);
      });
    }
    // pirate ships and the quest target
    for (const e of g.sys.combat?.enemies || []) { if (e.gone || e.ship.dead) continue; add(e.ship.pos.x, 9, e.ship.pos.z, e.surrendered ? '🏳️ کشتی تسلیم‌شده' : e.boss ? '☠️ کشتی ناخدای دزدها' : '🏴‍☠️ دزدان دریایی', 'bad'); }
    const q = g.sys.quests?.target?.(); if (q && q.x !== undefined) add(q.x, 12, q.z, '📍 ' + (q.title || 'مقصد'), 'qst');
    for (let i = 0; i < NL; i++) { const L = this.labels[i]; const v = i < n; if (L.shown !== v) { L.shown = v; L.el.classList.toggle('hidden', !v); } }
  }
  save(S) { if (this.on && this.prev === 'ship') S.pos.mode = 'ship'; }
}
