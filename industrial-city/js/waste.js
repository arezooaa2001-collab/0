// =============================================================================================
// Waste: a rear-loader garbage truck makes its round along the east road. At every big bin it
// stops, the loader hops off the rear step, wheels the bin to the lifter, the lifter tips it over
// the hopper (the lid falls open, the bags drop in) and the packer blade sweeps the load into the
// body. Then the truck reverses (beeping) into the transfer hall, raises its tailgate and the
// ejector plate pushes the load out onto the tipping floor. A grapple handler loads the hopper of
// the picking line; on the platform sorters pick plastic, paper and cans into the skips below and
// the rest runs off the end of the belt into the residue skip.
// =============================================================================================
import { THREE, G, rand, randi, PI, clamp, dampAngle, angDiff, smooth, faNum } from './core.js';
import { M, paint } from './materials.js';
import { box, cyl, pipe, railing, stairs, colBox, colCyl, GEO } from './build.js';
import { ownMat, pave, signBoard } from './zonekit.js';
import { hall } from './halls.js';
import { signTexture } from './textures.js';
import { Kit, truckCabKit } from './kit.js';
import { Humanoid, randomLook } from './character.js';
import { aheadOf, someoneAhead, Route } from './cars.js';
import { emit } from './particles.js';
import { Audio } from './audio.js';

const HALL = { x: 126, z: 59, w: 22, d: 18, h: 9 };
const TIP = [132, 56.5];              // truck centre while tipping, nose to the south
const PILE = [132.2, 65.0];           // the heap on the tipping floor
const GRAB = [126.3, 59.6];           // grapple handler
const BELT_X = 119.8, HOP = [BELT_X, 62.5];
const BELT = [[BELT_X, 1.45, 61.5], [BELT_X, 4.0, 58.0], [BELT_X, 4.0, 51.5]];
const SORT = [{ z: 56.9, type: 0 }, { z: 55.1, type: 1 }, { z: 53.3, type: 2 }];
const SKIP_Z = [57.0, 55.2, 53.4, 51.3];
const ITEM = [ // plastic bottle, paper/cardboard, can, residue bag
  { c: 0x2f7fd0, s: [0.11, 0.11, 0.3] }, { c: 0xb08a5a, s: [0.36, 0.05, 0.28] }, { c: 0xb8bec4, s: [0.1, 0.15, 0.1] }, { c: 0x202224, s: [0.32, 0.26, 0.3] },
];

const payK = () => (G.game && G.game.missions ? G.game.missions.rewardMul : 1);
function pay(v, x, y, z) { const n = Math.round(v * payK()); G.ui.addMoney(n, G.player && G.player.pos); Audio.play('coin'); emit.coin(x, y + 1, z); return n; }
function nearestD(route, x, z) {
  let best = 0, bd = 1e9; const s = {};
  for (let d = 0; d < route.len; d += 0.25) { route.at(d, s); const q = Math.hypot(s.x - x, s.z - z); if (q < bd) { bd = q; best = d; } }
  return best;
}

// ---------------------------------------------------------------------------------------------
// falling bits (bags, paper, bottles) with gravity, from bins into the hopper and out of the body
class Bits {
  constructor(K, n = 28) {
    this.mesh = new THREE.InstancedMesh(GEO.box, ownMat(new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05 })), n);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    K.add(this.mesh);
    this.n = n; this.list = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.col = new THREE.Color();
  }
  drop(x, y, z, vx, vy, vz, floor, type = randi(0, 3), life = 2.2) {
    if (this.list.length >= this.n) this.list.shift();
    this.list.push({ x, y, z, vx, vy, vz, floor, type, t: 0, life, rx: rand(0, 6), ry: rand(0, 6), wx: rand(-6, 6), wy: rand(-6, 6) });
  }
  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const b = L[i]; b.t += dt;
      if (b.t > b.life) { L.splice(i, 1); continue; }
      b.vy -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rx += b.wx * dt; b.ry += b.wy * dt;
      if (b.y < b.floor) { b.y = b.floor; b.vy *= -0.2; b.vx *= 0.5; b.vz *= 0.5; b.wx *= 0.5; b.wy *= 0.5; }
    }
    const me = this.mesh;
    for (let i = 0; i < L.length; i++) {
      const b = L[i], it = ITEM[b.type], k = Math.min(1, (b.life - b.t) * 3);
      this.e.set(b.rx, b.ry, 0); this.q.setFromEuler(this.e); this.v.set(b.x, b.y, b.z); this.s.set(it.s[0] * k, it.s[1] * k, it.s[2] * k);
      me.setMatrixAt(i, this.m.compose(this.v, this.q, this.s)); me.setColorAt(i, this.col.setHex(it.c));
    }
    me.count = L.length;
    if (L.length) { me.instanceMatrix.needsUpdate = true; me.instanceColor.needsUpdate = true; }
  }
}

// ---------------------------------------------------------------------------------------------
// a four-wheeled 1100-litre bin with a hinged lid
function makeBin(K, x, z, yaw, color) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; K.add(g);
  const body = paint(color, 0.55, 0.15), k = new Kit();
  k.box(body, 1.26, 1.0, 0.96, 0, 0.83, 0.0);
  k.box(body, 1.34, 0.08, 1.04, 0, 1.32, 0);
  k.box(M.darkSteel, 1.12, 0.1, 0.86, 0, 0.28, 0);
  for (const sx of [-0.48, 0.48]) for (const sz of [-0.33, 0.33]) { k.box(M.darkSteel, 0.06, 0.14, 0.06, sx, 0.2, sz); k.cyl(M.rubberBlack, 0.09, 0.06, sx, 0.09, sz, 0, 0, PI / 2, 10); }
  for (const sx of [-0.7, 0.7]) k.cyl(M.darkSteel, 0.045, 0.14, sx, 1.05, 0, 0, 0, PI / 2, 8);
  k.box(M.darkSteel, 1.06, 0.05, 0.05, 0, 1.2, 0.52);
  k.box(M.white, 0.5, 0.18, 0.01, 0, 0.95, 0.485);
  k.toGroup(g);
  const lid = new THREE.Group(); lid.position.set(0, 1.36, -0.52); g.add(lid);
  const lk = new Kit(); lk.box(paint(color, 0.5, 0.15), 1.38, 0.06, 1.08, 0, 0.03, 0.54); lk.box(M.darkSteel, 0.5, 0.05, 0.05, 0, 0.06, 1.06); lk.toGroup(lid);
  // a couple of bags poking out when it is full
  const bags = new THREE.Group(); g.add(bags);
  for (const [bx, bz, c] of [[-0.3, 0.1, 0x1c1d1f], [0.25, -0.15, 0x2f5fa0], [0.05, 0.25, 0x1c1d1f]]) { const m = new THREE.Mesh(GEO.sph, paint(c, 0.4, 0.05)); m.scale.set(0.3, 0.24, 0.28); m.position.set(bx, 1.22, bz); m.castShadow = true; bags.add(m); }
  const col = colBox(x, z, 0.68, 0.53, 0, 1.4, yaw); col.dyn = true;
  return { g, lid, bags, col, home: { x, z, yaw }, fill: rand(0.5, 1), lidA: 0 };
}
function syncBin(b) {
  const g = b.g; b.col.x = g.position.x; b.col.z = g.position.z; b.col.ry = g.rotation.y; b.col.c = Math.cos(g.rotation.y); b.col.s = Math.sin(g.rotation.y);
  b.col.y0 = Math.max(0, g.position.y - 0.2); b.col.y1 = g.position.y + 1.4;
  b.lid.rotation.x = -b.lidA; b.bags.visible = b.fill > 0.45 && b.lidA < 1.4;
}

