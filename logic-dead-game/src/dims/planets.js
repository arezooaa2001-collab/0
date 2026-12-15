// Mars, open space with fantasy planets, and the alien (Zorg) planet
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { Dimension } from './base.js';
import { makeTerrain, block, sign, portal, scatter, anim } from './common.js';
import { stdMat, canvasTex } from '../world/textures.js';
import { mulberry, fbm2, vnoise2, rand, pick, TAU, clamp, smooth } from '../core/util.js';

const segQ = () => clamp(48 + (G.Q.seg || 28) * 4, 96, 256);

// ======================= MARS
export class Mars extends Dimension {
  constructor() {
    super('mars', 'مریخ'); this.gravity = 8.3; this.music = 'space'; this.crowdType = 'martian'; this.crowdMul = 0.45; this.skyMode = 'grad';
    this.skyOpt = { top: 0xb5643a, bot: 0xf3b98a, fog: 0xd69468, sunColor: 0xfff1d6, hemiTop: 0xffd8b0, hemiBot: 0x7a2e18, stars: 0.15, fogNear: 250, fogFar: 1600 };
    const r = mulberry(77); this.craters = [];
    for (let i = 0; i < 18; i++) { const a = r() * TAU, d = 160 + r() * 650; this.craters.push([Math.cos(a) * d, Math.sin(a) * d, 25 + r() * 70, 4 + r() * 10]); }
    this.spawn.set(0, this.heightAt(0, -8) + 0.5, -8);
  }
  heightAt(x, z) {
    let h = fbm2(x / 260, z / 260, 4, 21) * 18 + vnoise2(x / 40, z / 40, 5) * 1.2; const c0 = Math.hypot(x, z); h *= smooth(60, 220, c0);
    for (const [cx, cz, R, D] of this.craters) { const d = Math.hypot(x - cx, z - cz) / R; if (d < 1.35) h += d < 1 ? -D * (1 - d * d) + D * 0.35 * d ** 6 : D * 0.35 * Math.max(0, 1.35 - d) / 0.35 * (d < 1.1 ? 1 : 0.6); }
    return h;
  }
  regionAt(p) { const d = Math.hypot(p.x, p.z); if (d < 140) return { id: 'marsBase', name: 'پایگاه مریخی‌ها' }; for (const [cx, cz, R] of this.craters) if (Math.hypot(p.x - cx, p.z - cz) < R) return { id: 'crater', name: 'دهانه آتشفشانی مریخ' }; return { id: 'redDesert', name: 'بیابان سرخ مریخ' }; }
  build() {
    super.build(); const hf = (x, z) => this.heightAt(x, z);
    makeTerrain(this, 1900, segQ(), hf, (x, z, h, c) => { const n = vnoise2(x / 30, z / 30, 9) * 0.06; c.setRGB(0.72 + n + h * 0.004, 0.33 + n * 0.6, 0.18 + n * 0.3); }, { rough: 0.95 });
    scatter(this, new THREE.DodecahedronGeometry(1, 0), stdMat(0x8a3b1e, { r: 0.9, flat: true }), 260, 5, 1600, hf, { avoid: 70, smin: 0.4, smax: 3, tilt: 0.6, collide: 0.8, colH: 1.4, y: 0.2 });
    // domes
    const glass = stdMat(0xbff7ff, { t: true, o: 0.35, r: 0.05, m: 0.5 }), ringM = stdMat(0xeeeeee, { m: 0.6, r: 0.3 }), lit = stdMat(0xfff2c0, { e: 0xffcc66, ei: 1.5 });
    const domes = [[0, 70, 26, 'گنبد اصلی مریخ'], [-70, 30, 16, 'گنبد رستوران مریخی'], [70, 30, 16, 'گنبد خواب و هتل'], [-55, -60, 13, 'گلخانه سیب‌زمینی'], [60, -55, 12, 'آزمایشگاه رقص']];
    for (const [x, z, R, name] of domes) {
      const y = this.heightAt(x, z) - 0.5; const d = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 16, 0, TAU, 0, Math.PI / 2), glass); d.position.set(x, y, z); this.root.add(d);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.6, 8, 48), ringM); ring.rotation.x = Math.PI / 2; ring.position.set(x, y + 0.4, z); this.root.add(ring);
      for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; block(this, x + Math.cos(a) * R * 0.45 - 2.5, y, z + Math.sin(a) * R * 0.45 - 2.5, x + Math.cos(a) * R * 0.45 + 2.5, y + 4 + (k % 3) * 2.5, z + Math.sin(a) * R * 0.45 + 2.5, k % 2 ? lit : stdMat(0xe0e0e0, { r: 0.4 })); }
      const s = R * 0.72; this.addBox(x - s, y, z - s, x + s, y + R * 0.7, z + s, { noCam: true }); sign(this, name, x, y + R + 3, z, 12, { face: true, glow: '#ff6d00' });
      this.addInteract({ pos: new THREE.Vector3(x, y + 1, z - s - 1), r: 6, label: '🚪 ورود به ' + name, act: () => name.includes('رستوران') ? G.econ.foodMenu('gold') : name.includes('هتل') ? G.econ.panel('hotel') : name.includes('رقص') ? G.magic.cast('danceAll', true, { force: true }) : name.includes('سیب') ? (G.econ.add(G.econ.scaled(3)), G.ui.toast('🥔 سیب‌زمینی مریخی برداشت کردی و فروختی!'), Audio.sfx('cash')) : G.ui.dialog({ name: 'گنبد اصلی', text: 'اینجا مریخی‌ها جلسه می‌ذارن که چرا زمینی‌ها این‌قدر کباب دوست دارن. نتیجه: ما هم دوست داریم!' }) });
    }
    // rocket to space
    const rx = 48, rz = -20, ry = this.heightAt(rx, rz); const rk = new THREE.Group(); rk.position.set(rx, ry, rz); this.root.add(rk);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.4, 26, 24), stdMat(0xf5f5f5, { m: 0.4, r: 0.3 })); body.position.y = 15; rk.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(3, 8, 24), stdMat(0xe53935, { m: 0.3 })); nose.position.y = 32; rk.add(nose);
    for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 4), stdMat(0xe53935)); f.position.set(Math.cos(k * Math.PI / 2) * 3.6, 4.5, Math.sin(k * Math.PI / 2) * 3.6); f.rotation.y = -k * Math.PI / 2; rk.add(f); }
    const win = new THREE.Mesh(new THREE.CircleGeometry(1.1, 20), stdMat(0x80d8ff, { e: 0x40c4ff, ei: 1 })); win.position.set(0, 22, 3.05); rk.add(win);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(2.6, 7, 16), new THREE.MeshBasicMaterial({ color: 0xffab40, transparent: true, opacity: 0.85 })); flame.rotation.x = Math.PI; flame.position.y = -1.5; flame.visible = false; rk.add(flame);
    this.addBox(rx - 3, ry, rz - 3, rx + 3, ry + 36, rz + 3); sign(this, 'موشک قابلمه‌ای 🚀 (سفر به فضا)', rx, ry + 44, rz, 14, { face: true });
    let launch = 0; this.addInteract({ pos: new THREE.Vector3(rx, ry + 1, rz + 4.5), r: 6, label: '🚀 سوار شدن به موشک و پرتاب به فضا', act: () => { if (launch) return; launch = 0.01; Audio.sfx('whoosh'); G.ui.toast('۳... ۲... ۱... پرتاب! 🚀'); G.player.teleport(new THREE.Vector3(rx, ry + 20, rz + 6)); G.player.vel.set(0, 30, 0); } });
    (this.anims ||= []).push(dt => { if (!launch) return; launch += dt; flame.visible = true; flame.scale.setScalar(1 + Math.sin(G.time * 40) * 0.2); rk.position.y = ry + launch * launch * 6; G.particles.emit(rk.position.clone().setY(rk.position.y - 2), 3, { colors: [0xffab40, 0xff7043, 0xffffff], speed: 6, life: 1.4, size: 1.5 }); if (launch > 2.6) { launch = 0; rk.position.y = ry; flame.visible = false; G.world.switchDim('space'); } });
    // martian block city
    const r = mulberry(31), cols = [0xbf5a2a, 0x8d3a1a, 0xd98c52, 0xf0d3b0, 0x6d2f1a];
    for (let i = 0; i < 34; i++) { const a = r() * TAU, d = 95 + r() * 60, x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.hypot(x - rx, z - rz) < 14) continue; const w = 5 + r() * 7, h = 5 + r() * 22, y = this.heightAt(x, z) - 0.5; block(this, x - w / 2, y, z - w / 2, x + w / 2, y + h, z + w / 2, stdMat(pick(cols), { r: 0.8 })); if (r() < 0.6) { const L = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), lit); L.position.set(x, y + h + 1, z); this.root.add(L); } }
    // dust devils
    this.devils = []; for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(6, 30, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xd8a070, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false })); m.rotation.x = Math.PI; this.root.add(m); this.devils.push({ m, a: rand(0, TAU), d: rand(200, 500), s: rand(0.02, 0.05) }); }
    sign(this, ['🔴 به مریخ خوش اومدی!', 'جاذبه کمتره: بلندتر بپر!'], 0, this.heightAt(0, -30) + 10, -30, 14, { face: true, glow: '#ff3d00' });
    portal(this, -24, -18, { color: 0xff6d00 });
    G.pois.marsBase = { id: 'marsBase', name: 'پایگاه مریخی‌ها', x: 0, y: this.heightAt(0, 0), z: 0, dim: 'mars' };
    G.pois.marsRocket = { id: 'marsRocket', name: 'موشک مریخ', x: rx, y: ry, z: rz + 5, dim: 'mars' };
  }
  update(dt) {
    anim(this, dt);
    for (const d of this.devils) { d.a += d.s * dt * 6; const x = Math.cos(d.a) * d.d, z = Math.sin(d.a) * d.d; d.m.position.set(x, this.heightAt(x, z) + 15, z); d.m.rotation.y += dt * 4; }
  }
}

