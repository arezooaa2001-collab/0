import { THREE, G, PI, clamp, damp, dampAngle, angDiff, rand, pick } from './core.js';
import { M, paint } from './materials.js';
import { Batch, colBox } from './build.js';
import { Humanoid, randomLook } from './character.js';
import { Kit, truckCabKit, wheelMesh, steeringWheel, palletKit, PALLET_H, BoxSet, BOX, cardboardGeo, palletSlot } from './kit.js';
import { Route, someoneAhead, aheadOf, placeColliders, syncColliders, removeColliders } from './cars.js';
import { Audio } from './audio.js';
import { signTexture } from './textures.js';
import { ownMat } from './zonekit.js';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

// ---------------------------------------------------------------------------------------------
// Load units that live on pallets, in trucks and in people's hands
// ---------------------------------------------------------------------------------------------
const geoCache = {};
function sharedGeo(key, make) { if (!geoCache[key]) { const g = make(); g.userData.shared = true; geoCache[key] = g; } return geoCache[key]; }
export const UNIT = {
  box: { geo: () => cardboardGeo(), mat: () => M.cardboard, h: BOX.h, cap: 8 },
  sheet: { geo: () => sharedGeo('sheet', () => new THREE.BoxGeometry(0.92, 0.1, 1.1).translate(0, 0.05, 0)), mat: () => M.cardboard, h: 0.1, cap: 10 },
  crate: { geo: () => sharedGeo('crate', () => new THREE.BoxGeometry(0.46, 0.32, 0.54).translate(0, 0.16, 0)), mat: () => M.crateBlue, h: 0.32, cap: 8 },
};
function unitSlot(kind, i) {
  if (kind === 'sheet') return { x: 0, y: PALLET_H + i * 0.102, z: 0 };
  if (kind === 'crate') { const layer = Math.floor(i / 4), k = i % 4; return { x: k % 2 ? 0.25 : -0.25, y: PALLET_H + layer * 0.325, z: k < 2 ? -0.29 : 0.29 }; }
  return palletSlot(i);
}
function palletGeo() {
  return sharedGeo('pallet', () => {
    const g = new THREE.Group(); palletKit().toGroup(g);
    const geo = g.children[0].geometry; return geo;
  });
}

// a pallet that can sit on the ground or ride a forklift's forks
export class Pallet {
  constructor(parent, kind, x, z, ry = 0, n = 0) {
    this.kind = kind; this.u = UNIT[kind];
    this.group = new THREE.Group(); this.group.position.set(x, 0, z); this.group.rotation.y = ry; parent.add(this.group);
    const m = new THREE.Mesh(palletGeo(), M.wood); m.castShadow = true; m.receiveShadow = true; this.group.add(m);
    this.set = new BoxSet(this.group, this.u.cap, this.u.geo(), this.u.mat());
    for (let i = 0; i < n; i++) this.add();
    this.col = null; this.ground(true);
  }
  get n() { return this.set.n; }
  get full() { return this.set.n >= this.u.cap; }
  get height() { if (!this.set.n) return PALLET_H; const s = unitSlot(this.kind, this.set.n - 1); return s.y + this.u.h; }
  add() { if (this.full) return false; const s = unitSlot(this.kind, this.set.n); this.set.add(s.x, s.y, s.z, 0); if (this.col) this.col.y1 = this.height; return true; }
  take() { if (!this.set.n) return false; this.set.pop(); if (this.col) this.col.y1 = this.height; return true; }
  // world position of the top unit (for effects)
  top(out = _v) { const s = this.set.n ? unitSlot(this.kind, this.set.n - 1) : { x: 0, y: 0, z: 0 }; out.set(s.x, s.y + this.u.h, s.z); return this.group.localToWorld(out); }
  ground(on) {
    if (on && !this.col) { const g = this.group; this.col = colBox(g.position.x, g.position.z, 0.5, 0.6, 0, this.height, g.rotation.y); this.col.dyn = true; this.col.tag = 'pallet'; }
    if (!on && this.col) { const i = G.colliders.indexOf(this.col); if (i >= 0) G.colliders.splice(i, 1); this.col = null; }
  }
}
// a place where a pallet can stand: x,z, ry = direction the forks go in
export class Spot {
  constructor(x, z, ry, label) { this.x = x; this.z = z; this.ry = ry; this.pallet = null; this.label = label; this.busy = false; }
  // forklift pose to pick from / drop at this spot
  pose(reach = 1.6) { return { x: this.x - Math.sin(this.ry) * reach, z: this.z - Math.cos(this.ry) * reach, yaw: this.ry }; }
}