// ---------------------------------------------------------------------------------------------
class GarbageTruck {
  constructor(K, W) {
    this.K = K; this.W = W;
    const g = this.g = new THREE.Group(); K.add(g);
    const k = new Kit(), green = paint(0x2c7a43, 0.45, 0.35), greenD = paint(0x1f5c31, 0.5, 0.35);
    const cab = truckCabKit(k, 0xf2f2ee, 2.4, 4.9, {});
    k.box(M.darkSteel, 1.0, 0.3, 8.6, 0, 0.95, 0.1);
    k.box(M.darkSteel, 2.36, 0.28, 0.34, 0, 0.75, 4.85);
    // compactor body: ribs, a white band with the city services name
    k.box(green, 2.46, 2.42, 5.6, 0, 2.33, -0.5);
    k.box(green, 2.26, 0.2, 5.5, 0, 3.62, -0.5);
    for (let z = -2.9; z < 2.2; z += 1.12) k.box(greenD, 2.54, 2.34, 0.1, 0, 2.3, z);
    k.box(M.white, 2.48, 0.32, 5.62, 0, 1.55, -0.5);
    k.box(M.black, 2.2, 2.2, 0.04, 0, 2.3, -3.32);
    k.box(M.darkSteel, 2.5, 0.25, 1.2, 0, 1.05, 2.5);
    // fuel tank, toolbox, exhaust
    k.cyl(M.chrome, 0.28, 1.1, 1.05, 0.95, 1.6, PI / 2, 0, 0, 12); k.box(M.darkSteel, 0.5, 0.45, 0.9, -1.0, 0.95, 1.4);
    k.rod(M.darkSteel, -1.05, 1.4, 2.3, -1.05, 3.5, 2.3, 0.07);
    for (const sz of [3.55, -1.35, -2.55]) for (const sx of [-1.08, 1.08]) k.box(M.darkSteel, 0.42, 0.18, 1.2, sx, 1.15, sz);
    k.toGroup(g);
    for (const s of [-1, 1]) {
      const t = signTexture(['خدمات شهری', 'پسماند صنعت‌شهر'], { bg: '#1f5c31', w: 512, h: 160 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.1), ownMat(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), true));
      m.position.set(s * 1.285, 2.55, -0.6); m.rotation.y = s * PI / 2; g.add(m);
    }
    this.cab = cab;
    // wheels that turn
    this.wheels = [];
    for (const z of [3.55, -1.35, -2.55]) for (const x of [-1.08, 1.08]) {
      const w = new THREE.Group(); w.position.set(x, 0.5, z); g.add(w);
      const wk = new Kit(); wk.cyl(M.rubberBlack, 0.5, 0.38, 0, 0, 0, 0, 0, PI / 2, 16); wk.cyl(M.chrome, 0.28, 0.4, 0, 0, 0, 0, 0, PI / 2, 10); wk.box(M.darkSteel, 0.42, 0.06, 0.12, 0, 0, 0); wk.toGroup(w);
      this.wheels.push(w);
    }
    // amber beacons on the cab roof, reversing lights at the back
    this.beaconM = ownMat(new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xff9a10, emissiveIntensity: 0.2, roughness: 0.3 }));
    for (const s of [-0.75, 0.75]) { const b = new THREE.Mesh(GEO.cyl(10), this.beaconM); b.scale.set(0.13, 0.18, 0.13); b.position.set(s, 3.0, 3.85); g.add(b); }
    // tailgate: hinged at the top rear of the body, carries the hopper, the packer blade and the lifter
    const tg = this.tail = new THREE.Group(); tg.position.set(0, 3.5, -3.3); g.add(tg);
    const tk = new Kit();
    tk.box(green, 2.46, 2.72, 1.5, 0, -1.36, -0.75);
    tk.box(greenD, 2.5, 0.12, 1.54, 0, -0.06, -0.75);
    tk.box(M.black, 2.0, 0.95, 0.06, 0, -1.95, -1.52);
    tk.box(M.darkSteel, 2.24, 0.12, 0.34, 0, -2.42, -1.58);
    tk.box(M.hazard, 2.48, 0.3, 0.04, 0, -2.75, -1.52);
    for (const s of [-1, 1]) {
      tk.box(M.redLight, 0.16, 0.24, 0.05, s * 1.05, -2.2, -1.53); tk.box(M.amberLight, 0.16, 0.12, 0.05, s * 1.05, -1.98, -1.53);
      tk.box(M.plate, 0.62, 0.06, 0.42, s * 0.86, -3.03, -1.7);
      tk.rod(M.chrome, s * 1.1, -2.6, -1.55, s * 1.1, -0.9, -1.55, 0.025);
    }
    tk.toGroup(tg);
    this.revM = ownMat(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.3 }));
    for (const s of [-0.7, 0.7]) { const r = new THREE.Mesh(GEO.box, this.revM); r.scale.set(0.14, 0.1, 0.04); r.position.set(s, -2.5, -1.54); tg.add(r); }
    // packer blade inside the hopper (seen through the opening)
    const pb = this.blade = new THREE.Group(); pb.position.set(0, -1.4, -0.9); tg.add(pb);
    const bm = new THREE.Mesh(GEO.box, M.darkSteel); bm.scale.set(1.9, 0.08, 0.8); bm.position.set(0, 0, -0.35); pb.add(bm);
    // lifter arms, pivoting on the hopper lip
    const lf = this.lifter = new THREE.Group(); lf.position.set(0, -2.15, -1.45); tg.add(lf);
    const lk = new Kit();
    for (const s of [-0.74, 0.74]) { lk.beam(M.darkSteel, s, 0, 0, s, -0.3, -0.8, 0.09, 0.09); lk.box(M.darkSteel, 0.12, 0.14, 0.14, s, -0.3, -0.8); }
    lk.box(M.darkSteel, 1.6, 0.1, 0.1, 0, 0, 0); lk.toGroup(lf);
    // garbage inside the body (seen when the tailgate is up) and the ejector plate
    this.loadM = new THREE.Mesh(GEO.box, paint(0x4a4236, 0.95, 0.05)); this.loadM.position.set(0, 2.1, -0.6); this.loadM.visible = false; g.add(this.loadM);
    this.ejector = new THREE.Mesh(GEO.box, M.darkSteel); this.ejector.scale.set(2.2, 2.2, 0.12); this.ejector.position.set(0, 2.3, 2.0); g.add(this.ejector);
    // crew: the driver in the cab, a loader on the rear step
    this.driver = new Humanoid(Object.assign(randomLook(), { helmet: '#f4f4f0', vest: '#c6ff2e' }));
    this.driver.root.position.set(cab.driver.x, cab.driver.y, cab.driver.z); g.add(this.driver.root);
    this.crew = new Humanoid(Object.assign(randomLook(), { helmet: '#f4f4f0', vest: '#ff7a00' })); K.add(this.crew.root);
    this.cw = { x: 0, z: 0, y: 0, yaw: 0, mode: 'ride' };
    this.col = colBox(0, 0, 1.3, 4.65, 0, 3.7); this.col.dyn = true;
    this.me = { g, d: 0, speed: 0 }; (K.traffic || (K.traffic = [])).push(this.me);
    // the round: out of the hall, along the road both ways, back through the yard; then reverse in
    this.legs = [
      new Route([[TIP[0], TIP[1]], [132, 8], [162, 8], [162, 12], [116, 12], [116, 8], [129, 8], [129, 44], [140, 44]], 4.5),
      new Route([[140, 44], [132, 44], [TIP[0], TIP[1]]], 5.5),
    ];
    const L = this.legs[0];
    this.stops = W.bins.map((b) => ({ d: nearestD(L, b.stop[0], b.stop[1]), bin: b })).sort((a, c) => a.d - c.d);
    this.doorOpenD = nearestD(L, 129, 32); this.doorShutD = nearestD(L, 132, 42);
    this.leg = 0; this.d = nearestD(L, 140, 8); this.speed = 0; this.load = 0.35; this.done = new Set(); this.task = null;
    this.s = {}; this.lift = 0; this.tailA = 0; this.bladeT = 0; this.beepT = 0; this.wdist = 0;
    this.m4 = new THREE.Matrix4(); this.v3 = new THREE.Vector3();
    this.place(0);
    K.anim.push((dt, t) => this.update(dt, t));
  }
  get route() { return this.legs[this.leg]; }
  get dir() { return this.leg === 1 ? -1 : 1; }
  toWorld(lx, lz) { const g = this.g, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y); return [g.position.x + lx * c + lz * s, g.position.z - lx * s + lz * c]; }
  place(dt) {
    const s = this.route.at(this.d, this.s), g = this.g, yaw = s.yaw + (this.dir < 0 ? PI : 0);
    const px = g.position.x, pz = g.position.z;
    g.position.set(s.x, 0, s.z);
    g.rotation.y = dt ? dampAngle(g.rotation.y, yaw, 7, dt) : yaw;
    const c = Math.cos(g.rotation.y), sn = Math.sin(g.rotation.y);
    this.col.x = s.x - sn * 0.1; this.col.z = s.z - c * 0.1; this.col.ry = g.rotation.y; this.col.c = c; this.col.s = sn;
    const moved = Math.hypot(s.x - px, s.z - pz) * (this.dir < 0 ? -1 : 1);
    if (dt) for (const w of this.wheels) w.rotation.x += moved / 0.5;
  }
  update(dt, t) {
    const g = this.g, W = this.W;
    // beacons turn while working on the road, reverse lights and beeper when backing up
    const working = this.task || this.leg === 1;
    this.beaconM.emissiveIntensity = (Math.sin(t * 9) > 0.2 ? 2.6 : 0.15) * (working || this.speed < 7 ? 1 : 0.4);
    this.revM.emissiveIntensity = this.leg === 1 && !this.task ? 2.2 : 0;
    if (this.task) this.runTask(dt, t);
    else this.drive(dt);
    // tailgate, lifter, blade
    this.tail.rotation.x = this.tailA;
    this.lifter.rotation.x = this.lift;
    if (this.bladeT > 0) { this.bladeT = Math.max(0, this.bladeT - dt); const u = 1 - this.bladeT / 3; this.blade.rotation.x = Math.sin(u * PI) * 1.1; this.blade.position.z = -0.9 + Math.sin(u * PI * 2) * 0.15; }
    if (g.visible) {
      this.driver.update(dt, { sit: 1, drive: true, grounded: true, lookYaw: this.leg === 1 ? 0.9 : 0 });
      this.crewTick(dt);
    }
  }
  drive(dt) {
    const g = this.g, R = this.route, fwd = this.dir > 0, W = this.W;
    const inYard = g.position.z > 17 || this.leg === 1;
    let want = this.leg === 1 ? 1.5 : inYard ? 3.2 : 6.5;
    let stopAt = R.len;
    if (this.leg === 0) for (const st of this.stops) if (!this.done.has(st) && st.d > this.d - 0.2 && st.d < stopAt) stopAt = st.d;
    want = Math.min(want, Math.sqrt(2 * 1.8 * Math.max(0, stopAt - this.d - 0.05)) + 0.15);
    // people and vehicles in the way (behind the truck when reversing)
    const who = fwd ? someoneAhead(g, 4.2, 9 + this.speed, 1.7) : someoneAhead(g, -10, -4.4, 1.7);
    if (who) { want = 0; if (who === 'player' && G.t > (this.hornT || 0) && this.speed < 0.5) { this.hornT = G.t + 6; Audio.near(fwd ? 'toot' : 'reverse', g.position.x, g.position.z, 30); } }
    for (const o of this.K.traffic) if (o !== this.me && (fwd ? aheadOf(g, o.g.position.x, o.g.position.z, 1, 12, o.player ? 2.2 : 1.9) : aheadOf(g, o.g.position.x, o.g.position.z, -12, -2, 2.2))) want = 0;
    this.speed = want < this.speed ? Math.max(want, this.speed - 7 * dt) : Math.min(want, this.speed + 1.6 * dt);
    const d0 = this.d;
    this.d = Math.min(R.len, this.d + this.speed * dt); this.me.d = this.d; this.me.speed = this.speed;
    this.place(dt);
    if (this.leg === 1 && this.speed > 0.2 && (this.beepT -= dt) <= 0) { this.beepT = 0.9; Audio.near('reverse', g.position.x, g.position.z, 34); }
    // the hall's door opens as the truck comes through the yard and shuts behind it
    if (this.leg === 0 && d0 < this.doorOpenD && this.d >= this.doorOpenD && W.door.want < 0.5) W.door.toggle();
    if (this.leg === 0 && d0 < this.doorShutD && this.d >= this.doorShutD && W.door.want > 0.5) W.door.toggle();
    // stops: a bin, the end of the round (gear change), the tipping place
    if (this.leg === 0) for (const st of this.stops) if (!this.done.has(st) && this.d >= st.d - 0.06 && this.speed < 0.4) { this.done.add(st); this.speed = 0; this.task = { kind: 'bin', st, t: 0, ph: 'down' }; return; }
    if (this.d >= R.len - 0.02 && this.speed < 0.3) {
      this.speed = 0;
      if (this.leg === 0) this.task = { kind: 'gear', t: 0 };
      else this.task = { kind: 'tip', t: 0 };
    }
  }
  runTask(dt, t) {
    const T = this.task, W = this.W; T.t += dt;
    if (T.kind === 'gear') {
      if (T.t > 1.6) { this.leg = 1; this.d = 0; this.task = null; Audio.near('hydraulic', this.g.position.x, this.g.position.z, 20); }
      return;
    }
    if (T.kind === 'tip') return this.tipTask(T, dt);
    if (T.kind === 'bin') return this.binTask(T, dt);
  }
  // ------------------------------------------------------------------ tipping in the hall
  tipTask(T, dt) {
    const W = this.W, t = T.t, g = this.g;
    if (!T.sfx) { T.sfx = true; Audio.near('hydraulic', g.position.x, g.position.z, 34); T.load = this.load; }
    if (t < 1) return;
    if (t < 4.6) this.tailA = smooth((t - 1) / 3.6) * 1.12;
    this.loadM.visible = t < 11.4 && T.load > 0.02;
    if (t >= 4.6 && t < 11) {
      const u = (t - 4.6) / 6.4;
      this.ejector.position.z = 2.0 - u * 4.9;
      const len = Math.max(0.05, this.ejector.position.z + 3.25);
      this.loadM.scale.set(2.1, 1.0 + T.load * 1.1, len); this.loadM.position.set(0, 1.15 + (1.0 + T.load * 1.1) / 2, -3.25 + len / 2);
      const k = T.load / 6.4 * dt; this.load = Math.max(0, this.load - k); W.pile.add(k);
      if ((T.fx = (T.fx || 0) - dt) <= 0 && T.load > 0.02) {
        T.fx = 0.07;
        const [x, z] = this.toWorld(rand(-0.9, 0.9), -3.8), c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
        W.bits.drop(x, rand(1.4, 2.6), z, -s * rand(1, 2.5) + rand(-0.5, 0.5), rand(-0.5, 1), -c * rand(1, 2.5) + rand(-0.5, 0.5), 0.12, randi(0, 3), 1.6);
        if (Math.random() < 0.4) emit.dust(x - s * 1.5, 0.2, z - c * 1.5, 2, 0.9);
      }
      if (!T.press) { T.press = true; Audio.near('press', g.position.x, g.position.z, 30); }
    } else {
      this.loadM.scale.set(2.1, 2.0, 5.2); this.loadM.position.set(0, 2.15, -0.6);
    }
    if (t >= 11.2 && t < 15) { this.tailA = (1 - smooth((t - 11.2) / 3.8)) * 1.12; this.ejector.position.z = Math.min(2.0, -2.9 + ((t - 11.2) / 3.8) * 4.9); if (!T.close) { T.close = true; Audio.near('hydraulic', g.position.x, g.position.z, 30); } }
    if (t >= 15.6) { this.tailA = 0; this.ejector.position.z = 2.0; this.loadM.visible = false; this.leg = 0; this.d = 0; this.done.clear(); this.task = null; }
  }
  // ------------------------------------------------------------------ emptying a bin
  binTask(T, dt) {
    const b = T.st.bin, cw = this.cw, g = this.g, yaw = g.rotation.y;
    const lp = this.toWorld(0, -5.55);                       // where the bin stands for the lifter
    const lever = this.toWorld(1.62, -4.7);
    const walkTo = (x, z, v) => { const dx = x - cw.x, dz = z - cw.z, d = Math.hypot(dx, dz); if (d < 0.05) { cw.v = 0; return true; } const st = Math.min(d, v * dt); cw.x += (dx / d) * st; cw.z += (dz / d) * st; cw.yaw = dampAngle(cw.yaw, Math.atan2(dx, dz), 10, dt); cw.v = v; return d < 0.06; };
    switch (T.ph) {
      case 'down': {
        if (!T.from) { const [x, z] = this.toWorld(0.86, -5.05); T.from = [x, z]; cw.mode = 'walk'; cw.x = x; cw.z = z; cw.y = 0.48; cw.yaw = yaw; }
        const u = Math.min(1, T.t / 0.45); cw.y = 0.48 * (1 - u) + Math.sin(u * PI) * 0.18;
        if (u >= 1) { cw.y = 0; T.ph = 'toBin'; }
        break;
      }
      case 'toBin': {
        // stand on the far side of the bin from the truck and push it to the lifter
        const ux = lp[0] - b.home.x, uz = lp[1] - b.home.z, ul = Math.hypot(ux, uz) || 1;
        T.u = [ux / ul, uz / ul];
        if (walkTo(b.home.x - T.u[0] * 0.95, b.home.z - T.u[1] * 0.95, 1.6)) { T.ph = 'push'; T.p0 = [b.home.x, b.home.z]; T.k = 0; T.len = ul; Audio.near('pickup', b.home.x, b.home.z, 20); }
        break;
      }
      case 'push': {
        T.k = Math.min(1, T.k + (1.05 * dt) / T.len);
        const e = smooth(T.k), bx = T.p0[0] + (lp[0] - T.p0[0]) * e, bz = T.p0[1] + (lp[1] - T.p0[1]) * e;
        b.g.position.set(bx, 0, bz); b.g.rotation.y = dampAngle(b.g.rotation.y, yaw, 3.5, dt);
        cw.x = bx - T.u[0] * 0.95; cw.z = bz - T.u[1] * 0.95; cw.yaw = dampAngle(cw.yaw, Math.atan2(T.u[0], T.u[1]), 8, dt); cw.v = 1.0; cw.carry = true;
        if (T.k >= 1) { b.g.rotation.y = yaw; T.ph = 'toLever'; cw.carry = false; }
        syncBin(b);
        break;
      }
      case 'toLever': {
        if (walkTo(lever[0], lever[1], 1.4)) { cw.yaw = yaw - PI / 2; T.ph = 'lift'; T.t = 0; Audio.near('hydraulic', lp[0], lp[1], 26); }
        break;
      }
      case 'lift': {
        cw.work = 'panel'; cw.v = 0; cw.yaw = dampAngle(cw.yaw, yaw - PI / 2, 8, dt);
        const t = T.t;
        this.lift = t < 1.8 ? smooth(t / 1.8) * 2.35 : t < 3.4 ? 2.35 + Math.sin((t - 1.8) * 9) * 0.06 * (t < 3 ? 1 : 0) : 2.35 * (1 - smooth(Math.min(1, (t - 3.4) / 1.6)));
        // the bin rides on the lifter arms
        this.lifter.updateMatrixWorld(true);
        this.m4.copy(this.lifter.matrixWorld).multiply(this.binOff || (this.binOff = new THREE.Matrix4().makeTranslation(0, -1.35, -0.8)));
        this.m4.decompose(b.g.position, b.g.quaternion, this.v3);
        b.lidA = clamp((this.lift - 1.3) * 2.2, 0, 2.3);
        if (this.lift > 1.9 && b.fill > 0.02) {
          // the bags fall into the hopper
          if ((T.fx = (T.fx || 0) - dt) <= 0) {
            T.fx = 0.09; const [x, z] = this.toWorld(rand(-0.6, 0.6), -4.5);
            this.W.bits.drop(x, 2.5, z, rand(-0.3, 0.3), -1, 0, 1.25, randi(0, 3), 0.7);
            if (Math.random() < 0.3) emit.dust(x, 2.0, z, 2, 0.5);
          }
          const k = Math.min(b.fill, dt * 0.9); b.fill -= k; this.load = Math.min(1.4, this.load + k * 0.28);
          if (!T.clank) { T.clank = true; Audio.near('clank', lp[0], lp[1], 26); }
        }
        if (t > 3.4 && !T.blade) { T.blade = true; this.bladeT = 3; Audio.near('press', lp[0], lp[1], 28); }
        if (t >= 5.0) { this.lift = 0; b.lidA = 0; b.g.position.y = 0; b.g.rotation.set(0, yaw, 0); T.ph = 'toBack'; cw.work = null; }
        syncBin(b);
        break;
      }
      case 'toBack': {
        const bx = lp[0] - T.u[0] * 0.95, bz = lp[1] - T.u[1] * 0.95;
        if (walkTo(bx, bz, 1.4)) { T.ph = 'return'; T.k = 0; }
        break;
      }
      case 'return': {
        // pull the empty bin back to its place by the curb
        T.k = Math.min(1, T.k + (1.1 * dt) / T.len);
        const e = smooth(T.k), bx = lp[0] + (T.p0[0] - lp[0]) * e, bz = lp[1] + (T.p0[1] - lp[1]) * e;
        b.g.position.set(bx, 0, bz); b.g.rotation.y = dampAngle(b.g.rotation.y, b.home.yaw, 3, dt);
        cw.x = bx - T.u[0] * 0.95; cw.z = bz - T.u[1] * 0.95; cw.yaw = dampAngle(cw.yaw, Math.atan2(-T.u[0], -T.u[1]), 8, dt); cw.v = 1.0; cw.carry = true;
        if (T.k >= 1) { b.g.rotation.y = b.home.yaw; T.ph = 'toStep'; cw.carry = false; }
        syncBin(b);
        break;
      }
      case 'toStep': {
        const st = this.toWorld(0.95, -5.6);
        if (walkTo(st[0], st[1], 1.7)) { T.ph = 'up'; T.t = 0; }
        break;
      }
      case 'up': {
        const u = Math.min(1, T.t / 0.4); cw.y = 0.48 * u + Math.sin(u * PI) * 0.15; cw.v = 0;
        if (u >= 1) { cw.mode = 'ride'; this.task = null; Audio.near('beep', g.position.x, g.position.z, 20); }
        break;
      }
    }
  }
  crewTick(dt) {
    const cw = this.cw, h = this.crew;
    if (cw.mode === 'ride') {
      const [x, z] = this.toWorld(0.86, -5.05);
      h.root.position.set(x, 0.48 + (cw.y > 0.48 ? 0 : 0), z); h.root.rotation.y = this.g.rotation.y;
      h.update(dt, { grounded: true, speed: 0, lookYaw: 0.4 });
      cw.x = x; cw.z = z; cw.yaw = this.g.rotation.y;
      return;
    }
    h.root.position.set(cw.x, cw.y || 0, cw.z); h.root.rotation.y = cw.yaw;
    h.update(dt, { grounded: true, speed: cw.v || 0, carry: !!cw.carry, work: cw.work || null });
  }
}

