import { THREE, G, PI, rand, pick, clamp, damp, faNum } from './core.js';
import { paint } from './materials.js';
import { M } from './materials.js';
import { GEO, colCyl } from './build.js';
import { emit, FX } from './particles.js';
import { Audio } from './audio.js';

const _v = new THREE.Vector3();
const say = (t, kind = '', tag = null, d = 4200) => G.ui && G.ui.toast(t, kind, tag, d);

// ---------------------------------------------------------------------------------------------
// Fire! Now and then a pile of scrap catches fire somewhere near the player. The alarm sounds,
// coworkers shout, and whoever grabs the extinguisher and sprays the flames down gets a reward.
// ---------------------------------------------------------------------------------------------
export class Fires {
  constructor() { this.fire = null; this.nextT = rand(170, 260); }
  reset() { this.clear(); this.nextT = rand(150, 240); }
  clear() {
    const f = this.fire; if (!f) return;
    const i = G.colliders.indexOf(f.col); if (i >= 0) G.colliders.splice(i, 1);
    if (f.g.parent) f.g.parent.remove(f.g);
    f.g.traverse((o) => { if (!o.isMesh) return; if (!o.geometry.userData.shared) o.geometry.dispose(); if (o.material.userData.own) o.material.dispose(); });
    this.fire = null;
  }
  // a spot in the open, not too close and not too far from the player
  pickSpot(p) {
    const K = G.zone, list = (K.freeSpots || []).filter(([x, z]) => { const d = Math.hypot(x - p.pos.x, z - p.pos.z); return d > 14 && d < 55; });
    return list.length ? pick(list) : null;
  }
  start(p, at) {
    const K = G.zone; if (!K || this.fire) return false;
    const s = at || this.pickSpot(p); if (!s) return false;
    const [x, z] = s;
    // the burning pile: broken pallets, a drum, cardboard
    const g = new THREE.Group(); g.position.set(x, 0, z); K.add(g);
    const char = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.95 }); char.userData.own = true;
    const ember = new THREE.MeshStandardMaterial({ color: 0x331100, emissive: 0xff5a00, emissiveIntensity: 1.6, roughness: 0.9 }); ember.userData.own = true;
    const add = (geo, mat, px, py, pz, sx, sy, sz, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.scale.set(sx, sy, sz); m.rotation.set(0, ry, rz); m.castShadow = true; g.add(m); return m; };
    add(GEO.box, M.wood, 0, 0.07, 0, 1.2, 0.14, 1.0, 0.3);
    add(GEO.box, M.wood, 0.2, 0.25, -0.1, 1.1, 0.12, 0.9, -0.5, 0.25);
    add(GEO.box, M.cardboard, -0.35, 0.35, 0.25, 0.5, 0.45, 0.5, 0.7);
    add(GEO.cyl(14), paint(0xb3261e, 0.5, 0.4), 0.55, 0.45, 0.35, 0.3, 0.9, 0.3);
    add(GEO.box, ember, 0, 0.16, 0, 1.0, 0.06, 0.8, 0.3);
    const pile = add(GEO.box, char, -0.1, 0.5, -0.2, 0.6, 0.35, 0.5, 1.1, 0.2);
    // a soft glow on the ground under the flames
    const glow = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24), new THREE.MeshBasicMaterial({ color: 0xff6a00, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.material.userData.own = true; glow.rotation.x = -PI / 2; glow.position.y = 0.04; g.add(glow);
    const col = colCyl(x, z, 0.95, 0, 1.3);
    this.fire = { g, x, z, col, k: 1, t: 0, ember, glow, pile, out: false, outT: 0, sirenT: 0, shout: new Set(), pos: new THREE.Vector3(x, 0.6, z), look: new THREE.Vector3(x, 0.6, z) };
    const f = this.fire;
    f.label = 'خاموش کردن آتش';
    f.onDone = () => this.extinguished();
    Audio.play('alarm');
    say('آتش‌سوزی! کپسول آتش‌نشانی را بردار و آتش را خاموش کن!', 'bad', 'سرکارگر', 6500);
    return true;
  }
  extinguished() {
    const f = this.fire; if (!f || f.out) return;
    f.out = true; f.k = 0; f.outT = 0;
    f.ember.emissiveIntensity = 0; f.glow.visible = false;
    const p = G.player, money = 240;
    G.ui.addMoney(money, p.pos); Audio.play('complete'); emit.confetti(p.pos.x, p.pos.y + 2, p.pos.z);
    G.ui.big('آتش خاموش شد!', 'قهرمان صنعت‌شهر: +' + faNum(money) + ' سکه');
    G.save.stats.fires = (G.save.stats.fires || 0) + 1;
    for (const w of G.npcs) if (!w.vehicle && Math.hypot(w.pos.x - f.x, w.pos.z - f.z) < 25) w.say && w.say(pick(['آفرین! نجاتمون دادی!', 'دمت گرم!', 'عالی بود!']));
  }
  findAction(p) {
    const f = this.fire; if (!f || f.out || p.drive) return null;
    if (Math.hypot(p.pos.x - f.x, p.pos.z - f.z) < 3.4 && p.pos.y < 1.2) {
      if (p.carry.n > 0) return { label: 'اول بار دستت را زمین بگذار', go: () => Audio.play('deny') };
      return { label: 'خاموش کردن آتش', go: () => { p.startWork(f, 7 * f.k + 0.6, 'spray'); Audio.play('hiss'); } };
    }
    return null;
  }
  target(p) { const f = this.fire; if (!f || f.out) return null; return { x: f.x, y: 1.5, z: f.z, d: Math.hypot(f.x - p.pos.x, f.z - p.pos.z), fire: true }; }
  update(dt, p) {
    const K = G.zone; if (!K || !K.group.visible) return;
    const f = this.fire;
    if (!f) {
      if (G.state !== 'play' || p.seated || p.seq || (G.trip && G.trip.state !== 'none')) return;
      this.nextT -= dt;
      if (this.nextT <= 0) { this.nextT = rand(300, 480); if (!this.start(p)) this.nextT = 30; }
      return;
    }
    f.t += dt;
    if (f.out) {
      f.outT += dt;
      if (f.outT < 8 && Math.random() < dt * 10) emit.smoke(f.x, 0.6, f.z, 0.6);
      if (f.outT > 30) this.clear();
      return;
    }
    // the player spraying it down
    const W = p.work && p.work.target === f ? p.work : null;
    if (W) {
      f.k = clamp(Math.min(f.k, 1 - W.t / W.dur + 0.05), 0, 1);
      if (Math.random() < 0.7) FX.smoke.spawn(f.x + rand(-0.6, 0.6), 0.5, f.z + rand(-0.6, 0.6), rand(-0.5, 0.5), rand(1, 2), rand(-0.5, 0.5), rand(0.8, 1.4), 0.5, 2.2, 0.95, 0.96, 0.98, 0.6, 0.6, -0.2);
    } else f.k = Math.min(1, f.k + dt * 0.015);
    // flames, smoke, embers
    const k = f.k, q = G.quality === 'low' ? 0.5 : 1;
    const n = dt * 55 * k * q;
    for (let i = 0; i < n || (i === 0 && Math.random() < n); i++) emit.fire(f.x + rand(-0.6, 0.6), 0.25, f.z + rand(-0.5, 0.5), 0.6 + k * 1.1);
    if (Math.random() < dt * 9 * k) emit.smoke(f.x + rand(-0.4, 0.4), 1.8 + k, f.z + rand(-0.4, 0.4), 0.9 + k);
    if (Math.random() < dt * 3 * k) emit.sparks(f.x, 0.8, f.z, 2);
    f.ember.emissiveIntensity = (0.6 + Math.sin(G.t * 13) * 0.25 + Math.random() * 0.3) * (0.3 + k);
    f.glow.material.opacity = (0.22 + Math.random() * 0.1) * k; f.glow.scale.setScalar(0.6 + k * 0.4);
    // alarm and shouting coworkers
    f.sirenT -= dt;
    if (f.sirenT <= 0) { f.sirenT = 1.25; Audio.near('siren', f.x, f.z, 80); }
    for (const w of G.npcs) {
      if (w.vehicle || f.shout.has(w)) continue;
      if (Math.hypot(w.pos.x - f.x, w.pos.z - f.z) < 16) { f.shout.add(w); w.say && w.say(pick(['آتش! آتش!', 'کپسول بیارید!', 'آتش‌سوزی! کمک!'])); }
    }
    // too slow: the fire brigade comes
    if (f.t > 150) {
      say('آتش‌نشانی رسید و آتش را خاموش کرد. دفعهٔ بعد سریع‌تر باش!', '', 'سرکارگر', 5000);
      f.out = true; f.k = 0; f.outT = 0; f.ember.emissiveIntensity = 0; f.glow.visible = false;
      if (p.work && p.work.target === f) p.cancelWork();
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Weather: clear skies, rain or a thunderstorm. Rain falls in a box around the camera; the sky,
// light and fog darken; wet ground shines; lightning flashes and thunder rolls in a storm.
// ---------------------------------------------------------------------------------------------
export class Weather {
  constructor(scene, env) {
    this.env = env; this.rain = 0; this.want = 0; this.storm = false; this.nextT = rand(120, 220); this.boltT = rand(5, 10); this.thunderT = -1;
    const N = this.N = 1400;
    const pos = new Float32Array(N * 6);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.mat = new THREE.LineBasicMaterial({ color: 0xb4c2d2, transparent: true, opacity: 0, depthWrite: false });
    this.lines = new THREE.LineSegments(geo, this.mat); this.lines.frustumCulled = false; this.lines.visible = false; this.lines.renderOrder = 6;
    scene.add(this.lines);
    this.drops = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.drops[i * 3] = rand(-22, 22); this.drops[i * 3 + 1] = rand(0, 24); this.drops[i * 3 + 2] = rand(-22, 22); }
    this.wetMats = null;
  }
  // set the weather now (also used by tests): 0 clear, 1 rain, 2 storm
  set(kind, quiet) {
    this.want = kind ? (kind === 2 ? 1 : 0.7) : 0; this.storm = kind === 2;
    if (quiet) return;
    if (kind === 2) say('طوفان در راه است! رعد و برق و باران شدید.', 'radio', 'هواشناسی', 4500);
    else if (kind === 1) say('باران شروع شد. زمین خیس و لیز است!', 'radio', 'هواشناسی', 4000);
    else say('هوا صاف شد. آفتاب درآمد!', 'radio', 'هواشناسی', 3500);
  }
  update(dt, cam) {
    const dry = !!(G.zone && G.zone.atmo && G.zone.atmo.noRain);
    const on = G.save.settings.weather !== false && !dry;
    if (!on && (this.want || this.rain)) { this.want = 0; this.storm = false; }
    if (on && G.state === 'play') {
      this.nextT -= dt;
      if (this.nextT <= 0) {
        const r = Math.random(), cur = this.want > 0 ? (this.storm ? 2 : 1) : 0;
        const kind = cur ? (r < 0.65 ? 0 : cur) : r < 0.62 ? 0 : r < 0.88 ? 1 : 2;
        this.nextT = kind ? rand(110, 200) : rand(160, 300);
        if (kind !== cur) this.set(kind);
      }
    }
    this.rain = damp(this.rain, this.want, 0.35, dt);
    const R = this.rain, vis = R > 0.02;
    this.lines.visible = vis;
    this.env.wet = R;
    // shiny wet ground
    // (darker and smoother: water fills the grain, so the bump map fades instead of sparkling)
    if (!this.wetMats) this.wetMats = [M.asphalt, M.concrete, M.concreteDark].filter(Boolean).map((m) => ({ m, r: m.roughness, c: m.color.clone(), n: m.normalScale ? m.normalScale.x : 0 }));
    if (Math.abs(R - (this.wetR ?? -1)) > 0.004) {
      this.wetR = R;
      for (const w of this.wetMats) {
        w.m.roughness = w.r * (1 - 0.38 * R);
        w.m.color.copy(w.c).multiplyScalar(1 - 0.3 * R);
        if (w.m.normalScale) w.m.normalScale.setScalar(w.n * (1 - 0.75 * R));
      }
    }
    Audio.rain(R);
    if (!vis) return;
    this.mat.opacity = 0.42 * R;
    const n = Math.floor(this.N * clamp(R * 1.15, 0, 1) * (G.quality === 'low' ? 0.45 : G.quality === 'med' ? 0.75 : 1));
    this.lines.geometry.setDrawRange(0, n * 2);
    const P = this.lines.geometry.attributes.position.array, D = this.drops, cx = cam.x, cz = cam.z, cy = cam.y;
    const vy = 19 + R * 6, wind = this.storm ? 3.2 : 0.8, len = 0.55 + R * 0.35;
    for (let i = 0; i < n; i++) {
      let x = D[i * 3], y = D[i * 3 + 1] - vy * dt, z = D[i * 3 + 2];
      x += wind * dt;
      if (y < cy - 10 || y < -0.5) { y = cy + rand(6, 16); x = rand(-22, 22); z = rand(-22, 22); if (Math.random() < 0.15 && G.quality !== 'low') emit.dust(cx + x, 0.05, cz + z, 1, 0.25); }
      if (x > 22) x -= 44;
      D[i * 3] = x; D[i * 3 + 1] = y; D[i * 3 + 2] = z;
      const j = i * 6, wx = cx + x, wz = cz + z;
      P[j] = wx; P[j + 1] = y; P[j + 2] = wz; P[j + 3] = wx - wind * 0.04; P[j + 4] = y + len; P[j + 5] = wz;
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
    // lightning and thunder
    if (this.storm && R > 0.5) {
      this.boltT -= dt;
      if (this.boltT <= 0) { this.boltT = rand(7, 16); this.env.flash = 1; this.thunderT = rand(0.4, 1.8); }
    }
    if (this.thunderT > 0) { this.thunderT -= dt; if (this.thunderT <= 0) Audio.play('thunder'); }
  }
}
