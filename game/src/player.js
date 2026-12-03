// Player: walking / running toggle / jumping / swimming / wading / climbing, interactions, vehicles, seats
import * as THREE from 'three';
import { G } from './ctx.js';
import { Human, makeLook, makeProp } from './human.js';
import { collideCircle, groundAt } from './physics.js';
import { heightAt, normalAt } from './terrain.js';
import { regionAt, REG, surfaceAt, SURF, WL } from './world.js';
import { clamp, damp, dampAngle, angleDiff, smoothstep, lerp } from './noise.js';
import { setAction, toast } from './ui.js';

const _n = new THREE.Vector3(); const _res = {}; const _ws = { y: 0, kind: '', vx: 0, vz: 0, bottom: 0 };

export class Player {
  constructor(scene, x, z) {
    this.look = makeLook(7, 'casual', 'm'); this.look.shirt = 0x2a7ad8; this.look.pants = 0x2e3e5e; this.look.shoes = 0xf0f0f0; this.look.hairStyle = 'short'; this.look.hat = null; this.look.sleeves = 'short'; this.look.legs = 'long'; this.look.height = 1; this.look.beard = false; this.look.glasses = false;
    this.human = new Human(this.look, { ownMaterial: true });
    this.human.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(this.human.group);
    this.pos = new THREE.Vector3(x, heightAt(x, z), z); this.vel = new THREE.Vector3(); this.yaw = 0; this.grounded = true;
    this.mode = 'walk'; this.vehicle = null; this.seat = null; this.gear = false; this.swimming = false; this.climbing = false;
    this.lastSafe = this.pos.clone(); this.airT = 0; this.wadeT = 0; this.stam = 1; this.ride = null;
    this.human.stepCb = (foot, sp) => this.onStep(foot, sp);
    this.inHouse = null; this.focus = new THREE.Vector3(); this.actTarget = null;
  }
  giveGear() {
    if (this.gear) return; this.gear = true;
    this.human.attach('head', makeProp('climbHelmet'), 'helmet'); this.human.attach('hips', makeProp('harness'), 'harness'); this.human.attach('chest', makeProp('rope'), 'rope');
    G.banner('🧗 تجهیزات کوهنوردی گرفتی!', 'حالا می‌توانی از صخره‌های شیب‌دار بالا بروی'); if (G.audio) G.audio.ui('gear');
    G.stats.gear = true;
  }
  onStep(foot, sp) {
    const p = this.pos; const s = G.water.surfaceAt(p.x, p.z, _ws);
    if (s && s.y > p.y + 0.05) { G.water.ripple(p.x, p.z, 0.8 + sp * 0.2); if (sp > 3 && G.particles) G.particles.emit('splash', p.x, s.y, p.z, this.vel.x * 0.2, 1.5, this.vel.z * 0.2, 6, 0.8); if (G.audio) G.audio.step('water', sp); return; }
    const surf = surfaceAt(p.x, p.z, p.y, normalAt(p.x, p.z, _n).y);
    if (G.audio) G.audio.step(surf, sp);
    if ((surf === SURF.SAND || surf === SURF.SNOW || surf === SURF.DIRT || surf === SURF.ASH) && G.particles) G.particles.emit(surf === SURF.SNOW ? 'snowp' : surf === SURF.SAND ? 'sand' : 'dust', p.x, p.y + 0.05, p.z, 0, 1, 0, sp > 3 ? 5 : 2, 0.5);
    if ((surf === SURF.SAND || surf === SURF.SNOW || surf === SURF.MUD) && G.footprints) {
      const side = foot === 'L' ? 1 : -1; const c = Math.cos(this.yaw), s2 = Math.sin(this.yaw);
      G.footprints.add(p.x + c * 0.1 * side, p.z - s2 * 0.1 * side, this.yaw, surf);
    }
  }

