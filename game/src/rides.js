// Rides & activities: Ferris wheel / coaster / cable car seats, guided jeep tours around the forest and mountain
// (a guide drives you and points out animals), timed race laps with checkpoints, motor boats, stadium football.
import * as THREE from 'three';
import { G } from './ctx.js';
import { Vehicle } from './vehicles.js';
import { Human, makeLook } from './human.js';
import { groundAt } from './physics.js';
import { heightAt } from './terrain.js';
import { localCoords, TOUR_R, REG } from './world.js';
import { setMode, toast, banner } from './ui.js';
import { clamp, damp, dampAngle, angleDiff, lerp } from './noise.js';
import { ANIMAL_NAMES } from './animals.js';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _t = new THREE.Vector3();

// shared camera for seated rides: first person from the head, or orbit around the seat
function seatCamera(cam, dt, dx, dy, rig, human, anchorQ, chaseYaw) {
  if (G.cameraMode === 'fp') {
    rig.lookYaw = clamp(rig.lookYaw - dx, -2.6, 2.6); rig.lookPitch = clamp(rig.lookPitch + dy, -0.7, 1.3);
    human.headWorld(_v); cam.position.copy(_v); cam.position.y += 0.07;
    _e.set(-rig.lookPitch, Math.PI + rig.lookYaw, 0, 'YXZ'); const lq = new THREE.Quaternion().setFromEuler(_e);
    cam.quaternion.copy(anchorQ).multiply(lq);
    human.lookY = clamp(rig.lookYaw, -1.2, 1.2) * 0.8; human.lookP = clamp(rig.lookPitch, -0.6, 0.8) * 0.75;
    G.camYaw = new THREE.Euler().setFromQuaternion(anchorQ, 'YXZ').y + rig.lookYaw;
  } else {
    rig.lookYaw -= dx; rig.lookPitch = clamp(rig.lookPitch + dy, -0.3, 1.2);
    human.headWorld(_v); const yaw = (chaseYaw ?? 0) + rig.lookYaw; const D = 6.5 * rig.zoom; const pitch = 0.25 + rig.lookPitch;
    const want = _t.set(_v.x - Math.sin(yaw) * Math.cos(pitch) * D, _v.y + Math.sin(pitch) * D, _v.z - Math.cos(yaw) * Math.cos(pitch) * D);
    rig.collide(_v, want); cam.position.copy(want); cam.lookAt(_v); G.camYaw = yaw;
  }
  rig.finish();
}

