// رویارویی‌های پایانی فصل‌های داستان؛ هم‌رابط با Boss (start, pushBack, update, dispose, warn, s)
// guardian: نگهبان سنگیِ کاشی‌پوش با کلاهخود گنبدی و قلب ستارهٔ هشت‌پر (look: tile | copper = آدمک کوکی مسی با فانوس‌ها)
// storm: گردباد شن یا مه با تکه‌های چرخان و دو چشم روشن (look: sand | mist)
// collapse: بدنه ندارد؛ پل/سقف پشت سرت فرو می‌ریزد (گرد و خاک و آجرهای ریزان)
// همه طراحی خود بازی‌اند، نه کپی موجود یا بنای واقعی.
import * as THREE from 'three';
import { Boss } from './boss.js';
import { persiaAssets } from './persia.js';
import { clamp } from './util.js';

const V3 = THREE.Vector3;
const V2 = THREE.Vector2;
const TAU = Math.PI * 2;
const LOOKS = {
  tile: { body: '#3fb6b0', stone: '#e2d2b4', gold: '#ffc552', glow: '#ffb347' },
  copper: { body: '#c27a45', stone: '#7a4a2e', gold: '#ffcf6a', glow: '#ff9a3d' },
  sand: { body: '#e3b97c', debris: '#a87a4a', glow: '#ff7a2a', dust: [0.9, 0.75, 0.52] },
  mist: { body: '#b9c8d8', debris: '#4a5a52', glow: '#9fe8ff', dust: [0.75, 0.8, 0.86] },
  bridge: { debris: '#c4704a', dust: [0.78, 0.6, 0.45] },
};

