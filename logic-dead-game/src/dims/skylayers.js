// Multi-layer skies: layer 1 … 9000. Fly up past the ceiling to climb, fall off the clouds to descend.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { Dimension } from './base.js';
import { sign, anim } from './common.js';
import { stdMat } from '../world/textures.js';
import { mulberry, TAU, clamp, fa, disposeTree, rand } from '../core/util.js';

const MAXL = 9000, R0 = 150, CEIL = 520, FLOORDROP = -160;
const TIERS = [
  { max: 9, name: 'ابرهای پشمکی', cloud: 0xfff0f8, top: 0xfff8fd, accent: 0xff80ab, sky: 'sky' },
  { max: 99, name: 'ابرهای طلایی', cloud: 0xffe9a8, top: 0xfff3cc, accent: 0xffc107, sky: 'sky' },
  { max: 999, name: 'جزیره‌های کریستالی', cloud: 0xd8f6ff, top: 0xeefbff, accent: 0x18ffff, sky: 'grad', opt: { top: 0x0b1d4a, bot: 0x6ac8ff, fog: 0x8fd4ff, stars: 0.5, hemiTop: 0xd0f4ff, hemiBot: 0x6060a0, fogNear: 300, fogFar: 1600, rainbow: 0.3, clouds: true, cloudColor: 0xd8f6ff } },
  { max: 8999, name: 'ابرهای کهکشانی', cloud: 0xd1b3ff, top: 0xe8dcff, accent: 0xb388ff, sky: 'grad', opt: { top: 0x05001a, bot: 0x3b1a6e, fog: 0x2a1450, stars: 1, hemiTop: 0xd1c4ff, hemiBot: 0x301050, fogNear: 300, fogFar: 1800, clouds: true, cloudColor: 0xb39ddb } },
  { max: 9000, name: 'آسمان ۹۰۰۰ (کاخ قابلمه‌های آسمانی)', cloud: 0xfff6d6, top: 0xffffff, accent: 0xffd54f, sky: 'grad', opt: { top: 0xffd27a, bot: 0xfffbe8, fog: 0xfff3d0, sunColor: 0xfff0b0, stars: 0, hemiTop: 0xffffff, hemiBot: 0xffe0a0, sunI: 2.4, hemiI: 1.3, fogNear: 300, fogFar: 1800, rainbow: 0.5, clouds: true, cloudColor: 0xfff8e1 } },
];
export const tierOf = L => TIERS.findIndex(t => L <= t.max);
const stepOf = L => L < 10 ? 1 : L < 100 ? 10 : L < 1000 ? 100 : L < 9000 ? 1000 : 1000;

