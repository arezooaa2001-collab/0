// allies.js — AI humans built on the explorer model: teammates you hire in the workshop,
// and the hunters you chase down in the reverse mode. Nobody gets hurt for real: a person who runs out
// of health just sits down dizzy, seeing stars.
'use strict';

const TEAM = [
  { id: 'sara', name: 'سارا', cost: 350, gun: 'blaster', hp: 90, jacket: '#c2524a', jacketD: '#8a3530', pants: '#3a3448', hair: '#5a2a14', skin: '#f0c09a', desc: 'دقیق و آرام؛ با تفنگ نوری از دور می‌زند.' },
  { id: 'arman', name: 'آرمان', cost: 600, gun: 'spread', hp: 120, jacket: '#4a6ac0', jacketD: '#2e4688', pants: '#2c2c3a', hair: '#1a1410', skin: '#d9a27a', desc: 'نترس؛ با تفنگ پخشی از نزدیک می‌جنگد.' },
  { id: 'nika', name: 'نیکا', cost: 900, gun: 'laser', hp: 100, jacket: '#8a4ac0', jacketD: '#5e2e88', pants: '#2a2438', hair: '#2a1810', skin: '#e8b890', desc: 'تند تند شلیک می‌کند و همیشه پشت سرت است.' },
  { id: 'bardia', name: 'بردیا', cost: 1300, gun: 'bubble', hp: 140, jacket: '#d08a2a', jacketD: '#8a5a1a', pants: '#3a3020', hair: '#3a2010', skin: '#c89070', desc: 'حباب‌های انفجاری‌اش چند موجود را با هم می‌زند.' }
];
const TEAM_TRAIN = 3; // training levels: more health and stronger shots
const teamTrainCost = (i, lv) => Math.round((160 + i * 90) * (lv + 1));
// hunters of the reverse mode: cartoon explorers in bright vests and caps
const HUNTERS = [
  { id: 'h1', name: 'شکارچی', gun: 'blaster', jacket: '#e8862a', jacketD: '#b05a14', pants: '#3a4a2a', hair: '#2a1a10', skin: '#e0ae88', cap: '#d0402a' },
  { id: 'h2', name: 'شکارچی', gun: 'spread', jacket: '#6aa83a', jacketD: '#3f7a24', pants: '#3a3020', hair: '#6a3a1a', skin: '#c89070', cap: '#2a6ac0' },
  { id: 'h3', name: 'شکارچی', gun: 'laser', jacket: '#e0c03a', jacketD: '#a8881a', pants: '#2a2a3a', hair: '#1a1410', skin: '#f0c09a', cap: '#8a3ac0' },
  { id: 'h4', name: 'شکارچی', gun: 'bubble', jacket: '#3ab0c0', jacketD: '#1f7a88', pants: '#3a2a2a', hair: '#3a2010', skin: '#d9a27a', cap: '#e8862a' }
];

function tagCanvas(name, col, f) {
  const c = canv(256, 72), x = c.getContext('2d');
  x.font = '800 30px Vazirmatn, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl';
  x.lineWidth = 6; x.strokeStyle = 'rgba(10,6,4,.8)'; x.strokeText(name, 128, 24); x.fillStyle = col; x.fillText(name, 128, 24);
  x.fillStyle = 'rgba(10,6,4,.75)'; rrect(x, 38, 50, 180, 16, 8); x.fill();
  x.fillStyle = f > 0.5 ? '#7dff8a' : f > 0.25 ? '#ffd35a' : '#ff7a6a'; if (f > 0) { rrect(x, 41, 53, Math.max(10, 174 * f), 10, 5); x.fill(); }
  return c;
}