export class Rides {
  constructor() { this.active = null; this.race = null; this.balls = []; this.boats = []; this.stations = []; }
  player() { return G.player; }
  // ---------- generic seat on a moving object ----------
  attachRide(ride, duration = 60) {
    const p = G.player; if (p.mode !== 'walk') return;
    const h = p.human; this.back = p.pos.clone(); this.backYaw = p.yaw;
    ride.gondola.add(h.group); h.group.position.copy(ride.seatOffset); h.group.rotation.set(0, 0, 0); h.setState('sit'); h.w = { sit: 1 };
    h.group.position.y -= 0.48 - 0.04; ride.riding = true; G.stats.rides++; if (G.missions) G.missions.bump();
    p.mode = 'ride'; setMode('ride'); G.rides.rideObj = ride;
    const self = this; let t = 0;
    p.ride = {
      canExit: true,
      update(dt) { t += dt; h.ik = {}; h.update(dt, G.time); ride.gondola.getWorldPosition(p.pos); if (t > duration) self.exit(); },
      camera(cam, dt, dx, dy, rig) { ride.gondola.getWorldQuaternion(_q); seatCamera(cam, dt, dx, dy, rig, h, _q, new THREE.Euler().setFromQuaternion(_q, 'YXZ').y); },
      ride,
    };
    banner('🎢 ' + ride.name, 'لذت ببر! برای خروج دکمه را بزن', 2200);
  }
  exit() {
    const p = G.player; if (p.mode !== 'ride') return; const r = p.ride; p.ride = null;
    if (r && r.onExit) { r.onExit(); return; }
    const h = p.human; if (h.group.parent) h.group.parent.remove(h.group); G.scene.add(h.group);
    if (r && r.ride) r.ride.riding = false;
    const back = this.back || p.pos; p.pos.set(back.x, groundAt(back.x, back.z, back.y + 2), back.z); p.yaw = this.backYaw || 0;
    p.mode = 'walk'; h.setState('ground'); h.w = { ground: 1 }; h.setFirstPerson(G.cameraMode === 'fp'); setMode('walk');
  }
  // ---------- cable car ----------
  cable(ride, end) {
    if (ride.riding) return; ride.t = end; ride.dir = end === 0 ? 1 : -1;
    this.attachRide(ride, 1e9); G.player.ride.canExit = false; ride.riding = true;
    toast('🚡 تله‌کابین حرکت کرد…');
  }
  arrive(ride) {
    const p = G.player; if (!p.ride || p.ride.ride !== ride) return;
    const pt = ride.path.getPointAt(clamp(ride.t, 0, 1)); const end = ride.t > 0.5 ? 1 : 0; const dir = ride.path.getTangentAt(end ? 0.98 : 0.02);
    this.back = new THREE.Vector3(pt.x - dir.x * (end ? 1 : -1) * 6 + 3, 0, pt.z - dir.z * (end ? 1 : -1) * 6); this.back.y = heightAt(this.back.x, this.back.z) + 3;
    ride.riding = false; this.exit(); banner(end ? '🏔️ به ایستگاه بالا رسیدی' : '🚡 به ایستگاه پایین رسیدی', '', 2200);
  }
  // ---------- guided tours ----------
  addStation(f) { this.stations.push(f); G.interactables.push({ x: f.x, y: f.y, z: f.z, r: 6, chunk: f.chunk, label: f.region === 'forest' ? 'سوار جیپ تور جنگل شو' : 'سوار جیپ تور کوهستان شو', icon: '🚙', action: () => this.startTour(f) }); }
  startTour(f) {
    const p = G.player; if (p.mode !== 'walk' || this.tour) return;
    const lc = localCoords(f.x, f.z); const R = TOUR_R[f.region === 'forest' ? REG.FOREST : REG.MOUNTAIN] || 120;
    const v = new Vehicle('jeep', { color: 0x4a6a2a, seed: 31 }); v.tour = true;
    const a0 = Math.atan2(f.z - lc.cz, f.x - lc.cx);
    v.pos.set(lc.cx + Math.cos(a0) * R, 0, lc.cz + Math.sin(a0) * R); v.yaw = Math.atan2(-Math.sin(a0), Math.cos(a0)); v.ground(0.016);
    const guide = new Human(makeLook(77, 'hiker', 'm')); v.seatDriver(guide, false); v.near = true;
    this.back = p.pos.clone(); this.backYaw = p.yaw;
    const h = p.human; v.addPassenger(h, 1); v.passengers = v.passengers.filter((x) => x !== h); // player sits in front passenger seat (updated by us)
    h.setFirstPerson(G.cameraMode === 'fp');
    p.mode = 'ride'; setMode('ride'); G.stats.tours++; if (G.missions) G.missions.bump();
    const self = this; let ang = a0, done = 0, talkT = 3, pauseT = 0; const seen = new Set();
    G.lastTour = v;
    banner(f.region === 'forest' ? '🦁 تور جنگل شروع شد' : '🏔️ تور کوهستان شروع شد', 'راهنما تو را دور ' + (f.region === 'forest' ? 'جنگل' : 'کوه') + ' می‌چرخاند. می‌توانی به اطراف نگاه کنی.', 3500);
    const lines = f.region === 'forest' ? ['به جنگل خوش آمدی! کمربندت را ببند 🙂', 'این درخت‌ها صدها سال عمر دارند.', 'صدای گنجشک‌ها را می‌شنوی؟ روی شاخه‌ها نشسته‌اند.', 'شیرها معمولاً عصرها استراحت می‌کنند.', 'آرام باش، حیوانات به ما عادت دارند.'] : ['به کوهستان خوش آمدی! منظره را ببین ⛰️', 'قله بیش از ۱۸۰ متر ارتفاع دارد.', 'با تجهیزات کوهنوردی می‌توانی از صخره‌ها بالا بروی.', 'تله‌کابین تو را تا قله می‌برد.', 'هوا آن بالا سردتر است و برف دارد.'];
    let li = 0;
    this.tour = { v, guide };
    p.ride = {
      canExit: true,
      update(dt) {
        // guide drives along the ring, slows for animals
        const tgtAng = ang + 14 / R; const tx = lc.cx + Math.cos(tgtAng) * R, tz = lc.cz + Math.sin(tgtAng) * R;
        const alpha = angleDiff(v.yaw, Math.atan2(tx - v.pos.x, tz - v.pos.z));
        v.steer = clamp(Math.atan2(2 * v.wb * Math.sin(alpha), 14) / 0.5, -1, 1);
        const cur = Math.atan2(v.pos.z - lc.cz, v.pos.x - lc.cx); const dA = angleDiff(ang, cur); if (dA > 0) { ang = cur; done += dA; }
        const an = G.animals ? G.animals.nearest(v.pos.x, v.pos.z, 35) : null;
        if (an && !seen.has(an) && pauseT <= 0) { seen.add(an); pauseT = 5; toast(`🗣️ راهنما: «ببین! یک ${an.s.name} آنجاست!»`, 3000); }
        if (pauseT > 0) pauseT -= dt;
        const target = pauseT > 0 ? 1.5 : 7.5;
        const err = target - v.speed; v.throttle = clamp(err * 0.4, 0, 1); v.brake = clamp(-err * 0.3, 0, 1); v.handbrake = false;
        if (v.gear < 1 && !v.shift) v.requestGear(1); else if (!v.shift && v.rpm > 4800 && v.gear < 3) v.requestGear(v.gear + 1); else if (!v.shift && v.rpm < 1600 && v.gear > 1) v.requestGear(v.gear - 1);
        v.physics(dt);
        // player seated as passenger
        h.ik = {}; h.update(dt, G.time); p.pos.copy(v.pos); p.yaw = v.yaw;
        talkT -= dt; if (talkT <= 0) { talkT = 14; toast('🗣️ راهنما: «' + lines[li++ % lines.length] + '»', 3500); }
        if (done > Math.PI * 2 - 0.1) { toast('🗣️ راهنما: «تور تمام شد. امیدوارم لذت برده باشی!»', 3000); self.exit(); }
      },
      camera(cam, dt, dx, dy, rig) { v.group.getWorldQuaternion(_q); seatCamera(cam, dt, dx, dy, rig, h, _q, v.yaw); },
      onExit() {
        const vv = v; const out = vv.exitPoint(); if (h.group.parent) h.group.parent.remove(h.group); G.scene.add(h.group);
        // passenger side exit
        const px = vv.pos.x - Math.cos(vv.yaw) * (vv.W / 2 + 0.8), pz = vv.pos.z + Math.sin(vv.yaw) * (vv.W / 2 + 0.8);
        p.pos.set(px, groundAt(px, pz, vv.pos.y + 2), pz); p.mode = 'walk'; h.setState('ground'); h.w = { ground: 1 }; setMode('walk'); h.setFirstPerson(G.cameraMode === 'fp'); void out;
        setTimeout(() => { if (vv.driver) { vv.driver.dispose(); vv.driver = null; } vv.dispose(); }, 200);
        self.tour = null;
      },
    };
  }
  // ---------- race ----------
  startRace(curve) {
    const p = G.player; if (!p.vehicle || this.race) return;
    const cps = []; for (let k = 1; k <= 12; k++) { const u = (0.1 + k / 12) % 1; cps.push(curve.getPointAt(u)); }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6, 0.35, 8, 40), new THREE.MeshBasicMaterial({ color: 0x40ff90, transparent: true, opacity: 0.75 })); G.scene.add(ring);
    this.race = { cps, i: 0, t: -3, ring, curve, cd: 3 };
    banner('🏁 مسابقه زمانی', 'از همه‌ی حلقه‌های سبز رد شو!', 2000);
  }
  updateRace(dt) {
    const R = this.race; if (!R) return; const p = G.player;
    if (!p.vehicle) { this.endRace('🚫 مسابقه لغو شد'); return; }
    R.t += dt;
    if (R.t < 0) { const c = Math.ceil(-R.t); if (c !== R.cd) { R.cd = c; banner(String(c), '', 700); if (G.audio) G.audio.ui('click'); } }
    else if (R.cd > 0) { R.cd = 0; banner('برو! 🚀', '', 800); if (G.audio) G.audio.ui('gear'); }
    const cp = R.cps[R.i]; const y = heightAt(cp.x, cp.z) + 3; R.ring.position.set(cp.x, y, cp.z); const tg = R.curve.getTangentAt(((0.1 + (R.i + 1) / 12) % 1)); R.ring.rotation.set(0, Math.atan2(tg.x, tg.z), 0);
    G.markers = [{ x: cp.x, z: cp.z, col: '#40ff90' }];
    if (R.t >= 0 && Math.hypot(p.vehicle.pos.x - cp.x, p.vehicle.pos.z - cp.z) < 9) { R.i++; if (G.audio) G.audio.ui('click'); if (R.i >= R.cps.length) { const t = R.t; G.stats.lapBest = G.stats.lapBest ? Math.min(G.stats.lapBest, t) : t; this.endRace(`🏆 زمان دور: ${t.toFixed(2)} ثانیه`, `بهترین: ${G.stats.lapBest.toFixed(2)}`); if (G.missions) G.missions.bump(); } }
    this.raceText = R.t >= 0 ? `🏁 ${R.t.toFixed(1)} ث · حلقه ${R.i + 1}/${R.cps.length}` : '';
  }
  endRace(msg, sub = '') { const R = this.race; if (!R) return; G.scene.remove(R.ring); R.ring.geometry.dispose(); this.race = null; G.markers = []; this.raceText = ''; banner(msg, sub, 3000); if (G.audio) G.audio.ui('mission'); }
  // ---------- boats ----------
  addBoat(f, chunk) {
    const g = new THREE.Group(); const hull = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 4), new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4 })); hull.position.y = 0.1; hull.geometry.translate(0, 0, 0);
    const pos = hull.geometry.attributes.position; for (let i = 0; i < pos.count; i++) { const z = pos.getZ(i), y = pos.getY(i); if (z > 1) pos.setX(i, pos.getX(i) * (1 - (z - 1) * 0.9)); if (y < 0) pos.setX(i, pos.getX(i) * 0.75); } hull.geometry.computeVertexNormals();
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 3.2), new THREE.MeshStandardMaterial({ color: 0x1a60c0 })); stripe.position.set(0, 0.25, -0.3);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.5), new THREE.MeshStandardMaterial({ color: 0x8a5a30 })); seat.position.set(0, 0.35, -0.8);
    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 0.35), new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.5, roughness: 0.4 })); motor.position.set(0, 0.45, -2.1);
    g.add(hull, stripe, seat, motor); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); G.scene.add(g);
    const b = { g, x: f.x, z: f.z, yaw: Math.random() * 6, speed: 0, chunk, seatY: 0.42 };
    this.boats.push(b);
    G.interactables.push({ get x() { return b.x; }, get z() { return b.z; }, r: 4.5, chunk, label: 'سوار قایق موتوری شو', icon: '🚤', action: () => this.rideBoat(b), cond: () => !b.riding });
    return b;
  }
  removeChunk(key) { for (const b of this.boats) if (b.chunk === key && !b.riding) G.scene.remove(b.g); this.boats = this.boats.filter((b) => b.chunk !== key || b.riding); this.balls = this.balls.filter((b) => { if (b.chunk === key) { G.scene.remove(b.mesh); return false; } return true; }); this.stations = this.stations.filter((s) => s.chunk !== key); }
  rideBoat(b) {
    const p = G.player; if (p.mode !== 'walk') return; const h = p.human; b.riding = true;
    b.g.add(h.group); h.group.position.set(0, b.seatY - 0.44, -0.8); h.group.rotation.set(0, 0, 0); h.setState('sit'); h.w = { sit: 1 };
    p.mode = 'ride'; setMode('ride'); banner('🚤 قایق موتوری', 'با دکمه‌های حرکت قایق را برانی', 2000); G.stats.boat = true; if (G.missions) G.missions.bump();
    const self = this;
    p.ride = {
      canExit: true,
      update(dt) {
        const inp = G.input; const thr = inp.my; b.speed = damp(b.speed, thr * 11, thr ? 0.8 : 0.5, dt); b.yaw -= inp.mx * dt * 1.2 * clamp(Math.abs(b.speed) / 4, 0.3, 1) * Math.sign(b.speed || 1);
        const nx = b.x + Math.sin(b.yaw) * b.speed * dt, nz = b.z + Math.cos(b.yaw) * b.speed * dt; const ws = G.water.surfaceAt(nx, nz);
        if (ws && ws.y - heightAt(nx, nz) > 0.45) { b.x = nx; b.z = nz; } else b.speed *= -0.3;
        if (Math.abs(b.speed) > 2 && G.particles && Math.random() < 0.7) { G.particles.emit('splash', b.x - Math.sin(b.yaw) * 2.2, (ws ? ws.y : 0), b.z - Math.cos(b.yaw) * 2.2, -Math.sin(b.yaw) * 2, 1.5, -Math.cos(b.yaw) * 2, 2, 0.4); if (Math.random() < 0.2) G.water.ripple(b.x, b.z, 3); }
        if (G.audio) G.audio.engine({ rpm: 1200 + Math.abs(b.speed) * 400, throttle: Math.abs(thr), isBike: true, nitroOn: false, slip: 0, speed: b.speed, air: false }, dt);
        h.ik = {}; h.update(dt, G.time); p.pos.set(b.x, b.g.position.y, b.z); p.yaw = b.yaw;
        if (h.soak && Math.abs(b.speed) > 6 && Math.random() < dt) h.soak(0.3);
      },
      camera(cam, dt, dx, dy, rig) { b.g.getWorldQuaternion(_q); seatCamera(cam, dt, dx, dy, rig, h, _q, b.yaw); },
      onExit() {
        b.riding = false; if (h.group.parent) h.group.parent.remove(h.group); G.scene.add(h.group);
        // step out to the side (may be into the water — you can swim)
        const px = b.x + Math.cos(b.yaw) * 1.6, pz = b.z - Math.sin(b.yaw) * 1.6; p.pos.set(px, Math.max(groundAt(px, pz, 50), (G.water.surfaceAt(px, pz)?.y ?? -9) - 1.2), pz);
        p.mode = 'walk'; h.setState('ground'); h.w = { ground: 1 }; setMode('walk'); h.setFirstPerson(G.cameraMode === 'fp');
      },
    };
  }
  updateBoats(dt) {
    const w = {}; for (const b of this.boats) {
      const ws = G.water.surfaceAt(b.x, b.z, w); const y = ws ? ws.y : heightAt(b.x, b.z);
      // pitch/roll from the wave field
      const f = G.water.surfaceAt(b.x + Math.sin(b.yaw) * 1.5, b.z + Math.cos(b.yaw) * 1.5), s = G.water.surfaceAt(b.x + Math.cos(b.yaw) * 0.8, b.z - Math.sin(b.yaw) * 0.8);
      const pitch = f ? Math.atan2(f.y - y, 1.5) : 0, roll = s ? Math.atan2(s.y - y, 0.8) : 0;
      b.g.position.set(b.x, y + 0.02, b.z); b.g.quaternion.setFromEuler(_e.set(-pitch - (b.riding ? clamp(b.speed / 40, -0.1, 0.12) : 0), b.yaw, roll, 'YXZ'));
      if (!b.riding) { b.speed = damp(b.speed, 0, 1, dt); b.x += (ws ? ws.vx : 0) * dt * 0.05; b.z += (ws ? ws.vz : 0) * dt * 0.05; }
    }
  }
  // ---------- football ----------
  addBall(f, chunk) {
    const tex = document.createElement('canvas'); tex.width = 128; tex.height = 64; const x = tex.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 64); x.fillStyle = '#111';
    for (let i = 0; i < 10; i++) { x.beginPath(); const cx = (i * 29) % 128, cy = (i * 17) % 64; for (let a = 0; a < 5; a++) x.lineTo(cx + Math.cos(a * 1.2566) * 8, cy + Math.sin(a * 1.2566) * 8); x.fill(); }
    const t = new THREE.CanvasTexture(tex); t.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 12), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 })); mesh.castShadow = true; G.scene.add(mesh);
    const b = { mesh, home: new THREE.Vector3(f.x, f.y, f.z), p: new THREE.Vector3(f.x, f.y, f.z), v: new THREE.Vector3(), goals: f.goals, onGoal: f.onGoal, chunk, score: [0, 0], cool: 0 };
    this.balls.push(b); return b;
  }
  updateBalls(dt) {
    const pl = G.player;
    for (const b of this.balls) {
      b.cool -= dt;
      b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt);
      const g = groundAt(b.p.x, b.p.z, b.p.y + 0.5) + 0.22;
      if (b.p.y < g) { b.p.y = g; if (b.v.y < -1.5) b.v.y = -b.v.y * 0.55; else b.v.y = 0; b.v.x *= Math.exp(-dt * 0.9); b.v.z *= Math.exp(-dt * 0.9); }
      // kicks from the player on foot or vehicles
      const kick = (x, z, vx, vz, r, power) => { const dx = b.p.x - x, dz = b.p.z - z; const d = Math.hypot(dx, dz); if (d < r && d > 0.01) { const sp = Math.max(Math.hypot(vx, vz), 2); b.v.x = dx / d * sp * power + vx * 0.5; b.v.z = dz / d * sp * power + vz * 0.5; b.v.y = sp * 0.35 * power; b.p.x = x + dx / d * r; b.p.z = z + dz / d * r; if (G.audio) G.audio.land(3); } };
      if (pl.mode === 'walk') kick(pl.pos.x, pl.pos.z, pl.vel.x, pl.vel.z, 0.55, G.input.run ? 2.2 : 1.6);
      for (const v of G.vehicles) if (Math.abs(v.speed) > 0.5 && Math.abs(v.pos.x - b.p.x) < 4 && Math.abs(v.pos.z - b.p.z) < 4) kick(v.pos.x, v.pos.z, Math.sin(v.yaw) * v.speed, Math.cos(v.yaw) * v.speed, v.radius + 0.5, 1.1);
      // goals
      if (b.cool <= 0) for (let k = 0; k < b.goals.length; k++) { const gl = b.goals[k]; if (Math.abs(b.p.x - gl.x) < 1.2 && Math.abs(b.p.z - gl.z) < 3.6 && b.p.y < 2.6) {
        b.score[k]++; b.cool = 3; G.stats.goals++; G.stadiumCheer.value = 1; banner('⚽ گل!', `${b.score[0]} - ${b.score[1]}`, 2500); if (G.audio) G.audio.ui('goal'); if (G.particles) G.particles.emit('confetti', b.p.x, b.p.y + 2, b.p.z, 0, 5, 0, 60, 3); if (b.onGoal) b.onGoal(b.score); if (G.missions) G.missions.bump();
        setTimeout(() => { b.p.copy(b.home); b.v.set(0, 0, 0); }, 1500);
      } }
      b.mesh.position.copy(b.p); const sp = Math.hypot(b.v.x, b.v.z); if (sp > 0.05) { b.mesh.rotation.x += b.v.z * dt / 0.22; b.mesh.rotation.z -= b.v.x * dt / 0.22; }
    }
    if (G.stadiumCheer.value > 0) G.stadiumCheer.value = Math.max(0, G.stadiumCheer.value - dt * 0.2);
  }
  update(dt) { this.updateRace(dt); this.updateBoats(dt); this.updateBalls(dt); }
}