  update(dt) {
    const h = this.human;
    if (this.mode === 'walk') this.updateWalk(dt);
    else if (this.mode === 'vehicle') { this.vehicle.driveUpdate(dt, G.input); this.pos.copy(this.vehicle.pos); this.yaw = this.vehicle.yaw; }
    else if (this.mode === 'seat') this.updateSeat(dt);
    else if (this.mode === 'ride') { if (this.ride && this.ride.update) this.ride.update(dt); }
    else if (this.mode === 'sand') { G.sand.update(dt); h.update(dt, G.time); }
    h.updateWet(dt, G.sky.rain > 0.3 && !this.inHouse && this.mode !== 'vehicle' ? smoothstep(0.3, 1, G.sky.rain) * 0.85 : 0);
    this.scanInteract();
    // stats & region discovery
    const r = regionAt(this.pos.x, this.pos.z);
    if (!G.stats.regions.has(r)) { G.stats.regions.add(r); if (G.missions) G.missions.onRegion(r); }
  }

  // ---------------- walking ----------------
  updateWalk(dt) {
    const inp = G.input; const h = this.human; const p = this.pos;
    // water state at current position
    const ws = G.water.surfaceAt(p.x, p.z, _ws);
    const depth = ws ? ws.y - p.y : 0;
    const wasSwim = this.swimming;
    this.swimming = !!ws && (depth > 1.28 || (this.swimming && depth > 1.05));
    if (this.swimming && !wasSwim) { if (this.vel.y < -3) G.water.splash(p.x, p.z, clamp(-this.vel.y / 6, 0.6, 2.2)); else G.water.splash(p.x, p.z, 0.4); G.stats.swims = (G.stats.swims || 0) + 1; }
    if (ws && depth > 0.02) h.soak(depth + (this.swimming ? 0.6 : 0.03));
    // desired movement
    let mx = inp.mx, my = inp.my; let dx = 0, dz = 0, mag = 0;
    const camYaw = G.camYaw || 0;
    if (inp.tank && G.cameraMode !== 'fp') {
      this.yaw -= mx * 2.4 * dt * (Math.abs(my) > 0.1 ? 1 : 1.3);
      dx = Math.sin(this.yaw) * my; dz = Math.cos(this.yaw) * my; mag = Math.abs(my);
    } else {
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
      dx = fx * my + rx * mx; dz = fz * my + rz * mx; mag = Math.min(1, Math.hypot(dx, dz));
    }
    const L = Math.hypot(dx, dz); if (L > 1e-4) { dx /= L; dz /= L; }
    const run = inp.run;
    let speed = this.swimming ? (run ? 2.6 : 1.5) : run ? 5.6 : 1.75;
    if (!this.swimming && ws && depth > 0.15) speed *= clamp(1 - depth * 0.5, 0.35, 1);
    const surf = this.grounded ? surfaceAt(p.x, p.z, p.y, normalAt(p.x, p.z, _n).y) : -1;
    if (surf === SURF.SAND && G.region === REG.DESERT) speed *= 0.85;
    if (surf === SURF.SNOW) speed *= 0.82;
    if (G.input.btn.f && G.input.btn.b) speed = 0;
    const tvx = dx * speed * mag, tvz = dz * speed * mag;
    const acc = this.swimming ? 2.5 : this.grounded ? 14 : 2.5;
    this.vel.x = damp(this.vel.x, tvx, acc, dt); this.vel.z = damp(this.vel.z, tvz, acc, dt);
    // facing
    if (G.cameraMode === 'fp' && !this.swimming) this.yaw = dampAngle(this.yaw, camYaw, 18, dt);
    else if (mag > 0.08 && !inp.tank) this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), this.swimming ? 4 : 10, dt);
    // ----- waves push in water -----
    if (ws && depth > 0.2) {
      const k = this.swimming ? 0.9 : clamp(depth, 0, 1) * 0.6;
      this.vel.x += ws.vx * k * dt * 2.2; this.vel.z += ws.vz * k * dt * 2.2;
      // shoreward surge on sea
      if (ws.kind === 'sea' && (G.region === REG.BEACH || G.region === REG.PORT || G.region === REG.LAKE)) {
        normalAt(p.x, p.z, _n); const sx = -_n.x, sz = -_n.z; const sl = Math.hypot(sx, sz);
        if (sl > 0.005) { const surge = Math.max(0, Math.sin(G.time * 0.9 + p.x * 0.05 + p.z * 0.25)) ** 3 * G.water.amp * 1.8; this.vel.x += (sx / sl) * surge * dt * k * 2; this.vel.z += (sz / sl) * surge * dt * k * 2; }
      }
    }
    // ----- vertical -----
    const groundY = groundAt(p.x, p.z, p.y + 0.55, 0.12);
    normalAt(p.x, p.z, _n);
    const onTerrain = Math.abs(groundY - heightAt(p.x, p.z)) < 0.05;
    this.climbing = false;
    if (this.swimming) {
      const target = ws.y - 1.32 + Math.sin(G.time * 2.1) * 0.03;
      this.vel.y = damp(this.vel.y, (target - p.y) * 3, 4, dt);
      if (inp.jump) { this.vel.y = 3.2; }
      p.y += this.vel.y * dt;
      if (p.y < groundY) { p.y = groundY; this.vel.y = 0; }
      this.grounded = false; this.airT = 0;
      G.stats.swam += Math.hypot(this.vel.x, this.vel.z) * dt;
      if (Math.random() < dt * 2 * (0.2 + Math.hypot(this.vel.x, this.vel.z))) G.water.ripple(p.x + Math.sin(this.yaw) * 0.6, p.z + Math.cos(this.yaw) * 0.6, 1.0);
      if (Math.random() < dt * 3 * Math.hypot(this.vel.x, this.vel.z) && G.particles) G.particles.emit('splash', p.x + Math.sin(this.yaw) * 0.5, ws.y, p.z + Math.cos(this.yaw) * 0.5, 0, 1.6, 0, 3, 0.6);
    } else {
      // steep slopes: slide unless climbing gear
      const steep = onTerrain && _n.y < 0.62;
      if (steep && this.grounded) {
        const upx = -_n.x, upz = -_n.z; const ul = Math.hypot(upx, upz) || 1;
        const into = (dx * upx + dz * upz) / ul;
        if (this.gear && mag > 0.1 && into > 0.2) { // climb
          this.climbing = true; const cs = (run ? 1.7 : 1.15) * mag;
          this.vel.x = (upx / ul) * cs; this.vel.z = (upz / ul) * cs; this.yaw = dampAngle(this.yaw, Math.atan2(upx, upz), 8, dt);
          G.stats.climbH = Math.max(G.stats.climbH, p.y);
        } else if (!this.gear || mag < 0.1) {
          const sl = (0.62 - _n.y) * 14 + 1.5; this.vel.x -= (upx / ul) * sl * dt * (this.gear ? 0.15 : 1); this.vel.z -= (upz / ul) * sl * dt * (this.gear ? 0.15 : 1);
          if (!this.gear && into > 0.2) { this.vel.x -= (upx / ul) * into * speed; this.vel.z -= (upz / ul) * into * speed; if (!this._steepMsg || G.time - this._steepMsg > 8) { this._steepMsg = G.time; toast('⛰️ خیلی شیب‌دار است! تجهیزات کوهنوردی را از کلبه‌ی پایین کوه بگیر.'); } }
        }
      }
      if (this.grounded && inp.jump) { this.vel.y = 5.4; this.grounded = false; G.stats.jumps++; if (G.audio) G.audio.jump(); }
      this.vel.y -= 16 * dt; if (ws && depth > 0.5) this.vel.y = damp(this.vel.y, Math.max(this.vel.y, -2), 3, dt);
      p.y += this.vel.y * dt;
      if (p.y <= groundY + 0.001 || (this.grounded && this.vel.y <= 0 && p.y - groundY < 0.45 && !steep)) {
        if (!this.grounded && this.airT > 0.35) { this.human.landT = 0.3; this.human.landK = clamp(-this.vel.y / 12, 0.2, 1); if (G.audio) G.audio.land(-this.vel.y); if (ws && depth > 0.2) G.water.splash(p.x, p.z, 0.6); else if (G.particles) G.particles.emit('dust', p.x, groundY + 0.05, p.z, 0, 0.8, 0, 6, 1.2); }
        p.y = groundY; this.vel.y = 0; this.grounded = true; this.airT = 0;
      } else { this.grounded = false; this.airT += dt; }
      if (this.climbing) { this.grounded = true; p.y = groundY; }
    }
    // ----- horizontal move + collisions -----
    const nx = p.x + this.vel.x * dt, nz = p.z + this.vel.z * dt;
    const r = collideCircle(nx, nz, 0.3, p.y + 0.42, p.y + 1.75, _res);
    if (r.hit) { const vn = this.vel.x * r.nx + this.vel.z * r.nz; if (vn < 0) { this.vel.x -= vn * r.nx; this.vel.z -= vn * r.nz; } }
    p.x = r.x; p.z = r.z;
    // push other vehicles' blocking (vehicles are dynamic, not in static hash)
    if (G.vehiclesPush) G.vehiclesPush(p, 0.32);
    // step up small ledges
    const gNew = groundAt(p.x, p.z, p.y + 0.55, 0.12); if (this.grounded && gNew > p.y && gNew - p.y < 0.56) p.y = gNew;
    // lava / falling out
    if (G.water.lavaAt(p.x, p.z, p.y)) { toast('🔥 داغ است! برگشتی به جای امن.'); p.copy(this.lastSafe); this.vel.set(0, 0, 0); if (G.particles) G.particles.emit('ember', p.x, p.y + 1, p.z, 0, 3, 0, 20, 2); }
    if (this.grounded && !ws && G.frame % 30 === 0) this.lastSafe.copy(p);
    // anim
    const hs = Math.hypot(this.vel.x, this.vel.z);
    h.speed = this.swimming ? hs : this.climbing ? hs * 1.6 : hs; h.vy = this.vel.y;
    h.setState(this.swimming ? 'swim' : this.climbing ? 'climb' : this.grounded || this.airT < 0.12 ? 'ground' : 'air');
    if (inp.tank && my < -0.1 && !this.swimming) h.speed = -h.speed * 0; // walking backwards handled as slow walk
    h.group.position.copy(p); h.group.rotation.set(0, this.yaw, 0);
    // walking backwards in tank mode: reverse leg phase
    if (inp.tank && my < -0.1) h.phase -= 2 * (hs / 1.35) * Math.PI * 2 * dt;
    h.ik = {};
    if (G.cameraMode === 'tp' && hs < 0.3 && this.grounded) { const cy = G.camYaw || 0; h.ik.lookAt = new THREE.Vector3(p.x + Math.sin(cy) * 10, p.y + 1.6, p.z + Math.cos(cy) * 10); }
    h.update(G.dt, G.time);
    if (this.grounded && !this.swimming) G.stats.walked += hs * G.dt;
    // grass push & doors
    G.grass.setPush(0, p.x, p.z, 0.8);
    // inside house?
    const b = G.chunks.insideBuilding(p.x, p.z);
    if (b && b !== this.inHouse && b.house) { G.stats.houses = (G.stats.houses || 0) + 1; G.stats.housesSet = G.stats.housesSet || new Set(); G.stats.housesSet.add(b); if (G.missions) G.missions.bump(); toast('🏠 وارد خانه شدی'); }
    this.inHouse = b;
  }

  // ---------------- seats (benches, chairs) ----------------
  sitOn(seat) { this.mode = 'seat'; this.seat = seat; this.human.setState('sit'); this.vel.set(0, 0, 0); toast('🪑 نشستی. برای بلند شدن دکمه را بزن.'); }
  updateSeat(dt) {
    const s = this.seat; const h = this.human;
    h.group.position.set(s.x, s.y - 0.48 + 0.04, s.z); h.group.rotation.set(0, s.rot, 0);
    h.update(dt, G.time); this.pos.set(s.x, s.y - 0.44, s.z); this.yaw = s.rot;
    if (G.input.mx || G.input.my || G.input.jump) this.standUp();
  }
  standUp() { const s = this.seat; this.mode = 'walk'; this.pos.set(s.x + Math.sin(s.rot) * 0.7, s.y - 0.4, s.z + Math.cos(s.rot) * 0.7); this.pos.y = groundAt(this.pos.x, this.pos.z, this.pos.y + 1); this.human.setState('ground'); this.seat = null; }

  // ---------------- interactions ----------------
  scanInteract() {
    let best = null, bd = 1e9; const p = this.pos;
    if (this.mode === 'vehicle') { best = { label: this.vehicle.isBike ? '🏍️ پیاده شو' : '🚪 پیاده شو', action: () => this.exitVehicle() }; }
    else if (this.mode === 'seat') best = { label: '🧍 بلند شو', action: () => this.standUp() };
    else if (this.mode === 'ride') best = this.ride && this.ride.canExit !== false ? { label: '⬅️ خروج', action: () => G.rides.exit() } : null;
    else if (this.mode === 'sand') best = null;
    else if (this.mode === 'walk' && !this.swimming) {
      for (const v of G.vehicles) {
        if (v.occupiedByPlayer || !v.group.visible) continue; const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
        if (d < (v.isBike ? 2.2 : 3.4) && Math.abs(v.pos.y - p.y) < 2 && d < bd && (v.parked || Math.abs(v.speed) < 1.5) && !v.tour) { bd = d; best = { label: (v.isBike ? '🏍️ سوار موتور شو' : '🚗 سوار ماشین شو'), action: () => this.enterVehicle(v) }; }
      }
      for (const it of G.interactables) {
        if (it.cond && !it.cond()) continue; const d = Math.hypot(it.x - p.x, it.z - p.z);
        if (d < it.r && Math.abs((it.y ?? p.y) - p.y) < 4 && d < bd) { bd = d; best = { label: (it.icon || '👉') + ' ' + it.label, action: it.action }; }
      }
      if (!best) {
        const ch = G.chunks.get(Math.floor(p.x / 120), Math.floor(p.z / 120));
        if (ch) for (const s of ch.seats) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < 1.4 && d < bd && Math.abs(s.y - p.y - 0.45) < 0.8) { bd = d; best = { label: '🪑 بنشین', action: () => this.sitOn(s) }; } }
      }
      if (!best && this.grounded && G.sand && G.sand.canStart(p)) best = { label: '🏰 ساختن با شن', action: () => G.sand.start(this) };
    }
    this.actTarget = best; setAction(best ? best.label : '');
    if (G.input.action && best) best.action();
  }

  // ---------------- vehicles ----------------
  enterVehicle(v) {
    if (v.driver && !v.parked) v.ejectDriver();
    this.vehicle = v; this.mode = 'vehicle'; v.occupiedByPlayer = true; v.parked = false; v.ai = null;
    v.seatDriver(this.human, true);
    G.ui.setMode(v.isBike ? 'bike' : 'car');
    if (G.audio) G.audio.door('car', v.pos.x, v.pos.z);
    G.banner(v.isBike ? '🏍️ سوار موتور شدی' : '🚗 سوار ماشین شدی', v.isBike ? 'گاز بده!' : (G.settings.gearMode === 'manual' ? 'دنده را روی جعبه‌دنده انتخاب کن' : 'دنده خودکار است'), 1800);
    if (G.missions) G.missions.bump();
  }
  exitVehicle() {
    const v = this.vehicle; if (!v) return;
    if (Math.abs(v.speed) > 4) { toast('🛑 اول سرعتت را کم کن!'); return; }
    const out = v.exitPoint(); v.unseatDriver(this.human); v.occupiedByPlayer = false; v.parked = true; v.throttle = 0;
    this.vehicle = null; this.mode = 'walk';
    G.scene.add(this.human.group);
    this.pos.set(out.x, groundAt(out.x, out.z, out.y + 1.5), out.z); this.vel.set(0, 0, 0); this.yaw = v.yaw;
    this.human.setState('ground'); this.human.setFirstPerson(G.cameraMode === 'fp');
    G.ui.setMode('walk');
    if (G.audio) G.audio.door('car', v.pos.x, v.pos.z);
  }
}
