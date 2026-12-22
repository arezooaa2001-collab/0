import { THREE, G, PI, clamp, damp, dampAngle, angDiff, pick } from './core.js';
import { M } from './materials.js';
import { colBox } from './build.js';
import { Humanoid, randomLook } from './character.js';
import { carKit, kitWheel, wheelMesh, steeringWheel } from './kit.js';
import { Audio } from './audio.js';
import { FX } from './particles.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------------------------
// Route: a polyline with rounded corners, sampled by distance. Used by every driven vehicle.
// ---------------------------------------------------------------------------------------------
export class Route {
  constructor(pts, R = 4, closed = false) {
    this.closed = closed;
    const n = pts.length, P = [];
    const push = (x, z) => { const q = P[P.length - 1]; if (!q || Math.hypot(q[0] - x, q[1] - z) > 1e-3) P.push([x, z]); };
    const corner = (a, b, c) => {
      const l1 = Math.hypot(a[0] - b[0], a[1] - b[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const r = Math.min(R, l1 * 0.48, l2 * 0.48);
      if (r < 0.05) { push(b[0], b[1]); return; }
      const p0x = b[0] + ((a[0] - b[0]) / l1) * r, p0z = b[1] + ((a[1] - b[1]) / l1) * r;
      const p2x = b[0] + ((c[0] - b[0]) / l2) * r, p2z = b[1] + ((c[1] - b[1]) / l2) * r;
      for (let k = 0; k <= 12; k++) { const t = k / 12, u = 1 - t; push(u * u * p0x + 2 * u * t * b[0] + t * t * p2x, u * u * p0z + 2 * u * t * b[1] + t * t * p2z); }
    };
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) push(pts[i][0], pts[i][1]);
      else corner(pts[(i - 1 + n) % n], pts[i], pts[(i + 1) % n]);
    }
    if (closed) P.push([P[0][0], P[0][1]]);
    this.P = P; this.S = [0];
    for (let i = 1; i < P.length; i++) this.S.push(this.S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    this.len = this.S[this.S.length - 1];
  }
  // position and heading at distance d along the route
  at(d, out = {}) {
    const L = this.len, S = this.S;
    d = this.closed ? ((d % L) + L) % L : clamp(d, 0, L);
    let lo = 0, hi = S.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= d) lo = m; else hi = m; }
    const a = this.P[lo], b = this.P[hi], t = (d - S[lo]) / (S[hi] - S[lo] || 1);
    out.x = a[0] + (b[0] - a[0]) * t; out.z = a[1] + (b[1] - a[1]) * t;
    out.yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    return out;
  }
}

// is a point in a box ahead of a vehicle (local forward +Z)
export function aheadOf(g, x, z, from, to, halfW) {
  const fx = Math.sin(g.rotation.y), fz = Math.cos(g.rotation.y);
  const dx = x - g.position.x, dz = z - g.position.z, ahead = dx * fx + dz * fz;
  return ahead > from && ahead < to && Math.abs(dx * fz - dz * fx) < halfW;
}
// anyone (player or coworker) standing in that box
export function someoneAhead(g, from, to, halfW) {
  const P = G.player;
  if (P && !P.seated && !P.seq && P.pos.y < 2 && aheadOf(g, P.pos.x, P.pos.z, from, to, halfW)) return 'player';
  for (const w of G.npcs) if (!w.seated && !w.seq && aheadOf(g, w.pos.x, w.pos.z, from, to, halfW)) return 'npc';
  return null;
}

// static steering wheel geometry for parked cars
let steerTorus = null;
export function staticSteer(K, s) {
  if (!steerTorus) { steerTorus = new THREE.TorusGeometry(1, 0.12, 8, 24); steerTorus.userData.shared = true; }
  K.put(steerTorus, M.black, s.x, s.y, s.z, s.rx, 0, 0, s.r, s.r, s.r);
  K.box(M.darkSteel, s.r * 0.5, s.r * 0.5, 0.05, s.x, s.y, s.z, s.rx, 0, 0);
  K.box(M.black, s.r * 1.9, 0.03, 0.025, s.x, s.y, s.z, s.rx, 0, 0);
}

// world colliders for a model's local boxes
export function placeColliders(cols, x, z, ry, dyn = false, tag) {
  const c = Math.cos(ry), s = Math.sin(ry);
  return cols.map((l) => {
    const k = colBox(x + l.x * c + l.z * s, z - l.x * s + l.z * c, l.hx, l.hz, l.y0, l.y1, ry, G.colliders, tag);
    k.lx = l.x; k.lz = l.z; if (dyn) k.dyn = true;
    return k;
  });
}
// move dynamic colliders with a group
export function syncColliders(list, group) {
  const ry = group.rotation.y, c = Math.cos(ry), s = Math.sin(ry), x = group.position.x, z = group.position.z;
  for (const k of list) { k.x = x + k.lx * c + k.lz * s; k.z = z - k.lx * s + k.lz * c; k.ry = ry; k.c = c; k.s = s; }
}
export function removeColliders(list) { for (const k of list) { const i = G.colliders.indexOf(k); if (i >= 0) G.colliders.splice(i, 1); } list.length = 0; }