// ---------------------------------------------------------------------------------------------
export function wasteSystem(K) {
  const B = K.B;
  const W = K.waste = { bins: [], bits: new Bits(K) };
  K.anim.push((dt) => W.bits.update(dt));
  // ---- the transfer hall
  pave(K, M.asphalt, 124, 44, 142, 50, 0.022);
  const H = hall(K, { x: HALL.x, z: HALL.z, w: HALL.w, d: HALL.d, h: HALL.h, wall: M.sheetGreen, band: M.sheetCream, bandH: 1.0, front: -1, doors: [{ dx: TIP[0] - HALL.x, w: 5.6, h: 5.6 }, { dx: -3, w: 1.6, h: 2.5 }], name: 'ایستگاه انتقال پسماند' });
  W.door = H.doors[0];
  signBoard(K, ['ایستگاه انتقال و تفکیک پسماند'], HALL.x - 2, HALL.z - HALL.d / 2 - 0.05, PI, 9, 1.3, { bg: '#1f5c31', y: 6.6, wall: true });
  // push wall behind the tipping floor, wheel stop for the truck, floor markings
  box(B, M.concreteDark, 10, 1.6, 0.6, PILE[0], 0, HALL.z + HALL.d / 2 - 0.65, 0, { col: true });
  box(B, M.hazard, 3.4, 0.22, 0.3, TIP[0], 0, TIP[1] + 3.25, 0, { col: true });
  for (const s of [-1, 1]) box(B, M.lineYellow, 0.14, 0.012, 12, TIP[0] + s * 1.75, 0.012, 52.5, 0, { cast: false });
  box(B, paint(0x3b362e, 1, 0), 9, 0.02, 7, PILE[0], 0.01, PILE[1] - 0.2, 0, { cast: false });
  // ---- the heap: grows when a truck tips, shrinks under the grapple
  const pileG = new THREE.Group(); pileG.position.set(PILE[0], 0, PILE[1]); K.add(pileG);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 11, 2).translate(0, 0.5, 0), paint(0x4d463b, 0.95, 0.05)); cone.castShadow = true; cone.receiveShadow = true; pileG.add(cone);
  const deb = new THREE.InstancedMesh(GEO.box, ownMat(new THREE.MeshStandardMaterial({ roughness: 0.7 })), 60);
  { const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < 60; i++) { const a = rand(0, 6.28), r = Math.sqrt(rand(0.02, 0.9)), it = ITEM[i % 4]; e.set(rand(0, 3), rand(0, 3), rand(0, 3)); q.setFromEuler(e); v.set(Math.cos(a) * r, (1 - r) * 0.98, Math.sin(a) * r); s.set(it.s[0] * 0.5, it.s[1] * 1.4, it.s[2] * 0.5); deb.setMatrixAt(i, m.compose(v, q, s)); deb.setColorAt(i, c.setHex(i % 7 === 0 ? 0xe8e0d0 : i % 5 === 0 ? 0xc8322e : it.c)); } }
  deb.castShadow = true; pileG.add(deb);
  const pcol = colCyl(PILE[0], PILE[1], 1, 0, 1); pcol.dyn = true;
  W.pile = {
    a: 0.55,
    add(k) { this.a = Math.min(1.3, this.a + k); this.sync(); },
    take(k) { const t = Math.min(this.a, k); this.a -= t; this.sync(); return t; },
    sync() {
      const r = 1.1 + 2.5 * Math.sqrt(this.a), h = 0.25 + 1.9 * Math.sqrt(this.a);
      pileG.scale.set(r, h, r); pileG.visible = this.a > 0.01;
      pcol.r = pcol.br = r * 0.62; pcol.y1 = h * 0.55; pcol.y0 = this.a > 0.01 ? 0 : -9;
    },
  };
  W.pile.sync();
  // ---- bins by the road (each knows where the truck stops for it)
  for (const [x, z, yaw, sx, sz, c] of [[146, 4.7, PI, 150.3, 8, 0x2c7a43], [157, 15.3, 0, 152.7, 12, 0x2f5fa0], [124, 15.3, 0, 119.7, 12, 0x2c7a43]]) {
    const b = makeBin(K, x, z, yaw, c); b.stop = [sx, sz]; W.bins.push(b);
  }
  K.anim.push((dt) => { for (const b of W.bins) { if (b.fill < 1 && !(W.truck && W.truck.task && W.truck.task.st && W.truck.task.st.bin === b)) b.fill = Math.min(1, b.fill + dt / 70); syncBin(b); } });
  // ---- the truck
  W.truck = new GarbageTruck(K, W);
  // ---- grapple handler between the heap and the hopper
  grapple(K, W);
  // ---- the picking line
  pickingLine(K, W);
  K.noSpots.push([114, 44, 142, 69]);
}