// ---------------------------------------------------------------------------------------------
// Forklift: driver at the controls, overhead guard, mast with a moving carriage and forks.
// Tasks: drive a route forwards or in reverse, raise / lower the forks, pick up / set down a pallet.
// ---------------------------------------------------------------------------------------------
export const FORK_Z = 1.6;
export class Forklift {
  constructor(K, x, z, yaw, color = 0xf2b705) {
    this.K = K;
    const g = this.g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; K.add(g);
    const body = paint(color, 0.45, 0.3), dark = M.black, seat = M.seatDark;
    const k = new Kit();
    // chassis, counterweight, engine cover
    k.box(body, 1.02, 0.42, 1.95, 0, 0.39, -0.17);
    k.box(dark, 1.06, 0.06, 1.99, 0, 0.18, -0.17);
    k.box(body, 1.12, 0.8, 0.44, 0, 0.72, -1.2);
    k.box(M.hazard, 1.0, 0.14, 0.012, 0, 0.82, -1.425, 0, 0, 0, false);
    k.box(body, 0.98, 0.45, 0.7, 0, 0.83, -0.65);
    k.box(dark, 0.6, 0.02, 0.4, 0, 1.06, -0.75);
    // operator deck, front cowl with display
    k.box(M.plate, 0.86, 0.04, 0.95, 0, 0.62, 0.23);
    k.box(body, 0.92, 0.56, 0.2, 0, 0.92, 0.72);
    k.box(dark, 0.94, 0.04, 0.24, 0, 1.215, 0.72);
    k.box(M.screen, 0.2, 0.1, 0.012, 0.16, 1.12, 0.614, -0.25, 0, 0, false);
    for (const sx of [1, -1]) k.box(body, 0.16, 0.06, 0.72, sx * 0.56, 0.9, 0.48);
    // seat
    k.box(seat, 0.5, 0.1, 0.46, 0, 1.11, -0.27);
    k.box(seat, 0.5, 0.58, 0.1, 0, 1.45, -0.53, -0.14, 0, 0);
    k.box(dark, 0.04, 0.05, 0.3, 0.27, 1.3, -0.3); k.box(dark, 0.04, 0.05, 0.3, -0.27, 1.3, -0.3);
    // steering column, hydraulic levers (driver's right), pedals
    k.rod(dark, 0, 1.2, 0.7, 0, 1.52, 0.41, 0.025, 6);
    for (let i = 0; i < 3; i++) { const lx = -0.2 - i * 0.075; k.rod(dark, lx, 1.22, 0.68, lx, 1.44, 0.63, 0.012, 5); k.sph(i ? dark : M.redLight, 0.028, lx, 1.45, 0.625); }
    k.box(M.darkSteel, 0.08, 0.13, 0.02, -0.13, 0.72, 0.55, -0.6, 0, 0);
    k.box(M.darkSteel, 0.1, 0.1, 0.02, 0.1, 0.71, 0.56, -0.6, 0, 0);
    // overhead guard
    for (const sx of [1, -1]) {
      k.beam(dark, sx * 0.46, 1.05, -0.95, sx * 0.46, 2.32, -0.88, 0.07, 0.07);
      k.beam(dark, sx * 0.44, 1.2, 0.78, sx * 0.44, 2.32, 0.5, 0.07, 0.07);
      k.box(dark, 0.07, 0.06, 1.46, sx * 0.46, 2.34, -0.19);
      k.box(M.lamp, 0.1, 0.08, 0.05, sx * 0.44, 2.0, 0.6, 0, 0, 0, false);
      k.box(M.redLight, 0.1, 0.06, 0.02, sx * 0.45, 0.95, -1.425, 0, 0, 0, false);
    }
    k.box(dark, 0.98, 0.06, 0.08, 0, 2.34, 0.5); k.box(dark, 0.98, 0.06, 0.08, 0, 2.34, -0.88);
    for (let i = 0; i < 5; i++) k.box(dark, 0.9, 0.03, 0.05, 0, 2.35, -0.66 + i * 0.25);
    k.cyl(dark, 0.06, 0.06, 0, 2.4, -0.78);
    // mast, lift and tilt cylinders
    for (const sx of [1, -1]) { k.box(M.darkSteel, 0.1, 2.15, 0.12, sx * 0.36, 1.2, 0.93); k.rod(M.chrome, sx * 0.42, 0.75, 0.6, sx * 0.4, 1.05, 0.88, 0.03, 6); }
    k.box(M.darkSteel, 0.82, 0.08, 0.1, 0, 2.24, 0.93); k.box(M.darkSteel, 0.82, 0.08, 0.1, 0, 0.3, 0.93);
    k.rod(M.chrome, 0, 0.2, 0.97, 0, 1.95, 0.97, 0.045, 8);
    k.toGroup(g);
    // beacon on top of the guard
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 6), M.amberLight); this.beacon.position.set(0, 2.47, -0.78); g.add(this.beacon);
    // carriage with forks (moves up and down)
    this.car = new THREE.Group(); g.add(this.car);
    const c = new Kit();
    c.box(M.darkSteel, 0.92, 0.42, 0.06, 0, 0.27, 1.0);
    c.box(M.darkSteel, 0.92, 0.05, 0.04, 0, 1.16, 1.0);
    for (const bx of [-0.42, -0.14, 0.14, 0.42]) c.box(M.darkSteel, 0.04, 0.7, 0.04, bx, 0.82, 1.0);
    for (const sx of [1, -1]) { c.box(M.darkSteel, 0.11, 0.48, 0.05, sx * 0.28, 0.27, 1.04); c.box(M.darkSteel, 0.11, 0.045, 1.15, sx * 0.28, 0.0225, FORK_Z); }
    c.toGroup(this.car);
    // wheels and steering wheel
    this.wheels = [];
    for (const [wx, wz, r, w] of [[0.53, 0.5, 0.3, 0.22], [-0.53, 0.5, 0.3, 0.22], [0.45, -0.9, 0.24, 0.18], [-0.45, -0.9, 0.24, 0.18]]) {
      const wm = wheelMesh(r, w); wm.position.set(wx, r, wz); wm.rotation.order = 'YXZ'; g.add(wm); this.wheels.push({ g: wm, r, rear: wz < 0 });
    }
    this.steer = steeringWheel(0.17, 0.02); this.steer.position.set(0, 1.55, 0.38); this.steer.rotation.x = -0.95; g.add(this.steer);
    this.driver = new Humanoid(randomLook()); this.driver.root.position.set(0, 0.64, 0.17); g.add(this.driver.root);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    // colliders: body, mast, load on the forks
    this.cols = placeColliders([{ x: 0, z: -0.3, hx: 0.6, hz: 1.12, y0: 0, y1: 2.36 }, { x: 0, z: 0.95, hx: 0.48, hz: 0.1, y0: 0, y1: 2.3 }, { x: 0, z: FORK_Z, hx: 0.52, hz: 0.6, y0: 0, y1: 0.05 }], x, z, yaw, true, 'fork');
    this.loadCol = this.cols[2];
    this.lift = 0.02; this.liftTo = 0.02; this.load = null;
    this.tasks = []; this.task = null; this.speed = 0; this.steerA = 0; this.blockT = 0; this.beepT = 0; this.hornT = 0;
    this.idle = true; this.look = 0; this.s = {};
    (K.vehicles || (K.vehicles = [])).push(this);
  }
  get busy() { return !!(this.task || this.tasks.length); }
  queue(...t) { this.tasks.push(...t); }
  // drive forwards to 2.4 m short of a pose, already lined up with it
  goTo(p, o = {}) {
    const g = this.g, x0 = g.position.x, z0 = g.position.z, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const pre = [p.x - fx * 2.4, p.z - fz * 2.4], pre2 = [p.x - fx * 4.8, p.z - fz * 4.8];
    const pts = [[x0, z0]];
    if (o.via) pts.push(...o.via);
    const last = pts[pts.length - 1];
    if (Math.hypot(pre2[0] - last[0], pre2[1] - last[1]) > 0.8) pts.push(pre2);
    pts.push(pre);
    this.queue({ type: 'drive', route: new Route(pts, o.R || 1.6), dir: 1, vmax: o.vmax || 2.6 });
  }
  // straight back by d metres
  backOff(d = 2.4) { this.queue({ type: 'drive', back: d, dir: -1, vmax: 1.3 }); }
  // creep the last metres onto / off a pallet spot
  creep(pose) { this.queue({ type: 'drive', fine: pose, dir: 1, vmax: 0.8 }); }
  pickAt(spot, done) { this.queue({ type: 'lift', to: 0.0 }); this.creep(spot.pose()); this.queue({ type: 'pick', spot }, { type: 'lift', to: 0.16 }, { type: 'fn', fn: done }); }
  dropAt(spot, done) { this.creep(spot.pose()); this.queue({ type: 'lift', to: 0.0 }, { type: 'drop', spot }, { type: 'wait', d0: 0.4 }, { type: 'fn', fn: done }); }
  attach(pal) {
    this.load = pal; pal.ground(false);
    this.car.add(pal.group); pal.group.position.set(0, 0, FORK_Z); pal.group.rotation.set(0, 0, 0);
  }
  detach(spot) {
    const pal = this.load; this.load = null;
    this.K.group.add(pal.group);
    pal.group.position.set(spot.x, 0, spot.z); pal.group.rotation.set(0, spot.ry, 0);
    pal.ground(true); spot.pallet = pal;
    return pal;
  }
  update(dt) {
    const g = this.g;
    if (!this.task && this.tasks.length) { this.task = this.tasks.shift(); this.task.el = 0; this.task.d = 0; }
    const T = this.task;
    let moving = 0;
    if (T) {
      T.el += dt;
      switch (T.type) {
        case 'drive': moving = this.driveStep(T, dt); break;
        case 'lift': if (T.el <= dt + 1e-6) Audio.near('hydraulic', g.position.x, g.position.z, 22); this.liftTo = T.to; if (Math.abs(this.lift - T.to) < 0.005) this.task = null; break;
        case 'pick': if (T.spot.pallet) { this.attach(T.spot.pallet); T.spot.pallet = null; } this.task = null; break;
        case 'drop': if (this.load) this.detach(T.spot); this.task = null; break;
        case 'wait': if (T.el >= T.d0) this.task = null; break;
        case 'fn': if (T.fn) T.fn(this); this.task = null; break;
        default: this.task = null;
      }
    } else this.speed = 0;
    // fork height
    this.lift += clamp(this.liftTo - this.lift, -0.45 * dt, 0.45 * dt);
    this.car.position.y = this.lift;
    const lc = this.loadCol; lc.y0 = this.lift; lc.y1 = this.lift + (this.load ? this.load.height : 0.05);
    // wheels, steering, driver
    for (const w of this.wheels) { w.g.rotation.x += (moving * dt) / w.r; if (w.rear) w.g.rotation.y = this.steerA; }
    this.steer.rotation.z = this.steerA * 3;
    this.beacon.visible = Math.sin(G.t * 9) > -0.2 || !this.busy;
    this.look = damp(this.look, moving < -0.1 ? 1.9 : clamp(-this.steerA * 0.8, -0.6, 0.6), 2.5, dt);
    this.driver.update(dt, { sit: 1, drive: true, grounded: true, lookYaw: this.look });
    syncColliders(this.cols, g);
  }
  driveStep(T, dt) {
    const g = this.g, rev = T.dir < 0;
    if (!T.route) {
      const x0 = g.position.x, z0 = g.position.z;
      if (T.fine) T.route = new Route([[x0, z0], [T.fine.x, T.fine.z]], 1);
      else { const fx = Math.sin(g.rotation.y), fz = Math.cos(g.rotation.y); T.route = new Route([[x0, z0], [x0 - fx * T.back, z0 - fz * T.back]], 1); }
    }
    const R = T.route, L = R.len, left = L - T.d;
    R.at(Math.min(L, T.d + 0.4), this.s);
    const head = T.fine ? T.fine.yaw : rev ? this.s.yaw + PI : this.s.yaw;
    const err = Math.abs(angDiff(g.rotation.y, head));
    let want = Math.min(T.vmax || 2.6, Math.sqrt(2 * 1.2 * Math.max(0, left)) + 0.06) * clamp(1.15 - err / 1.1, 0.12, 1);
    const reach = 1.0 + this.speed * 1.4;
    const who = rev ? this.behind(reach) : someoneAhead(g, 0.9, FORK_Z + 0.9 + reach, 0.95) || this.vehicleAhead(FORK_Z + 1.2 + reach);
    if (who) { want = 0; this.blockT += dt; if (who === 'player' && this.blockT > 1 && G.t > this.hornT) { this.hornT = G.t + 3; Audio.near('toot', g.position.x, g.position.z, 30); } } else this.blockT = 0;
    this.speed = want < this.speed ? Math.max(want, this.speed - 3.5 * dt) : Math.min(want, this.speed + 1.3 * dt);
    T.d = Math.min(L, T.d + this.speed * dt);
    R.at(T.d, this.s);
    const prev = g.rotation.y;
    g.position.x = this.s.x; g.position.z = this.s.z;
    const maxTurn = (0.5 + this.speed * 1.3) * dt;
    if (L > 0.02) g.rotation.y = prev + clamp(angDiff(prev, head), -maxTurn, maxTurn);
    const yr = angDiff(prev, g.rotation.y) / Math.max(dt, 1e-3);
    this.steerA = damp(this.steerA, clamp(-yr * 0.7 * (rev ? -1 : 1), -0.8, 0.8), 6, dt);
    if (rev && this.speed > 0.1 && G.t > this.beepT) { this.beepT = G.t + 0.55; Audio.near('reverse', g.position.x, g.position.z, 24); }
    if (T.d >= L - 0.002 && this.speed < 0.2) {
      // settle exactly on the end pose
      if (T.fine) g.rotation.y = T.fine.yaw;
      if (Math.abs(angDiff(g.rotation.y, head)) < 0.02 || T.el > 12) { this.speed = 0; this.task = null; }
      else this.speed = 0;
    }
    return rev ? -this.speed : this.speed;
  }
  behind(reach) {
    const g = this.g, P = G.player, from = 1.5, to = 1.5 + reach + 0.6;
    const chk = (x, z) => { const fx = Math.sin(g.rotation.y), fz = Math.cos(g.rotation.y), dx = x - g.position.x, dz = z - g.position.z, a = -(dx * fx + dz * fz); return a > from - 0.4 && a < to && Math.abs(dx * fz - dz * fx) < 0.95; };
    if (P && !P.seated && !P.seq && P.pos.y < 2 && chk(P.pos.x, P.pos.z)) return 'player';
    for (const w of G.npcs) if (!w.seated && !w.seq && chk(w.pos.x, w.pos.z)) return 'npc';
    return null;
  }
  vehicleAhead(reach) {
    for (const v of this.K.vehicles || []) if (v !== this && v.g.visible !== false && aheadOf(this.g, v.g.position.x, v.g.position.z, 0.5, reach + (v.len || 1.5), 1.6 + (v.hw || 0.6))) return 'veh';
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Delivery truck: cab-over tractor with a box body, two rear doors that swing right round and a
// loading ramp that slides out. Drives in through the north gate, parks, opens up, waits to be
// unloaded and loaded, closes up and drives away.
// ---------------------------------------------------------------------------------------------
const FL = 1.25, Z0 = -5.6, Z1 = 1.8, TOP = 3.7, HW = 1.27, RAMP = 3.3, RAMP_A = Math.asin(FL / RAMP);
export const TRUCK_CAP = 24;
export class DeliveryTruck {
  constructor(K, o) {
    this.K = K; this.o = o;
    const g = this.g = new THREE.Group(); K.add(g);
    const white = paint(0xeef0f2, 0.4, 0.25), stripe = paint(o.stripe || 0xff6a00, 0.45, 0.3), inner = paint(0xc9ccd0, 0.8, 0.2), dark = M.black;
    const k = new Kit();
    const cab = truckCabKit(k, o.color || 0x1d4ea8, 2.05, 4.35, { hw: 1.25, wz: 3.55 });
    // chassis rails, fuel tank, steps
    k.box(M.darkSteel, 0.95, 0.32, 9.8, 0, 0.78, -0.6);
    k.cyl(M.chrome, 0.28, 1.0, -0.95, 0.72, 1.2, PI / 2, 0, 0, 14);
    // box body: thin walls so its inside shows when the doors are open
    k.box(M.darkSteel, 2.5, 0.26, Z1 - Z0, 0, FL - 0.15, (Z0 + Z1) / 2);
    k.box(M.wood, 2.42, 0.02, Z1 - Z0 - 0.08, 0, FL - 0.01, (Z0 + Z1) / 2, 0, 0, 0, false);
    for (const sx of [1, -1]) {
      k.box(white, 0.05, TOP - FL + 0.26, Z1 - Z0, sx * (HW - 0.025), (TOP + FL - 0.26) / 2, (Z0 + Z1) / 2);
      k.box(inner, 0.01, TOP - FL - 0.05, Z1 - Z0 - 0.1, sx * (HW - 0.055), (TOP + FL) / 2, (Z0 + Z1) / 2, 0, 0, 0, false);
      k.box(stripe, 0.012, 0.22, Z1 - Z0 - 0.2, sx * (HW + 0.002), FL + 0.15, (Z0 + Z1) / 2, 0, 0, 0, false);
      for (let i = 0; i < 6; i++) k.box(M.amberLight, 0.03, 0.05, 0.08, sx * (HW + 0.01), FL - 0.2, Z0 + 0.4 + i * 1.35, 0, 0, 0, false);
      // rear frame posts
      k.box(M.darkSteel, 0.1, TOP - FL + 0.3, 0.1, sx * (HW - 0.05), (TOP + FL - 0.3) / 2, Z0 + 0.05);
      // mudflaps and rear lights
      k.box(dark, 0.4, 0.5, 0.02, sx * 1.0, 0.45, Z0 + 0.95, 0, 0, 0, false);
      k.box(M.redLight, 0.18, 0.12, 0.03, sx * 1.0, 0.7, Z0 - 0.17, 0, 0, 0, false);
      k.box(M.amberLight, 0.08, 0.06, 0.03, sx * 0.78, 0.7, Z0 - 0.17, 0, 0, 0, false);
    }
    k.box(white, 2 * HW, TOP - FL + 0.26, 0.05, 0, (TOP + FL - 0.26) / 2, Z1 - 0.025);
    k.box(inner, 2 * HW - 0.1, TOP - FL - 0.05, 0.01, 0, (TOP + FL) / 2, Z1 - 0.055, 0, 0, 0, false);
    k.box(M.darkSteel, 2 * HW, 0.12, 0.1, 0, TOP - 0.02, Z0 + 0.05);
    k.box(M.darkSteel, 2 * HW, 0.1, 0.12, 0, FL - 0.05, Z0 + 0.05);
    // under-run bar
    k.box(M.darkSteel, 2.2, 0.12, 0.1, 0, 0.55, Z0 - 0.15); k.box(M.darkSteel, 0.08, 0.4, 0.08, 0.8, 0.72, Z0 + 0.0); k.box(M.darkSteel, 0.08, 0.4, 0.08, -0.8, 0.72, Z0 + 0.0);
    k.toGroup(g);
    // roof on its own, hidden while the player is inside so the camera can look in from above
    this.roof = new THREE.Group(); g.add(this.roof);
    const rk = new Kit();
    rk.box(white, 2 * HW, 0.06, Z1 - Z0, 0, TOP + 0.03, (Z0 + Z1) / 2);
    rk.box(inner, 2 * HW - 0.1, 0.01, Z1 - Z0 - 0.1, 0, TOP - 0.006, (Z0 + Z1) / 2, 0, 0, 0, false);
    rk.box(M.lamp, 0.6, 0.03, 0.15, 0, TOP - 0.02, -1.0, 0, 0, 0, false);
    rk.box(M.lamp, 0.6, 0.03, 0.15, 0, TOP - 0.02, -3.6, 0, 0, 0, false);
    rk.toGroup(this.roof);
    // company sign on both sides
    const tex = signTexture([o.sign || 'حمل و نقل صنعت‌شهر'], { bg: '#f4f5f6', fg: '#1d4ea8', w: 512, h: 96 });
    const sMat = ownMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), true);
    for (const sx of [1, -1]) { const sp = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.86), sMat); sp.position.set(sx * (HW + 0.004), 2.75, (Z0 + Z1) / 2); sp.rotation.y = sx * PI / 2; g.add(sp); }
    // wheels
    this.wheels = [];
    for (const [wx, wz, w] of [[1.05, 3.55, 0.32], [-1.05, 3.55, 0.32], [1.0, -2.95, 0.45], [-1.0, -2.95, 0.45], [1.0, -4.15, 0.45], [-1.0, -4.15, 0.45]]) {
      const wm = wheelMesh(0.5, w); wm.position.set(wx, 0.5, wz); wm.rotation.order = 'YXZ'; g.add(wm); this.wheels.push({ g: wm, r: 0.5, front: wz > 0 });
    }
    this.steer = steeringWheel(cab.steer.r, 0.025); this.steer.position.set(cab.steer.x, cab.steer.y, cab.steer.z); this.steer.rotation.x = cab.steer.rx; g.add(this.steer);
    this.driver = new Humanoid(Object.assign(randomLook(), { helmet: '#f4f4f0' })); this.driver.root.position.set(cab.driver.x, cab.driver.y, cab.driver.z); g.add(this.driver.root);
    // rear doors: hinged on the rear corners, swing outwards right round to the sides
    this.doors = [];
    const dh = TOP - FL + 0.18;
    for (const sx of [1, -1]) {
      const piv = new THREE.Group(); piv.position.set(sx * (HW + 0.03), FL - 0.06, Z0 - 0.03); g.add(piv);
      const dk = new Kit();
      dk.box(white, 1.24, dh, 0.05, -sx * 0.62, dh / 2, 0);
      dk.box(stripe, 1.2, 0.22, 0.01, -sx * 0.62, 0.21, -0.03, 0, 0, 0, false);
      for (const bx of [0.32, 0.92]) { dk.box(M.chrome, 0.035, dh - 0.1, 0.035, -sx * bx, dh / 2, -0.045); dk.box(M.darkSteel, 0.12, 0.05, 0.05, -sx * bx, dh * 0.45, -0.06); }
      for (const hy of [0.3, dh - 0.3]) dk.box(M.darkSteel, 0.14, 0.08, 0.06, -sx * 0.02, hy, -0.02);
      dk.box(M.redLight, 0.1, 0.1, 0.02, -sx * 1.1, dh - 0.15, -0.035, 0, 0, 0, false);
      dk.toGroup(piv);
      piv.userData.sx = sx; this.doors.push(piv);
    }
    // ramp: slides out from under the floor, then tips down to the ground
    this.ramp = new THREE.Group(); g.add(this.ramp);
    const pk = new Kit();
    pk.box(M.plate, 1.5, 0.05, RAMP, 0, -0.025, -RAMP / 2);
    for (let i = 0; i < 9; i++) pk.box(M.darkSteel, 1.44, 0.025, 0.05, 0, 0.012, -0.25 - i * 0.35);
    for (const sx of [1, -1]) pk.box(M.hazard, 0.06, 0.08, RAMP, sx * 0.75, 0.0, -RAMP / 2);
    pk.toGroup(this.ramp);
    g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    // cargo: raw material units and finished boxes
    this.raw = { sheet: new BoxSet(g, 6, UNIT.sheet.geo(), UNIT.sheet.mat()), crate: new BoxSet(g, 6, UNIT.crate.geo(), UNIT.crate.mat()) };
    this.boxes = new BoxSet(g, TRUCK_CAP, cardboardGeo(), M.cardboard);
    this.rawCols = new Map(); this.boxCols = [];
    this.local = [
      { x: 0, z: 3.2, hx: 1.27, hz: 1.33, y0: 0, y1: 3.25 },                          // cab
      { x: 0, z: (Z0 + Z1) / 2, hx: HW, hz: (Z1 - Z0) / 2, y0: 0, y1: FL },          // floor
      { x: HW - 0.03, z: (Z0 + Z1) / 2, hx: 0.06, hz: (Z1 - Z0) / 2, y0: FL, y1: TOP + 0.06 },
      { x: -HW + 0.03, z: (Z0 + Z1) / 2, hx: 0.06, hz: (Z1 - Z0) / 2, y0: FL, y1: TOP + 0.06 },
      { x: 0, z: Z1 - 0.03, hx: HW, hz: 0.06, y0: FL, y1: TOP + 0.06 },
      { x: 0, z: (Z0 + Z1) / 2, hx: HW, hz: (Z1 - Z0) / 2, y0: TOP - 0.02, y1: TOP + 0.12 },
      { x: 0, z: Z0 - 0.04, hx: HW, hz: 0.07, y0: FL, y1: TOP + 0.06 },               // closed doors
    ];
    this.cols = placeColliders(this.local, 0, 0, 0, true, 'truck');
    this.doorCol = this.cols[6];
    this.rampCols = [];
    this.door = 0; this.doorTo = 0; this.rampK = 0; this.rampTo = 0;
    this.speed = 0; this.steerA = 0; this.s = {}; this.hornT = 0; this.len = 10.3; this.hw = 1.3;
    this.state = 'away'; this.t = 0; this.loaded = 0; this.claims = new Map(); this.rampLock = null;
    (K.vehicles || (K.vehicles = [])).push(this);
  }
  // ---- cargo ----
  rawSpot(kind, i) { return { x: kind === 'sheet' ? -0.62 : 0.62, y: FL + (kind === 'sheet' ? (i % 2) * 0.102 : 0), z: kind === 'sheet' ? 1.0 - Math.floor(i / 2) * 1.2 : 1.1 - i * 0.62 }; }
  fillRaw(nSheet, nCrate) {
    for (const [kind, n] of [['sheet', nSheet], ['crate', nCrate]]) { const S = this.raw[kind]; S.clear(); for (let i = 0; i < n; i++) { const p = this.rawSpot(kind, i); S.add(p.x, p.y, p.z, 0); } }
  }
  get rawLeft() { return this.raw.sheet.n + this.raw.crate.n; }
  // boxes fill the body from the front: a row of three, a second layer on it, then the next row
  boxSlot(i) { const row = Math.floor(i / 6), k = i % 6, layer = Math.floor(k / 3), col = k % 3; return { x: (col - 1) * 0.6, y: FL + layer * (BOX.h + 0.01), z: 1.35 - row * 0.62, layer }; }
  // where to stand to put box i in place (world x,z) and which way to face
  slotReach(i) { const s = this.boxSlot(Math.min(i, TRUCK_CAP - 1)); return this.world(s.x * 0.4, s.z - BOX.d / 2 - 0.5); }
  get yaw() { return this.g.rotation.y; }
  // one person at a time on the ramp; a lock left behind by someone who gave up runs out
  lock(w) { const L = this.rampLock; if (!L || L.w === w || G.t - L.t > 9) { this.rampLock = { w, t: G.t }; return true; } return false; }
  unlock(w) { if (this.rampLock && this.rampLock.w === w) this.rampLock = null; }
  // claims: a worker on the way to take a raw unit (kind) or to put a box in
  claim(w, kind, n = 1) { this.claims.set(w, { kind, n }); }
  release(w) { this.claims.delete(w); this.unlock(w); }
  claimed(kind) { let n = 0; for (const c of this.claims.values()) if (c.kind === kind) n += c.n; return n; }
  get busyInside() { return this.claims.size > 0 || !!(this.rampLock && G.t - this.rampLock.t < 9); }
  get spaceLeft() { return TRUCK_CAP - this.boxes.n; }
  addBox() { if (this.boxes.n >= TRUCK_CAP) return false; const s = this.boxSlot(this.boxes.n); this.boxes.add(s.x, s.y, s.z, 0); this.loaded++; this.syncCargoCols(); return true; }
  // the next raw unit to take, nearest the doors; returns {kind, x,y,z} in truck space
  nextRaw() {
    let best = null;
    for (const kind of ['sheet', 'crate']) { const S = this.raw[kind]; if (S.n) { const it = S.items[S.n - 1]; if (!best || it.z < best.z) best = { kind, x: it.x, y: it.y, z: it.z }; } }
    return best;
  }
  takeRaw(kind) { const S = this.raw[kind]; if (!S.n) return false; S.pop(); this.syncCargoCols(); return true; }
  // standing point inside the truck to reach a cargo position
  reachPoint(c) { return this.world(c.x * 0.35, c.z - (c.kind === 'sheet' ? 1.0 : 0.72)); }
  // the k-th unit of a kind counted from the doors (k = units already promised to others)
  rawTarget(kind, k) { const S = this.raw[kind], it = S.items[S.n - 1 - k]; return it ? { kind, x: it.x, y: it.y, z: it.z } : null; }
  world(lx, lz) { const g = this.g, cs = Math.cos(g.rotation.y), sn = Math.sin(g.rotation.y); return [g.position.x + lx * cs + lz * sn, g.position.z - lx * sn + lz * cs]; }
  // where people walk in: ramp foot, ramp top, just inside
  get entryPts() { return [this.world(0, Z0 - RAMP * Math.cos(RAMP_A) - 0.5), this.world(0, Z0 - 0.4), this.world(0, Z0 + 0.6)]; }
  get rampFoot() { return this.world(0, Z0 - RAMP * Math.cos(RAMP_A) - 0.9); }
  // player inside the box body
  contains(p) {
    const g = this.g, dx = p.x - g.position.x, dz = p.z - g.position.z, cs = Math.cos(g.rotation.y), sn = Math.sin(g.rotation.y);
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
    return Math.abs(lx) < HW + 0.1 && lz > Z0 - 0.5 && lz < Z1 && p.y > 0.6;
  }
  // on board anywhere: in the box body, on its roof or on the cab
  onTruck(p) {
    const [lx, lz] = this.toLocal(p);
    return Math.abs(lx) < HW + 0.25 && lz > Z0 - 0.3 && lz < Z1 + 3.4 && p.y > 0.6;
  }
  toLocal(p) {
    const g = this.g, dx = p.x - g.position.x, dz = p.z - g.position.z, cs = Math.cos(g.rotation.y), sn = Math.sin(g.rotation.y);
    return [dx * cs - dz * sn, dx * sn + dz * cs];
  }
  get open() { return this.state === 'unload' || this.state === 'load'; }
  // inside, on the ramp or right at its foot (nobody may be there when the ramp goes in)
  nearRear(p) {
    const g = this.g, dx = p.x - g.position.x, dz = p.z - g.position.z, cs = Math.cos(g.rotation.y), sn = Math.sin(g.rotation.y);
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
    return (Math.abs(lx) < HW + 0.3 && lz > Z0 - 0.3 && lz < Z1 && p.y > 0.3) || (Math.abs(lx) < 1.2 && lz > Z0 - RAMP - 1.0 && lz <= Z0 - 0.3);
  }
  // cargo colliders while parked, so nobody walks through boxes in the truck
  syncCargoCols() {
    removeColliders(this.boxCols);
    if (!this.parked) return;
    const list = [];
    for (const kind of ['sheet', 'crate']) for (const it of this.raw[kind].items) list.push({ x: it.x, z: it.z, hx: kind === 'sheet' ? 0.46 : 0.23, hz: kind === 'sheet' ? 0.55 : 0.27, y0: FL, y1: it.y + UNIT[kind].h });
    // finished boxes: one collider per row
    const rows = new Map();
    for (const it of this.boxes.items) { const r = rows.get(it.z) || { x: 0, z: it.z, hx: 0, hz: BOX.d / 2, y0: FL, y1: FL }; r.x0 = Math.min(r.x0 ?? it.x, it.x); r.x1 = Math.max(r.x1 ?? it.x, it.x); r.y1 = Math.max(r.y1, it.y + BOX.h); rows.set(it.z, r); }
    for (const r of rows.values()) { r.x = (r.x0 + r.x1) / 2; r.hx = (r.x1 - r.x0) / 2 + BOX.w / 2; list.push(r); }
    this.boxCols = placeColliders(list, this.g.position.x, this.g.position.z, this.g.rotation.y, true, 'truck');
  }
  setRampCols(on) {
    removeColliders(this.rampCols);
    if (!on) return;
    const n = 6, run = RAMP * Math.cos(RAMP_A), list = [];
    for (let i = 0; i < n; i++) list.push({ x: 0, z: Z0 - (i + 0.5) * (run / n), hx: 0.72, hz: run / n / 2, y0: 0, y1: FL * (1 - (i + 0.5) / n) });
    this.rampCols = placeColliders(list, this.g.position.x, this.g.position.z, this.g.rotation.y, true, 'truck');
  }
  // ---- driving ----
  startRoute(route, after) { this.route = route; this.rd = 0; this.after = after; }
  place(x, z, yaw) { this.g.position.set(x, 0, z); this.g.rotation.y = yaw; syncColliders(this.cols, this.g); }
  drive(dt) {
    const g = this.g, R = this.route, left = R.len - this.rd;
    let want = Math.min(7.5, Math.sqrt(2 * 1.5 * Math.max(0, left)) + 0.05);
    const reach = 2 + this.speed * 1.3;
    const who = someoneAhead(g, 4.0, 4.6 + reach, 1.6) || (this.vehicleAhead(4.6 + reach) ? 'veh' : null);
    if (who) { want = 0; if (who === 'player' && G.t > this.hornT && this.speed < 1.5) { this.hornT = G.t + 3.5; Audio.near('horn', g.position.x, g.position.z, 45); } }
    this.speed = want < this.speed ? Math.max(want, this.speed - 5 * dt) : Math.min(want, this.speed + 1.6 * dt);
    this.rd = Math.min(R.len, this.rd + this.speed * dt);
    R.at(this.rd, this.s);
    const prev = g.rotation.y;
    g.position.x = this.s.x; g.position.z = this.s.z;
    g.rotation.y = dampAngle(prev, this.s.yaw, 4, dt);
    const yr = angDiff(prev, g.rotation.y) / Math.max(dt, 1e-3);
    this.steerA = damp(this.steerA, this.speed > 0.3 ? clamp((yr / this.speed) * 6, -0.6, 0.6) : this.steerA, 4, dt);
    syncColliders(this.cols, g);
    if (this.rd >= R.len - 0.002 && this.speed < 0.2) { this.speed = 0; const f = this.after; this.route = null; f && f(); }
  }
  vehicleAhead(reach) {
    for (const v of this.K.vehicles || []) if (v !== this && aheadOf(this.g, v.g.position.x, v.g.position.z, 3, reach + 2.5, 2.4)) return true;
    return false;
  }
  update(dt) {
    const g = this.g;
    this.t += dt;
    if (this.route) this.drive(dt); else this.speed = 0;
    // doors (0 shut .. 1 folded back against the sides) and ramp
    this.door += clamp(this.doorTo - this.door, -dt / 2.6, dt / 2.6);
    for (const d of this.doors) d.rotation.y = d.userData.sx * this.door * PI * 1.47;
    this.doorCol.y1 = this.door < 0.05 ? TOP + 0.06 : FL - 0.01;
    this.rampK += clamp(this.rampTo - this.rampK, -dt / 2.4, dt / 2.4);
    const r = this.rampK, slide = clamp(r / 0.6, 0, 1), tip = clamp((r - 0.6) / 0.4, 0, 1);
    this.ramp.position.set(0, FL - 0.32 + 0.29 * tip, Z0 + RAMP * (1 - slide) + 0.02);
    this.ramp.rotation.x = -RAMP_A * tip;
    this.ramp.visible = r > 0.01;
    // wheels, steering wheel, driver
    for (const w of this.wheels) { w.g.rotation.x += (this.speed * dt) / w.r; if (w.front) w.g.rotation.y = this.steerA; }
    this.steer.rotation.z = -this.steerA * 4;
    this.driver.update(dt, { sit: 1, drive: true, grounded: true, lookYaw: this.route ? clamp(this.steerA, -0.5, 0.5) : Math.sin(G.t * 0.3) * 0.6 });
    syncColliders(this.cols, g);
  }
  get parked() { return this.state !== 'away' && this.state !== 'arrive' && this.state !== 'leave'; }
}