// people in ordinary cars wear no hard hat
const JACKETS = ['#2f4a6d', '#3a3f47', '#6d2f2f', '#2d5f73', '#4a4a6d', '#5a6e3a', '#7a6a55'];
export function civilianLook() { const l = randomLook(); l.helmet = null; l.vest = pick(JACKETS); l.gloves = l.skin; return l; }

// a parked car baked into the zone batch (empty, doors shut)
export function parkedCar(B, x, z, ry, color, o = {}) {
  const c = carKit(color, o);
  for (const w of c.wheels) kitWheel(c.kit, w.x, w.y, w.z, w.r, w.w);
  staticSteer(c.kit, c.steer);
  c.kit.toBatch(B, x, o.y || 0, z, ry);
  placeColliders(c.cols, x, z, ry);
}

// the pool of light the headlamps throw on the road at night: one soft quad, added to what is there
let poolMat = null, poolGeo = null;
export function headPool(parent, z = 2.3, w = 5.2, l = 11) {
  if (!poolMat) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d');
    for (const s of [-1, 1]) for (const [ry, a] of [[118, 0.5], [70, 0.4]]) { x.save(); x.translate(64 + s * 17, 256 - ry * 0.94); x.scale(ry === 118 ? 44 : 26, ry); const g = x.createRadialGradient(0, 0.45, 0, 0, 0, 1); g.addColorStop(0, `rgba(255,236,196,${a})`); g.addColorStop(0.5, `rgba(255,228,180,${a * 0.35})`); g.addColorStop(1, 'rgba(255,220,170,0)'); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    poolMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false });
    poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2).rotateY(PI).translate(0, 0, 0.5); poolGeo.userData.shared = true;
  }
  const m = new THREE.Mesh(poolGeo, poolMat); m.scale.set(w, 1, l); m.position.set(0, 0.035, z); m.renderOrder = 2; m.visible = false;
  m.onBeforeRender = () => { poolMat.opacity = clamp((G.night - 0.2) * 1.2, 0, 0.8); };
  parent.add(m); return m;
}
let brakeMat = null; const brakeG = {};
function brakeGeo(van) {
  if (brakeG[van]) return brakeG[van];
  const L = []; for (const sx of [1, -1]) { if (van) L.push(new THREE.BoxGeometry(0.075, 0.3, 0.03).translate(sx * 0.83, 1.02, -2.475)); else L.push(new THREE.SphereGeometry(1, 14, 10).scale(0.175, 0.038, 0.105).rotateY(-sx * 0.32).translate(sx * 0.62, 0.69, -2.175)); }
  const g = mergeGeometries(L); g.userData.shared = true; return (brakeG[van] = g);
}
// a driven car: own group, spinning and steering wheels, a driver at the wheel
export class MovingCar {
  constructor(parent, color, o = {}) {
    this.group = new THREE.Group(); parent.add(this.group);
    // everything but the wheels rides on springs
    this.body = new THREE.Group(); this.group.add(this.body);
    const c = carKit(color, o);
    c.kit.toGroup(this.body);
    this.brake = new THREE.Mesh(brakeGeo(!!o.van), brakeMat || (brakeMat = new THREE.MeshStandardMaterial({ color: 0xff3a2a, emissive: 0xff1808, emissiveIntensity: 5 }))); this.brake.visible = false; this.body.add(this.brake);
    this.pool = headPool(this.group);
    this.sus = { p: 0, vp: 0, r: 0, vr: 0, sp: 0, ax: 0, van: !!o.van, br: 0 };
    this.info = { driver: c.driver, steer: c.steer, cols: c.cols };
    this.wheels = c.wheels.map((w) => {
      const g = wheelMesh(w.r, w.w); g.position.set(w.x, w.y, w.z); g.rotation.order = 'YXZ';
      this.group.add(g); return { g, r: w.r, front: w.z > 0 };
    });
    this.steer = steeringWheel(c.steer.r); this.steer.position.set(c.steer.x, c.steer.y, c.steer.z); this.steer.rotation.x = c.steer.rx;
    this.body.add(this.steer);
    this.driver = new Humanoid(o.look || civilianLook()); this.driver.root.position.set(c.driver.x, c.driver.y, c.driver.z);
    this.driver.root.scale.setScalar(c.driver.s); this.body.add(this.driver.root);
    this.steerA = 0; this.look = 0;
  }
  // speed in m/s, yawRate in rad/s (turns the front wheels and the steering wheel)
  update(dt, speed, yawRate = 0) {
    const want = speed > 0.3 ? clamp((yawRate / speed) * 2.8, -0.55, 0.55) : this.steerA;
    this.steerA = damp(this.steerA, want, 5, dt);
    for (const w of this.wheels) { w.g.rotation.x += (speed * dt) / w.r; if (w.front) w.g.rotation.y = this.steerA; }
    this.steer.rotation.z = -this.steerA * 5;
    // weight: the nose dips on the brakes and lifts on the gas, the body leans out of a bend
    const S = this.sus, h = Math.min(dt, 0.05); if (h > 0) {
      S.ax = damp(S.ax, clamp((speed - S.sp) / h, -16, 16), 9, h); S.sp = speed;
      const tp = clamp(-S.ax * 0.0052, -0.04, 0.05), tr = clamp(speed * yawRate * 0.0062, -0.055, 0.055);
      S.vp += ((tp - S.p) * 120 - S.vp * 10) * h; S.p += S.vp * h; S.vr += ((tr - S.r) * 100 - S.vr * 9) * h; S.r += S.vr * h;
      const v = Math.abs(speed), q = G.t * 31; this.body.rotation.set(S.p, 0, S.r); this.body.position.y = Math.sin(q) * 0.0012 + Math.sin(q * 0.37 + v) * Math.min(v, 20) * 0.00035;
      S.br = S.ax < -1.6 && speed > -0.2 ? 0.35 : S.br - h; this.brake.visible = S.br > 0; this.pool.visible = G.night > 0.2 && !this.dark;
      const g = this.group, cam = G.camera; if (cam && G.quality !== 'low' && this.puff !== false && Math.random() < h * (2.5 + Math.max(0, S.ax) * 5)) {
        const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y); if (g.parent && Math.abs(cam.position.x - g.position.x) + Math.abs(cam.position.z - g.position.z) < 40) { const bz = S.van ? -2.6 : -2.35, bx = 0.55; FX.smoke.spawn(g.position.x + c * bx + s * bz, g.position.y + 0.25, g.position.z - s * bx + c * bz, -s * 0.7, 0.25, -c * 0.7, 0.9, 0.07, 0.5, 0.62, 0.63, 0.66, 0.13, 1.6, -0.3); }
      }
    }
    this.look = damp(this.look, clamp(this.steerA * 1.2, -0.6, 0.6), 3, dt);
    this.driver.update(dt, { sit: 1, drive: true, grounded: true, lookYaw: this.look });
  }
  dispose() {
    this.driver.dispose();
    this.group.traverse((o) => { if (o.isMesh && !o.geometry.userData.shared) o.geometry.dispose(); });
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}

