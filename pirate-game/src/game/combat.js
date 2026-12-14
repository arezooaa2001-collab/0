// Cartoon naval combat: broadside cannons with arcing balls (normal / chain / colour), aim assist, enemy pirate
// ships with patrol / chase / circle / flee / surrender AI, colourful defeat (white flag, confetti, loot),
// player ship damage & shipwreck, boss ships (Redbeard, Ghost ship), on-island sword duels with rival pirates.
import * as THREE from 'three';
import { clamp, damp, wrapAngle, lerp, rng } from '../core/util.js';
import { Ship } from './ship.js';
import { Character, randomLook } from '../models/character.js';
import { crate, barrel } from '../models/ship.js';
import { GeoBatch } from '../core/materials.js';
import { ITEMS } from '../world/data.js';

const G = 9.8; const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const AMMO = {
  normal: { name: 'معمولی', icon: '⚫', dmg: 16, color: 0x2a2a2e },
  chain: { name: 'زنجیری', icon: '⛓️', dmg: 7, color: 0x5a5f66 },
  color: { name: 'رنگی', icon: '🎨', dmg: 5, color: 0xff4dd2 },
};

export class Combat {
  constructor(game) {
    this.name = 'combat'; this.game = game; this.balls = []; this.enemies = []; this.loots = []; this.pirates = [];
    this.spawnT = 90; this.bossShip = null; this.bossOther = null; this.battleT = 0; this.defeated = 0;
    const geo = new THREE.SphereGeometry(0.34, 12, 9);
    this.ballMats = { normal: new THREE.MeshStandardMaterial({ color: 0x24262b, metalness: 0.7, roughness: 0.35 }), chain: new THREE.MeshStandardMaterial({ color: 0x6b6f76, metalness: 0.8, roughness: 0.3 }), color: new THREE.MeshStandardMaterial({ color: 0xff4dd2, emissive: 0x8a1c6e, emissiveIntensity: 0.6, roughness: 0.3 }) };
    this.ballGeo = geo; this.pool = [];
  }
  reset() { for (const e of [...this.enemies]) this.removeEnemy(e); for (const l of [...this.loots]) this.removeLoot(l); for (const p of [...this.pirates]) this.removePirate(p); this.spawnT = 90; }
  // new game / load: nothing of the old battle may survive (a half-played shipwreck left sinking=true for good)
  cancel() { for (let i = this.balls.length - 1; i >= 0; i--) this.killBall(i); this.reset(); this.sinking = false; this.battleT = 0; }
  inBattle() { return this.battleT > 0; }
  boss() { return this.bossShip && !this.bossShip.ship.dead ? this.bossShip : this.bossOther; }
  bossInfo() { const b = this.boss(); if (!b) return null; const s = b.ship || b; return { name: b.bossName, hp: Math.max(0, s.hp), max: s.maxHp }; }
  mapShips() { return this.enemies.filter((e) => !e.gone).map((e) => ({ x: e.ship.pos.x, z: e.ship.pos.z, kind: e.boss ? 'boss' : e.surrendered ? 'friend' : 'enemy' })); }
  markers() { return this.loots.map((l) => ({ x: l.x, z: l.z, icon: '🎁', label: 'غنیمت' })); }