// ستارهٔ هشت‌پر (نقش گره‌چینی)
function starShape(ro, ri) {
  const sh = new THREE.Shape();
  for (let k = 0; k < 16; k++) {
    const r = k % 2 ? ri : ro, a = (k * Math.PI) / 8 + Math.PI / 8;
    if (k) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return sh;
}
// نیم‌رخ گنبد جناغی برای Lathe
function domeProfile(r, h, n = 12) {
  const R = 1.62, tmax = Math.acos((R - 1) / R), pts = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * tmax;
    pts.push(new V2(Math.max(0, R * Math.cos(t) - (R - 1)) * r, R * Math.sin(t) * h));
  }
  pts[n].x = 0;
  return pts;
}
// بافت رگه‌های گردباد (آلفا)
function streakTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  for (let i = 0; i < 70; i++) {
    const y = Math.random() * 64, a = 0.15 + Math.random() * 0.5;
    g.strokeStyle = `rgba(255,255,255,${a})`;
    g.lineWidth = 1 + Math.random() * 3;
    g.beginPath();
    g.moveTo(Math.random() * 128 - 40, y);
    g.lineTo(Math.random() * 128 + 40, y + (Math.random() - 0.5) * 8);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export class StoryBoss extends Boss {
  // Boss.constructor همین build را صدا می‌زند (this.L آماده است)
  build() {
    const def = this.L.boss || {};
    this.kind = def.type || 'guardian';
    this.look = LOOKS[def.look] || LOOKS.tile;
    this.def = def;
    this.disposables = [];
    if (this.kind === 'storm') this.buildStorm();
    else if (this.kind === 'collapse') this.buildCollapse();
    else this.buildGuardian(def.look === 'copper');
    this.light = new THREE.PointLight(this.look.glow || '#ffb347', 10, 24, 1.8);
    this.light.position.set(0, this.kind === 'collapse' ? 3 : 7, 2.5);
    this.group.add(this.light);
    this.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) o.castShadow = this.kind === 'guardian'; });
    this.stepEvery = this.kind === 'guardian' ? 0.6 : 0.9;
  }

  // ---------- نگهبان ----------
  buildGuardian(copper) {
    const g = this.group, L = this.look, A = persiaAssets();
    const body = copper
      ? new THREE.MeshStandardMaterial({ color: L.body, metalness: 0.85, roughness: 0.32 })
      : new THREE.MeshStandardMaterial({ map: A.tile.map, color: '#ffffff', emissive: L.gold, emissiveMap: A.tile.emissiveMap, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.1 });
    const stone = copper
      ? new THREE.MeshStandardMaterial({ color: L.stone, metalness: 0.7, roughness: 0.45 })
      : new THREE.MeshStandardMaterial({ map: A.adobe.map, color: L.stone, roughness: 0.92 });
    const gold = new THREE.MeshStandardMaterial({ color: L.gold, metalness: 1, roughness: 0.25, emissive: L.gold, emissiveIntensity: 0.15 });
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(L.glow).multiplyScalar(3.2) });
    this.bodyMat = body;
    this.glowMat = glow;
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
    // دامن سنگی شناور
    const skirt = add(new THREE.ConeGeometry(1.9, 3.2, 8, 1, true), stone, 0, 2.6, 0);
    skirt.rotation.x = Math.PI;
    // بالاتنهٔ هشت‌ضلعی کاشی‌پوش
    const torsoGeo = new THREE.CylinderGeometry(2.3, 1.6, 4.4, 8, 1);
    const uv = torsoGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 1.6);
    add(torsoGeo, body, 0, 6.2, 0);
    add(new THREE.TorusGeometry(1.7, 0.16, 8, 24), gold, 0, 4.15, 0).rotation.x = Math.PI / 2;
    add(new THREE.TorusGeometry(2.3, 0.14, 8, 24), gold, 0, 8.35, 0).rotation.x = Math.PI / 2;
    // قلب: ستارهٔ هشت‌پر نورانی
    const star = add(new THREE.ExtrudeGeometry(starShape(0.95, 0.68), { depth: 0.18, bevelEnabled: false }), glow, 0, 6.5, 1.92);
    star.rotation.x = -0.12;
    this.heart = star;
    // سر: گریو با چشم‌های شکافی و کلاهخود گنبدی با تیرک طلایی
    add(new THREE.CylinderGeometry(0.5, 0.6, 0.6, 10), gold, 0, 8.7, 0);
    const head = new THREE.Group();
    head.position.set(0, 9.2, 0);
    g.add(head);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.25, 1.1, 12), body);
    drum.position.y = 0.55;
    const dome = new THREE.Mesh(new THREE.LatheGeometry(domeProfile(1.32, 1.5), 16), copper ? gold : body);
    dome.position.y = 1.1;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.9, 6), gold);
    tip.position.y = 3.0;
    head.add(drum, dome, tip);
    this.eyes = [];
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.12), glow);
      eye.position.set(s * 0.45, 0.6, 1.18);
      head.add(eye);
      this.eyes.push(eye);
    }
    this.head = head;
    // بازوها: شانهٔ طلایی، بازوی سنگی، ساعد کاشی و مشت سنگی
    this.arms = [];
    for (const s of [-1, 1]) {
      add(new THREE.SphereGeometry(0.95, 14, 10), gold, s * 2.55, 7.9, 0);
      const arm = new THREE.Group();
      arm.position.set(s * 2.75, 7.9, 0);
      const up = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.4, 0.9), stone);
      up.position.y = -1.3;
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.52, 2.2, 8), body);
      fore.position.y = -3.4;
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 6, 16), gold);
      band.rotation.x = Math.PI / 2;
      band.position.y = -2.4;
      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.78, 0), stone);
      fist.position.y = -4.9;
      arm.add(up, fore, band, fist);
      // آدمک مسی: فانوس‌های جمع‌کرده از مچ آویزان‌اند
      if (copper) {
        const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(s < 0 ? '#ffb040' : '#ff6a3d').multiplyScalar(2.6) });
        const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.55, 8), lampMat);
        lamp.position.set(s * 0.7, -4.4, 0.3);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.25, 8), gold);
        cap.position.set(s * 0.7, -4.0, 0.3);
        arm.add(lamp, cap);
      }
      g.add(arm);
      this.arms.push(arm);
    }
    // آدمک مسی: چرخ‌دنده‌های شانه و کلید کوک پشت
    if (copper) {
      this.gears = [];
      for (const s of [-1, 1]) {
        const gear = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.16, 6, 12), gold);
        gear.position.set(s * 2.0, 8.6, -1.3);
        g.add(gear);
        this.gears.push(gear);
      }
      const key = new THREE.Group();
      key.position.set(0, 6.6, -1.9);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.2, 8), gold);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = -0.4;
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.14, 6, 16), gold);
      bow.position.z = -1.1;
      key.add(shaft, bow);
      g.add(key);
      this.key = key;
    }
  }

  // ---------- گردباد ----------
  buildStorm() {
    const g = this.group, L = this.look;
    const tex = streakTexture();
    this.disposables.push(tex);
    this.layers = [];
    const radii = [[1.4, 0.7], [2.3, 1.4], [3.3, 2.3], [4.4, 3.3], [5.6, 4.4]];
    radii.forEach(([rt, rb], i) => {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(L.body).multiplyScalar(1.15 - i * 0.06), map: tex, alphaMap: tex, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, 2.8, 22, 1, true), mat);
      m.position.y = 1.4 + i * 2.5;
      g.add(m);
      this.layers.push(m);
    });
    // تکه‌های چرخان (کاه‌گل یا برگ خشک)
    const n = 26;
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.35, 0.5), new THREE.MeshStandardMaterial({ color: L.debris, roughness: 0.9 }), n);
    this.debrisSeed = Array.from({ length: n }, () => [Math.random() * TAU, 1.5 + Math.random() * 4, 0.6 + Math.random() * 11, 0.6 + Math.random() * 1.2]);
    this.debris.frustumCulled = false;
    g.add(this.debris);
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(L.glow).multiplyScalar(3.4) });
    this.eyes = [];
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), glow);
      eye.scale.set(1.3, 0.7, 0.6);
      eye.position.set(s * 0.95, 9.2, 2.6);
      g.add(eye);
      this.eyes.push(eye);
    }
  }

  // ---------- فروریختن پل ----------
  buildCollapse() {
    const L = this.look, A = persiaAssets();
    const n = 34;
    const mat = new THREE.MeshStandardMaterial({ map: A.brick.map, normalMap: A.brick.normalMap, color: '#f0d6c2', roughness: 0.95 });
    this.chunks = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.7, 0.9), mat, n);
    this.chunks.frustumCulled = false;
    // هر آجر عمری دارد تا بیفتد؛ عمرهای پخش‌شده = ریزش پیوسته به‌جای یک دسته
    this.chunkState = Array.from({ length: n }, (_, i) => ({ p: new V3(0, -1e4, 0), v: new V3(), r: new V3(), w: new V3(), life: (i / n) * 1.8 }));
    this.group.add(this.chunks);
    // دیوار گرد و خاک
    this.puffs = [];
    const soft = this.game.assets.soft;
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: new THREE.Color(...L.dust).multiplyScalar(0.7), transparent: true, opacity: 0.32, depthWrite: false }));
      this.group.add(sp);
      this.puffs.push({ sp, a: Math.random() * TAU, k: i / 6 });
    }
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
  }

  // ---------- حرکت و ظاهر در نقطهٔ s از مسیر ----------
  pose(dt, s) {
    const pos = this.at(s, this._p || (this._p = new V3()));
    const ahead = this.at(s + 3, this._a || (this._a = new V3()));
    const t = this.t, g = this.game, yaw = Math.atan2(ahead.x - pos.x, ahead.z - pos.z);
    if (this.kind === 'collapse') {
      this.group.position.set(0, 0, 0);
      this.light.position.set(pos.x, pos.y + 3, pos.z);
      this.updateCollapse(dt, s, pos, yaw);
      return pos;
    }
    const bob = Math.sin(t * 1.5) * 0.5;
    this.group.position.set(pos.x, pos.y - 2.4 + bob, pos.z);
    this.group.rotation.y = yaw;
    if (this.kind === 'storm') {
      this.layers.forEach((m, i) => { m.rotation.y = t * (2.2 - i * 0.25) * (i % 2 ? -1 : 1); m.position.x = Math.sin(t * 1.3 + i) * 0.25 * i; });
      const mm = this._mm || (this._mm = new THREE.Matrix4()), q = this._qq || (this._qq = new THREE.Quaternion()), e = this._ee || (this._ee = new THREE.Euler());
      const sc = this._sc || (this._sc = new V3()), pp = this._pp || (this._pp = new V3());
      this.debrisSeed.forEach(([a0, r, y, sp], i) => {
        const a = a0 + t * sp * 1.6;
        pp.set(Math.cos(a) * (r + y * 0.18), y, Math.sin(a) * (r + y * 0.18));
        q.setFromEuler(e.set(t * sp, a, t * 0.7));
        this.debris.setMatrixAt(i, mm.compose(pp, q, sc.setScalar(0.7 + (i % 3) * 0.3)));
      });
      this.debris.instanceMatrix.needsUpdate = true;
      this.eyes.forEach((e) => (e.scale.y = 0.7 * (0.75 + 0.25 * Math.sin(t * 9))));
      if (Math.random() < 0.7) {
        const a = Math.random() * TAU, d = this.look.dust;
        g.particles.norm.spawn(pos.x + Math.cos(a) * 3, pos.y - 2, pos.z + Math.sin(a) * 3, Math.sin(a) * 3, 1.5 + Math.random() * 2, -Math.cos(a) * 3, 1.1, 0.6, 2.2, d[0], d[1], d[2], 0.4, -0.3, 1.5);
      }
    } else {
      this.arms.forEach((a, i) => { a.rotation.x = Math.sin(t * 2.6 + i * Math.PI) * 0.65 - 0.35; a.rotation.z = (i ? -1 : 1) * 0.12; });
      // سر رو به بازیکن می‌چرخد
      const pl = g.player.pos;
      const want = Math.atan2(pl.x - pos.x, pl.z - pos.z) - yaw;
      this.head.rotation.y = clamp(Math.atan2(Math.sin(want), Math.cos(want)), -0.9, 0.9);
      const beat = 0.5 + 0.5 * Math.sin(t * 5);
      this.heart.scale.setScalar(0.92 + beat * 0.12);
      if (this.bodyMat.emissiveMap) this.bodyMat.emissiveIntensity = 0.25 + beat * 0.35;
      this.eyes.forEach((e) => (e.scale.x = 0.8 + Math.sin(t * 11) * 0.2));
      if (this.gears) this.gears.forEach((gr, i) => (gr.rotation.z = t * (i ? -2 : 2)));
      if (this.key) this.key.rotation.z = t * 1.4;
      if (Math.random() < 0.5) g.particles.trail({ x: pos.x + (Math.random() - 0.5) * 1.5, y: pos.y - 2.5 + bob, z: pos.z + (Math.random() - 0.5) * 1.5 }, [1.6, 1.2, 0.8], 0.9);
    }
    return pos;
  }
  updateCollapse(dt, s, pos, yaw) {
    const g = this.game, m = this._m, q = this._q, e = this._e, sc = this._sc || (this._sc = new V3(1, 1, 1));
    const side = new V3(Math.cos(yaw), 0, -Math.sin(yaw));
    this.chunkState.forEach((c, i) => {
      c.life -= dt;
      if (c.life <= 0) {
        // آجری تازه از لبهٔ پل جدا می‌شود: هم‌تراز مسیر، کمی به بالا و بیرون پرت می‌شود و می‌افتد
        const back = this.at(s - Math.random() * 5, this._b || (this._b = new V3()));
        const lat = (Math.random() - 0.5) * 10;
        c.p.set(back.x + side.x * lat, back.y - 0.6 + Math.random() * 1.6, back.z + side.z * lat);
        c.v.set(side.x * lat * 0.25 + (Math.random() - 0.5), 1.5 + Math.random() * 3, side.z * lat * 0.25 + (Math.random() - 0.5));
        c.w.set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
        c.life = 1.5 + Math.random() * 0.6;
      }
      c.v.y -= 22 * dt;
      c.p.addScaledVector(c.v, dt);
      c.r.addScaledVector(c.w, dt);
      q.setFromEuler(e.set(c.r.x, c.r.y, c.r.z));
      this.chunks.setMatrixAt(i, m.compose(c.p, q, sc));
    });
    this.chunks.instanceMatrix.needsUpdate = true;
    this.puffs.forEach((p, i) => {
      p.a += dt * (0.6 + p.k);
      const w = (p.k - 0.5) * 9;
      p.sp.position.set(pos.x + side.x * w + Math.sin(p.a) * 0.8, pos.y - 1.5 + Math.sin(p.a * 1.3 + i) * 1.2, pos.z + side.z * w + Math.cos(p.a) * 0.8);
      const k = 5.5 + Math.sin(this.t * 2 + i) * 1.2;
      p.sp.scale.set(k, k, 1);
    });
    if (Math.random() < 0.8) {
      const d = this.look.dust, lat = (Math.random() - 0.5) * 8;
      g.particles.norm.spawn(pos.x + side.x * lat, pos.y + 0.5, pos.z + side.z * lat, (Math.random() - 0.5) * 2, 2 + Math.random() * 2, (Math.random() - 0.5) * 2, 1.4, 0.8, 2.8, d[0], d[1], d[2], 0.5, -0.4, 1.2);
    }
  }

  // نمایش در میان‌پرده: کمی پشت خط شروع
  preview(dt) {
    this.group.visible = true;
    this.t += dt;
    return this.pose(dt, -16);
  }
  start() {
    super.start();
    const d = this.def;
    this.game.ui.toast(this.kind === 'collapse' ? `${d.icon || '🧱'} پل پشت سرت فرو می‌ریزد! بدو!` : `${d.icon || '🛡️'} ${d.name || ''} دنبالته! فرار کن!`, 'gold');
  }
  update(dt) {
    if (!this.active) return;
    this.t += dt;
    const g = this.game;
    if (this.delay > 0) this.delay -= dt;
    else this.s += this.speed * dt;
    const pos = this.pose(dt, this.s);
    // تعقیب: همان قاعدهٔ Boss
    const ps = this.playerS();
    const gap = ps - this.s;
    this.warn = clamp(1 - (gap - 6) / 18, 0, 1);
    const dist = pos.distanceTo(g.player.pos);
    if (dist < 22) g.rig.shake((this.kind === 'collapse' ? 0.025 : 0.015) * (1 - dist / 22));
    this.stepT -= dt;
    if (this.stepT <= 0 && dist < 40) { this.stepT = this.stepEvery; g.audio.bossStep && g.audio.bossStep(); }
    if (g.state === 'play' && !g.respawning && !g.finished && gap < 1.5 && dist < (this.kind === 'collapse' ? 12 : 9)) {
      const d = this.def;
      g.ui.toast(this.kind === 'collapse' ? '🧱 زیر آوار ماندی! از آخرین پرچم دوباره…' : `${d.icon || '🛡️'} ${d.name || ''} گرفتت! از آخرین پرچم دوباره…`);
      g.audio.bossRoar && g.audio.bossRoar();
      g.respawnPlayer(true);
      this.pushBack(this.platS.get(g.checkpoint.plat) ?? 0);
    }
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    super.dispose();
    this.disposables.forEach((t) => t.dispose());
  }
}