// a car driving a closed route; brakes for people and for the car in front
export function trafficCar(K, color, route, d0, vmax = 9) {
  const car = new MovingCar(K.group, color), g = car.group, s = {};
  const col = colBox(0, 0, 0.95, 2.25, 0, 1.62); col.dyn = true;
  const me = { g, d: d0, speed: vmax };
  (K.traffic || (K.traffic = [])).push(me);
  route.at(d0, s); g.position.set(s.x, 0, s.z); g.rotation.y = s.yaw;
  let hornT = 0;
  K.anim.push((dt) => {
    let want = vmax;
    const who = someoneAhead(g, 1.6, 4 + me.speed * 0.9, 1.7);
    if (who) { want = 0; if (who === 'player' && G.t > hornT && me.speed < 1) { hornT = G.t + 5; Audio.near('toot', g.position.x, g.position.z, 30); } }
    for (const o of K.traffic) if (o !== me && aheadOf(g, o.g.position.x, o.g.position.z, o.player ? -1.5 : 1, 8.5, o.player ? 2.1 : 1.8)) want = 0;
    me.speed = want < me.speed ? Math.max(want, me.speed - 12 * dt) : Math.min(want, me.speed + 2.6 * dt);
    me.d += me.speed * dt;
    route.at(me.d, s);
    const prev = g.rotation.y;
    g.position.set(s.x, 0, s.z);
    g.rotation.y = dampAngle(prev, s.yaw, 9, dt);
    car.update(dt, me.speed, angDiff(prev, g.rotation.y) / Math.max(dt, 1e-3));
    col.x = s.x; col.z = s.z; col.ry = g.rotation.y; col.c = Math.cos(col.ry); col.s = Math.sin(col.ry);
  });
  return car;
}