// a material handler with an orange-peel grab: bites from the heap, drops into the hopper
function grapple(K, W) {
  const B = K.B, [gx, gz] = GRAB;
  const base = new Kit();
  base.box(M.black, 3.6, 0.8, 0.9, 0, 0.4, -1.15); base.box(M.black, 3.6, 0.8, 0.9, 0, 0.4, 1.15);
  base.box(M.darkSteel, 2.2, 0.6, 1.8, 0, 1.0, 0); base.cyl(M.darkSteel, 0.8, 0.3, 0, 1.4, 0, 0, 0, 0, 16);
  base.toBatch(B, gx, 0, gz, 0); colBox(gx, gz, 1.8, 1.6, 0, 1.5);
  const up = new THREE.Group(); up.position.set(gx, 1.55, gz); K.add(up);
  const uk = new Kit(), yel = paint(0xe0a010, 0.45, 0.3);
  uk.box(yel, 2.8, 1.1, 2.2, -0.5, 0.55, 0);
  uk.box(yel, 1.4, 0.65, 1.3, 0.7, 1.45, -0.55); uk.box(M.carGlass, 1.4, 1.0, 1.3, 0.7, 2.3, -0.55, 0, 0, 0, false); uk.box(yel, 1.5, 0.1, 1.4, 0.7, 2.85, -0.55);
  uk.box(M.darkSteel, 1.2, 1.0, 2.1, -1.6, 0.9, 0);
  uk.toGroup(up);
  const boom = new THREE.Group(); boom.position.set(0.5, 1.3, 0.55); up.add(boom);
  const bk = new Kit(); bk.box(yel, 0.5, 0.6, 6.8, 0, 0, 3.4); bk.box(M.darkSteel, 0.2, 0.2, 2.8, 0, -0.45, 1.6); bk.toGroup(boom);
  boom.rotation.x = -0.42;
  const cable = new THREE.Mesh(GEO.box, M.darkSteel); K.add(cable);
  const grab = new THREE.Group(); K.add(grab);
  const hub = new THREE.Mesh(GEO.cyl(12), paint(0x3a3f45, 0.5, 0.6)); hub.scale.set(0.42, 0.5, 0.42); hub.position.y = 0.1; grab.add(hub);
  const tines = [];
  for (let i = 0; i < 5; i++) {
    const p = new THREE.Group(); p.rotation.y = (i / 5) * PI * 2; grab.add(p);
    const tine = new THREE.Group(); tine.position.set(0, -0.1, 0.32); p.add(tine);
    const m = new THREE.Mesh(GEO.box, M.darkSteel); m.scale.set(0.24, 1.1, 0.07); m.position.set(0, -0.5, 0.12); m.rotation.x = 0.35; m.castShadow = true; tine.add(m);
    tines.push(tine);
  }
  const bite = new THREE.Mesh(GEO.sph, paint(0x4d463b, 0.95, 0.05)); bite.scale.set(0.55, 0.4, 0.55); bite.position.y = -0.75; grab.add(bite);
  const op = new Humanoid(Object.assign(randomLook(), { helmet: '#f4f4f0' })); op.root.position.set(0.7, 1.15, -0.65); up.add(op.root);
  // both stops at the same reach, so the boom only slews
  // the boom tip is 6.75 m out and 0.5 m to the side of the slew axis
  const tipOff = Math.atan2(0.5, 6.75);
  const yawOf = (x, z) => Math.atan2(x - gx, z - gz) - tipOff;
  const yP = yawOf(PILE[0], PILE[1]), yH = yawOf(HOP[0], HOP[1]);
  const gp = [gx + Math.sin(yP + tipOff) * 6.77, gz + Math.cos(yP + tipOff) * 6.77];
  const tip = new THREE.Vector3();
  let t = 0, phase = 0, holding = 0;
  const ang = (a, b, u) => a + angDiff(a, b) * u;
  K.anim.push((dt) => {
    t += dt;
    let yw = up.userData.yw ?? yH, drop = 0, open = 1;
    if (phase === 0) { yw = yH; open = 1; if (t > 2 && W.pile.a > 0.04 && W.line.level < 0.85) { phase = 1; t = 0; } }
    else if (phase === 1) { yw = ang(yH, yP, smooth(Math.min(1, t / 3.4))); if (t >= 3.4) { phase = 2; t = 0; } }
    else if (phase === 2) {
      yw = yP; drop = Math.sin(Math.min(1, t / 2.2) * PI) * (1.2 + Math.sqrt(W.pile.a) * 0.4); open = t < 1.1 ? 1 : 1 - smooth((t - 1.1) / 0.6);
      if (t > 1.3 && !holding) { holding = W.pile.take(0.07); Audio.near('clank', PILE[0], PILE[1], 24); emit.dust(gp[0], 0.6, gp[1], 4, 0.6); }
      if (t >= 2.2) { phase = 3; t = 0; }
    } else if (phase === 3) { yw = ang(yP, yH, smooth(Math.min(1, t / 3.6))); open = 0; if (t >= 3.6) { phase = 4; t = 0; } }
    else if (phase === 4) {
      yw = yH; open = smooth(Math.min(1, t / 0.5)); drop = Math.sin(Math.min(1, t / 1.6) * PI) * 0.6;
      if (t > 0.3 && holding) { W.line.feed(holding); for (let i = 0; i < 6; i++) W.bits.drop(HOP[0] + rand(-0.4, 0.4), 4.3, HOP[1] + rand(-0.4, 0.4), rand(-0.5, 0.5), -0.5, rand(-0.5, 0.5), 3.0, randi(0, 3), 0.8); emit.dust(HOP[0], 3.5, HOP[1], 3, 0.5); holding = 0; }
      if (t >= 1.6) { phase = 0; t = 0; }
    }
    up.userData.yw = yw; up.rotation.y = yw;
    boom.updateMatrixWorld(true); tip.set(0, 0, 6.8); boom.localToWorld(tip);
    grab.position.set(tip.x, tip.y - 2.6 - drop, tip.z); grab.rotation.y = yw;
    for (const q of tines) q.rotation.x = -0.15 + open * 0.75;
    bite.visible = !!holding;
    cable.position.set(tip.x, (tip.y + grab.position.y + 0.3) / 2, tip.z); cable.scale.set(0.05, Math.max(0.1, tip.y - grab.position.y - 0.3), 0.05);
    op.update(dt, { sit: 1, drive: true, grounded: true, lookYaw: 0 });
  });
}

