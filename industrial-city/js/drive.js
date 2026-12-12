import { THREE, G, PI, clamp, damp, angDiff } from './core.js';
import { Forklift, FORK_Z } from './logistics.js';
import { MovingCar, placeColliders, syncColliders } from './cars.js';
import { isFree } from './physics.js';
import { Audio } from './audio.js';
import { emit, FX } from './particles.js';
import { TERRAIN, terrainAt } from './terrain.js';
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1]];

// ---------------------------------------------------------------------------------------------
// Vehicles the player can drive: a forklift (with forks that pick up and set down pallets) and a
// car. The stick or WASD steers and drives; the vehicle's footprint is checked against everything
// solid in the zone, so it stops at walls, containers, parked cars and people.
// ---------------------------------------------------------------------------------------------
const _v = new THREE.Vector3();
export const NOCTL = { x: 0, y: 0, up: false, down: false, brake: false };

// does a box on the ground (centre, yaw, half sizes, height range) touch a collider?
export function boxHit(cx, cz, yaw, hx, hz, y0, y1, own, skip) {
  const c0 = Math.cos(yaw), s0 = Math.sin(yaw), R = Math.hypot(hx, hz);
  for (const c of G.colliders) {
    if (own && own.has(c)) continue;
    if (c.y1 < y0 + 0.28 || c.y0 > y1) continue; // low kerbs, things overhead
    if (skip && skip(c)) continue;
    const dx = c.x - cx, dz = c.z - cz;
    if (Math.abs(dx) > c.br + R || Math.abs(dz) > c.br + R) continue;
    if (c.t === 1) {
      const lx = dx * c0 - dz * s0, lz = dx * s0 + dz * c0;
      const qx = clamp(lx, -hx, hx), qz = clamp(lz, -hz, hz);
      if ((lx - qx) ** 2 + (lz - qz) ** 2 < c.r * c.r) return c;
      continue;
    }
    let sep = false;
    for (let k = 0; k < 4; k++) {
      const nx = k === 0 ? c0 : k === 1 ? s0 : k === 2 ? c.c : c.s;
      const nz = k === 0 ? -s0 : k === 1 ? c0 : k === 2 ? -c.s : c.c;
      const ra = hx * Math.abs(c0 * nx - s0 * nz) + hz * Math.abs(s0 * nx + c0 * nz);
      const rb = c.hx * Math.abs(c.c * nx - c.s * nz) + c.hz * Math.abs(c.s * nx + c.c * nz);
      if (Math.abs(dx * nx + dz * nz) > ra + rb) { sep = true; break; }
    }
    if (!sep) return c;
  }
  return null;
}
// a coworker standing where the box would go
function personIn(cx, cz, yaw, hx, hz, skip) {
  const c0 = Math.cos(yaw), s0 = Math.sin(yaw);
  for (const w of G.npcs) {
    if (w.seated || w.vehicle || w.seq || (skip && skip(w))) continue;
    const dx = w.pos.x - cx, dz = w.pos.z - cz, lx = dx * c0 - dz * s0, lz = dx * s0 + dz * c0;
    if (Math.abs(lx) < hx + 0.32 && Math.abs(lz) < hz + 0.32 && w.pos.y < 1.6) return w;
  }
  return null;
}