class Human {
  constructor(scene, spec, role, lv) {
    const h = this.h = new Hero(); this.scene = scene; this.spec = spec; this.role = role; this.lv = lv | 0;
    h.mat.jacket.color.set(spec.jacket); h.mat.jacketD.color.set(spec.jacketD); h.mat.pants.color.set(spec.pants);
    if (spec.hair) h.mat.hair.color.set(spec.hair); if (spec.skin) h.mat.skin.color.set(spec.skin);
    if (spec.cap) { // a round cap with a peak, so hunters read clearly from far away
      const cm = new THREE.MeshStandardMaterial({ color: spec.cap, roughness: 0.6 });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), cm); dome.position.set(0, 0.13, -0.005); h.j.head.add(dome);
      const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.015, 16, 1, false, -Math.PI / 2, Math.PI), cm); peak.position.set(0, 0.135, 0.07); h.j.head.add(peak);
    }
    this.w = WEAPONS.find(x => x.id === spec.gun) || WEAPONS[0];
    const gun = buildGun(), parts = buildWeaponParts(gun); setWeaponLook(gun, parts, this.w, null);
    h.gunMount.add(gun); h.gun = gun; h.hasGun = true; this.gun = gun;
    scene.add(h.root); this.blob = softShadow(); this.blob.scale.setScalar(0.42); scene.add(this.blob);
    this.maxHp = this.hp = (spec.hp || 100) * (1 + 0.35 * this.lv); this.dmgK = 1 + 0.3 * this.lv;
    this.cd = 0.6 + Math.random(); this.magMax = Math.max(4, Math.round(this.w.mag * 0.75)); this.mag = this.magMax; this.reloadT = 0;
    this.dizzy = 0; this.target = null; this.thinkT = 0; this.strafe = Math.random() < 0.5 ? 1 : -1; this.strafeT = 0; this.seen = 0; this.out = false;
    this.home = new V3(); this.wander = new V3(); this.wanderT = 0; this.lastSeen = null; this.hurtT = 0; this.stepT = 0;
    this.tex = new THREE.CanvasTexture(tagCanvas(spec.name, role === 'mate' ? '#bffcf4' : '#ffd0a0', 1)); this.tex.encoding = THREE.sRGBEncoding;
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false })); this.tag.scale.set(1.15, 0.32, 1); this.tag.renderOrder = 6; scene.add(this.tag);
    this.shownF = 1;
  }
  get pos() { return this.h.pos; }
  place(p, yaw) { this.h.pos.copy(p); this.h.pos.y = 0; this.h.yaw = yaw || 0; this.h.vel.set(0, 0, 0); this.home.copy(p); }
  redrawTag() { const f = Math.max(0, this.hp / this.maxHp); if (Math.abs(f - this.shownF) < 0.02) return; this.shownF = f; const c = tagCanvas(this.spec.name, this.role === 'mate' ? '#bffcf4' : '#ffd0a0', f); this.tex.image = c; this.tex.needsUpdate = true; }
  dispose() { this.scene.remove(this.blob); this.scene.remove(this.h.root); this.scene.remove(this.tag); this.tex.dispose(); this.tag.material.dispose(); this.h.root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } }); }
  hit(dmg, from, env) { // take a hit; at zero health sit down dizzy for a while (teammates get back up)
    if (this.dizzy > 0 || this.out) return false;
    this.hp -= dmg; this.h.flinch = 1; this.hurtT = 0.25; this.redrawTag();
    if (from) { const dx = this.pos.x - from.x, dz = this.pos.z - from.z, L = Math.hypot(dx, dz) || 1; this.pos.x += dx / L * 0.25; this.pos.z += dz / L * 0.25; World.collide(this.pos, 0.35); }
    if (this.hp <= 0) { this.hp = 0; this.dizzy = this.role === 'mate' ? 9 : 1e9; this.h.vel.set(0, 0, 0); this.target = null; env && env.down && env.down(this); return true; }
    return false;
  }
  // walk one tile along a distance field (lower = closer to whatever it was measured from)
  flowDir(flow, up) {
    const W = World.W, [ti, tj] = World.tileOf(this.pos.x, this.pos.z), here = flow[tj * W + ti]; let best = here, bi = ti, bj = tj;
    for (const [a, b] of DIRS) { if (World.isWall(ti + a, tj + b)) continue; const v = flow[(tj + b) * W + ti + a]; if (v < 0) continue; if (up ? v > best : (best < 0 || v < best)) { best = v; bi = ti + a; bj = tj + b; } }
    if (bi === ti && bj === tj) return null;
    const tx = bi * T - this.pos.x, tz = bj * T - this.pos.z, L = Math.hypot(tx, tz) || 1; return [tx / L, tz / L];
  }
  move(gx, gz, sp, dt) {
    const h = this.h; h.vel.x = damp(h.vel.x, gx * sp, 8, dt); h.vel.z = damp(h.vel.z, gz * sp, 8, dt);
    h.pos.x += h.vel.x * dt; h.pos.z += h.vel.z * dt; World.collide(h.pos, 0.35); World.collideProps(h.pos, 0.35);
  }
  aimAt(p, dt) {
    const h = this.h, dx = p.x - h.pos.x, dz = p.z - h.pos.z, d = Math.hypot(dx, dz) || 1;
    h.yaw = dampAngle(h.yaw, Math.atan2(dx, dz), 9, dt); h.aimPitch = damp(h.aimPitch, clamp(-Math.atan2((p.y || 0.6) - 1.35, d), -0.6, 0.6), 8, dt); h.aiming = damp(h.aiming, 1, 8, dt);
  }
  shoot(p, env, spread) {
    if (this.reloadT > 0 || this.cd > 0) return;
    if (this.mag <= 0) { this.reloadT = this.w.reload * 1.4; return; }
    const w = this.w, m = this.gun.localToWorld(this.gun.userData.muzzle.clone()), tgt = new V3(p.x, p.y, p.z), d = tgt.clone().sub(m), dist = d.length(); d.normalize();
    const n = w.pellets > 1 ? Math.min(w.pellets, 5) : 1;
    for (let k = 0; k < n; k++) { const dd = d.clone().add(new V3(Math.random() * 2 - 1, (Math.random() * 2 - 1) * 0.5, Math.random() * 2 - 1).multiplyScalar(spread + (n > 1 ? w.spread : 0))).normalize(); env.shoot(this, w, m, dd, w.dmg * this.dmgK * (n > 1 ? 0.9 : 1), dist); }
    this.mag--; this.cd = w.cd * (w.cd < 0.2 ? 3.2 : 1.6) * (0.8 + Math.random() * 0.4); this.h.recoil = w.recoil;
    if (this.mag <= 0) this.reloadT = w.reload * 1.4;
  }
  pose(dt, time, camera) {
    const h = this.h;
    if (this.dizzy > 0) { h.vel.set(0, 0, 0); h.aiming = damp(h.aiming, 0, 6, dt); }
    h.animate(dt, time);
    if (this.dizzy > 0) { h.root.position.y = -0.38; h.j.spine.rotation.x += 0.35; h.root.rotation.z = Math.sin(time * 3) * 0.06; } else h.root.rotation.z = 0;
    this.blob.position.set(h.pos.x, 0.02, h.pos.z); this.blob.scale.setScalar(this.dizzy > 0 ? 0.55 : 0.42);
    this.tag.position.set(h.pos.x, h.pos.y + 2.2 - (this.dizzy > 0 ? 0.45 : 0), h.pos.z); this.tag.visible = !this.out;
  }
}