// ---------------------------------------------------------------------------------------------
// hopper, inclined belt, the picking platform with its sorters and the skips under it
function pickingLine(K, W) {
  const B = K.B, bx = BELT_X;
  const frame = paint(0x2f6f9a, 0.5, 0.5), belt = paint(0x1d1e20, 0.9, 0.05);
  // hopper
  box(B, frame, 2.7, 1.4, 2.7, HOP[0], 2.0, HOP[1], 0);
  box(B, M.black, 2.4, 0.04, 2.4, HOP[0], 3.38, HOP[1], 0, { cast: false });
  for (const [ox, oz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) box(B, M.darkSteel, 0.18, 2.0, 0.18, HOP[0] + ox, 0, HOP[1] + oz, 0, { col: true });
  // inclined belt and the flat picking belt
  const [a, b, c] = BELT;
  const inc = Math.hypot(b[1] - a[1], b[2] - a[2]), pitch = Math.atan2(b[1] - a[1], a[2] - b[2]);
  const midY = (a[1] + b[1]) / 2, midZ = (a[2] + b[2]) / 2;
  const pk = new Kit();
  pk.box(belt, 0.9, 0.06, inc, 0, 0, 0, pitch, 0, 0); pk.box(frame, 1.1, 0.22, inc, 0, -0.14, 0, pitch, 0, 0);
  for (const s of [-1, 1]) pk.box(frame, 0.06, 0.25, inc, s * 0.56, 0.08, 0, pitch, 0, 0);
  pk.toBatch(B, bx, midY - 0.03, midZ, 0);
  box(B, belt, 0.9, 0.06, b[2] - c[2], bx, c[1] - 0.06, (b[2] + c[2]) / 2, 0, { cast: false });
  box(B, frame, 1.1, 0.22, b[2] - c[2] + 0.3, bx, c[1] - 0.3, (b[2] + c[2]) / 2, 0);
  for (const s of [-1, 1]) box(B, frame, 0.06, 0.22, b[2] - c[2], bx + s * 0.56, c[1] - 0.06, (b[2] + c[2]) / 2, 0);
  for (let z = c[2] + 0.2; z < b[2]; z += 0.7) cyl(B, M.steel, 0.05, 1.0, bx, c[1] - 0.13, z, 8);
  box(B, M.darkSteel, 0.16, 2.8, 0.16, bx, 0, 59.8, 0, { col: true });
  for (const z of [52.2, 55.0, 57.6]) for (const s of [-0.45, 0.45]) box(B, M.darkSteel, 0.08, 0.72, 0.08, bx + s, 3.0, z, 0, { cast: false });
  // the platform
  const P = { x0: 117.7, x1: 122.3, z0: 51.0, z1: 58.6, y: 3.0 };
  box(B, M.plate, P.x1 - P.x0, 0.15, P.z1 - P.z0, (P.x0 + P.x1) / 2, P.y - 0.15, (P.z0 + P.z1) / 2, 0, { col: true });
  for (const x of [P.x0 + 0.1, P.x1 - 0.1]) for (const z of [P.z0 + 0.1, (P.z0 + P.z1) / 2, P.z1 - 0.1]) box(B, M.darkSteel, 0.16, P.y - 0.15, 0.16, x, 0, z, 0, { col: true });
  railing(B, P.x0, P.z0, P.x0, P.z1, P.y); railing(B, P.x0, P.z1, P.x1, P.z1, P.y); railing(B, P.x0, P.z0, P.x1, P.z0, P.y);
  railing(B, P.x1, P.z0 + 1.4, P.x1, P.z1, P.y);
  for (const [x0, z0, x1, z1] of [[P.x0, P.z0, P.x0, P.z1], [P.x0, P.z1, P.x1, P.z1], [P.x0, P.z0, P.x1, P.z0], [P.x1, P.z0 + 1.4, P.x1, P.z1]]) colBox((x0 + x1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0) / 2 + 0.05, Math.abs(z1 - z0) / 2 + 0.05, P.y, P.y + 1.1);
  stairs(B, P.x1 + 0.6, P.z0 + 5.4, PI, 1.0, P.y);
  box(B, M.plate, 1.2, 0.15, 1.4, P.x1 + 0.6, P.y - 0.15, P.z0 + 0.7, 0, { col: true });
  // a canopy over the pickers with lights, and the belt's control box
  box(B, M.sheetGrey, P.x1 - P.x0 + 0.4, 0.12, P.z1 - P.z0, (P.x0 + P.x1) / 2, P.y + 2.7, (P.z0 + P.z1) / 2, 0, { cast: false });
  for (const z of [52.5, 55, 57.5]) box(B, G._hallLamp || M.lamp, 1.2, 0.06, 0.2, (P.x0 + P.x1) / 2, P.y + 2.62, z, 0, { cast: false });
  box(B, M.darkSteel, 0.5, 0.8, 0.3, P.x1 - 0.35, P.y + 0.6, P.z1 - 0.35, 0);
  const runL = ownMat(new THREE.MeshStandardMaterial({ color: 0x30ff60, emissive: 0x20ff50, emissiveIntensity: 1.6 }));
  K.mesh(GEO.box, runL, P.x1 - 0.35, P.y + 1.12, P.z1 - 0.52, 0, 0, 0, false).scale.set(0.08, 0.08, 0.03);
  // skips under the platform, one per kind, with the sorted stuff piling up inside
  const skipCol = [0x2f6fc0, 0x8a6a3a, 0x8a9098, 0x4a4a48];
  const fills = SKIP_Z.map((z, i) => {
    const sk = paint(skipCol[i], 0.55, 0.3);
    box(B, sk, 2.4, 1.3, 1.6, bx, 0, z, 0, { col: true });
    box(B, M.black, 2.2, 0.02, 1.4, bx, 1.31, z, 0, { cast: false });
    const f = K.mesh(GEO.box, paint(ITEM[i].c, 0.85, 0.1), bx, 0.6, z); f.scale.set(2.2, 0.1, 1.4);
    // chute from the belt down into the skip
    if (i < 3) { box(B, M.darkSteel, 0.5, 1.5, 0.6, bx + 0.95, 1.5, z, 0); box(B, M.darkSteel, 0.5, 0.06, 0.6, bx + 0.95, P.y + 0.02, z, 0, { cast: false }); }
    return { mesh: f, z, n: rand(0.1, 0.5) };
  });
  const setFill = (k) => { const f = fills[k], h = 0.1 + f.n * 1.05; f.mesh.scale.y = h; f.mesh.position.y = 1.31 - 1.2 + h / 2; };
  fills.forEach((f, i) => setFill(i));
  // the sorters
  const sorters = SORT.map((s, i) => {
    const h = new Humanoid(Object.assign(randomLook(), { helmet: ['#f4f4f0', '#ffc21a', '#3aa655'][i], vest: '#c6ff2e' }));
    h.root.position.set(bx + 1.25, P.y, s.z); h.root.rotation.y = -PI / 2; K.add(h.root);
    return { h, ...s, busy: 0 };
  });
  // items on the belt
  const N = 44;
  const items = new THREE.InstancedMesh(GEO.box, ownMat(new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1 })), N);
  items.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); items.castShadow = true; items.count = 0; items.frustumCulled = false; K.add(items);
  const L1 = inc, L2 = b[2] - c[2], LEN = L1 + L2;
  const onBelt = [], flying = [];
  const at = (s, out) => {
    if (s < L1) { const u = s / L1; out.x = a[0]; out.y = a[1] + (b[1] - a[1]) * u; out.z = a[2] + (b[2] - a[2]) * u; }
    else { const u = (s - L1) / L2; out.x = b[0]; out.y = b[1]; out.z = b[2] + (c[2] - b[2]) * u; }
    return out;
  };
  const line = W.line = {
    level: 0.3, running: true,
    feed(k) { this.level = Math.min(1, this.level + k * 3.5); },
  };
  let spawnT = 0;
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color(), pos = {};
  const toSkip = (it, k, from) => { flying.push({ type: it.type, k, x: from.x, y: from.y, z: from.z, t: 0 }); };
  line.pickAt = (z, n = 1) => {
    // the player picks: the nearest items of a sortable kind near z go to their skips
    let got = 0;
    for (let i = onBelt.length - 1; i >= 0 && got < n; i--) {
      const it = onBelt[i]; if (it.s < L1 || it.type === 3) continue;
      at(it.s, pos); if (Math.abs(pos.z - z) > 2.2) continue;
      onBelt.splice(i, 1); toSkip(it, it.type, pos); got++;
    }
    return got;
  };
  line.count = () => onBelt.filter((it) => it.s > L1 - 1 && it.type !== 3).length;
  K.anim.push((dt, t) => {
    // a steady stream from the hopper while there is waste in it
    if (line.level > 0.01 && (spawnT -= dt) <= 0 && onBelt.length < N - 6) {
      spawnT = rand(0.32, 0.6);
      const r = Math.random(), type = r < 0.32 ? 0 : r < 0.6 ? 1 : r < 0.78 ? 2 : 3;
      onBelt.push({ s: 0, type, rx: rand(0, 3), ry: rand(0, 3), ox: rand(-0.3, 0.3) });
      line.level = Math.max(0, line.level - 0.012);
    }
    const sp = 0.85;
    for (let i = onBelt.length - 1; i >= 0; i--) {
      const it = onBelt[i]; it.s += sp * dt;
      if (it.s >= LEN) { onBelt.splice(i, 1); at(LEN, pos); toSkip(it, 3, pos); continue; }
      // a sorter grabs the items of their kind as they pass
      if (it.s > L1) {
        at(it.s, pos);
        for (const S of sorters) if (S.type === it.type && S.busy <= 0 && Math.abs(pos.z - S.z) < 0.18 && Math.random() < 0.85) { S.busy = 0.7; onBelt.splice(i, 1); toSkip(it, it.type, pos); break; }
      }
    }
    for (const S of sorters) { S.busy -= dt; S.h.update(dt, { grounded: true, speed: 0, work: S.busy > 0 ? 'panel' : 'inspect' }); }
    // picked things fly into the chute and land in the skip
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i]; f.t += dt;
      const tz = SKIP_Z[f.k], tx = f.k < 3 ? bx + 0.95 : bx, ty = f.k < 3 ? P.y : 1.5;
      const u = Math.min(1, f.t / 0.5);
      f.dx = f.x + (tx - f.x) * u; f.dz = f.z + (tz - f.z) * u; f.dy = f.y + (ty - f.y) * u + Math.sin(u * PI) * 0.35;
      if (f.t > 0.5) f.dy = ty - (f.t - 0.5) * 6;
      if (f.dy < 1.3) { flying.splice(i, 1); const sk = fills[f.k]; sk.n = Math.min(1, sk.n + 0.006); setFill(f.k); }
    }
    // full skips get swapped for empty ones now and then
    for (let k = 0; k < fills.length; k++) if (fills[k].n >= 1) { fills[k].n = 0.05; setFill(k); }
    let n = 0;
    for (const it of onBelt) {
      const T = ITEM[it.type]; at(it.s, pos);
      e.set(it.s < L1 ? pitch : 0, it.ry, 0); q.setFromEuler(e);
      v.set(pos.x + it.ox, pos.y + T.s[1] / 2 + 0.04, pos.z); sc.set(T.s[0], T.s[1], T.s[2]);
      items.setMatrixAt(n, mtx.compose(v, q, sc)); items.setColorAt(n, col.setHex(T.c)); n++;
    }
    for (const f of flying) {
      if (n >= N) break;
      const T = ITEM[f.type]; e.set(f.t * 6, f.t * 4, 0); q.setFromEuler(e); v.set(f.dx ?? f.x, f.dy ?? f.y, f.dz ?? f.z); sc.set(T.s[0], T.s[1], T.s[2]);
      items.setMatrixAt(n, mtx.compose(v, q, sc)); items.setColorAt(n, col.setHex(T.c)); n++;
    }
    items.count = n; items.instanceMatrix.needsUpdate = true; if (items.instanceColor) items.instanceColor.needsUpdate = true;
  });
  // the player can pick too: a spot at the free end of the platform
  const ps = { x: bx + 1.25, z: 51.9 };
  K.uses.push({
    x: ps.x, z: ps.z, y: P.y, r: 1.4,
    label: (p) => (p.carry.n ? null : line.count() ? 'تفکیک زباله روی نوار (+' + faNum(Math.round(12 * payK())) + ')' : 'نوار خالی است؛ منتظر بار گرپل باش…'),
    go: (p) => {
      if (!line.count()) { Audio.play('deny'); G.ui.toast('روی نوار چیزی برای تفکیک نیست؛ گرپل الان از دپو بار می‌آورد.', '', 'تفکیک پسماند', 2600); return; }
      p.startWork({ pos: new THREE.Vector3(ps.x, P.y, ps.z), look: new THREE.Vector3(bx, P.y + 1.0, ps.z), onDone: () => {
        const got = line.pickAt(ps.z, 4);
        if (got) { pay(12, ps.x, P.y, ps.z); G.ui.toast(faNum(got) + ' تکه بازیافتی از نوار جدا شد و به اسکیپ خودش رفت.', 'good', 'تفکیک پسماند', 2400); }
        else G.ui.toast('چیزی برای جدا کردن نماند؛ همه باقیمانده بود.', '', 'تفکیک پسماند', 2200);
      } }, 2.6, 'panel');
    },
  });
  K.freeWork.push({ id: 'sortwaste', title: 'تفکیک پسماند روی نوار', desc: 'در ایستگاه انتقال پسماند (شمال مرکز بازیافت) از پله‌ها بالا برو و کنار نوار، پلاستیک و کاغذ و قوطی را جدا کن.', payText: '۱۲ سکه هر بار', picks: [], drops: [], spot: () => [ps.x, P.y, ps.z] });
}