// ======================= SPACE
function bandTex(cols, n = 8, stripes = 'h') { return canvasTex(256, 128, x => { for (let i = 0; i < n; i++) { x.fillStyle = cols[i % cols.length]; if (stripes === 'h') x.fillRect(0, i * 128 / n, 256, 128 / n + 1); else x.fillRect(i * 256 / n, 0, 256 / n + 1, 128); } for (let k = 0; k < 400; k++) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.12})`; x.fillRect(Math.random() * 256, Math.random() * 128, 2, 2); } }); }
const PLANETS = [
  { id: 'earthP', name: 'سیاره زمین (خانه)', pos: [0, -900, 2600], r: 700, tex: () => canvasTex(512, 256, x => { x.fillStyle = '#1565c0'; x.fillRect(0, 0, 512, 256); const r = mulberry(3); x.fillStyle = '#43a047'; for (let i = 0; i < 40; i++) { x.beginPath(); x.ellipse(r() * 512, 30 + r() * 196, 10 + r() * 40, 6 + r() * 25, r() * 3, 0, TAU); x.fill(); } x.fillStyle = 'rgba(255,255,255,.7)'; for (let i = 0; i < 30; i++) { x.beginPath(); x.ellipse(r() * 512, r() * 256, 20 + r() * 40, 3 + r() * 6, 0, 0, TAU); x.fill(); } }), to: 'earth', atmo: 0x64b5f6 },
  { id: 'marsP', name: 'مریخ', pos: [-900, 100, -700], r: 160, tex: () => bandTex(['#c1502e', '#a84426', '#d4683c', '#b24a2a'], 12), to: 'mars', atmo: 0xff8a65 },
  { id: 'zorgP', name: 'سیاره زورگ (فضایی‌ها)', pos: [900, 300, -900], r: 200, tex: () => bandTex(['#7b1fa2', '#9c27b0', '#4a148c', '#ce93d8'], 10), to: 'alien', atmo: 0xe040fb, ring: 0xce93d8 },
  { id: 'candyP', name: 'سیاره آب‌نباتی', pos: [-500, 500, 600], r: 110, tex: () => bandTex(['#ff80ab', '#ffffff', '#f06292', '#fff59d', '#80deea'], 16, 'v'), atmo: 0xff80ab, fun: 'candy' },
  { id: 'melonP', name: 'سیاره هندوانه‌ای', pos: [600, -200, 700], r: 120, tex: () => bandTex(['#1b5e20', '#66bb6a'], 14, 'v'), atmo: 0x76ff03, fun: 'melon' },
  { id: 'potP', name: 'سیاره قابلمه غول‌پیکر', pos: [0, 700, -1300], r: 180, pot: true, atmo: 0xffd54f, fun: 'pot' },
  { id: 'ringP', name: 'سیاره حلقه‌دار موسیقی', pos: [-1300, -300, 200], r: 220, tex: () => bandTex(['#ffe082', '#ffca28', '#ffb300', '#fff8e1'], 14), ring: 0xfff59d, atmo: 0xffe082, fun: 'music' },
  { id: 'pixelP', name: 'سیاره مکعبی (دنیای پیکسلی)', pos: [1300, -100, 300], r: 140, cube: true, to: 'voxel', atmo: 0x76ff03 },
];
export class Space extends Dimension {
  constructor() {
    super('space', 'فضا و سیاره‌های خیالی'); this.gravity = 0; this.forceFly = true; this.music = 'space'; this.crowdCap = 0; this.allowCars = true; this.skyMode = 'space';
    this.skyOpt = { top: 0x00000a, bot: 0x07071c, fog: 0x000006, sunColor: 0xfff5e0, hemiTop: 0x99aaff, hemiBot: 0x221133, stars: 1, sunI: 2.6, hemiI: 0.55, fogNear: 3000, fogFar: 12000, fixedHour: 12 };
    this.spawn.set(0, 2.2, 0);
  }
  heightAt() { return -1e5; }
  regionAt(p) { const n = this.nearP; return n && n.d < n.r * 2.2 ? { id: n.id, name: 'نزدیک ' + n.name } : { id: 'space', name: 'فضای بی‌کران' }; }
  build() {
    super.build();
    // station
    const st = new THREE.Group(); this.root.add(st); const metal = stdMat(0xcfd8dc, { m: 0.7, r: 0.3 });
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 2, 48), metal); deck.position.y = -1; st.add(deck); this.addBox(-19, -2, -19, 19, 0, 19);
    const glow = new THREE.Mesh(new THREE.TorusGeometry(26, 0.5, 8, 64), stdMat(0x18ffff, { e: 0x18ffff, ei: 2 })); glow.rotation.x = Math.PI / 2; st.add(glow);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(3, 4, 30, 16), metal); tower.position.set(0, 15, -14); st.add(tower); this.addBox(-3.5, 0, -17.5, 3.5, 30, -10.5);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(30, 0.3, 8), stdMat(0x1a237e, { m: 0.8, r: 0.2, e: 0x0d47a1, ei: 0.4 })); p.position.set(s * 22, 24, -14); st.add(p); }
    sign(this, ['🛰️ ایستگاه فضایی قابلمه', 'به سمت هر سیاره پرواز کن و فرود بیا'], 0, 12, 8, 16, { face: true, glow: '#2979ff' });
    portal(this, 12, 6, { y: 0, color: 0x18ffff });
    // planets
    this.planets = [];
    for (const P of PLANETS) {
      const g = new THREE.Group(); g.position.set(...P.pos); this.root.add(g); let m;
      if (P.pot) { const pm = stdMat(0xb0bec5, { m: 0.9, r: 0.25 }); m = new THREE.Mesh(new THREE.CylinderGeometry(P.r, P.r * 0.85, P.r * 1.3, 48), pm); g.add(m); const lid = new THREE.Mesh(new THREE.SphereGeometry(P.r * 1.02, 48, 12, 0, TAU, 0, Math.PI / 5), pm); lid.position.y = P.r * 0.65 - P.r * 0.82; lid.scale.y = 1.5; g.add(lid); const knob = new THREE.Mesh(new THREE.SphereGeometry(P.r * 0.12, 16, 12), stdMat(0x212121)); knob.position.y = P.r * 0.95; g.add(knob); for (const s of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(P.r * 0.22, P.r * 0.05, 8, 24), stdMat(0x212121)); h.position.set(s * P.r * 1.05, P.r * 0.35, 0); h.rotation.y = Math.PI / 2; g.add(h); } for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(P.r * 0.1, 16, 12), stdMat(0xffffff)); e.position.set(s * P.r * 0.3, P.r * 0.2, P.r * 0.92); g.add(e); const pu = new THREE.Mesh(new THREE.SphereGeometry(P.r * 0.05, 12, 8), stdMat(0x000000)); pu.position.set(s * P.r * 0.3, P.r * 0.2, P.r * 1.0); g.add(pu); } }
      else if (P.cube) { const cols = [0x5dbb3a, 0x8b5a2b, 0x8a8a8a, 0x2f6fd6]; const bs = P.r / 4, geo = new THREE.BoxGeometry(bs, bs, bs), im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), 600); const mm = new THREE.Matrix4(), c = new THREE.Color(); let k = 0; for (let x = -4; x < 4; x++) for (let y = -4; y < 4; y++) for (let z = -4; z < 4; z++) { if (Math.max(Math.abs(x + 0.5), Math.abs(y + 0.5), Math.abs(z + 0.5)) < 3) continue; if (k >= 600) break; mm.makeTranslation((x + 0.5) * bs, (y + 0.5) * bs, (z + 0.5) * bs); im.setMatrixAt(k, mm); im.setColorAt(k, c.setHex(y > 2 ? cols[0] : pick(cols))); k++; } im.count = k; g.add(im); m = im; }
      else { m = new THREE.Mesh(new THREE.SphereGeometry(P.r, 48, 32), new THREE.MeshStandardMaterial({ map: P.tex(), roughness: 0.8 })); g.add(m); }
      const at = new THREE.Mesh(new THREE.SphereGeometry(P.r * 1.08, 32, 16), new THREE.MeshBasicMaterial({ color: P.atmo, transparent: true, opacity: 0.12, side: THREE.BackSide, depthWrite: false })); g.add(at);
      if (P.ring) { const ring = new THREE.Mesh(new THREE.RingGeometry(P.r * 1.4, P.r * 2.1, 64), new THREE.MeshBasicMaterial({ color: P.ring, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = Math.PI / 2.3; g.add(ring); }
      sign(this, '🪐 ' + P.name, P.pos[0], P.pos[1] + P.r * 1.35, P.pos[2], Math.max(30, P.r * 0.6), { face: true, glow: '#000' });
      const pl = { ...P, g, m, c: new THREE.Vector3(...P.pos), spin: rand(0.02, 0.08) }; this.planets.push(pl);
      const it = this.addInteract({ pos: new THREE.Vector3(), r: 40, label: P.to ? `🛬 فرود روی ${P.name}` : `✨ کاوش ${P.name}`, cond: () => this.nearP === pl && pl.d - pl.r < 40 * Math.max(1, G.player.scale), act: () => this.land(pl) }); pl.it = it;
    }
    // asteroids (instanced)
    const n = clamp(Math.round(G.Q.swarm || 400), 150, 1200), ast = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), stdMat(0x8d8d8d, { r: 0.95, flat: true }), n), mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(); const r = mulberry(12);
    this.astData = []; for (let i = 0; i < n; i++) { const a = r() * TAU, d = 400 + r() * 260, y = (r() - 0.5) * 60; const sc = 1 + r() ** 3 * 14; this.astData.push([a, d, y, sc, r() * 3]); p.set(Math.cos(a) * d, y, Math.sin(a) * d); e.set(r() * 3, r() * 3, 0); q.setFromEuler(e); s.setScalar(sc); mm.compose(p, q, s); ast.setMatrixAt(i, mm); }
    ast.computeBoundingSphere(); this.root.add(ast); this.ast = ast;
    // sun
    const sun = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.MeshBasicMaterial({ color: 0xffe082 })); sun.position.set(4000, 2500, -3000); this.root.add(sun);
    G.pois.station = { id: 'station', name: 'ایستگاه فضایی', x: 0, y: 1, z: 0, dim: 'space' };
  }
  land(pl) {
    if (pl.to) { Events.emit('landPlanet', pl.id); G.world.switchDim(pl.to); return; }
    Events.emit('landPlanet', pl.id); const at = G.player.pos.clone();
    if (pl.fun === 'candy') { G.particles.cubesBurst(at, 60, { colors: [0xff80ab, 0xffffff, 0xfff59d, 0x80deea], speed: 8 }); G.econ.add(G.econ.scaled(5)); G.ui.dialog({ name: 'سیاره آب‌نباتی', text: 'کل این سیاره از آب‌نبات چوبیه! یک کوه آب‌نبات برداشتی و به فروش رفت. 🍭' }); Audio.sfx('coin'); }
    else if (pl.fun === 'melon') { G.magic.cast('watermelon', true, { force: true, at }); G.ui.dialog({ name: 'سیاره هندوانه‌ای', text: 'هسته‌هاش ستاره‌ان. یه قاچ هندوانه فضایی خوردی؛ مزه‌ی کهکشان می‌ده! 🍉' }); }
    else if (pl.fun === 'pot') { G.ui.dialog({ name: 'سیاره قابلمه (پدربزرگ همه قابلمه‌ها)', text: 'پسرم... تو قابلمه‌ی منتخبی. منطق مُرده، ولی آشپزی زنده‌ست! این قدرت مال تو.', options: [{ t: 'گرفتن قدرت کهکشانی ✨', fn: () => { G.S.world.magicPower = Math.max(G.S.world.magicPower || 1, 3); G.econ.add(G.econ.scaled(100)); G.magic.fx(at, 0xffd54f, 6); G.ui.toast('قدرت جادو × ۳ شد!'); Events.emit('potPlanet'); } }] }); }
    else if (pl.fun === 'music') { Audio.setMusic('electro'); G.magic.cast('lightShow', true, { force: true, at }); G.ui.toast('🎵 سیاره حلقه‌دار داره ریتم می‌زنه!'); }
  }
  update(dt) {
    anim(this, dt); const P = G.player, pp = P.pos; let best = null, bd = 1e9;
    for (const pl of this.planets) {
      pl.g.rotation.y += pl.spin * dt; const d = pl.c.distanceTo(pp); pl.d = d; if (d - pl.r < bd) { bd = d - pl.r; best = pl; }
      const R = (pl.cube ? pl.r * 1.0 : pl.pot ? pl.r * 1.0 : pl.r) + P.body.h * 0.5;
      if (d < R) { const n = pp.clone().sub(pl.c).normalize(); pp.copy(pl.c).addScaledVector(n, R); const vn = P.vel.dot(n); if (vn < 0) P.vel.addScaledVector(n, -vn); }
      if (pl.it) pl.it.pos.copy(pl.c).addScaledVector(pp.clone().sub(pl.c).normalize(), Math.min(d, pl.r));
    }
    this.nearP = best;
    if (pp.length() > 6000) { pp.multiplyScalar(5900 / pp.length()); P.vel.multiplyScalar(-0.3); G.ui.toast('اینجا آخر نقشه‌ست! (فعلاً 😉)'); }
    if (this.ast) this.ast.rotation.y += dt * 0.01;
  }
}

// ======================= ALIEN PLANET (Zorg)
export class AlienPlanet extends Dimension {
  constructor() {
    super('alien', 'شهر فضایی‌ها (سیاره زورگ)'); this.gravity = 12; this.music = 'space'; this.crowdType = 'alien'; this.crowdMul = 0.6; this.skyMode = 'grad';
    this.skyOpt = { top: 0x2a0845, bot: 0x9c27b0, fog: 0x5a1a7a, sunColor: 0xb2ff59, hemiTop: 0xe1bee7, hemiBot: 0x1b5e20, stars: 0.7, fogNear: 200, fogFar: 1300, rainbow: 0.25 };
    this.spawn.set(0, this.heightAt(0, -10) + 0.5, -10); this.waterLevel = -2.5;
  }
  heightAt(x, z) { const d = Math.hypot(x, z); return (fbm2(x / 180, z / 180, 4, 51) * 22 + Math.sin(x / 25) * Math.cos(z / 31) * 2) * smooth(70, 200, d); }
  regionAt(p) { const d = Math.hypot(p.x, p.z); return d < 130 ? { id: 'alienCity', name: 'شهر فضایی‌ها' } : { id: 'alienWild', name: 'جنگل قارچی بنفش' }; }
  build() {
    super.build(); const hf = (x, z) => this.heightAt(x, z);
    makeTerrain(this, 1800, segQ(), hf, (x, z, h, c) => { const n = vnoise2(x / 25, z / 25, 3) * 0.08; if (h < -2) c.setRGB(0.3, 0.1, 0.4); else c.setRGB(0.42 + n, 0.18 + n + Math.max(0, h) * 0.006, 0.62 + n); });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.6, roughness: 0.05, metalness: 0.3, emissive: 0x006064, emissiveIntensity: 0.5 })); sea.position.y = -2.5; this.root.add(sea); this.sea = sea;
    // mushroom forest (instanced stems + caps)
    const stems = scatter(this, new THREE.CylinderGeometry(0.4, 0.6, 1, 8).translate(0, 0.5, 0), stdMat(0xf3e5f5), 220, 9, 1500, hf, { avoid: 150, smin: 4, smax: 14, yMul: 1, collide: 0.5, colH: 1 });
    const r = mulberry(9); const caps = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.4, emissive: 0x220033 }), stems.count); const m4 = new THREE.Matrix4(), c = new THREE.Color(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    for (let i = 0; i < stems.count; i++) { stems.getMatrixAt(i, m4); m4.decompose(pos, q, sc); pos.y += sc.y; sc.set(sc.x * 2.2, sc.y * 0.9, sc.z * 2.2); m4.compose(pos, q, sc); caps.setMatrixAt(i, m4); caps.setColorAt(i, c.setHSL(0.75 + r() * 0.3, 0.9, 0.55)); }
    caps.computeBoundingSphere(); this.root.add(caps);
    // city: domes + tower + UFO pads
    const metal = stdMat(0xb2ebf2, { m: 0.85, r: 0.2 }), neon = stdMat(0x76ff03, { e: 0x76ff03, ei: 1.8 });
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(4, 9, 90, 24), metal); tw.position.set(0, 45, 60); tw.castShadow = true; this.root.add(tw); this.addBox(-7, 0, 53, 7, 90, 67);
    const top = new THREE.Mesh(new THREE.SphereGeometry(16, 32, 16), stdMat(0xe040fb, { e: 0x7b1fa2, ei: 0.8, m: 0.5 })); top.scale.y = 0.4; top.position.set(0, 92, 60); this.root.add(top);
    for (let k = 0; k < 4; k++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(9 - k, 0.4, 8, 40), neon); ring.rotation.x = Math.PI / 2; ring.position.set(0, 15 + k * 18, 60); this.root.add(ring); (this.anims ||= []).push(dt => { ring.position.y = 15 + ((G.time * 6 + k * 18) % 72); }); }
    for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + 0.2, d = 70 + (i % 3) * 22, x = Math.cos(a) * d, z = Math.sin(a) * d, R = 7 + (i % 4) * 3, y = this.heightAt(x, z) - 0.3; const dm = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 12, 0, TAU, 0, Math.PI / 2), stdMat(new THREE.Color().setHSL(0.7 + (i % 5) * 0.06, 0.7, 0.6).getHex(), { m: 0.3, r: 0.3 })); dm.position.set(x, y, z); dm.castShadow = true; this.root.add(dm); const s = R * 0.7; this.addBox(x - s, y, z - s, x + s, y + R * 0.75, z + s, { noCam: true }); const w = new THREE.Mesh(new THREE.CircleGeometry(1.2, 16), neon); w.position.set(x, y + R * 0.4, z - R * 0.92); w.rotation.y = Math.PI; this.root.add(w); }
    this.ufos = []; for (let i = 0; i < 6; i++) { const u = new THREE.Group(); const disc = new THREE.Mesh(new THREE.SphereGeometry(5, 24, 10), metal); disc.scale.y = 0.25; u.add(disc); const dome = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 10, 0, TAU, 0, Math.PI / 2), stdMat(0x80deea, { t: true, o: 0.6 })); dome.position.y = 0.6; u.add(dome); const lights = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.25, 6, 24), neon); lights.rotation.x = Math.PI / 2; u.add(lights); this.root.add(u); this.ufos.push({ u, a: rand(0, TAU), r: rand(40, 160), h: rand(25, 70), s: rand(0.1, 0.3) }); }
    // floating throne platform for the king
    const th = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 1.2, 32), stdMat(0xffd600, { m: 0.9, r: 0.2, e: 0x6d4c00, ei: 0.3 })); th.position.set(0, this.heightAt(0, 30) + 0.4, 30); this.root.add(th);
    sign(this, ['👽 به سیاره زورگ خوش اومدی!', 'جاذبه کمتر • همه‌چیز بنفش • کباب ممنوع نیست'], 0, this.heightAt(0, -30) + 9, -30, 16, { face: true, glow: '#d500f9' });
    this.addInteract({ pos: new THREE.Vector3(0, 1, 52), r: 7, label: '🛸 آسانسور برج فضایی (بالای برج)', act: () => { G.player.teleport(new THREE.Vector3(0, 97, 52)); Audio.sfx('elevator'); } });
    this.addInteract({ pos: new THREE.Vector3(0, 97, 52), r: 6, label: '⬇️ پایین رفتن از برج', act: () => { G.player.teleport(new THREE.Vector3(0, this.heightAt(0, 48) + 0.5, 46)); Audio.sfx('elevator'); } });
    this.addBox(-14, 88, 46, 14, 92, 74);
    this.addInteract({ pos: new THREE.Vector3(-26, this.heightAt(-26, -4), -4), r: 6, label: '🍽️ رستوران فضایی (غذای بنفش)', act: () => G.econ.foodMenu('gold') });
    portal(this, 24, -18, { color: 0xd500f9 });
    G.pois.alienCity = { id: 'alienCity', name: 'شهر فضایی‌ها', x: 0, y: 1, z: 0, dim: 'alien' };
  }
  update(dt) {
    anim(this, dt);
    for (const o of this.ufos) { o.a += o.s * dt; o.u.position.set(Math.cos(o.a) * o.r, o.h + Math.sin(G.time + o.r) * 3, Math.sin(o.a) * o.r); o.u.rotation.y += dt * 2; }
    if (this.sea) this.sea.material.emissiveIntensity = 0.4 + Math.sin(G.time) * 0.15;
  }
}