  // ---------- firing ----------
  cycleAmmo(type) {
    const S = this.game.state; const order = ['normal', 'chain', 'color'];
    let next = type || order[(order.indexOf(S.ammoType) + 1) % 3];
    if (next !== 'normal' && (S.ammo[next] || 0) <= 0) { if (type) { this.game.toast('از این گلوله نداری! از بازار بخر', 'red'); this.game.audio.play('error'); return; } next = order.find((o, i) => i > order.indexOf(next) && (o === 'normal' || S.ammo[o] > 0)) || 'normal'; }
    S.ammoType = next; this.game.touch.setIcon?.('ammo', AMMO[next].icon); this.game.touch.setLabel?.('ammo', AMMO[next].name);
    this.game.toast(`${AMMO[next].icon} گلوله‌ی ${AMMO[next].name}${next !== 'normal' ? ' (' + fa(S.ammo[next]) + ')' : ''}`); this.game.audio.play('click');
  }
  playerFire(side) {
    const g = this.game; const ship = g.ship; if (!ship.canFire(side)) { g.audio.play('error'); return; }
    let type = g.state.ammoType; if (type !== 'normal') { if ((g.state.ammo[type] || 0) <= 0) { g.state.ammoType = type = 'normal'; this.cycleAmmo('normal'); } else g.state.ammo[type]--; }
    const up = g.state.ships[g.state.ship].upgrades.cannons || 0; const gunner = g.state.crew.find((c) => c.role === 'gunner');
    const dmgMul = (1 + up * 0.18) * (gunner ? 1 + gunner.level * 0.05 : 1);
    this.fireFrom(ship, side, type, dmgMul, this.enemies.filter((e) => !e.surrendered).map((e) => e.ship).concat(this.bossOther?.targetable ? [this.bossOther] : []));
    g.stat('shots'); g.sys.quests?.onEvent?.('fire');
    if (gunner) this.crewXp(gunner, 2);
  }
  // muzzle balls with aim assist toward the best target abeam on that side
  fireFrom(ship, side, type, dmgMul, targets) {
    const g = this.game; const muzzles = ship.fire(side); if (!muzzles.length) return;
    const sideDir = muzzles[0].dir; let best = null, bestScore = 0;
    for (const t of targets) {
      const p = t.pos || t.group.position; const dx = p.x - ship.pos.x, dz = p.z - ship.pos.z; const d = Math.hypot(dx, dz); if (d > 190 || d < 4) continue;
      const cos = (dx * sideDir.x + dz * sideDir.z) / d; if (cos < 0.72) continue;
      const sc = cos * 2 - d / 190; if (sc > bestScore) { bestScore = sc; best = t; }
    }
    const speed = 62;
    muzzles.forEach((m) => {
      this.later(m.delay, () => {
        if (ship.dead && ship !== g.ship) return;
        let dir = m.dir.clone(); let dist = 130;
        if (best) { const p = best.pos || best.group.position; const lead = best.speed ? (best.forward ? best.forward.clone().multiplyScalar(best.speed * 1.6) : _v.set(0, 0, 0)) : _v.set(0, 0, 0); _v2.set(p.x + lead.x - m.pos.x, 0, p.z + lead.z - m.pos.z); dist = _v2.length(); dir.copy(_v2.normalize()); }
        dist += (Math.random() - 0.5) * 6;
        // elevation for that distance (flat-ish arc)
        const sin2 = clamp((dist * G) / (speed * speed), 0, 0.98); const elev = Math.asin(sin2) / 2 + 0.01;
        const vel = new THREE.Vector3(dir.x * Math.cos(elev) * speed, Math.sin(elev) * speed, dir.z * Math.cos(elev) * speed);
        this.spawnBall(m.pos.clone(), vel, ship, type, AMMO[type].dmg * dmgMul);
        ship.recoil(side, m.index);
        g.particles.cannonSmoke(m.pos, dir); g.particles.emit({ pos: m.pos, count: 4, tile: 3, additive: true, colors: [0xffd27a, 0xff9a3d], size: [0.6, 1.2], speed: [3, 8], up: [0, 2], life: [0.12, 0.25] });
        const cd = g.camera.position.distanceTo(m.pos);
        g.audio.play(type === 'chain' ? 'chainShot' : type === 'color' ? 'colorShot' : 'cannon', { volume: clamp(1.2 - cd / 300, 0.15, 1) });
        if (ship === g.ship) { g.cameraCtl.shake(0.35); g.vibrate(30); }
      });
    });
  }
  spawnBall(pos, vel, owner, type, dmg) {
    const mesh = this.pool.pop() || new THREE.Mesh(this.ballGeo, this.ballMats.normal);
    mesh.material = this.ballMats[type]; mesh.position.copy(pos); mesh.castShadow = false; mesh.visible = true; this.game.scene.add(mesh);
    this.balls.push({ mesh, pos: mesh.position, vel, owner, type, dmg, life: 6, trail: 0 });
  }
  updateBalls(dt) {
    const g = this.game; const targets = [g.ship, ...this.enemies.map((e) => e.ship)];
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i]; b.vel.y -= G * dt; b.pos.addScaledVector(b.vel, dt); b.life -= dt;
      b.trail -= dt; if (b.trail <= 0) { b.trail = 0.04; g.particles.emit({ pos: b.pos, count: 1, tile: 1, color: b.type === 'color' ? 0xffb3ec : 0xdcdcdc, size: [0.35, 0.6], grow: 1.6, life: [0.35, 0.6], alpha: 0.5 }); }
      if (b.type === 'chain') b.mesh.rotation.y += dt * 20;
      let hit = null;
      for (const t of targets) { if (t === b.owner || t.dead && t !== g.ship) continue; if (t.hitTest(b.pos, 0.4)) { hit = t; break; } }
      if (!hit && this.bossOther?.hitTest?.(b.pos) && b.owner === g.ship) { this.bossOther.onCannonHit(b); this.killBall(i, true); continue; }
      if (hit) { this.onShipHit(hit, b); this.killBall(i, true); continue; }
      const ground = g.terrain.heightAt(b.pos.x, b.pos.z);
      if (ground > b.pos.y) { g.particles.dust(b.pos, 0xc9b48a, 10); g.audio.play('hit', { volume: 0.4 }); this.killBall(i); continue; }
      const w = g.ocean.heightAt(b.pos.x, b.pos.z);
      if (b.pos.y < w || b.life <= 0) {
        if (b.life > 0) { g.particles.splash(_v.set(b.pos.x, w, b.pos.z), 1.3); const cd = g.camera.position.distanceTo(b.pos); g.audio.play('splash', { volume: clamp(1 - cd / 250, 0.1, 0.8) }); if (b.type === 'color') g.particles.paint(_v); }
        this.killBall(i);
      }
    }
  }
  killBall(i, hitFx = false) { const b = this.balls[i]; this.balls.splice(i, 1); b.mesh.visible = false; this.game.scene.remove(b.mesh); this.pool.push(b.mesh); void hitFx; }

  onShipHit(ship, b) {
    const g = this.game; const p = b.pos;
    g.particles.emit({ pos: p, count: 14, tile: 13, colors: [0x8a5a33, 0xb07a45, 0x5a3820], size: [0.25, 0.6], speed: [3, 9], up: [3, 7], gravity: 14, life: [0.6, 1.2], spin: 6 });
    g.particles.emit({ pos: p, count: 1, tile: 0, additive: true, color: 0xffc070, size: [3, 3], grow: 1.5, life: [0.15, 0.15] });
    g.particles.stars(p, 5);
    if (b.type === 'color') { g.particles.paint(p); ship.confused = Math.max(ship.confused, 7); ship.model.root.traverse?.(() => {}); }
    if (b.type === 'chain') { ship.slow = Math.max(ship.slow, 8); }
    ship.damage(b.dmg); this.battleT = 25;
    const cd = g.camera.position.distanceTo(p); g.audio.play('hit', { volume: clamp(1.2 - cd / 250, 0.2, 1) });
    if (ship === g.ship) {
      g.cameraCtl.shake(0.6); g.vibrate(60); g.ui.hud?.flash?.('rgba(255,80,60,0.25)');
      const carp = g.state.crew.find((c) => c.role === 'carpenter'); if (carp) this.crewXp(carp, 1);
      if (ship.hp <= 0) this.playerSunk();
    } else {
      const e = this.enemies.find((x) => x.ship === ship); if (e) { e.aggro = true; if (ship.hp <= 0) this.surrender(e); else if (e.boss) g.sys.quests?.onEvent?.('bossHit', e.kind); }
      g.ui.hud?.toast?.(b.type === 'chain' ? '⛓️ بادبان‌هایشان گیر کرد!' : b.type === 'color' ? '🎨 گیج شدند!' : null);
    }
  }

  // ---------- enemies ----------
  spawnEnemy(kind = 'pirate', x, z, opts = {}) {
    const g = this.game; const lvl = g.state.level; const r = rng(Math.floor(Math.random() * 1e6));
    let type = opts.type || (lvl < 4 ? 'sloop' : lvl < 9 ? r.pick(['sloop', 'brigantine']) : r.pick(['brigantine', 'galleon']));
    let custom = { hull: r.pick(['black', 'red', 'purple', 'navy']), sail: r.pick(['red', 'black', 'striped', 'purple']), flag: r.pick(['swords', 'skull', 'star']), figure: 'none' };
    let hpMul = 0.55 + lvl * 0.04, name = 'دزدان رقیب';
    if (kind === 'redbeard') { type = 'warship'; custom = { hull: 'red', sail: 'red', flag: 'skull', figure: 'lion' }; hpMul = 1.0; name = 'ناخدا ریش‌قرمز'; }
    if (kind === 'ghost') { type = 'galleon'; custom = { hull: 'teal', sail: 'white', flag: 'skull', figure: 'mermaid' }; hpMul = 1.0; name = 'کشتی ارواح'; }
    const heading = opts.heading ?? Math.atan2(g.ship.pos.x - x, g.ship.pos.z - z);
    const ship = new Ship(g, type, custom, { faction: 'enemy', x, z, heading, sailLevel: 0.6, hpMul, reloadTime: kind === 'pirate' ? 3.6 : 3.0 });
    ship.anchored = false; ship.sailTarget = 0.7;
    const e = { ship, kind, state: 'patrol', t: 0, home: { x, z }, wander: Math.random() * 6.28, boss: kind !== 'pirate', bossName: name, aggro: !!opts.aggro, surrendered: false, gone: false, fireT: 2 + Math.random() * 2, sideCD: 0 };
    if (kind === 'ghost') this.ghostify(ship);
    if (kind === 'redbeard') this.addCaptain(ship, { skin: 0xeab38f, beard: 0xd1442f, hair: 0xd1442f, hat: 'captain', coat: 0x8b1e1e, shirt: 0xffffff, pants: 0x2a2a2a, belt: 0x3a2414, size: 1.25, fat: true });
    this.enemies.push(e);
    if (e.boss) { this.bossShip = e; ship.bossName = name; e.ship.maxHp = Math.round(ship.maxHp * (kind === 'ghost' ? 1.5 : 1.3)); ship.hp = ship.maxHp; }
    return e;
  }
  addCaptain(ship, look) {
    const c = new Character(look); const hp = ship.model.helmPos; if (!hp) return; c.group.position.copy(hp); ship.model.root.add(c.group); c.play('steer'); ship.captain = c;
  }
  ghostify(ship) {
    ship.model.root.traverse((o) => {
      if (!o.isMesh) return; const ms = Array.isArray(o.material) ? o.material : [o.material];
      o.material = ms.map((m) => { const c = m.clone(); c.transparent = true; c.opacity = 0.78; if (c.emissive) { c.emissive.setHex(0x2bff9e); c.emissiveIntensity = 0.55; } if (c.color) c.color.lerp(new THREE.Color(0x9dffd8), 0.45); c.depthWrite = true; return c; });
      if (o.material.length === 1) o.material = o.material[0];
    });
    ship.ghost = true;
  }
  removeEnemy(e) { const i = this.enemies.indexOf(e); if (i >= 0) this.enemies.splice(i, 1); e.ship.remove(); if (this.bossShip === e) this.bossShip = null; }

  updateEnemies(dt) {
    const g = this.game; const P = g.ship; const wind = g.weather.wind;
    for (const e of [...this.enemies]) {
      const s = e.ship; e.t += dt;
      const dx = P.pos.x - s.pos.x, dz = P.pos.z - s.pos.z; const d = Math.hypot(dx, dz); const toP = Math.atan2(dx, dz);
      let desired = s.heading, sail = 0.7;
      const playerAtSea = g.mode === 'ship' || g.mode === 'cutscene';
      if (e.surrendered) {
        e.t2 = (e.t2 || 0) + dt; sail = e.t2 > 5 ? 0.6 : 0; desired = toP + Math.PI;
        if (e.t2 > 5) { s.sinking = 0; } if (e.t2 > 26 || (e.t2 > 6 && d > 600)) { e.gone = true; this.removeEnemy(e); continue; }
        if (Math.random() < dt * 3) g.particles.colorSmoke?.(_v.set(s.pos.x, s.bob + 4, s.pos.z), 0.6);
      } else {
        if (e.state === 'patrol') {
          e.wander += (Math.random() - 0.5) * dt * 0.4; desired = e.wander; sail = 0.45;
          const hd = Math.hypot(s.pos.x - e.home.x, s.pos.z - e.home.z); if (hd > 260) desired = Math.atan2(e.home.x - s.pos.x, e.home.z - s.pos.z);
          if ((d < 260 || e.aggro) && playerAtSea && !g.inInterior) e.state = 'chase';
        } else if (e.state === 'chase') {
          desired = toP; sail = 1; if (d < 110) e.state = 'circle'; if (d > 520 && !e.boss) e.state = 'patrol';
          if (!playerAtSea && d > 150) e.state = 'patrol';
        } else if (e.state === 'circle') {
          // keep the player abeam at ~75 m, alternating sides
          const want = e.boss ? 70 : 80; const side = wrapAngle(toP - s.heading) > 0 ? 1 : -1;
          desired = toP - side * (Math.PI / 2) + clamp((d - want) / 60, -0.6, 0.6) * side; sail = 0.75;
          if (d > 190) e.state = 'chase';
          if (s.hp < s.maxHp * 0.28 && !e.boss && !e.fled) { e.state = 'flee'; e.fled = true; g.toast('دزدان دارند فرار می‌کنند! 🏃', 'info'); }
          if (!playerAtSea && d > 120) e.state = 'patrol';
        } else if (e.state === 'flee') {
          desired = toP + Math.PI; sail = 1; if (d > 420) { e.state = 'patrol'; e.home = { x: s.pos.x, z: s.pos.z }; s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.3); }
        }
        // avoid land ahead
        const f = s.forward; const ahead = g.terrain.heightAt(s.pos.x + f.x * 45, s.pos.z + f.z * 45); const ahead2 = g.terrain.heightAt(s.pos.x + f.x * 22, s.pos.z + f.z * 22);
        if (ahead > -2.5 || ahead2 > -2.5) { const l = g.terrain.heightAt(s.pos.x + Math.sin(s.heading + 0.7) * 40, s.pos.z + Math.cos(s.heading + 0.7) * 40); const r2 = g.terrain.heightAt(s.pos.x + Math.sin(s.heading - 0.7) * 40, s.pos.z + Math.cos(s.heading - 0.7) * 40); desired = s.heading + (l < r2 ? 1.2 : -1.2); }
        // fire when the player is abeam
        e.fireT -= dt;
        if ((e.state === 'circle' || e.state === 'chase') && d < 150 && e.fireT <= 0 && playerAtSea && P.hp > 0) {
          const rel = wrapAngle(toP - s.heading); const side = rel > 0 ? 'left' : 'right';
          if (Math.abs(Math.abs(rel) - Math.PI / 2) < 0.55 && s.canFire(side)) {
            const kind = e.kind === 'ghost' ? 'color' : e.kind === 'redbeard' && Math.random() < 0.3 ? 'chain' : 'normal';
            this.fireFrom(s, side, kind, (e.boss ? 0.8 : 0.5) * (0.8 + g.state.level * 0.03), [P]);
            e.fireT = (e.boss ? 2.4 : 3.6) + Math.random() * 1.8; this.battleT = 25;
            if (e.boss && Math.random() < 0.4) g.ui.hud?.parrot?.(e.kind === 'ghost' ? 'هوووو! کشتی ارواح شوخی‌اش گرفته! 👻' : 'ریش‌قرمز داد می‌زنه: «تسلیم شو بچه‌ملوان!» 😠', 3);
          }
        }
      }
      const rudder = clamp(wrapAngle(desired - s.heading) * 1.8, -1, 1);
      s.physics(dt, { rudder, sail }, wind); s.sync(dt, wind, g.sky.night);
      if (s.captain) s.captain.update(dt, 0);
      if (s.ghost) { s.group.position.y += Math.sin(g.time * 1.3) * 0.25; if (Math.random() < dt * 4) g.particles.ghostWisps?.(_v.set(s.pos.x + (Math.random() - 0.5) * 20, s.bob + 2, s.pos.z + (Math.random() - 0.5) * 20)); }
      // ship-vs-ship separation
      const minD = (s.halfLen + P.halfLen) * 0.55 + 2; if (d < minD && d > 0.01) { const push = (minD - d) * 0.5; s.pos.x -= dx / d * push; s.pos.z -= dz / d * push; P.pos.x += dx / d * push * 0.5; P.pos.z += dz / d * push * 0.5; }
    }
  }
  surrender(e) {
    const g = this.game; if (e.surrendered) return; e.surrendered = true; e.t2 = 0; e.ship.hp = 0;
    e.ship.model.setSurrender?.(true); e.ship.anchored = true;
    const p = _v.set(e.ship.pos.x, e.ship.bob + 6, e.ship.pos.z);
    g.particles.colorSmoke?.(p, 2.5); g.particles.confetti?.(p, 2); g.particles.fireworks?.(p); g.particles.stars(p, 12);
    g.audio.play('poof'); g.audio.play('confetti'); this.battleT = 4;
    if (e.boss) { g.stat('bosses'); g.ui.hud?.banner?.(`🏳️ ${e.bossName} تسلیم شد!`, 'آفرین ناخدا!'); g.addXP(250); g.audio.play('questComplete'); }
    else { g.stat('enemies'); g.ui.hud?.toast?.('🏳️ دزدان پرچم سفید را بالا بردند!', 'green'); g.addXP(45); }
    this.defeated++; g.sys.quests?.onEvent?.('defeat', e.kind);
    // loot floats where they gave up
    const r = Math.random(); const items = {};
    items[r < 0.4 ? 'spice' : r < 0.7 ? 'silk' : 'tea'] = 1 + Math.floor(Math.random() * 3);
    if (Math.random() < 0.5) items.chainShot = 2; if (Math.random() < 0.4) items.colorShot = 2;
    if (Math.random() < 0.3) items[['ruby', 'sapphire', 'pearl', 'amethyst'][Math.floor(Math.random() * 4)]] = 1;
    const gold = e.boss ? 600 : 60 + Math.floor(Math.random() * 60) + g.state.level * 8;
    if (e.lootItem) items[e.lootItem] = 1;
    this.spawnLoot(e.ship.pos.x + Math.sin(e.ship.heading + 1.6) * (e.ship.model.beam + 6), e.ship.pos.z + Math.cos(e.ship.heading + 1.6) * (e.ship.model.beam + 6), items, gold, e.boss);
  }

  // ---------- loot ----------
  spawnLoot(x, z, items, gold, big = false) {
    const g = this.game; const grp = new THREE.Group();
    const model = g.opts.props?.lootBundle ? g.opts.props.lootBundle() : (() => { const b = new GeoBatch(); crate(b, new THREE.Matrix4().makeTranslation(0, 0.1, 0), 1.0); barrel(b, new THREE.Matrix4().makeTranslation(1.1, 0.1, 0.3)); const o = new THREE.Group(); b.build(o); return o; })();
    if (big) model.scale.setScalar(1.4); grp.add(model);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.4, 30, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe28a, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    beam.position.y = 15; grp.add(beam);
    g.scene.add(grp); const l = { group: grp, x, z, items, gold, t: 0, beam }; this.loots.push(l); return l;
  }
  removeLoot(l) { const i = this.loots.indexOf(l); if (i >= 0) this.loots.splice(i, 1); this.game.scene.remove(l.group); }
  updateLoot(dt) {
    const g = this.game;
    for (const l of [...this.loots]) {
      l.t += dt; const y = g.ocean.heightAt(l.x, l.z); l.group.position.set(l.x, y - 0.2, l.z); l.group.rotation.set(Math.sin(l.t * 1.1) * 0.1, l.t * 0.2, Math.cos(l.t * 0.9) * 0.1);
      l.beam.material.opacity = 0.12 + Math.sin(l.t * 3) * 0.05;
      const pp = g.mode === 'ship' ? g.ship.pos : g.player.pos; const r = g.mode === 'ship' ? g.ship.halfLen + 6 : 3;
      if (Math.hypot(pp.x - l.x, pp.z - l.z) < r) this.collectLoot(l);
    }
  }
  collectLoot(l) {
    const g = this.game; this.removeLoot(l);
    g.particles.coins(_v.set(l.x, g.ocean.heightAt(l.x, l.z) + 1, l.z), 25); g.audio.play('coins');
    g.addGold(l.gold);
    for (const [id, n] of Object.entries(l.items)) {
      if (id === 'chainShot') { g.state.ammo.chain += n; g.toast(`⛓️ ${fa(n)} گلوله‌ی زنجیری`, 'green'); continue; }
      if (id === 'colorShot') { g.state.ammo.color += n; g.toast(`🎨 ${fa(n)} گلوله‌ی رنگی`, 'green'); continue; }
      g.addItem(id, n);
    }
    g.sys.quests?.onEvent?.('loot');
  }

  // ---------- player shipwreck ----------
  playerSunk() {
    const g = this.game; if (this.sinking) return; this.sinking = true;
    const lost = {}; for (const [id, n] of Object.entries(g.state.inv)) { const it = ITEMS[id]; if (!it || it.kind === 'quest' || it.kind === 'tool') continue; const k = Math.ceil(n * 0.35); if (k > 0) { lost[id] = k; g.removeItem(id, k); } }
    const goldLost = Math.floor(g.state.gold * 0.15); g.state.gold -= goldLost;
    g.audio.play('bigSplash'); g.particles.bigSplash(g.ship.pos, 3); g.particles.stars(_v.copy(g.ship.pos).setY(5), 16);
    g.ship.sinking = 0; let t = 0; g.mode = 'cutscene'; g.touch.setMode('none');
    g.cutscene = (dt) => {
      t += dt; g.ship.sinking = Math.min(4, t * 1.2); g.ship.physics(dt, { rudder: 0, sail: 0 }, g.weather.wind);
      _v.set(g.ship.pos.x + 30, 14, g.ship.pos.z + 30); g.camera.position.lerp(_v, 1 - Math.exp(-dt * 2)); g.camera.lookAt(g.ship.pos);
      if (t > 3) {
        g.cutscene = null; this.sinking = false; g.ship.sinking = 0; g.ship.dead = false; g.ship.hp = Math.round(g.ship.maxHp * 0.6);
        for (const e of [...this.enemies]) if (!e.boss) this.removeEnemy(e); else { e.state = 'patrol'; e.ship.hp = e.ship.maxHp; }
        this.battleT = 0; g.resetToPort(); g.mode = 'foot'; g.touch.setMode('foot');
        g.ui.menus?.open?.('shipwrecked', { lost, gold: goldLost });
        g.sys.quests?.onEvent?.('shipwreck');
      }
    };
  }

  // ---------- random encounters ----------
  updateSpawns(dt) {
    const g = this.game; if (g.mode !== 'ship' || g.state.story.chapter < 1) return;
    this.spawnT -= dt; if (this.spawnT > 0) return; this.spawnT = 100 + Math.random() * 110;
    const alive = this.enemies.filter((e) => !e.surrendered && !e.boss).length; if (alive >= 2) return;
    const p = g.ship.pos; const P = g.port();
    for (const q of P?.ports || []) if (Math.hypot(p.x - q.x, p.z - q.z) < q.r + 250) return;
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * 6.28, d = 380 + Math.random() * 180; const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
      if (g.terrain.heightAt(x, z) < -8 && Math.hypot(x, z) < 2250) { this.spawnEnemy('pirate', x, z); g.say('{name}! یک کشتی دزد دریایی اون طرفه! 🏴‍☠️ با 💣 شلیک کن!', 4); return; }
    }
  }

  // ---------- on-island sword duels ----------
  spawnPirate(x, z, opts = {}) {
    const g = this.game; const look = { ...randomLook(Math.floor(Math.random() * 1e6)), hat: 'bandana', bandana: 0xd1442f, shirt: 0x2a2a2a, stripes: 0xffffff, eyepatch: Math.random() < 0.5 };
    const c = new Character(look); c.setTool('sword'); const y = g.terrain.heightAt(x, z); c.group.position.set(x, y, z); g.scene.add(c.group);
    const p = { char: c, pos: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), heading: 0, hp: opts.hp || 3, home: { x, z }, state: 'idle', t: 0, swingT: 0, flying: false, id: opts.id };
    this.pirates.push(p); return p;
  }
  removePirate(p) { const i = this.pirates.indexOf(p); if (i >= 0) this.pirates.splice(i, 1); this.game.scene.remove(p.char.group); }
  swordSwing() {
    const g = this.game; const pl = g.player; if (pl.busy() || pl.state === 'swim' || pl.state === 'dive') return;
    pl.doAction('sword', 0.5, { tool: 'sword' }); g.audio.play('sword');
    const fx = Math.sin(pl.heading), fz = Math.cos(pl.heading);
    this.later(0.16, () => {
      for (const p of this.pirates) {
        if (p.flying) continue; const dx = p.pos.x - pl.pos.x, dz = p.pos.z - pl.pos.z; const d = Math.hypot(dx, dz);
        if (d < 2.3 && (dx * fx + dz * fz) / (d || 1) > 0.3) this.hitPirate(p, fx, fz);
      }
      g.sys.treasure?.swordHit?.(pl.pos.x + fx * 1.4, pl.pos.z + fz * 1.4);
    });
  }
  hitPirate(p, fx, fz) {
    const g = this.game; p.hp--; g.particles.hitBonk(_v.copy(p.pos).setY(p.pos.y + 1.8)); g.audio.play('hit'); g.vibrate(25);
    if (p.hp <= 0) {
      // launched into the sea!
      const isl = g.terrain.islandAt(p.pos.x, p.pos.z); let dx = fx, dz = fz; if (isl) { dx = p.pos.x - isl.x; dz = p.pos.z - isl.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
      p.flying = true; p.vel.set(dx * 22, 16, dz * 22); p.char.play('knocked', true); g.audio.play('poof');
      g.say('هوووپ! پرتش کردی توی آب! 😂', 3); g.stat('duels'); g.addXP(30); g.addGold(25 + Math.floor(Math.random() * 30));
      g.sys.quests?.onEvent?.('duel');
    } else { p.vel.set(fx * 7, 4, fz * 7); p.char.play('hit', true); p.stun = 0.6; }
  }
  updatePirates(dt) {
    const g = this.game; const pl = g.player;
    for (const p of [...this.pirates]) {
      p.t += dt; const c = p.char;
      if (p.flying) {
        p.vel.y -= 20 * dt; p.pos.addScaledVector(p.vel, dt); c.group.rotation.x += dt * 8;
        const w = g.ocean.heightAt(p.pos.x, p.pos.z); const gr = g.terrain.heightAt(p.pos.x, p.pos.z);
        if (p.pos.y < Math.max(w, gr) && p.vel.y < 0) {
          if (gr < w - 0.5) { g.particles.bigSplash(_v.set(p.pos.x, w, p.pos.z), 1.5); g.audio.play('bigSplash'); }
          else g.particles.dust(p.pos, 0xe6d3a3, 12);
          this.removePirate(p); continue;
        }
        c.group.position.copy(p.pos); c.update(dt, 0); continue;
      }
      const dx = pl.pos.x - p.pos.x, dz = pl.pos.z - p.pos.z; const d = Math.hypot(dx, dz);
      const active = (g.mode === 'foot') && d < 18 && pl.state !== 'swim' && pl.state !== 'dive';
      p.stun = Math.max(0, (p.stun || 0) - dt);
      let mx = 0, mz = 0; let anim = 'idle';
      if (p.stun > 0) { anim = 'hit'; }
      else if (active) {
        p.heading = Math.atan2(dx, dz);
        if (d > 1.7) { mx = dx / d; mz = dz / d; anim = 'run'; }
        else { p.swingT -= dt; if (p.swingT <= 0) { p.swingT = 1.4 + Math.random(); c.play('sword', true); this.later(0.23, () => { if (!p.flying && Math.hypot(pl.pos.x - p.pos.x, pl.pos.z - p.pos.z) < 2.2 && g.mode === 'foot') pl.knockBack(p.pos.x, p.pos.z, 7); }); } anim = c.anim === 'sword' && c.animT < 0.5 ? 'sword' : 'idle'; }
        if (!p.taunted) { p.taunted = true; g.say('یک دزد دریایی با شمشیر چوبی! ⚔️ بزن تا بپره توی آب!', 4); this.battleT = 8; }
      } else {
        const hd = Math.hypot(p.home.x - p.pos.x, p.home.z - p.pos.z); if (hd > 2) { mx = (p.home.x - p.pos.x) / hd; mz = (p.home.z - p.pos.z) / hd; anim = 'walk'; p.heading = Math.atan2(mx, mz); }
      }
      const sp = anim === 'run' ? 4.2 : 2;
      p.pos.x += (mx * sp + p.vel.x) * dt; p.pos.z += (mz * sp + p.vel.z) * dt; p.vel.multiplyScalar(Math.exp(-dt * 6));
      g.world.colliders.push(p.pos, 0.35, 1.7, 0.45);
      p.pos.y = g.terrain.heightAt(p.pos.x, p.pos.z);
      c.group.position.copy(p.pos); c.group.rotation.y = p.heading; if (c.anim !== 'sword' || c.animT > 0.5) c.play(anim); c.update(dt, sp);
    }
  }

  crewXp(c, n) { c.xp = (c.xp || 0) + n; const need = 20 + c.level * 15; if (c.xp >= need && c.level < 10) { c.xp -= need; c.level++; this.game.toast(`⭐ ${c.name} به سطح ${fa(c.level)} رسید!`, 'gold'); } }

  later(t, fn) { (this.queue || (this.queue = [])).push({ t, fn }); }
  update(dt) {
    if (this.queue) for (let i = this.queue.length - 1; i >= 0; i--) { const q = this.queue[i]; q.t -= dt; if (q.t <= 0) { this.queue.splice(i, 1); q.fn(); } }
    this.battleT = Math.max(0, this.battleT - dt);
    this.updateBalls(dt); this.updateEnemies(dt); this.updateLoot(dt); this.updatePirates(dt); this.updateSpawns(dt);
    // carpenter repairs slowly; storm wear
    const g = this.game; const carp = g.state.crew.find((c) => c.role === 'carpenter');
    if (carp && g.ship.hp < g.ship.maxHp && !this.inBattle()) g.ship.hp = Math.min(g.ship.maxHp, g.ship.hp + dt * (0.6 + carp.level * 0.25));
  }
  save(S) { S.ships[S.ship].hp = Math.round(this.game.ship.hp); }
}
function fa(n) { return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]); }
export { AMMO };
void damp; void lerp;