export class Drivable {
  constructor(K, g, o) {
    this.K = K; this.g = g; this.o = o;
    this.speed = 0; this.steer = 0; this.ctl = null; this.player = null; this.exitReq = false;
    this.own = new Set(); this.bumpT = 0; this.sayT = 0; this.beepT = 0; this.yawRate = 0;
    (K.drivables || (K.drivables = [])).push(this);
  }
  get kind() { return this.o.kind; }
  // footprint boxes in the vehicle's own space: {x, z, hx, hz, y0, y1, skip}
  boxes() { return this.o.boxes; }
  // esc: things the vehicle already overlaps (a car that drove into its side, a worker who walked
  // into it); those don't block a move that takes the vehicle away from them, so it never locks up
  blocked(x, z, yaw, esc) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const away = esc && ((o) => esc.set.has(o) && (esc.all || Math.hypot(o.x - x, o.z - z) > Math.hypot(o.x - esc.x0, o.z - esc.z0) + 1e-4));
    const pAway = esc && ((w) => away(w) || (esc.set.has(w) && !esc.all && Math.hypot(w.pos.x - x, w.pos.z - z) > Math.hypot(w.pos.x - esc.x0, w.pos.z - esc.z0)));
    for (const b of this.boxes()) {
      const bx = x + b.x * c + b.z * s, bz = z - b.x * s + b.z * c;
      const skip = esc ? (q) => away(q) || (b.skip ? b.skip(q) : false) : b.skip;
      const hit = boxHit(bx, bz, yaw, b.hx, b.hz, b.y0, b.y1, this.own, skip);
      if (hit) return hit;
      if (b.people !== false) { const w = personIn(bx, bz, yaw, b.hx, b.hz, esc ? pAway : null); if (w) return w; }
      // a hillside: wheels do not climb it (rolling back down off one is fine)
      if (TERRAIN.list.length && !this.air) {
        const g = this.g, c1 = Math.cos(g.rotation.y), s1 = Math.sin(g.rotation.y);
        const ox = g.position.x + b.x * c1 + b.z * s1, oz = g.position.z - b.x * s1 + b.z * c1;
        for (const [u, v] of CORNERS) {
          const px = bx + u * b.hx * c + v * b.hz * s, pz = bz - u * b.hx * s + v * b.hz * c, t = terrainAt(px, pz, 1);
          if (t <= 0.45) continue;
          const qx = ox + u * b.hx * c1 + v * b.hz * s1, qz = oz - u * b.hx * s1 + v * b.hz * c1;
          if (t > terrainAt(qx, qz, 1) - 0.01) return { x: px, z: pz, terrain: true };
        }
      }
    }
    return null;
  }
  // everything overlapping the vehicle where it stands now
  overlapping() {
    const g = this.g, set = new Set(), esc = { set, all: true };
    for (let k = 0; k < 8; k++) { const h = this.blocked(g.position.x, g.position.z, g.rotation.y, esc); if (!h) break; set.add(h); }
    return set;
  }
  physics(dt) {
    const o = this.o, c = this.ctl || NOCTL, v = this.speed;
    const thr = this.player && !this.exitReq ? c.y : 0;
    const brake = c.brake || this.exitReq;
    let a;
    if (this.drifting) a = Math.abs(thr) > 0.05 && thr * v > 0 ? thr * o.accel * 0.55 : -Math.sign(v) * 2.4;
    else if (brake) a = -Math.sign(v) * o.brake;
    else if (thr * v < -0.05) a = thr * o.brake;
    else if (Math.abs(thr) < 0.05) a = -Math.sign(v) * o.roll;
    else a = thr * o.accel;
    let nv = v + a * dt;
    if ((brake || Math.abs(thr) < 0.05) && Math.sign(nv) !== Math.sign(v)) nv = 0;
    // nitro: a push forward and a higher top speed for a few seconds; after it, the extra speed bleeds off
    const nit = this.nitroT > 0;
    if (nit) { this.nitroT -= dt; if (nv > -0.5) nv += 11 * dt; }
    nv = clamp(nv, -o.vrev, nit ? o.vmax * 1.8 : Math.max(o.vmax, Math.min(nv, v - 5 * dt)));
    this.speed = nv;
    const want = (this.player ? -c.x : 0) * o.steerMax / (1 + Math.abs(nv) * o.steerFade);
    this.steer = damp(this.steer, want, 7, dt);
    const g = this.g, yaw0 = g.rotation.y, n = Math.max(1, Math.ceil((Math.abs(nv) * dt) / 0.2));
    let esc = null;
    for (let i = 0; i < n; i++) {
      const h = dt / n;
      const yaw = g.rotation.y + (nv * Math.tan(this.steer) / o.wheelbase) * h * (this.drifting ? 1.6 : 1);
      // drifting: the car points into the turn while it still travels the old way, catching up slowly
      this.slip = this.drifting ? this.slip + angDiff(this.slip, yaw) * (1 - Math.exp(-h * 2.2)) : yaw;
      const x = g.position.x + Math.sin(this.slip) * nv * h, z = g.position.z + Math.cos(this.slip) * nv * h;
      let hit = Math.abs(nv) > 0.001 ? this.blocked(x, z, yaw, esc) : null;
      // already stuck in something where it stands? then moving out of it is allowed
      if (hit && !esc) {
        const set = this.overlapping();
        if (set.size) { esc = { set, x0: g.position.x, z0: g.position.z }; hit = this.blocked(x, z, yaw, esc); }
      }
      if (hit) { this.bump(hit, nv); break; }
      g.position.x = x; g.position.z = z; g.rotation.y = yaw;
      if (esc) { esc.x0 = x; esc.z0 = z; }
    }
    this.yawRate = angDiff(yaw0, g.rotation.y) / Math.max(dt, 1e-3);
    if (this.player && Math.abs(this.speed) < 0.05 && this.exitReq) this.finishExit();
  }
  bump(hit, v) {
    this.speed = -v * 0.15; this.drifting = false; this.slip = this.g.rotation.y;
    if (this.player && Math.abs(v) > 11 && G.game && G.game.tricks && G.game.tricks.C) G.game.tricks.bail('تصادف!');
    if (Math.abs(v) > 1.6 && G.t > this.bumpT) {
      this.bumpT = G.t + 0.4;
      Audio.play('land', clamp(Math.abs(v) / 8, 0.3, 1));
      const fx = Math.sin(this.g.rotation.y) * Math.sign(v);
      emit.dust(this.g.position.x + fx * 1.5, 0.2, this.g.position.z + Math.cos(this.g.rotation.y) * Math.sign(v) * 1.5, 6, 0.8);
    }
    if (hit.say && G.t > this.sayT) { this.sayT = G.t + 4; hit.say(['هی! مواظب باش!', 'آرام‌تر برو!', 'نزدیک بود بزنی!'][Math.floor(Math.random() * 3)]); }
  }
  near(p) { return Math.hypot(p.pos.x - this.g.position.x, p.pos.z - this.g.position.z) < this.o.reach && p.pos.y < 1.2; }
  enter(p) {
    this.player = p; this.exitReq = false;
    p.drive = this; p.cancelWork(); p.emote = null; p.action = null; p.vel.set(0, 0, 0);
    const s = this.o.seat;
    this.g.add(p.root); p.root.position.set(s.x, s.y, s.z); p.root.rotation.set(0, 0, 0); p.root.scale.setScalar(s.s || 1);
    Audio.play('door', 0.5); Audio.engine(true, 0);
    G.ui && G.ui.driveHud(true, this.kind);
    this.onEnter && this.onEnter(p);
  }
  // ask to get out: brakes first, then steps out on a free side
  requestExit() { this.exitReq = true; if (Math.abs(this.speed) < 0.05) this.finishExit(); }
  finishExit(force = false) {
    const p = this.player; if (!p) return true;
    const g = this.g, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), e = this.o.exitX;
    let spot = null;
    for (const [lx, lz] of [[e, this.o.seat.z], [-e, this.o.seat.z], [e, -1.6], [-e, -1.6], [0, -this.o.back], [e + 0.8, 0], [-e - 0.8, 0]]) {
      const x = g.position.x + lx * c + lz * s, z = g.position.z - lx * s + lz * c;
      if (isFree(x, z, 0.34)) { spot = [x, z]; break; }
    }
    if (!spot && !force) { this.exitReq = false; Audio.play('deny'); G.ui && G.ui.toast('اینجا جای پیاده شدن نیست؛ کمی جابه‌جا شو.', '', null, 2400); return false; }
    if (!spot) spot = [g.position.x + e * c, g.position.z - e * s];
    this.player = null; this.exitReq = false; this.speed = 0; this.ctl = null;
    p.drive = null; p.root.scale.setScalar(1);
    p.place(spot[0], 0, spot[1], g.rotation.y);
    Audio.engine(false); Audio.play('door', 0.5);
    G.ui && G.ui.driveHud(false);
    this.onExit && this.onExit(p);
    return true;
  }
  horn() { const gh = (this.kind === 'car' || this.kind === 'bike') && G.save.garage && G.save.garage.horn; Audio.play(gh && gh !== 'std' ? gh : 'horn', this.kind === 'fork' ? 0.6 : 1); for (const w of G.npcs) if (!w.vehicle && Math.hypot(w.pos.x - this.g.position.x, w.pos.z - this.g.position.z) < 9 && Math.random() < 0.5) w.say && w.say('باشه، رد شو!'); }
  // the driver: posed at the wheel, world position kept for everything that looks at the player
  carry(dt) {
    const p = this.player; if (!p) return;
    p.hum.update(dt, { sit: 1, drive: true, grounded: true, lookYaw: clamp(-this.steer * 0.8, -0.6, 0.6) + (this.speed < -0.3 ? 1.6 : 0) });
    p.root.getWorldPosition(p.pos);
    p.facing = this.g.rotation.y;
    Audio.engine(true, clamp(Math.abs(this.speed) / this.o.vmax, 0, 1) * 0.9 + (this.ctl && Math.abs(this.ctl.y) > 0.1 ? 0.1 : 0));
  }
  get pos() { return this.g.position; }
  // nitro (N): 2.5 s of flames; the bottle fills again in 8 s
  nitro() {
    if ((this.nCharge ?? 1) < 1 || !this.player || !this.o.exhaust) { Audio.play('deny'); return; }
    this.nCharge = 0; this.nitroT = 2.5; Audio.play('whoosh'); Audio.play('boom', 0.25);
    G.game && G.game.shake(0.35); G.game && G.game.achieve('nitro');
    G.save.stats.nitro = (G.save.stats.nitro || 0) + 1;
    G.game && G.game.tricks && G.game.tricks.add('nitro');
  }
  // blue-orange flames from the exhausts while the nitro burns; recharging
  nitroFx(dt) {
    this.nCharge = Math.min(1, (this.nCharge ?? 1) + dt / 8);
    if (!(this.nitroT > 0)) return;
    const g = this.g, s = Math.sin(g.rotation.y), c = Math.cos(g.rotation.y);
    for (const [ex, ey, ez] of this.o.exhaust) {
      const x = g.position.x + s * ez + c * ex, z = g.position.z + c * ez - s * ex;
      for (let i = 0; i < 2; i++) FX.add.spawn(x, ey, z, -s * 9 + (Math.random() - 0.5), Math.random() * 0.6, -c * 9 + (Math.random() - 0.5), 0.18, 0.5, 0.05, i ? 0.4 : 1, i ? 0.6 : 0.55, i ? 1 : 0.15, 0.95, 1, 0);
    }
  }
  // drift: brake while steering hard at speed; it lasts while the wheel is held over
  driftCtl(dt) {
    const c = this.ctl || NOCTL;
    if (!this.player) { this.drifting = false; return; }
    if (!this.drifting && c.brake && Math.abs(c.x) > 0.3 && this.speed > 7) { this.drifting = true; this.slip = this.g.rotation.y; Audio.play('screech'); }
    else if (this.drifting && (Math.abs(c.x) < 0.12 || this.speed < 4.5)) this.drifting = false;
    if (!this.drifting) return;
    const ang = Math.abs(angDiff(this.slip ?? this.g.rotation.y, this.g.rotation.y));
    G.game && G.game.tricks && G.game.tricks.hold('drift', dt, 0.5 + Math.min(1.5, ang * 2.5));
    if ((this.scrT = (this.scrT || 0) - dt) <= 0) { this.scrT = 0.32; Audio.play('screech', 0.7); }
    G.save.stats.driftT = (G.save.stats.driftT || 0) + dt;
    if (G.save.stats.driftT > 20) G.game && G.game.achieve('drift');
    const g = this.g, s = Math.sin(g.rotation.y), cc = Math.cos(g.rotation.y), back = this.o.rearAxle ?? -1.35;
    for (const k of this.o.rearWheels || [-0.8, 0.8]) {
      const x = g.position.x + s * back + cc * k, z = g.position.z + cc * back - s * k;
      if (Math.random() < 0.7) FX.smoke.spawn(x, 0.25, z, (Math.random() - 0.5) * 1.5, 0.6 + Math.random(), (Math.random() - 0.5) * 1.5, 1.2 + Math.random(), 0.5, 2.6, 0.85, 0.85, 0.87, 0.4, 1.4, -0.25);
      G.game && G.game.skids && G.game.skids.add(x, z, g.rotation.y);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// forklift: up / down lift the forks; forks rising under a pallet pick it up, forks lowered to
// the floor set it down
export class PlayerForklift extends Drivable {
  constructor(K, x, z, yaw, color = 0xff8a1f) {
    const F = new Forklift(K, x, z, yaw, color);
    super(K, F.g, { kind: 'fork', name: 'لیفتراک', vmax: 4.4, vrev: 2.6, accel: 2.6, brake: 7, roll: 3, steerMax: 0.75, steerFade: 0.06, wheelbase: 1.4, reach: 2.4, exitX: 1.05, back: 2.3, camDist: 6.4, camH: 2.75, seat: { x: 0, y: 0.64, z: 0.17 } });
    this.F = F; this.color = color; F.driver.root.visible = false; F.idle = true;
    for (const c of F.cols) this.own.add(c);
    this.liftSnd = 0;
    this.body = { x: 0, z: -0.2, hx: 0.6, hz: 1.23, y0: 0, y1: 2.4 };
    this.fork = { x: 0, z: FORK_Z, hx: 0.5, hz: 0.6, y0: 0, y1: 0.05, people: true };
    K.anim.push((dt) => this.update(dt));
  }
  boxes() {
    const F = this.F, f = this.fork;
    f.y0 = F.lift; f.y1 = F.lift + (F.load ? F.load.height : 0.06);
    // empty forks near the floor slide in under pallets
    f.skip = !F.load && F.lift < 0.12 ? (c) => c.tag === 'pallet' : null;
    return [this.body, f];
  }
  forkPoint(out = _v) { const g = this.g; return out.set(g.position.x + Math.sin(g.rotation.y) * FORK_Z, this.F.lift, g.position.z + Math.cos(g.rotation.y) * FORK_Z); }
  palletOnForks() {
    const fp = this.forkPoint(), yaw = this.g.rotation.y;
    for (const pal of this.K.jobPallets || []) {
      if (pal.onForks) continue;
      const P = pal.group.position;
      const err = Math.abs(angDiff(yaw, pal.group.rotation.y));
      if (Math.hypot(P.x - fp.x, P.z - fp.z) < 0.5 && Math.min(err, PI - err) < 0.35) return pal;
    }
    return null;
  }
  update(dt) {
    const F = this.F, g = this.g, c = this.ctl || NOCTL;
    const drv = !!this.player;
    this.physics(dt);
    // forks
    const up = drv && c.up, dn = drv && c.down;
    const prev = F.lift;
    if (up) F.lift = Math.min(1.9, F.lift + 0.5 * dt);
    else if (dn) F.lift = Math.max(0, F.lift - 0.55 * dt);
    if ((up || dn) && G.t > this.liftSnd && F.lift !== prev) { this.liftSnd = G.t + 0.45; Audio.play('hydraulic', 0.7); }
    F.liftTo = F.lift;
    if (up && !F.load && F.lift > 0.03 && F.lift < 0.25) {
      const pal = this.palletOnForks();
      if (pal) { F.attach(pal); pal.onForks = true; Audio.play('clank'); this.onPick && this.onPick(pal); }
    }
    if (dn && F.load && F.lift <= 0.001) this.setDown();
    F.car.position.y = F.lift;
    const lc = F.loadCol; lc.y0 = F.lift; lc.y1 = F.lift + (F.load ? F.load.height : 0.05);
    // wheels: drive wheels at the front, steering at the back
    for (const w of F.wheels) { w.g.rotation.x += (this.speed * dt) / w.r; if (w.rear) w.g.rotation.y = -this.steer; }
    F.steer.rotation.z = -this.steer * 3;
    F.beacon.visible = drv ? Math.sin(G.t * 9) > -0.2 : false;
    if (drv && this.speed < -0.1 && G.t > this.beepT) { this.beepT = G.t + 0.55; Audio.play('reverse', 0.8); }
    syncColliders(F.cols, g);
    this.carry(dt);
  }
  setDown() {
    const F = this.F, pal = F.load, g = this.g, fp = this.forkPoint();
    // the pallet needs floor space of its own
    const hit = boxHit(fp.x, fp.z, g.rotation.y, 0.5, 0.6, 0, 1, this.own, (c) => c === pal.col);
    if (hit) { if (G.t > this.sayT) { this.sayT = G.t + 2.5; Audio.play('deny'); G.ui && G.ui.toast('اینجا جای گذاشتن پالت نیست.', '', null, 2000); } return; }
    F.detach({ x: fp.x, z: fp.z, ry: g.rotation.y });
    pal.onForks = false;
    Audio.play('drop', 0.8);
    this.onDrop && this.onDrop(pal);
  }
  action() {
    if (this.F.load) return { label: 'پیاده شدن', go: () => this.requestExit() };
    return { label: 'پیاده شدن', go: () => this.requestExit() };
  }
}

// ---------------------------------------------------------------------------------------------
// car: quick, with a horn; traffic stops behind it
export class PlayerCar extends Drivable {
  constructor(K, x, z, yaw, color = 0xd21f2b) {
    const car = new MovingCar(K.group, color, { look: {} });
    car.group.position.set(x, 0, z); car.group.rotation.y = yaw;
    const info = car.info;
    super(K, car.group, { kind: 'car', name: 'ماشین', vmax: 17, vrev: 5, accel: 6.5, brake: 14, roll: 2.2, steerMax: 0.6, steerFade: 0.09, wheelbase: 2.76, reach: 2.9, exitX: 1.45, back: 3.2, camDist: 7.6, camH: 2.0, seat: { x: info.driver.x, y: info.driver.y, z: info.driver.z, s: info.driver.s } });
    this.car = car; this.color = color; car.driver.root.visible = false;
    this.cols = placeColliders(info.cols, x, z, yaw, true, 'pcar');
    for (const c of this.cols) this.own.add(c);
    this.o.boxes = [{ x: 0, z: 0, hx: 0.95, hz: 2.28, y0: 0, y1: 1.6 }];
    this.o.exhaust = [[-0.45, 0.42, -2.35], [0.45, 0.42, -2.35]]; this.o.tag = 'pcar';
    this.base = { vmax: this.o.vmax, accel: this.o.accel, color };
    (K.traffic || (K.traffic = [])).push({ g: car.group, player: true });
    K.anim.push((dt) => this.update(dt));
    G.game && G.game.garage && G.game.garage.apply(this);
  }
  update(dt) {
    this.driftCtl(dt);
    this.physics(dt);
    this.car.update(dt, this.speed, this.yawRate);
    this.nitroFx(dt);
    this.garageFx && this.garageFx(dt);
    if (this.player) { const d = Math.abs(this.speed) * dt; G.save.stats.driven = (G.save.stats.driven || 0) + d; if ((this.dAcc = (this.dAcc || 0) + d) > 10) { G.game && G.game.prog && G.game.prog.bump('drive', this.dAcc); this.dAcc = 0; } }
    // the hidden driver of a parked car still needs no pose; skid dust on hard braking
    if (this.player && this.ctl && this.ctl.brake && Math.abs(this.speed) > 6 && Math.random() < 0.5) emit.dust(this.g.position.x, 0.1, this.g.position.z, 1, 0.6);
    syncColliders(this.cols, this.g);
    this.carry(dt);
  }
  action() { return { label: 'پیاده شدن', go: () => this.requestExit() }; }
}