export class SkyLayers extends Dimension {
  constructor() {
    super('sky', 'آسمان‌های چندلایه'); this.gravity = 14; this.music = 'heaven'; this.crowdType = 'citizen'; this.crowdMul = 0.25; this.allowCars = true;
    this.skyMode = 'sky'; this.skyOpt = {}; this.layer = 0; this.layerBase = 0; this.spawn.set(0, 1, -6); this.layerBoxes = []; this.coins = [];
  }
  floorY(x, z) { return x * x + z * z < R0 * R0 ? 0 : -1e4; }
  heightAt(x, z) { return this.floorY(x, z); }
  floorAt(x, z) { return this.floorY(x, z); }
  randomSpawn(near, r = 60) { const a = rand(0, TAU), d = rand(10, R0 - 15); return { x: Math.cos(a) * d, z: Math.sin(a) * d, y: 0 }; }
  regionAt() { const t = TIERS[tierOf(this.layer)]; return { id: 'sky' + this.layer, name: t.name }; }
  build() {
    super.build();
    // main cloud floor: instanced puffs
    const r = mulberry(5), n = 420, im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: false }), n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * (R0 + 6), sc = 6 + r() * 10; p.set(Math.cos(a) * d, -sc * 0.42 + r() * 0.6, Math.sin(a) * d); s.set(sc, sc * 0.45, sc); m4.compose(p, q, s); im.setMatrixAt(i, m4); }
    im.receiveShadow = true; im.computeBoundingSphere(); this.root.add(im); this.floorMesh = im;
    // cloud gate
    const gate = new THREE.Group(); gate.position.set(0, 0, -22); this.root.add(gate); this.gateMat = stdMat(0xffffff, { e: 0xffffff, ei: 0.3 });
    for (const sx of [-5, 5]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.2, 12, 16), this.gateMat); c.position.set(sx, 6, 0); gate.add(c); this.addBox(sx - 1.2, 0, -23.2, sx + 1.2, 12, -20.8); }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(5, 1, 12, 32, Math.PI), this.gateMat); arch.position.y = 12; gate.add(arch);
    this.gateSign = null;
    this.addInteract({ pos: new THREE.Vector3(0, 1, -20), r: 6, label: '☁️ دروازه ابری: انتخاب لایه آسمان', act: () => this.gateMenu() });
    this.layerG = null; this.setLayer(this.layerStart || G.S.player.layer || 1, true);
  }
  dispose() { this.clearLayer(); super.dispose(); }
  clearLayer() { if (this.layerG) { const set = new Set(); this.layerG.traverse(o => set.add(o)); if (this.faceCam) this.faceCam = this.faceCam.filter(m => !set.has(m)); disposeTree(this.layerG); this.layerG = null; } for (const b of this.layerBoxes) this.col.remove(b); this.layerBoxes.length = 0; this.coins.length = 0; this.layerAnims = []; }
  box(x0, y0, z0, x1, y1, z1) { this.layerBoxes.push(this.addBox(x0, y0, z0, x1, y1, z1)); }
  setLayer(L, silent) {
    L = clamp(Math.round(L) || 1, 1, MAXL); if (L === this.layer && this.layerG) return; this.layer = L; G.S.player.layer = L; this.clearLayer();
    const ti = tierOf(L), T = TIERS[ti]; const g = this.layerG = new THREE.Group(); this.root.add(g); const r = mulberry(L * 31 + 7);
    this.floorMesh.material.color.set(T.cloud); this.gateMat.color.set(T.accent); this.gateMat.emissive.set(T.accent);
    this.skyMode = T.sky; this.skyOpt = T.opt || {}; if (G.dim === this && G.sky) G.sky.setMode(this.skyMode, this.skyOpt);
    // layer number sign
    const sg = sign(this, [`☁️ آسمان ${fa(L)}`, T.name], 0, 18, -22, 18, { glow: '#000' }); this.root.remove(sg); g.add(sg);
    // floating islands
    const isl = ti === 4 ? 4 : 7, top = stdMat(T.top, { r: 0.9 }), side = stdMat(T.cloud, { r: 1 }), acc = stdMat(T.accent, { e: T.accent, ei: ti >= 2 ? 0.8 : 0.15, m: ti === 1 ? 0.9 : 0.2, r: 0.3 });
    for (let i = 0; i < isl; i++) {
      const a = r() * TAU, d = R0 + 60 + r() * 260, x = Math.cos(a) * d, z = Math.sin(a) * d, R = 16 + r() * 26, h = -20 + r() * 90;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.55, 14, 24), side); c.position.set(x, h - 7, z); c.castShadow = true; c.receiveShadow = true; g.add(c);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1, 24), top); t.position.set(x, h - 0.5, z); t.receiveShadow = true; g.add(t);
      const k = R * 0.72; this.box(x - k, h - 14, z - k, x + k, h, z + k);
      // decoration per tier
      if (ti === 0) { const hs = new THREE.Mesh(new THREE.BoxGeometry(8, 6, 8).translate(0, 3, 0), stdMat(0xffffff)); hs.position.set(x, h, z); g.add(hs); const rf = new THREE.Mesh(new THREE.ConeGeometry(6.5, 4, 4).translate(0, 8, 0), acc); rf.rotation.y = Math.PI / 4; rf.position.set(x, h, z); g.add(rf); this.box(x - 4, h, z - 4, x + 4, h + 6, z + 4); }
      else if (ti === 1) { for (let j = 0; j < 4; j++) { const b = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4).translate(0, 0.5, 0), stdMat(0xffc928, { m: 1, r: 0.2 })); b.position.set(x + rand(-6, 6), h + j, z + rand(-6, 6)); g.add(b); } }
      else if (ti === 2 || ti === 3) { for (let j = 0; j < 5; j++) { const cr = new THREE.Mesh(new THREE.OctahedronGeometry(2 + r() * 3), acc); cr.position.set(x + (r() - 0.5) * R, h + 3 + r() * 4, z + (r() - 0.5) * R); cr.scale.y = 2; g.add(cr); (this.layerAnims ||= []).push(dt => cr.rotation.y += dt); } }
      if (r() < 0.5) { const sgn = sign(this, pick2(r, ['جزیره شناور', 'ابر خوش‌خواب', 'پشمک‌لند', 'جزیره بی‌منطق']) + ' ' + fa(i + 1), x, h + 12, z, 10, {}); this.root.remove(sgn); g.add(sgn); }
    }
    // collectible sky coins
    const coinGeo = new THREE.CylinderGeometry(1.2, 1.2, 0.25, 20).rotateX(Math.PI / 2), coinMat = stdMat(0xffd54f, { m: 1, r: 0.15, e: 0x6d4c00, ei: 0.4 });
    for (let i = 0; i < 14; i++) { const a = r() * TAU, d = 20 + r() * (R0 - 30), c = new THREE.Mesh(coinGeo, coinMat); c.position.set(Math.cos(a) * d, 2 + r() * 6, Math.sin(a) * d); g.add(c); this.coins.push(c); }
    // heaven palace at the top layer
    if (L >= MAXL) {
      const gold = stdMat(0xffd54f, { m: 1, r: 0.18 }), marble = stdMat(0xfffdf5, { r: 0.35 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(36, 38, 1.5, 48), marble); base.position.set(0, 0.75, 45); g.add(base); this.box(-26, 0, 19, 26, 1.5, 71);
      for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, x = Math.cos(a) * 30, z = 45 + Math.sin(a) * 30; if (Math.abs(a - Math.PI * 1.5) < 0.3) continue; const c = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 22, 16), marble); c.position.set(x, 12.5, z); c.castShadow = true; g.add(c); this.box(x - 1.5, 1.5, z - 1.5, x + 1.5, 23.5, z + 1.5); }
      const dome = new THREE.Mesh(new THREE.SphereGeometry(32, 48, 16, 0, TAU, 0, Math.PI / 2), gold); dome.position.set(0, 23.5, 45); dome.scale.y = 0.6; dome.castShadow = true; g.add(dome);
      const throne = new THREE.Mesh(new THREE.BoxGeometry(6, 9, 3).translate(0, 4.5, 0), gold); throne.position.set(0, 1.5, 62); g.add(throne); this.box(-3, 1.5, 60.5, 3, 4, 63.5);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(40, 1, 8, 64), new THREE.MeshBasicMaterial({ color: 0xfff59d })); halo.rotation.x = Math.PI / 2; halo.position.set(0, 45, 45); g.add(halo); (this.layerAnims ||= []).push(dt => { halo.rotation.z += dt * 0.2; });
      const sg2 = sign(this, ['👑 کاخ قابلمه‌های آسمانی', 'بالاترین نقطه همه آسمان‌ها'], 0, 42, 45, 24, { face: true, glow: '#ff8f00' }); this.root.remove(sg2); g.add(sg2);
      this.layerInter = this.addInteract({ pos: new THREE.Vector3(0, 2, 58), r: 6, label: '👑 نشستن روی تخت آسمانی', act: () => { G.player.sit(new THREE.Vector3(0, 4, 61.5), Math.PI); G.magic.fx(new THREE.Vector3(0, 6, 61), 0xffd54f, 4); Audio.sfx('levelup'); Events.emit('throne'); } });
    } else if (this.layerInter) { const i = this.interactables.indexOf(this.layerInter); if (i >= 0) this.interactables.splice(i, 1); this.layerInter = null; }
    G.chars?.sync?.(); G.crowd?.npcs?.forEach(n => n.active = false);
    Events.emit('skyLayer', L);
    if (!silent) { G.ui.banner?.(`☁️ آسمان ${fa(L)}`, T.name); Audio.sfx('whoosh'); }
  }
  gateMenu() {
    const Ls = [1, 2, 3, 5, 7, 9, 10, 50, 99, 100, 500, 999, 1000, 3000, 5000, 8000, 9000];
    const p = G.ui.panel('☁️ دروازه ابری', `<p>الان در <b>آسمان ${fa(this.layer)}</b> هستی. لایه مقصد رو انتخاب کن (یا با پرواز رو به بالا، لایه به لایه برو بالا؛ از لبه ابرها بپری، می‌ری لایه پایین).</p>
      <div class="cards">${Ls.map(l => `<button class="card ${l === this.layer ? 'on' : ''}" data-l="${l}">☁️ ${fa(l)}<br><small>${TIERS[tierOf(l)].name}</small></button>`).join('')}</div>
      <div class="row"><input id="skyL" type="number" min="1" max="9000" value="${this.layer}" style="width:110px"><button data-go="1">رفتن به این لایه</button><button data-earth="1">🌍 بازگشت به زمین</button></div>`);
    p.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.earth) { G.world.switchDim('earth', { pos: new THREE.Vector3(-38, 400, 28) }); return; } const L = b.dataset.l ? +b.dataset.l : +p.querySelector('#skyL').value; G.ui.closeAll(); G.ui.fade(() => { this.setLayer(L); G.player.teleport(new THREE.Vector3(0, 1, -6)); }); };
  }
  update(dt) {
    anim(this, dt); for (const f of this.layerAnims || []) f(dt);
    const P = G.player, pp = P.pos;
    for (const c of this.coins) { if (!c.visible) continue; c.rotation.y += dt * 3; if (c.position.distanceTo(pp) < 2.5 * Math.max(1, P.scale)) { c.visible = false; G.econ.add(G.econ.scaled(0.5 + this.layer / 300)); Audio.sfx('coin'); G.particles.emit(c.position, 12, { color: 0xffd54f, speed: 4 }); Events.emit('skyCoin', this.layer); } }
    if (this.moving) return;
    if (pp.y > CEIL * Math.max(1, Math.sqrt(P.scale)) && this.layer < MAXL) { const L = Math.min(MAXL, this.layer + stepOf(this.layer)); this.moving = true; G.ui.fade(() => { this.moving = false; if (G.dim !== this) return; this.setLayer(L); P.teleport(new THREE.Vector3(pp.x * 0.3, 40, pp.z * 0.3)); P.flying = true; G.ui.setFlyUI(true); }); }
    else if (pp.y < FLOORDROP) {
      if (this.layer <= 1) G.world.switchDim('earth', { pos: new THREE.Vector3(clamp(pp.x, -3000, 3000), 900, clamp(pp.z, -3000, 3000)) });
      else { const L = Math.max(1, this.layer - stepOf(this.layer - 1)); this.setLayer(L); P.teleport(new THREE.Vector3(pp.x * 0.5, 300, pp.z * 0.5)); }
    }
  }
}
const pick2 = (r, a) => a[Math.floor(r() * a.length)];
