// «صید مروارید» — pearl-oyster beds on the sea floor of Shell Island, the Crescent lagoon and Turtle Island.
// Swim out, dive (🤿) and press ✋ beside an oyster to pry it open: white, pink, black or — very rarely — golden
// pearls. Opened oysters grow a new pearl by the next day. A glint of light marks the ones still closed.
import * as THREE from 'three';
import { clamp, rng } from '../../core/util.js';
import { colorGeo, mtx, fa, puff } from './util.js';
import { moreOf } from './more-data.js';
import { ITEMS } from '../../world/data.js';

const BEDS = [{ island: 'shell', n: 8, seed: 5 }, { island: 'crescent', n: 6, seed: 9 }, { island: 'turtle', n: 6, seed: 13 }];
const KINDS = [['pearl', 0.6, 0xf6f1e8], ['pinkPearl', 0.24, 0xffb8cf], ['blackPearl', 0.12, 0x2c2a38], ['goldPearl', 0.04, 0xffcf3a]];
const GLINT = { additive: true, tile: 11, color: 0xfff7d6, size: 0.7, life: 0.7, alpha: 1 };
const _v = new THREE.Vector3();

export class Pearls {
  constructor(fun) { this.fun = fun; this.g = fun.game; this.key = 'pearls'; this.btns = []; this.beds = []; this.hintT = 0; }
  get D() { return moreOf(this.fun).pearl; }
  day() { return this.g.state.world.day || 1; }
  init() {
    const g = this.g; const T = g.terrain; const W = g.world;
    const shellMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    const bottom = colorGeo([
      { geo: new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), color: 0xb79ad0, m: mtx(0, 0.16, 0, 0, 0, 0, 1, 0.45, 1.15) },
      { geo: new THREE.CylinderGeometry(0.46, 0.46, 0.03, 14), color: 0xf4eefc, m: mtx(0, 0.16, 0, 0, 0, 0, 1, 1, 1.15) },
      { geo: new THREE.SphereGeometry(0.07, 6, 4), color: 0xb9b0a0, m: mtx(0.3, 0.05, -0.2) }, { geo: new THREE.SphereGeometry(0.05, 6, 4), color: 0xb9b0a0, m: mtx(-0.25, 0.06, 0.25) },
    ]);
    const lid = colorGeo([
      { geo: new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), color: 0xc59bd8, m: mtx(0, 0, 0.5, 0, 0, 0, 1, 0.32, 1.15) },
      { geo: new THREE.TorusGeometry(0.3, 0.025, 4, 14), color: 0xf0c6e8, m: mtx(0, 0.1, 0.5, Math.PI / 2, 0, 0, 1, 1.15, 1) },
      { geo: new THREE.TorusGeometry(0.18, 0.022, 4, 12), color: 0xf0c6e8, m: mtx(0, 0.14, 0.5, Math.PI / 2, 0, 0, 1, 1.15, 1) },
    ]);
    const pearlGeo = new THREE.SphereGeometry(0.15, 16, 12);
    this.pearlMats = KINDS.map(([, , c]) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.15, metalness: 0.25, emissive: c, emissiveIntensity: 0.25 }));
    for (const def of BEDS) {
      const isl = g.islands.find((i) => i.id === def.island); if (!isl) continue;
      // the cove with the most sea floor 2.8–7.5 m deep
      const cand = [];
      for (let a = 0; a < 6.28; a += 0.08) for (let f = 0.5; f < 1.7; f += 0.04) { const x = isl.x + Math.sin(a) * isl.r * f, z = isl.z + Math.cos(a) * isl.r * f; const h = T.heightAt(x, z); if (h < -2.8 && h > -7.5 && T.islandAt(x, z, 2)?.id === isl.id) cand.push({ x, z, h, a }); }
      if (!cand.length) continue;
      let best = null, bn = 0; for (const c of cand) { let n = 0; for (const o of cand) if (Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 26) n++; if (n > bn) { bn = n; best = c; } }
      const r = rng(def.seed * 77 + 3); const picked = [];
      for (let k = 0; k < 200 && picked.length < def.n; k++) {
        const c = cand[Math.floor(r() * cand.length)]; if (Math.hypot(c.x - best.x, c.z - best.z) > 22) continue;
        if (picked.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 3.6)) continue; picked.push(c);
      }
      const bed = { isl, x: best.x, z: best.z, group: new THREE.Group(), list: [] }; g.scene.add(bed.group);
      picked.forEach((c, i) => {
        const y = T.heightAt(c.x, c.z); const yaw = r() * 6.28; const o = { id: `${def.island}_${i}`, x: c.x, y, z: c.z, open: 0, want: 0, pearl: null, kind: 0 };
        const root = new THREE.Group(); root.position.set(c.x, y - 0.04, c.z); root.rotation.set((r() - 0.5) * 0.2, yaw, (r() - 0.5) * 0.2); root.scale.setScalar(1.45);
        const b = new THREE.Mesh(bottom, shellMat); const l = new THREE.Mesh(lid, shellMat); l.position.set(0, 0.17, -0.55); const pm = new THREE.Mesh(pearlGeo, this.pearlMats[0]); pm.position.set(0, 0.26, 0.02); pm.visible = false;
        root.add(b, l, pm); bed.group.add(root); Object.assign(o, { root, lidM: l, pm });
        o.it = W.addInteract({ id: 'oyster:' + o.id, x: c.x, y: y + 0.4, z: c.z, r: 2.3, dy: 2.6, modes: ['swim'], label: 'باز کردن صدف مروارید', icon: '🦪', enabled: () => this.ready(o) && o.open === 0, use: () => this.pry(o) });
        bed.list.push(o);
      });
      this.beds.push(bed);
    }
    this.sync();
  }
  ready(o) { return this.D.opened[o.id] !== this.day(); }
  // derive every oyster's look from the save (opened today = open and empty)
  sync() { for (const b of this.beds) for (const o of b.list) { const shut = this.ready(o); o.open = shut ? 0 : 1; o.want = o.open; o.pm.visible = false; o.lidM.rotation.x = -o.open * 1.1; } }
  reset() { this.sync(); }
  load() { this.sync(); }
  wants() { return false; }
  markers() { const F = this.g.state.found || {}; return this.beds.filter((b) => F[b.isl.id]).map((b) => ({ x: b.x, z: b.z, icon: '🦪', label: 'صدف مروارید' })); }

  pry(o) {
    const g = this.g; const D = this.D; if (!this.ready(o) || o.open) return;
    const r = Math.random(); let acc = 0, k = 0; for (; k < KINDS.length - 1; k++) { acc += KINDS[k][1]; if (r < acc) break; }
    const id = KINDS[k][0]; if (!g.addItem(id, 1)) return; // hold full: the oyster stays shut for later
    D.opened[o.id] = this.day(); D.count++; D.found[id] = (D.found[id] || 0) + 1;
    o.want = 1; o.kind = k; o.pm.material = this.pearlMats[k]; o.pm.visible = true; o.pm.position.y = 0.26; o.show = 2.2;
    g.player.doAction?.('dig', 0.6); g.audio.play('chestOpen', { vol: 0.6 }); g.audio.play(k >= 2 ? 'funWish' : 'funStar', { vol: 0.8 }); g.vibrate(25);
    g.particles.bubbles(_v.set(o.x, o.y + 0.5, o.z), 10); g.particles.sparkle?.(_v.set(o.x, o.y + 0.6, o.z), 12, KINDS[k][2]);
    this.fun.ach('pearl1'); if (id === 'blackPearl') this.fun.ach('pearlBlack'); if (KINDS.every(([kid]) => D.found[kid])) this.fun.ach('pearlAll');
    if (k === 3) g.ui.hud?.banner?.('🟡 مروارید طلایی!', 'کمیاب‌ترین مروارید دریا! جاش توی موزه‌ست.');
    else if (!this.fun.tip('pearlOpen', `یه ${ITEMS[id]?.name || 'مروارید'} پیدا کردی! 🦪 صدف‌ها فردا دوباره مروارید دارن. دنبال مروارید سیاه و طلایی بگرد!`, 6)) g.toast(`🦪 ${fa(D.count)} صدف باز کردی`, 'info');
  }
  update(dt) {
    const g = this.g; if (!this.beds.length) return; const cam = g.camera.position; const p = g.player; const day = this.day();
    if (day !== this.lastDay) { this.lastDay = day; this.sync(); }
    for (const b of this.beds) {
      const d = Math.abs(cam.x - b.x) + Math.abs(cam.z - b.z); const vis = d < 260 && !g.inInterior; b.group.visible = vis; if (!vis) continue;
      for (const o of b.list) {
        if (o.open !== o.want) { o.open = clamp(o.open + (o.want > o.open ? dt * 2.2 : -dt), 0, 1); o.lidM.rotation.x = -o.open * 1.1; }
        if (o.show > 0) { o.show -= dt; o.pm.position.y = 0.26 + Math.min(0.25, (2.2 - o.show) * 0.3); o.pm.rotation.y += dt * 3; if (o.show <= 0) o.pm.visible = false; }
        else if (o.open === 0 && d < 90 && Math.random() < dt * 0.5) puff(g.particles, GLINT, o.x + (Math.random() - 0.5) * 0.4, o.y + 0.45, o.z + (Math.random() - 0.5) * 0.4, 0, 0.3, 0);
      }
    }
    // tips: near a bed while swimming, or sailing past one
    this.hintT -= dt; if (this.hintT > 0) return; this.hintT = 0.7;
    const S = this.fun.S; const swim = g.mode === 'foot' && (p.state === 'swim' || p.state === 'dive');
    for (const b of this.beds) {
      if (swim && !S.tips.pearlNear && Math.hypot(p.pos.x - b.x, p.pos.z - b.z) < 40) { this.fun.tip('pearlNear', this.fun.touchy() ? 'صدف‌های مروارید! 🦪 با 🤿 شیرجه بزن، برو کنار یه صدف و ✋ رو بزن تا بازش کنی!' : 'صدف‌های مروارید! 🦪 با شیرجه (F) برو پایین، کنار یه صدف کلید E رو بزن تا بازش کنی!', 7); break; }
      if (g.mode === 'ship' && !S.tips.pearlSail && g.state.found?.[b.isl.id] && Math.hypot(g.ship.pos.x - b.x, g.ship.pos.z - b.z) < 160) { this.fun.tip('pearlSail', `زیر آب‌های ${b.isl.name} صدف‌های مروارید 🦪 هست! پیاده شو، شنا کن و شیرجه بزن.`, 6); break; }
    }
  }
}