// teammates: follow you around, shoot what you're fighting, and keep out of your line of fire
const Team = {
  list: [], scene: null,
  spawn(scene, specs, at, yaw) {
    this.clear(); this.scene = scene;
    specs.forEach((s, k) => { const m = new Human(scene, s.spec, 'mate', s.lv); m.idx = k; const a = yaw + (k % 2 ? 1.75 : -1.75) + Math.floor(k / 2) * (k % 2 ? 0.45 : -0.45), p = new V3(at.x + Math.sin(a) * 1.7, 0, at.z + Math.cos(a) * 1.7); World.collide(p, 0.4); m.place(p, yaw); this.list.push(m); });
  },
  clear() { for (const m of this.list) m.dispose(); this.list = []; },
  bring(at, yaw) { this.list.forEach((m, k) => { const a = yaw + (k % 2 ? 1.75 : -1.75) + Math.floor(k / 2) * (k % 2 ? 0.45 : -0.45), p = new V3(at.x + Math.sin(a) * 1.7, 0, at.z + Math.cos(a) * 1.7); World.collide(p, 0.4); m.place(p, yaw); }); },
  update(dt, time, env) {
    const P = env.player, cs = env.creatures;
    for (const m of this.list) {
      const h = m.h, pos = h.pos;
      m.cd -= dt; m.hurtT -= dt; if (m.reloadT > 0) { m.reloadT -= dt; if (m.reloadT <= 0) m.mag = m.magMax; }
      if (m.dizzy > 0) { // sitting down seeing stars, then back on their feet
        m.dizzy -= dt; if (Math.random() < dt * 10) { const a = time * 6 + Math.random(); env.sparkles.emit(pos.x + Math.cos(a) * 0.3, 1.5, pos.z + Math.sin(a) * 0.3, -Math.sin(a), 0.1, Math.cos(a), '#ffe68a', 0.15, 0.5, 0); }
        if (m.dizzy <= 0) { m.hp = m.maxHp * 0.5; m.redrawTag(); env.toast && env.toast(m.spec.name + ' دوباره سر پا شد!'); }
        m.pose(dt, time); continue;
      }
      const dPx = P.x - pos.x, dPz = P.z - pos.z, dP = Math.hypot(dPx, dPz), seeP = dP < 14 && World.los(pos, P);
      // who to shoot: the closest creature we can see that isn't the shy golden one
      m.thinkT -= dt;
      if (m.thinkT <= 0) {
        m.thinkT = 0.22 + Math.random() * 0.1; let best = null, bd = 15;
        for (const c of cs) { if (c.hp <= 0 || c.golden || c.ctrl || !c.root.visible || (c.def.invis && c.vis < 0.4)) continue; const d = Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z); if (d < bd && World.los(pos, c.pos)) { bd = d; best = c; } }
        if (!best && env.swarmNear) best = env.swarmNear(pos, 15); // the horde's little round ones
        m.target = best;
      }
      const t = m.target && m.target.hp > 0 ? m.target : null;
      // where to stand: near you, a little behind and to one side, never in your line of fire
      let gx = 0, gz = 0, sp = 4.3;
      if (dP > 7 || !seeP) { const f = env.flow && m.flowDir(env.flow); if (f) { gx = f[0]; gz = f[1]; } else if (dP > 0.1) { gx = dPx / dP; gz = dPz / dP; } sp = dP > 10 ? 6.2 : 5; }
      else {
        // abreast of you (not behind: that's where the camera is), alternating left / right
        const fy = env.playerYaw, row = Math.floor(m.idx / 2), back = row * 1.3 - 0.3;
        let want = null;
        for (const sd of m.idx % 2 ? [1, -1] : [-1, 1]) {
          const side = sd * (1.7 + row * 0.3), w = new V3(P.x - Math.sin(fy) * back + Math.cos(fy) * side, 0, P.z - Math.cos(fy) * back - Math.sin(fy) * side);
          if (!World.wallAt(w.x, w.z) && !World.wallAt((w.x + P.x) / 2, (w.z + P.z) / 2)) { want = w; break; }
        }
        if (!want) want = new V3(P.x - Math.sin(fy) * 4.2, 0, P.z - Math.cos(fy) * 4.2); // narrow spot: tuck in behind the camera
        if (!World.wallAt(want.x, want.z)) { const tx = want.x - pos.x, tz = want.z - pos.z, L = Math.hypot(tx, tz); if (L > 0.6) { gx = tx / L * Math.min(1, L / 2); gz = tz / L * Math.min(1, L / 2); } }
        if (dP < 1.3) { gx -= dPx / dP; gz -= dPz / dP; }
      }
      for (const c of cs) { if (c.hp <= 0 || c.ctrl) continue; const dx = pos.x - c.pos.x, dz = pos.z - c.pos.z, d = Math.hypot(dx, dz); if (d < 2.2 && d > 0.01) { gx += dx / d * (2.2 - d) * 0.8; gz += dz / d * (2.2 - d) * 0.8; } // back off from creatures
        if (!c.golden && d < c.r + 0.45 && c.cool <= 0 && c.aggro && c.dizzy <= 0 && c.frozen <= 0) { c.cool = 1.1; c.attackAnim = 1; m.hit(c.dmg * 0.6, c.pos, env); } }
      for (const o of this.list) if (o !== m) { const dx = pos.x - o.pos.x, dz = pos.z - o.pos.z, d = Math.hypot(dx, dz); if (d < 1 && d > 0.01) { gx += dx / d * 0.6; gz += dz / d * 0.6; } }
      const L = Math.hypot(gx, gz); if (L > 1) { gx /= L; gz /= L; }
      m.move(gx, gz, sp, dt);
      if (t) {
        const tp = new V3(t.pos.x, t.y + t.h * 0.55, t.pos.z); m.aimAt(tp, dt);
        // don't shoot through the player
        const ax = tp.x - pos.x, az = tp.z - pos.z, al = Math.hypot(ax, az) || 1, px = P.x - pos.x, pz = P.z - pos.z, along = (px * ax + pz * az) / al, off = Math.abs(px * az - pz * ax) / al;
        if (!(along > 0 && along < al && off < 0.7) && Math.abs(angDiff(h.yaw, Math.atan2(ax, az))) < 0.35) m.shoot(tp, env, 0.035);
      } else { h.aiming = damp(h.aiming, 0, 5, dt); h.aimPitch = damp(h.aimPitch, 0, 5, dt); if (Math.hypot(h.vel.x, h.vel.z) > 0.4) h.yaw = dampAngle(h.yaw, Math.atan2(h.vel.x, h.vel.z), 8, dt); }
      m.pose(dt, time);
    }
  }
};
