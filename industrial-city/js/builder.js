import { THREE, G, PI, clamp, faNum, damp, dampAngle } from './core.js';
import { colBox, colCyl } from './build.js';
import { Audio } from './audio.js';
import { emit, FX } from './particles.js';
import { groundHeight } from './physics.js';
import { WORLD } from './terrain.js';
import { removeColliders } from './cars.js';
import { PlayerCar, PlayerForklift } from './drive.js';
import { pieceDefs, bmat, fixedMat, BMATS, BMAT, matInfo, customMat } from './buildparts.js';
import { objDefs, objMats, OBJ_LIST, OBJ_CATS, animateScreens } from './buildobjs.js';

// =============================================================================================
// Free building. In build mode the player aims (the screen centre, the mouse, or a tap) and puts
// pieces of any material and any object anywhere in the zone: on the ground, on top of or beside
// what is already there, under a ceiling. Everything gets real colliders (walk on it, climb the
// stairs, sit on the chairs), coworkers path around it, and each zone keeps what was built in it.
// Materials and objects come from the build shop, or all of them without limit with the code.
// =============================================================================================

const MAX_N = 4000, REACH = 45, EPS = 0.02, TOL = 0.15, ONE = [1, 1, 1], SZ_MIN = 0.05, SZ_MAX = 50;
export const STARTER = { brick: 80, block: 40, concrete: 60, wood: 30, glass: 16, pW: 40, tile: 30, parquet: 30, roof: 30, 'o:chair': 2, 'o:table': 1, 'o:bed': 1, 'o:sofa': 1, 'o:tv': 1, 'o:floorLamp': 1, 'o:plantPot': 2 };
const $ = (id) => document.getElementById(id);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _w = new THREE.Vector3(), _wc = new THREE.Vector3(), _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2();

// ------------------------------------------------------------------ a placed thing
class Inst {
  constructor(def, mat, x, y, z, r, sc) {
    this.def = def; this.mat = mat; this.x = x; this.y = y; this.z = z; this.r = r;
    this.yaw = (r * PI) / 4; this.c = Math.cos(this.yaw); this.s = Math.sin(this.yaw);
    const k = !def.vehicle && sc ? sc : ONE; this.sx = k[0]; this.sy = k[1]; this.sz = k[2];
    this.size = [def.size[0] * this.sx, def.size[1] * this.sy, def.size[2] * this.sz];
    this.cols = []; this.slots = []; this.st = {}; this.live = null; this.pop = 1;
  }
  get scaled() { return this.sx !== 1 || this.sy !== 1 || this.sz !== 1; }
  // a point given in the thing's own (unscaled) model space
  world(lx, ly, lz, out = _w) { return this.wr(lx * this.sx, ly * this.sy, lz * this.sz, out); }
  // a point given in metres around the thing (after its size change)
  wr(lx, ly, lz, out = _w) { return out.set(this.x + lx * this.c + lz * this.s, this.y + ly, this.z - lx * this.s + lz * this.c); }
  center() { return this.wr(0, this.size[1] / 2, 0, _wc); }
  // boxes in the thing's own space, for aiming at it and for keeping room around it
  boxes() {
    if (this._b) return this._b;
    const { boxes, cyls } = scaledCols(this.def, this.sx, this.sy, this.sz), out = boxes.map((c) => c.slice());
    for (const c of cyls) out.push([c[0], c[1], c[2], c[2], c[3], c[4]]);
    if (!out.length || this.def.vehicle) { out.length = 0; out.push([0, 0, this.size[0] / 2, this.size[2] / 2, 0, Math.max(0.02, this.size[1])]); }
    this._b = out; return out;
  }
  row() {
    if (this.drv) { const g = this.drv.g; return [this.def.id, '', r3(g.position.x), 0, r3(g.position.z), r3(g.rotation.y / (PI / 4))]; }
    const r = [this.def.id, this.mat || '', r3(this.x), r3(this.y), r3(this.z), r3(this.r)];
    if (this.scaled) r.push(r4(this.sx), r4(this.sy), r4(this.sz));
    return r;
  }
  sc() { return [this.sx, this.sy, this.sz]; }
}
// a thing's colliders after a size change: boxes [x, z, hx, hz, y0, y1] and cylinders [x, z, r, y0, y1]
function scaledCols(def, sx = 1, sy = 1, sz = 1) {
  const [w, h, d] = def.size, boxes = [], cyls = [];
  if (def.ramp && (sy !== 1 || sz !== 1)) {
    // a slope is walked up in steps: keep each one low enough to step on
    const W = w * sx, H = h * sy, D = d * sz, n = Math.max(2, Math.ceil(H / 0.22));
    for (let k = 0; k < n; k++) { const z0 = -D / 2 + (k * D) / n; boxes.push([0, (z0 + D / 2) / 2, W / 2, (D / 2 - z0) / 2, (H * k) / n, (H * (k + 1)) / n]); }
    return { boxes, cyls };
  }
  for (const c of def.cols || []) boxes.push([c[0] * sx, c[1] * sz, c[2] * sx, c[3] * sz, c[4] * sy, c[5] * sy]);
  for (const c of def.cyls || []) {
    const a = c[2] * sx, b = c[2] * sz;
    if (Math.abs(a - b) <= 0.15 * Math.max(a, b)) cyls.push([c[0] * sx, c[1] * sz, Math.max(a, b), c[3] * sy, c[4] * sy]);
    else boxes.push([c[0] * sx, c[1] * sz, a * 0.88, b * 0.88, c[3] * sy, c[4] * sy]);
  }
  return { boxes, cyls };
}
const r3 = (v) => Math.round(v * 1000) / 1000;
const r2 = (v) => Math.round(v * 100) / 100;
const faDec = (v) => r2(v).toLocaleString('fa-IR', { maximumFractionDigits: 2 });
const r4 = (v) => Math.round(v * 10000) / 10000;
const rowSc = (r) => (r[6] ? [r[6], r[7] || 1, r[8] || 1] : null);

// ------------------------------------------------------------------ instanced drawing
class Pool {
  constructor(root, geo, mat) { this.root = root; this.geo = geo; this.mat = mat; this.cap = 0; this.n = 0; this.own = []; this.mesh = null; this.grow(8); }
  grow(cap) {
    const m = new THREE.InstancedMesh(this.geo, this.mat, cap);
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = this.n;
    if (this.mesh) { m.instanceMatrix.array.set(this.mesh.instanceMatrix.array.subarray(0, this.n * 16)); this.root.remove(this.mesh); this.mesh.dispose(); }
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceMatrix.needsUpdate = true;
    this.root.add(m); this.mesh = m; this.cap = cap;
  }
  add(matrix, inst) {
    if (this.n >= this.cap) this.grow(this.cap * 2);
    const i = this.n++; this.mesh.count = this.n; this.own[i] = inst;
    this.mesh.setMatrixAt(i, matrix); this.mesh.instanceMatrix.needsUpdate = true;
    return i;
  }
  set(i, matrix) { this.mesh.setMatrixAt(i, matrix); this.mesh.instanceMatrix.needsUpdate = true; }
  remove(i) {
    const last = --this.n;
    if (i !== last) {
      const a = this.mesh.instanceMatrix.array; a.copyWithin(i * 16, last * 16, last * 16 + 16);
      const o = this.own[last]; this.own[i] = o;
      for (const s of o.slots) if (s.pool === this && s.i === last) { s.i = i; break; }
    }
    this.own.length = this.n; this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { if (this.mesh) { this.root.remove(this.mesh); this.mesh.dispose(); this.mesh = null; } }
}

// ------------------------------------------------------------------ thumbnails (a small renderer of its own)
class Thumbs {
  constructor() { this.cache = new Map(); this.queue = []; this.r = null; }
  init() {
    if (this.r) return;
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setSize(96, 96); r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6a6258, 2.2));
    const d = new THREE.DirectionalLight(0xffffff, 2.4); d.position.set(3, 5, 4); this.scene.add(d);
    this.cam = new THREE.PerspectiveCamera(28, 1, 0.05, 200);
  }
  // img elements wait for their picture; parts: [{geo, mat}]
  want(key, img, parts, size) {
    if (this.cache.has(key)) { img.src = this.cache.get(key); return; }
    const q = this.queue.find((e) => e.key === key);
    if (q) q.imgs.push(img); else this.queue.push({ key, imgs: [img], parts, size });
  }
  pump(n = 3) {
    if (!this.queue.length) return;
    this.init();
    for (let k = 0; k < n && this.queue.length; k++) {
      const e = this.queue.shift(), g = new THREE.Group();
      for (const p of e.parts()) g.add(new THREE.Mesh(p.geo, p.mat));
      const [w, h, d] = e.size, rad = Math.max(0.35, Math.hypot(w, h, d) / 2);
      g.rotation.y = -0.6; this.scene.add(g);
      const dist = rad / Math.sin((28 * PI) / 360) * 1.05;
      this.cam.position.set(0, h / 2 + dist * 0.42, dist * 0.9); this.cam.lookAt(0, h / 2, 0);
      this.r.render(this.scene, this.cam);
      const url = this.r.domElement.toDataURL('image/png');
      this.scene.remove(g);
      this.cache.set(e.key, url); for (const img of e.imgs) img.src = url;
    }
    if (!this.queue.length) setTimeout(() => { if (!this.queue.length && this.r) { this.r.dispose(); this.r.forceContextLoss(); this.r = null; } }, 4000);
  }
}

// ------------------------------------------------------------------ the builder
export class Builder {
  constructor() {
    this.active = false; this.list = []; this.pools = new Map(); this.root = null; this.K = null; this.zi = -1;
    this.sel = null; this.mat = 'brick'; this.rot = 0; this.tool = 'build'; this.undo = [];
    this.aim = null; this.cand = null; this.mouse = null; this.saveT = -1; this.thumbs = new Thumbs();
    this.uiT = 0; this.ready = false;
    this.scales = {};          // the size the player gave each kind of thing
    this.free = false;         // free placement: fine grid and 15° turns
    this.fly = false;          // flying while building
    this.lockMove = false;     // walking switched off while building
    this.holdT = 0; this.lastPut = null; this.holdKey = false; this.holdBtn = false;
    this.rockets = []; this.tpLock = null; this.tpT = 0;
  }
  get del() { return this.tool === 'del'; }
  set del(v) { this.tool = v ? 'del' : 'build'; }
  get inv() { return G.save.binv || (G.save.binv = { ...STARTER }); }
  defs() {
    if (!this.ready) { this.P = pieceDefs(); this.O = objDefs(); this.ready = true; }
    return this;
  }
  def(id) { this.defs(); return this.P[id] || this.O[id] || null; }

  // ---------------------------------------------------------- zone lifecycle
  load(K, zi) {
    this.unload();
    this.K = K; this.zi = zi;
    this.root = new THREE.Group(); this.root.name = 'builds'; G.scene.add(this.root);
    const rows = (G.save.builds || {})[zi] || [];
    if (rows.length) this.defs();
    for (const r of rows) { const d = this.def(r[0]); if (d) this.add(d, r[1] || null, r[2], r[3], r[4], r[5], false, rowSc(r)); }
    this.undo.length = 0;
  }
  unload() {
    if (this.active) this.exit();
    for (const I of this.list.slice()) this.drop(I);
    this.list.length = 0;
    for (const p of this.pools.values()) p.dispose();
    this.pools.clear();
    if (this.root) { G.scene.remove(this.root); this.root = null; }
    this.K = null; this.zi = -1;
  }

  // ---------------------------------------------------------- add / remove
  pool(key, geo, mat) {
    let p = this.pools.get(key);
    if (!p) { p = new Pool(this.root, geo, mat); this.pools.set(key, p); }
    return p;
  }
  matrix(I, sc = 1) {
    _p.set(I.x, I.y, I.z); _q.setFromAxisAngle(_up, I.yaw); _s.set(sc * I.sx, sc * I.sy, sc * I.sz);
    return _m.compose(_p, _q, _s);
  }
  add(def, mat, x, y, z, r, anim = true, sc = null) {
    const I = new Inst(def, mat, x, y, z, r, sc), K = this.K;
    // drivable vehicles are the game's own cars and forklifts
    if (def.vehicle) {
      const d = def.vehicle === 'fork' ? new PlayerForklift(K, x, z, I.yaw, def.color) : new PlayerCar(K, x, z, I.yaw, def.color);
      d.animFn = K.anim[K.anim.length - 1]; I.drv = d;
      this.list.push(I); if (anim) this.fx(I);
      return I;
    }
    const m = this.matrix(I, anim ? 0.6 : 1);
    if (def.kind === 'piece') {
      def.parts.forEach((p, k) => {
        const key = def.id + '|' + k + '|' + (p.mat === 'main' ? mat : p.mat);
        const pool = this.pool(key, p.geo, p.mat === 'main' ? bmat(mat) : fixedMat(p.mat));
        I.slots.push({ pool, i: pool.add(m, I) });
      });
    } else {
      def.parts.forEach((p, k) => { const pool = this.pool('o|' + def.id + '|' + k, p.geo, p.matObj); I.slots.push({ pool, i: pool.add(m, I) }); });
    }
    // colliders and the coworkers' walking grid
    const SC = scaledCols(def, I.sx, I.sy, I.sz);
    for (const c of SC.boxes) {
      const wx = x + c[0] * I.c + c[1] * I.s, wz = z - c[0] * I.s + c[1] * I.c;
      const k = colBox(wx, wz, c[2], c[3], y + c[4], y + c[5], I.yaw, G.colliders, 'bld');
      if (def.tramp) { k.tramp = def.tramp; if (def.push) { k.push = def.push; k.ps = I.s; k.pc = I.c; } }
      I.cols.push(k);
    }
    for (const c of SC.cyls) { const wx = x + c[0] * I.c + c[1] * I.s, wz = z - c[0] * I.s + c[1] * I.c; I.cols.push(colCyl(wx, wz, c[2], y + c[3], y + c[4], G.colliders, 'bld')); }
    if (G.nav && G.nav.mark) for (const c of I.cols) G.nav.mark(c, 1);
    // moving parts
    if (def.live === 'door') this.makeDoor(I);
    else if (typeof def.live === 'function') {
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = I.yaw; g.scale.set(I.sx, I.sy, I.sz); this.root.add(g);
      I.live = { g, upd: def.live(g, I, objMats()) || null };
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    }
    if (anim) { I.pop = 0; this.fx(I); }
    this.list.push(I);
    return I;
  }
  fx(I) {
    const d = I.def, w = Math.min(6, Math.max(I.size[0], I.size[2]));
    emit.dust(I.x, I.y + 0.05, I.z, Math.round(4 + w * 3), 0.6 + w * 0.2);
    Audio.play(d.kind === 'piece' ? (I.mat === 'steel' || I.mat === 'glass' ? 'clank' : 'drop') : 'pickup', 0.8);
  }
  // takes a thing out of the world (no refund)
  drop(I) {
    for (const s of I.slots) s.pool.remove(s.i);
    I.slots.length = 0;
    if (G.nav && G.nav.bc) for (const c of I.cols) G.nav.mark(c, -1);
    removeColliders(I.cols);
    if (I.doorCol) { const a = [I.doorCol]; if (G.nav && G.nav.bc && !I.st.open) G.nav.mark(I.doorCol, -1); removeColliders(a); I.doorCol = null; }
    if (I.live) {
      I.live.g.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.userData.ownMat) o.material.dispose(); });
      this.root && this.root.remove(I.live.g); I.live = null;
    }
    if (I.drv) this.dropVehicle(I.drv);
    const i = this.list.indexOf(I); if (i >= 0) this.list.splice(i, 1);
    if (G.player && G.player.perch && G.player.perch.inst === I) G.player.unperch();
  }
  dropVehicle(d) {
    const K = this.K; if (!K) return;
    if (d.player) return;
    const i = (K.drivables || []).indexOf(d); if (i >= 0) K.drivables.splice(i, 1);
    const j = K.anim.indexOf(d.animFn); if (j >= 0) K.anim.splice(j, 1);
    if (K.traffic) { const t = K.traffic.findIndex((q) => q.g === d.g); if (t >= 0) K.traffic.splice(t, 1); }
    if (d.car) { removeColliders(d.cols); d.car.dispose(); }
    else if (d.F) { removeColliders(d.F.cols); d.F.driver && d.F.driver.dispose(); d.g.traverse((o) => { if (o.isMesh && !o.geometry.userData.shared) o.geometry.dispose(); }); d.g.parent && d.g.parent.remove(d.g); }
  }
  makeDoor(I) {
    const g = new THREE.Group(); g.position.set(I.x, I.y, I.z); g.rotation.y = I.yaw; g.scale.set(I.sx, I.sy, I.sz); this.root.add(g);
    const hinge = new THREE.Group(); hinge.position.set(-0.41, 0.02, 0); g.add(hinge);
    const wood = bmat('woodD'), leaf = new THREE.Mesh(THREE_BOX(), wood); leaf.scale.set(0.82, 2.1, 0.045); leaf.position.set(0.41, 1.05, 0); hinge.add(leaf);
    for (const z of [-0.035, 0.035]) { const h = new THREE.Mesh(THREE_BOX(), fixedMat('frame')); h.scale.set(0.12, 0.025, 0.025); h.position.set(0.72, 1.0, z); hinge.add(h); }
    for (let i = 0; i < 2; i++) { const pnl = new THREE.Mesh(THREE_BOX(), bmat('wood')); pnl.scale.set(0.6, 0.75, 0.055); pnl.position.set(0.41, 0.55 + i * 0.95, 0); hinge.add(pnl); }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    I.live = { g, upd: (dt) => { hinge.rotation.y = damp(hinge.rotation.y, I.st.open ? -1.5 : 0, 6, dt); } };
    this.doorShut(I);
  }
  doorShut(I) {
    const wx = I.x, wz = I.z;
    I.doorCol = colBox(wx, wz, 0.43 * I.sx, 0.04 * I.sz, I.y, I.y + 2.14 * I.sy, I.yaw, G.colliders, 'bld');
    if (G.nav && G.nav.mark) G.nav.mark(I.doorCol, 1);
  }
  toggleDoor(I) {
    I.st.open = !I.st.open; Audio.play('door', 0.8);
    if (I.st.open) { if (I.doorCol) { if (G.nav && G.nav.bc) G.nav.mark(I.doorCol, -1); removeColliders([I.doorCol]); I.doorCol = null; } }
    else this.doorShut(I);
  }

  // ---------------------------------------------------------- inventory
  // a bigger piece takes more material (by its volume next to the normal one); a thing is one thing
  need(def, mat, sc = ONE) {
    if (def.kind !== 'piece') return { key: 'o:' + def.id, n: 1 };
    const key = matInfo(mat).custom ? 'pW' : mat;
    return { key, n: Math.max(1, Math.round(def.cost * sc[0] * sc[1] * sc[2])) };
  }
  have(key) { return G.save.bAll ? Infinity : this.inv[key] || 0; }
  spend(def, mat, sign, sc = ONE) {
    if (G.save.bAll) return;
    const { key, n } = this.need(def, mat, sc), inv = this.inv;
    inv[key] = Math.max(0, (inv[key] || 0) - sign * n);
  }

  // ---------------------------------------------------------- aiming
  ray(sx, sy) {
    _ndc.set((sx / innerWidth) * 2 - 1, -(sy / innerHeight) * 2 + 1);
    G.camera.updateMatrixWorld(); _ray.setFromCamera(_ndc, G.camera);
    return _ray.ray;
  }
  // nearest thing the ray hits: a built thing, any zone collider or the ground
  hit(R) {
    const o = R.origin, d = R.direction;
    let best = { t: REACH, n: null, inst: null };
    // built things
    for (const I of this.list) {
      const px = I.drv ? I.drv.g.position.x : I.x, pz = I.drv ? I.drv.g.position.z : I.z, yaw = I.drv ? I.drv.g.rotation.y : I.yaw;
      const c = Math.cos(yaw), s = Math.sin(yaw), dx = o.x - px, dz = o.z - pz;
      const lox = dx * c - dz * s, loz = dx * s + dz * c, ldx = d.x * c - d.z * s, ldz = d.x * s + d.z * c;
      for (const b of I.boxes()) {
        const t = slab(lox - b[0], o.y - I.y - b[4], loz - b[1], ldx, d.y, ldz, b[2], b[5] - b[4], b[3], best.t);
        if (t) { best = { t: t.t, ln: t.n, inst: I, c, s }; }
      }
    }
    if (best.inst) { const [nx, ny, nz] = best.ln; best.n = [nx * best.c + nz * best.s, ny, -nx * best.s + nz * best.c]; }
    // the zone
    for (const C of G.colliders) {
      if (C.tag === 'bld' || C.dyn) continue;
      if (C.t === 1) {
        const t = cylHit(o, d, C, best.t); if (t) best = { t: t.t, n: t.n, inst: null };
      } else {
        const dx = o.x - C.x, dz = o.z - C.z;
        // quick reject: distance from the box centre to the ray in plan
        const lox = dx * C.c - dz * C.s, loz = dx * C.s + dz * C.c, ldx = d.x * C.c - d.z * C.s, ldz = d.x * C.s + d.z * C.c;
        const t = slab(lox, o.y - C.y0, loz, ldx, d.y, ldz, C.hx, C.y1 - C.y0, C.hz, best.t, true);
        if (t) { const [nx, ny, nz] = t.n; best = { t: t.t, n: [nx * C.c + nz * C.s, ny, -nx * C.s + nz * C.c], inst: null }; }
      }
    }
    if (d.y < -1e-4) { const t = -o.y / d.y; if (t > 0 && t < best.t) best = { t, n: [0, 1, 0], inst: null }; }
    if (!best.n) return null;
    best.p = [o.x + d.x * best.t, o.y + d.y * best.t, o.z + d.z * best.t];
    return best;
  }
  aimPoint() {
    if (this.mouse && this.mouse.on) return [this.mouse.x, this.mouse.y];
    return [innerWidth / 2, innerHeight / 2];
  }

  // ---------------------------------------------------------- where the selected thing would go
  // the size the selected thing will have (its multipliers along width, height and length)
  selSc() { const S = this.sel; if (!S || S.def.vehicle) return ONE; return this.scales[S.def.id] || ONE; }
  // turn of the selected thing in eighths of a full turn: right angles for pieces, 45° for things, 15° when free
  rotFor(def) {
    let r = ((this.rot % 8) + 8) % 8;
    if (!this.free) r = def.kind === 'piece' ? (Math.round(r / 2) * 2) % 8 : Math.round(r) % 8;
    return r3(r);
  }
  candidate(H) {
    const S = this.sel; if (!S || !H) return null;
    const def = S.def, sc = this.selSc(), w = def.size[0] * sc[0], h = def.size[1] * sc[1], d = def.size[2] * sc[2];
    const piece = def.kind === 'piece', p = H.p;
    let r = this.rotFor(def);
    const ya = (r * PI) / 4, ca = Math.abs(Math.cos(ya)), sa = Math.abs(Math.sin(ya));
    const sw = r3(w * ca + d * sa), sd = r3(w * sa + d * ca);     // footprint along the world axes
    const ax = Math.abs(H.n[0]), ay = Math.abs(H.n[1]), az = Math.abs(H.n[2]);
    let up = H.n[1] > 0.7, down = H.n[1] < -0.7, level = null;
    let nx = ay >= 0.7 ? 0 : ax >= az ? Math.sign(H.n[0]) : 0, nz = ay >= 0.7 ? 0 : ax < az ? Math.sign(H.n[2]) : 0;
    // floors and roofs grow outwards: aiming near the edge of a flat piece puts the next one beside it
    const I = H.inst;
    if (piece && up && h <= 0.3 && I && I.def.kind === 'piece' && I.size[1] <= 0.3) {
      const dx = p[0] - I.x, dz = p[2] - I.z, lx = dx * I.c - dz * I.s, lz = dx * I.s + dz * I.c;
      const ex = I.size[0] / 2 - Math.abs(lx), ez = I.size[2] / 2 - Math.abs(lz), m = Math.min(0.3, I.size[0] * 0.3, I.size[2] * 0.3);
      if (Math.min(ex, ez) < m) {
        const lnx = ex <= ez ? Math.sign(lx) : 0, lnz = ex <= ez ? 0 : Math.sign(lz);
        const wnx = lnx * I.c + lnz * I.s, wnz = -lnx * I.s + lnz * I.c;
        nx = Math.abs(wnx) > 0.7 ? Math.sign(wnx) : 0; nz = nx ? 0 : Math.sign(wnz);
        // the hit point moved out onto that edge face
        const fl = ex <= ez ? I.size[0] / 2 : I.size[2] / 2;
        const fx = (ex <= ez ? Math.sign(lx) * fl : lx), fz = (ex <= ez ? lz : Math.sign(lz) * fl);
        p[0] = I.x + fx * I.c + fz * I.s; p[2] = I.z - fx * I.s + fz * I.c;
        up = false; level = I.y;
      }
    }
    const g = this.free ? 0.05 : piece ? (Math.min(sw, sd) < 0.5 ? 0.25 : 0.5) : 0.25, q = this.free ? 0.05 : 0.25;
    const snapMin = (v, ext) => Math.round((v - ext / 2) / g) * g + ext / 2;
    const snapC = (v, k) => Math.round(v / k) * k;
    let x, y, z, why = null;
    const mount = def.mount || 'floor';
    if (piece) {
      if (up || down) {
        x = snapMin(p[0], sw); z = snapMin(p[2], sd); y = up ? p[1] : p[1] - h;
        // on top of (or under) a built piece: stay within its edges when it is big enough
        if (I && I.r % 2 === 0) {
          const t2 = I.r % 4 === 2, iw = t2 ? I.size[2] : I.size[0], id = t2 ? I.size[0] : I.size[2];
          if (sw <= iw + 1e-3) x = clamp(x, I.x - iw / 2 + sw / 2, I.x + iw / 2 - sw / 2);
          if (sd <= id + 1e-3) z = clamp(z, I.z - id / 2 + sd / 2, I.z + id / 2 - sd / 2);
        }
      }
      else {
        if (nx) { x = p[0] + nx * sw / 2; z = snapMin(p[2], sd); } else { z = p[2] + nz * sd / 2; x = snapMin(p[0], sw); }
        const st = this.free ? 0.05 : h >= 0.25 ? h : 0.25, y0 = H.inst ? H.inst.y : 0;
        y = level != null ? level : Math.max(0, y0 + Math.floor((p[1] - y0 + 1e-3) / st) * st);
      }
    } else if (mount === 'wall') {
      if (up || down) { why = 'این وسیله دیواری است؛ به یک دیوار نشانه بگیر.'; x = snapC(p[0], q); z = snapC(p[2], q); y = p[1]; }
      else { r = Math.round(Math.atan2(nx, nz) / (PI / 4)) & 7; x = p[0] + nx * d / 2; z = p[2] + nz * d / 2; if (nx) z = snapC(z, 0.05); else x = snapC(x, 0.05); y = Math.max(0, snapC(p[1] - h / 2, 0.05)); }
    } else if (mount === 'ceil') {
      x = snapC(p[0], q); z = snapC(p[2], q);
      if (down) y = p[1] - h; else { why = 'این وسیله سقفی است؛ به زیر سقف نشانه بگیر.'; y = up ? p[1] : p[1] - h / 2; }
    } else {
      const rad = Math.max(sw, sd) / 2;
      if (up) { x = snapC(p[0], q); z = snapC(p[2], q); y = p[1]; }
      else if (down) { why = 'به زمین یا کف نشانه بگیر.'; x = snapC(p[0], q); z = snapC(p[2], q); y = Math.max(0, p[1] - h); }
      else { x = snapC(p[0] + nx * (rad + 0.02), q); z = snapC(p[2] + nz * (rad + 0.02), q); if (nx) x = p[0] + nx * (rad + 0.02); if (nz) z = p[2] + nz * (rad + 0.02); y = groundHeight(x, p[1] + 0.2, z, 0.2); }
    }
    const C = { def, mat: piece ? this.mat : null, x: r3(x), y: r3(y), z: r3(z), r, why, sx: sc[0], sy: sc[1], sz: sc[2], size: [w, h, d] };
    if (!why) C.why = this.check(C);
    return C;
  }
  // world collision shapes of a candidate (boxes and cylinders)
  // the solid parts of a candidate, a little smaller than drawn: two railings meeting at a corner,
  // a shelf against a wall or a lamp on a beam touch, and touching is fine; only a real overlap stops it
  shapes(C) {
    const def = C.def, yaw = (C.r * PI) / 4, c = Math.cos(yaw), s = Math.sin(yaw), out = [];
    const SC = scaledCols(def, C.sx, C.sy, C.sz);
    const sh = (v) => Math.max(EPS, Math.min(TOL, v * 0.45)), shy = (a, b) => Math.max(EPS, Math.min(0.06, (b - a) * 0.3));
    let cols = SC.boxes.length ? SC.boxes : null;
    if (!cols && !SC.cyls.length) cols = [[0, 0, C.size[0] / 2, C.size[2] / 2, 0, Math.max(0.02, C.size[1])]];
    for (const q of cols || []) out.push({ t: 0, x: C.x + q[0] * c + q[1] * s, z: C.z - q[0] * s + q[1] * c, hx: Math.max(0.005, q[2] - sh(q[2])), hz: Math.max(0.005, q[3] - sh(q[3])), y0: C.y + q[4] + shy(q[4], q[5]), y1: C.y + q[5] - shy(q[4], q[5]), c, s });
    for (const q of SC.cyls) out.push({ t: 1, x: C.x + q[0] * c + q[1] * s, z: C.z - q[0] * s + q[1] * c, r: Math.max(0.005, q[2] - sh(q[2])), y0: C.y + q[3] + shy(q[3], q[4]), y1: C.y + q[4] - shy(q[3], q[4]) });
    return out;
  }
  check(C) {
    const K = this.K, def = C.def, [w, h, d] = C.size, rad = Math.hypot(w, d) / 2;
    if (this.list.length >= MAX_N) return 'به سقف تعداد ساخت در این منطقه رسیدی (' + faNum(MAX_N) + ').';
    if (Math.abs(C.x) + rad > WORLD - 20 || Math.abs(C.z) + rad > WORLD - 20) return 'اینجا آخر دنیای بازی است.';
    if (C.y + h > 60) return 'از این بلندتر نمی‌شود ساخت.';
    if (def.vehicle && C.y > 0.05) return 'ماشین را روی زمین بگذار.';
    for (const r of K.tunnels || []) if (footHits(C, r[0], r[1], r[2], r[3], 0)) return 'داخل تونل نمی‌شود ساخت؛ راه بقیه بسته می‌شود.';
    if (C.y < 4.5) {
      // the real footprint (turned with the piece), not a circle round it: a railing right beside
      // the kerb is fine, only one standing on the road is not
      for (const r of K.mapPaint || []) if (r.t === 'road' && footHits(C, r.x0, r.z0, r.x1, r.z1)) return 'روی خیابان و مسیر ماشین‌ها نمی‌شود ساخت.';
      for (const r of K.navBlocks || []) if (footHits(C, Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3]))) return 'اینجا مسیر یا جای پارک ماشین‌هاست.';
      if (K.spawn && Math.hypot(C.x - K.spawn.x, C.z - K.spawn.z) < 1.6 + Math.min(w, d) / 2) return 'جلوی محل ورود را نبند.';
    }
    const sh = this.shapes(C);
    for (const A of sh) {
      for (const B of G.colliders) {
        if (B.y1 <= A.y0 || B.y0 >= A.y1) continue;
        const br = A.t === 1 ? A.r : Math.hypot(A.hx, A.hz);
        if (Math.abs(B.x - A.x) > br + B.br || Math.abs(B.z - A.z) > br + B.br) continue;
        if (overlap(A, B)) return B.tag === 'bld' ? 'جای این قطعه پر است.' : 'به چیزی برخورد می‌کند.';
      }
      if (def.cols !== undefined && !(def.cols && def.cols.length) && !(def.cyls && def.cyls.length)) continue;   // no colliders of its own (rugs, wall things)
      const P = G.player;
      if (P && overlap(A, { t: 1, x: P.pos.x, z: P.pos.z, r: 0.3, y0: P.pos.y, y1: P.pos.y + 1.8 }) && A.y1 > P.pos.y && A.y0 < P.pos.y + 1.8) return 'روی خودت نمی‌شود ساخت! کمی عقب برو.';
      for (const N of G.npcs) if (A.y1 > N.pos.y && A.y0 < N.pos.y + 1.8 && overlap(A, { t: 1, x: N.pos.x, z: N.pos.z, r: 0.32, y0: 0, y1: 2 })) return 'یک نفر آنجا ایستاده.';
    }
    const { key, n } = this.need(def, C.mat, [C.sx, C.sy, C.sz]);
    if (this.have(key) < n) return def.kind === 'piece' ? matInfo(key).name + ' کافی نداری (' + faNum(n) + ' واحد لازم است)؛ از فروشگاه ساخت بخر.' : 'این وسیله را نداری؛ از فروشگاه ساخت بخر.';
    return null;
  }

  // ---------------------------------------------------------- actions in build mode
  placeAt(sx, sy) {
    if (!this.active || !this.K) return;
    switch (this.tool) {
      case 'del': this.removeAt(sx, sy); return;
      case 'move': this.grabAt(sx, sy); return;
      case 'paint': this.paintAt(sx, sy); return;
      case 'copy': this.pickAt(sx, sy); return;
    }
    const H = sx == null ? this.aim : this.hit(this.ray(sx, sy));
    const C = sx == null ? this.cand : this.candidate(H);
    if (!this.sel) { this.ui.hint('اول از «فهرست» یک قطعه یا وسیله انتخاب کن.'); Audio.play('deny'); return; }
    if (!C) { Audio.play('deny'); return; }
    if (C.why) { Audio.play('deny'); this.ui.flash(C.why); return; }
    const I = this.add(C.def, C.mat, C.x, C.y, C.z, C.r, true, [C.sx, C.sy, C.sz]);
    this.spend(C.def, C.mat, 1, I.sc());
    this.lastPut = [C.x, C.y, C.z];
    this.pushUndo({ t: 'add', I });
    this.swing(I);
    this.remember(this.sel);
    this.changed();
  }
  pushUndo(u) { this.undo.push(u); if (this.undo.length > 80) this.undo.shift(); }
  targetAt(sx, sy) { const H = sx == null ? this.aim : this.hit(this.ray(sx, sy)); return (H && H.inst) || null; }
  removeAt(sx, sy) {
    if (!this.active) return;
    const I = this.targetAt(sx, sy);
    if (!I) { Audio.play('deny'); this.ui.flash('به چیزی که خودت ساختی نشانه بگیر.'); return; }
    if (I.drv && I.drv.player) { Audio.play('deny'); return; }
    this.pushUndo({ t: 'del', row: I.row() });
    this.removeInst(I);
  }
  removeInst(I) {
    const c = I.drv ? I.drv.g.position : I.center();
    emit.dust(c.x, Math.max(0.05, c.y - 0.3), c.z, 10, 1);
    Audio.play('clank', 0.7);
    this.spend(I.def, I.mat, -1, I.sc());
    this.swing(I);
    this.drop(I);
    this.changed();
  }
  // pick a built thing up (its material, size and turn come along) and put it somewhere else
  grabAt(sx, sy) {
    const I = this.targetAt(sx, sy);
    if (!I) { Audio.play('deny'); this.ui.flash('به چیزی که ساختی نشانه بگیر تا برش داری.'); return; }
    if (I.drv && I.drv.player) { Audio.play('deny'); return; }
    const row = I.row(), kind = I.def.kind === 'piece' ? 'piece' : 'obj';
    this.pushUndo({ t: 'del', row });
    this.removeInst(I);
    if (!I.def.vehicle) this.scales[I.def.id] = I.sc();
    this.select(kind, I.def.id);
    if (I.mat) this.setMat(I.mat);
    this.rot = row[5];
    this.ui.hint('برش داشتی! حالا جای تازه‌اش را نشانه بگیر و «ساختن» را بزن.');
  }
  // paint a built piece with the chosen material or colour
  paintAt(sx, sy) {
    const I = this.targetAt(sx, sy);
    if (!I) { Audio.play('deny'); this.ui.flash('به قطعه‌ای که ساختی نشانه بگیر تا رنگش کنی.'); return; }
    if (I.def.kind !== 'piece') { Audio.play('deny'); this.ui.flash('فقط قطعه‌های ساختمانی رنگ می‌شوند؛ وسیله‌ها رنگ خودشان را دارند.'); return; }
    if (I.mat === this.mat) return;
    const sc = I.sc(), { key, n } = this.need(I.def, this.mat, sc);
    if (this.have(key) < n) { Audio.play('deny'); this.ui.flash(matInfo(key).name + ' کافی نداری؛ از فروشگاه ساخت بخر.'); return; }
    const row = I.row();
    this.spend(I.def, I.mat, -1, sc); this.drop(I);
    const J = this.add(I.def, this.mat, I.x, I.y, I.z, I.r, false, sc); this.spend(J.def, J.mat, 1, sc);
    this.pushUndo({ t: 'grp', a: [{ t: 'del', row }, { t: 'add', I: J }] });
    const c = J.center(), col = bmat(J.mat).color, R = Math.min(2.5, Math.max(J.size[0], J.size[2]) / 2);
    for (let i = 0; i < 18; i++) FX.add.spawn(c.x + (Math.random() - 0.5) * 2 * R, c.y + (Math.random() - 0.5) * J.size[1], c.z + (Math.random() - 0.5) * 2 * R, 0, 0.8, 0, 0.7, 0.3, 0.05, col.r, col.g, col.b, 1, 1, 0);
    Audio.play('spray'); this.swing(J); this.changed();
  }
  // copy: the same thing, material, size and turn
  pickAt(sx, sy) {
    const I = this.targetAt(sx, sy);
    if (!I) { if (this.tool === 'copy') { Audio.play('deny'); this.ui.flash('به چیزی که ساختی نشانه بگیر تا از رویش کپی کنی.'); } return; }
    if (!I.def.vehicle) this.scales[I.def.id] = I.sc();
    this.select(I.def.kind === 'piece' ? 'piece' : 'obj', I.def.id);
    if (I.mat) this.setMat(I.mat);
    this.rot = I.drv ? r3(I.drv.g.rotation.y / (PI / 4)) : I.r;
    this.ui.hint('کپی شد: ' + I.def.name + '. هرجا خواستی بسازش.');
  }
  undoLast() {
    const u = this.undo.pop(); if (!u) { Audio.play('deny'); return; }
    this.undoOne(u); Audio.play('click'); this.changed();
  }
  undoOne(u) {
    if (u.t === 'grp') { for (let i = u.a.length - 1; i >= 0; i--) this.undoOne(u.a[i]); return; }
    if (u.t === 'add') {
      // the very thing, or whatever stands in its place now (it may have been painted again)
      let I = this.list.includes(u.I) ? u.I : this.list.find((J) => J.def === u.I.def && Math.abs(J.x - u.I.x) < 1e-3 && Math.abs(J.y - u.I.y) < 1e-3 && Math.abs(J.z - u.I.z) < 1e-3);
      if (I) { this.spend(I.def, I.mat, -1, I.sc()); this.drop(I); }
      return;
    }
    const r = u.row, d = this.def(r[0]); if (!d) return;
    const sc = rowSc(r) || ONE, { key, n } = this.need(d, r[1] || null, sc);
    if (this.have(key) >= n) { this.add(d, r[1] || null, r[2], r[3], r[4], r[5], true, sc); this.spend(d, r[1] || null, 1, sc); }
  }
  swing(I) {
    const p = G.player; if (!p) return;
    const c = I.drv ? I.drv.g.position : I.center();
    p.swingT = 0.45; p.faceAt = Math.atan2(c.x - p.pos.x, c.z - p.pos.z);
  }
  rotate() {
    const piece = this.sel && this.sel.def.kind === 'piece';
    const st = this.free ? 1 / 3 : piece ? 2 : 1;
    this.rot = r3((this.rotFor(this.sel ? this.sel.def : { kind: 'obj' }) + st) % 8);
    Audio.play('click');
  }
  changed() { this.saveT = 1.2; this.ui && this.ui.refresh(); }
  save() {
    if (this.zi < 0) return;
    const B = G.save.builds || (G.save.builds = {});
    B[this.zi] = this.list.map((I) => I.row());
    G.saveNow && G.saveNow();
  }

  // ---------------------------------------------------------- tools, size, flying
  setTool(t) {
    this.tool = this.tool === t ? 'build' : t;
    Audio.play('click'); this.ui && this.ui.refresh();
    const tip = { move: 'جابجایی: به چیزی که ساختی نشانه بگیر و بزن تا برش داری.', paint: 'رنگ‌آمیزی: مصالح یا رنگ را انتخاب کن، بعد به قطعه نشانه بگیر و بزن.', copy: 'کپی: به چیزی نشانه بگیر و بزن تا همان را با همان اندازه و رنگ بسازی.', del: 'حذف: به چیزی که ساختی نشانه بگیر و بزن.' }[this.tool];
    if (tip) this.ui.status(tip, true);
  }
  // size along one axis in metres (0 width, 1 height, 2 length)
  sizeOf(a) { const S = this.sel; return S ? S.def.size[a] * this.selSc()[a] : 0; }
  setSize(a, m) {
    const S = this.sel; if (!S) return;
    if (S.def.vehicle) { Audio.play('deny'); this.ui.flash('اندازهٔ ماشین و لیفتراک عوض نمی‌شود.'); return; }
    const base = Math.max(0.005, S.def.size[a]), sc = this.selSc().slice();
    sc[a] = r4(clamp(m, Math.min(SZ_MIN, base), SZ_MAX) / base);
    this.scales[S.def.id] = sc; this.sizeChanged();
  }
  bump(a, dir) {
    const S = this.sel; if (!S) return;
    if (a === 3) {
      if (S.def.vehicle) { Audio.play('deny'); this.ui.flash('اندازهٔ ماشین و لیفتراک عوض نمی‌شود.'); return; }
      const k = dir > 0 ? 1.1 : 1 / 1.1, sc = this.selSc().map((v, i) => { const b = Math.max(0.005, S.def.size[i]); return r4(clamp(v * k * b, Math.min(SZ_MIN, b), SZ_MAX) / b); });
      this.scales[S.def.id] = sc; this.sizeChanged(); return;
    }
    const m = this.sizeOf(a), st = m < 1 ? 0.1 : m < 4 ? 0.25 : m < 12 ? 0.5 : 1;
    this.setSize(a, Math.max(st, Math.round((m + dir * st) / st) * st));
  }
  resetSize() { const S = this.sel; if (!S) return; delete this.scales[S.def.id]; this.sizeChanged(); }
  sizeChanged() { this.makeGhost(); this.ui && this.ui.refresh(); }
  toggleFree() { this.free = !this.free; Audio.play('click'); this.ui.refresh(); this.ui.status(this.free ? 'ساخت آزاد: جابجایی ۵ سانتی و چرخش ۱۵ درجه' : 'ساخت روی شبکه', true); }
  // lock: the stick and the walk keys do nothing, so a tap anywhere only builds or aims
  toggleLock(on = !this.lockMove) {
    this.lockMove = on; Audio.play(on ? 'lock' : 'click');
    $('hud').classList.toggle('lock', on && this.active); this.ui.refresh();
    this.ui.status(on ? 'حرکت قفل شد؛ دسته حرکت دیگر کار نمی‌کند' : 'قفل حرکت باز شد', true);
  }
  toggleFly() {
    this.fly = !this.fly; Audio.play(this.fly ? 'jump' : 'click');
    $('hud').classList.toggle('fly', this.fly && this.active); this.ui.refresh();
    if (this.fly) this.ui.hint('پرواز! با دکمهٔ پرش (Space) بالا برو و با دکمهٔ پایین (Shift) پایین بیا.');
  }

  // ---------------------------------------------------------- selection
  select(kind, id) {
    this.defs();
    const def = kind === 'piece' ? this.P[id] : this.O[id];
    if (!def) return;
    this.sel = { kind, def };
    this.tool = 'build';
    if (kind === 'obj' && def.mount !== 'wall') this.rot = Math.round((G.game.cam.yaw) / (PI / 4)) & 7;
    this.makeGhost();
    this.ui && this.ui.refresh();
  }
  setMat(id) {
    const m = matInfo(id); if (m.id !== id) return;
    this.mat = id; G.save.bmat = id;
    if (m.custom) { const R = G.save.bcolors || (G.save.bcolors = []); const i = R.indexOf(id); if (i >= 0) R.splice(i, 1); R.unshift(id); if (R.length > 10) R.length = 10; }
    this.makeGhost(); this.ui && this.ui.refresh();
  }
  remember(S) {
    const R = G.save.brecent || (G.save.brecent = []), k = S.kind + ':' + S.def.id;
    const i = R.indexOf(k); if (i >= 0) R.splice(i, 1);
    R.unshift(k); if (R.length > 7) R.length = 7;
  }

  // ---------------------------------------------------------- the see-through preview
  makeGhost() {
    if (this.ghost) { G.scene.remove(this.ghost); this.ghost.traverse((o) => { if (o.userData.own) o.geometry.dispose(); }); this.ghost = null; }
    if (!this.sel) return;
    const def = this.sel.def, g = new THREE.Group();
    if (!this.gm) {
      this.gm = new THREE.MeshStandardMaterial({ color: 0x5dff9a, emissive: 0x1fbf5a, emissiveIntensity: 0.5, transparent: true, opacity: 0.42, depthWrite: false, roughness: 0.4 });
      this.gl = new THREE.LineBasicMaterial({ color: 0x9dffc0, transparent: true, opacity: 0.9, depthTest: false });
    }
    const parts = def.kind === 'piece' ? def.parts.map((p) => p.geo) : def.parts.map((p) => p.geo);
    for (const geo of parts) { const m = new THREE.Mesh(geo, this.gm); m.renderOrder = 5; g.add(m); }
    const [w, h, d] = def.size;
    const eg = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, Math.max(0.02, h), d)); eg.translate(0, Math.max(0.02, h) / 2, 0);
    const lines = new THREE.LineSegments(eg, this.gl); lines.userData.own = true; lines.renderOrder = 6; g.add(lines);
    const sc = this.selSc(); g.scale.set(sc[0], sc[1], sc[2]);
    g.visible = false; G.scene.add(g); this.ghost = g;
  }
  makeMark() {
    if (this.mark) return;
    const g = new THREE.Group();
    const eg = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)); eg.translate(0, 0.5, 0);
    g.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0xff5040, depthTest: false, transparent: true })));
    const bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0.5, 0);
    const b = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.18, depthWrite: false })); g.add(b);
    g.children.forEach((o) => { o.renderOrder = 6; });
    g.visible = false; G.scene.add(g); this.mark = g;
  }

  // ---------------------------------------------------------- build mode on / off
  enter() {
    const p = G.player;
    if (!this.K || G.state !== 'play') return;
    if (p.drive || p.seated || p.seq || G.game.riding) { Audio.play('deny'); G.ui.toast('اول پیاده شو تا بتوانی بسازی.', '', null, 2400); return; }
    if (p.perch) { if (p.perch.lock) return; p.unperch(); }
    this.defs();
    if (!G.save.bGift) {
      G.save.bGift = true; if (!G.save.binv) G.save.binv = { ...STARTER };
      G.ui.toast('هدیه شروع ساخت: آجر، بلوک، بتن، چوب، شیشه، کاشی، پارکت، سفال و چند وسیله خانه. هرچه خواستی از فروشگاه ساخت بخر.', 'good', 'ساخت و ساز', 6500);
    }
    if (!this.sel) { this.mat = G.save.bmat && matInfo(G.save.bmat).id === G.save.bmat ? G.save.bmat : 'brick'; this.select('piece', 'wall3'); }
    this.active = true; this.tool = 'build';
    $('hud').classList.add('build'); $('buildBtn').classList.add('on'); $('hud').classList.toggle('fly', this.fly); $('hud').classList.toggle('lock', !!this.lockMove);
    G.game.cam.dist = Math.max(G.game.cam.dist, 6.5);
    this.makeGhost(); this.makeMark();
    this.ui.refresh();
    Audio.play('click');
  }
  exit() {
    this.active = false; this.tool = 'build'; this.holdBtn = false;
    $('hud').classList.remove('build', 'mouse', 'fly', 'lock'); $('buildBtn').classList.remove('on');
    if (this.ghost) this.ghost.visible = false;
    if (this.mark) this.mark.visible = false;
    if (G.game.cam.dist > 13) G.game.cam.dist = 13;
    if (G.player) G.player.fly = null;
  }
  toggle() { if (this.active) this.exit(); else this.enter(); }

  // ---------------------------------------------------------- outside build mode: using things
  findAction(p) {
    if (this.active || !this.list.length || p.carry.n) return null;
    if (p.perch) return p.perch.lock ? null : { label: 'بلند شدن', go: () => p.unperch() };
    let best = null, bd = 1.05;
    for (const I of this.list) {
      const d = I.def;
      if (I.drv || !(d.use || d.seats || d.live === 'door')) continue;
      const R = 8 + Math.max(I.size[0], I.size[2]); if (Math.abs(I.x - p.pos.x) > R || Math.abs(I.z - p.pos.z) > R) continue;
      // distance from the player to the thing's footprint
      const dx = p.pos.x - I.x, dz = p.pos.z - I.z, lx = dx * I.c - dz * I.s, lz = dx * I.s + dz * I.c;
      const hx = I.size[0] / 2, hz = I.size[2] / 2;
      const ex = Math.max(0, Math.abs(lx) - hx), ez = Math.max(0, Math.abs(lz) - hz), dist = Math.hypot(ex, ez);
      const yTop = d.mount === 'wall' || d.mount === 'ceil' || d.reachTop ? I.y + I.size[1] : I.y + Math.max(1.2, I.size[1]);
      if (p.pos.y > yTop + 0.3 || p.pos.y < I.y - 1.4) continue;
      if (d.mount === 'ceil' && p.pos.y + 2.6 < I.y) continue;
      if (dist < bd) { bd = dist; best = I; }
    }
    if (!best) return null;
    const I = best, d = I.def;
    if (d.live === 'door') return { label: I.st.open ? 'بستن در' : 'باز کردن در', go: () => this.toggleDoor(I) };
    if (d.seats) {
      const free = this.freeSeat(I, p);
      if (free) return { label: 'نشستن روی ' + d.name, go: () => this.sit(I, free, p) };
    }
    if (d.use) { const u = d.use(I); if (u) return { label: u.label, go: () => u.go(p) }; }
    return null;
  }
  freeSeat(I, p) {
    let best = null, bd = 1e9;
    I.def.seats.forEach((s, k) => {
      const w = I.wr(s[0] * I.sx, 0, s[2] * I.sz + 0.42); const d = Math.hypot(w.x - p.pos.x, w.z - p.pos.z);
      if (d < bd) { bd = d; best = { s, k }; }
    });
    return best;
  }
  sit(I, seat, p) {
    if (p.busy || p.work || p.action) return;
    const [sx, sy, sz] = seat.s, w = I.wr(sx * I.sx, sy * I.sy - 0.47, sz * I.sz + 0.42);
    p.cancelWork(); p.emote = null;
    p.perch = { x: w.x, y: w.y, z: w.z, yaw: I.yaw, ox: p.pos.x, oy: p.pos.y, oz: p.pos.z, inst: I, k: seat.k, swing: I.def.id === 'swing' };
    if (I.def.id === 'swing') (I.st.sitters || (I.st.sitters = []))[seat.k] = true;
    Audio.play('sit', 0.7);
  }
  // the lift: ride its car up onto the roof, or from the roof down into it
  ride(I, p, up) {
    if (p.busy || p.work || p.action || p.perch) return;
    const H = I.size[1], c = I.wr(0, 0, 0, new THREE.Vector3());
    const y0 = up ? I.y + 0.08 : I.y + H, y1 = up ? I.y + H : I.y + 0.08;
    p.cancelWork(); p.emote = null;
    p.perch = { x: c.x, y: y0, z: c.z, yaw: I.yaw + PI, ox: c.x, oy: y1, oz: c.z, inst: I, lock: true, stand: true, ride: { y0, y1, t: 0, dur: 0.8 + Math.abs(y1 - y0) / 2.6, up } };
    I.st.busy = true;
    Audio.play('door', 0.6);
  }
  // shoot fireworks from a launcher
  fireworks(I) {
    if (I.st.fireT > G.t) return;
    I.st.fireT = G.t + 5;
    for (let i = 0; i < 8; i++) this.rockets.push({ I, t: -i * 0.45 - Math.random() * 0.2, k: i });
  }

  // ---------------------------------------------------------- per frame
  update(dt, p) {
    if (!this.root) return;
    const K = this.K, vis = !!(K && K.group.visible);
    this.root.visible = vis;
    if (this.saveT > 0) { this.saveT -= dt; if (this.saveT <= 0) this.save(); }
    if (!vis) return;
    const cam = G.camera.position, t = G.t;
    for (const I of this.list) {
      if (I.pop < 1) { I.pop = Math.min(1, I.pop + dt * 4); const k = I.pop, sc = 1 + Math.sin(k * PI) * 0.12 - (1 - k) * 0.4; const m = this.matrix(I, sc); for (const s of I.slots) s.pool.set(s.i, m); }
      if (I.live && I.live.upd) {
        const d2 = (I.x - cam.x) ** 2 + (I.z - cam.z) ** 2, far = 90 + Math.max(I.size[0], I.size[1], I.size[2]);
        if (d2 < far * far) I.live.upd(dt, t, d2 < 2000 + far * 10);
        I.live.g.visible = d2 < (far + 30) ** 2;
      }
    }
    animateScreens(t);
    // trampolines throw you up, launch pads throw you far
    const gc = p.groundC;
    if (p.grounded && gc && gc.tramp && !p.drive && !p.perch) {
      p.vel.y = gc.tramp === true ? 13.5 : gc.tramp; p.grounded = false;
      if (gc.push) { p.vel.x = gc.ps * gc.push; p.vel.z = gc.pc * gc.push; p.boostT = 1.6; p.facing = Math.atan2(gc.ps, gc.pc); Audio.play('whoosh'); }
      else Audio.play('jump');
      emit.dust(p.pos.x, p.pos.y, p.pos.z, 6, 0.8);
    }
    // sitting on a swing: ride it
    const P = p.perch;
    if (P && P.swing && this.list.includes(P.inst)) {
      const I = P.inst, s = I.def.seats[P.k], a = Math.sin(t * 2.2) * 0.5;
      const ly = -2.12, lz = 0.42, y = 2.15 + ly * Math.cos(a) - lz * Math.sin(a), z = ly * Math.sin(a) + lz * Math.cos(a);
      const w = I.world(s[0], y, z); p.root.position.copy(w); p.pos.copy(w); p.root.rotation.order = 'YXZ'; p.root.rotation.x = a;
    }
    // riding the lift
    if (P && P.ride) {
      const R = P.ride, I = P.inst; R.t += dt;
      const k = clamp(R.t / R.dur, 0, 1), e = k * k * (3 - 2 * k);
      P.y = R.y0 + (R.y1 - R.y0) * e;
      if (this.list.includes(I)) I.st.cab = P.y - I.y - 0.08;
      if (k >= 1 || !this.list.includes(I)) {
        p.perch = null; I.st.busy = false;
        if (R.up) { const w = I.wr(0, 0, -Math.min(0.4, I.size[2] * 0.2)); p.place(w.x, P.y + 0.05, w.z, I.yaw); }
        else { const w = I.wr(0, 0, 0); p.place(w.x, P.y, w.z, I.yaw + PI); }
        G.game.cam.yaw = p.facing + PI;
        Audio.play('ding');
      }
    }
    // teleporters: step on one and come out of the next
    this.teleports(dt, p);
    // fireworks in the air
    this.updateRockets(dt);
    // holding the build button (or E) keeps building, painting or knocking down as the aim moves on
    if (this.active && (this.holdBtn || this.holdKey)) {
      this.holdT += dt;
      if (this.holdT > 0.35) {
        this.repT -= dt;
        if (this.repT <= 0) {
          this.repT = this.tool === 'build' ? 0.09 : 0.16;
          if (this.tool === 'build') { const C = this.cand, L = this.lastPut; if (C && !C.why && (!L || Math.abs(L[0] - C.x) + Math.abs(L[1] - C.y) + Math.abs(L[2] - C.z) > 0.01)) this.placeAt(); }
          else if ((this.tool === 'del' || this.tool === 'paint') && this.aim && this.aim.inst) this.placeAt();
        }
      }
    } else { this.holdT = 0; this.repT = 0; }
    if (this.active) this.updateAim(dt, p);
  }
  teleports(dt, p) {
    if (this.tpT > 0) this.tpT -= dt;
    const tps = this.list.filter((I) => I.def.tele);
    if (!tps.length) return;
    let on = null;
    if (!p.perch && !p.drive && !p.seated && !p.seq) for (const I of tps) {
      const r = Math.min(I.size[0], I.size[2]) * 0.36;
      if (Math.hypot(p.pos.x - I.x, p.pos.z - I.z) < r && Math.abs(p.pos.y - (I.y + I.size[1])) < 0.5) { on = I; break; }
    }
    if (!on) { this.tpLock = null; return; }
    if (on === this.tpLock || this.tpT > 0) return;
    if (tps.length < 2) { if (!on.st.told) { on.st.told = true; G.ui.toast('یک تله‌پورت دیگر هم بساز تا این یکی تو را به آنجا ببرد!', '', 'تله‌پورت', 3200); } return; }
    const to = tps[(tps.indexOf(on) + 1) % tps.length];
    emit.confetti(p.pos.x, p.pos.y + 1, p.pos.z);
    p.place(to.x, to.y + to.size[1] + 0.02, to.z, p.facing);
    this.tpLock = to; this.tpT = 0.6;
    const c = to.wr(0, to.size[1], 0);
    for (let i = 0; i < 40; i++) { const a = Math.random() * PI * 2, v = 1 + Math.random() * 2; FX.add.spawn(c.x, c.y + Math.random() * 2, c.z, Math.cos(a) * v, 1 + Math.random() * 2, Math.sin(a) * v, 0.8, 0.35, 0.05, 0.4, 0.9, 1, 1, 1.5, 0); }
    Audio.play('tele');
  }
  updateRockets(dt) {
    const L = this.rockets;
    for (let i = L.length - 1; i >= 0; i--) {
      const R = L[i]; R.t += dt;
      if (R.t < 0) continue;
      if (!R.p) {
        if (!this.list.includes(R.I)) { L.splice(i, 1); continue; }
        const c = R.I.wr(0, R.I.size[1], 0); R.p = new THREE.Vector3(c.x, c.y, c.z);
        R.v = new THREE.Vector3((Math.random() - 0.5) * 5, 24 + Math.random() * 8, (Math.random() - 0.5) * 5);
        R.col = [[1, 0.25, 0.3], [0.3, 1, 0.45], [0.35, 0.6, 1], [1, 0.85, 0.2], [1, 0.4, 1], [0.3, 1, 1], [1, 0.6, 0.2], [1, 1, 1]][(R.k + Math.floor(Math.random() * 3)) % 8];
        Audio.play('whoosh', 0.6);
      }
      R.v.y -= 14 * dt; R.p.addScaledVector(R.v, dt);
      FX.add.spawn(R.p.x, R.p.y, R.p.z, (Math.random() - 0.5), -1, (Math.random() - 0.5), 0.5, 0.3, 0.04, 1, 0.8, 0.45, 0.9, 1, 0);
      if (R.v.y < 3) {
        const [r, g, b] = R.col, n = G.quality === 'low' ? 80 : 150, sp = 11 + Math.random() * 5, ring = R.k % 3 === 1;
        for (let k = 0; k < n; k++) {
          const u = ring ? (Math.random() - 0.5) * 0.15 : Math.random() * 2 - 1, a = Math.random() * PI * 2, q = Math.sqrt(1 - u * u), s = sp * (0.85 + Math.random() * 0.3);
          const two = !ring && k % 3 === 0, c2 = two ? [1, 1, 0.85] : [r, g, b];
          FX.add.spawn(R.p.x, R.p.y, R.p.z, Math.cos(a) * q * s, u * s, Math.sin(a) * q * s, 1.6 + Math.random() * 1.0, 1.1, 0.08, c2[0], c2[1], c2[2], 1, 1.5, 3.5);
        }
        FX.add.spawn(R.p.x, R.p.y, R.p.z, 0, 0, 0, 0.35, 14, 2, r * 0.6 + 0.4, g * 0.6 + 0.4, b * 0.6 + 0.4, 1, 0, 0);
        for (let k = 0; k < 24; k++) FX.add.spawn(R.p.x, R.p.y, R.p.z, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, 0.6, 2.6, 0.3, 1, 0.95, 0.8, 1, 3, 0);
        Audio.play('boom', clamp(40 / Math.max(10, R.p.distanceTo(G.camera.position)), 0.25, 1));
        L.splice(i, 1);
      }
    }
  }
  updateAim(dt, p) {
    if (p.drive || p.seated || p.seq || (p.perch && p.perch.lock)) { this.exit(); return; }
    const [sx, sy] = this.aimPoint();
    const H = this.hit(this.ray(sx, sy));
    this.aim = H;
    const gh = this.ghost, mk = this.mark, tool = this.tool;
    if (tool !== 'build') {
      if (gh) gh.visible = false; this.cand = null;
      const I = H && H.inst;
      if (I && mk) {
        const pos = I.drv ? I.drv.g.position : I, yaw = I.drv ? I.drv.g.rotation.y : I.yaw, sz = I.size;
        mk.visible = true; mk.position.set(pos.x, I.drv ? 0 : I.y, pos.z); mk.rotation.y = yaw; mk.scale.set(sz[0] + 0.06, Math.max(0.05, sz[1]) + 0.06, sz[2] + 0.06);
        const col = tool === 'del' ? 0xff3020 : tool === 'move' ? 0x2f9bff : tool === 'copy' ? 0x20e0c8 : bmat(this.mat).color.getHex();
        mk.children[0].material.color.setHex(col); mk.children[1].material.color.setHex(col);
        mk.children[1].material.opacity = 0.14 + 0.08 * Math.sin(G.t * 8);
      } else if (mk) mk.visible = false;
      const verb = { del: 'حذف', move: 'برداشتن', paint: 'رنگ کردن', copy: 'کپی' }[tool];
      this.ui.status(I ? verb + ': ' + I.def.name : 'به چیزی که ساختی نشانه بگیر', !!I);
      return;
    }
    if (mk) mk.visible = false;
    const C = this.candidate(H);
    this.cand = C;
    if (!gh) return;
    if (!C) { gh.visible = false; this.ui.status('به زمین، دیوار یا قطعه‌ای نشانه بگیر', false); return; }
    gh.visible = true; gh.position.set(C.x, C.y, C.z); gh.rotation.y = (C.r * PI) / 4;
    const ok = !C.why;
    this.gm.color.setHex(ok ? 0x5dff9a : 0xff5a4a); this.gm.emissive.setHex(ok ? 0x1fbf5a : 0xbf2a1a);
    this.gm.opacity = 0.34 + 0.1 * Math.sin(G.t * 6); this.gl.color.setHex(ok ? 0x9dffc0 : 0xffa090);
    this.ui.status(ok ? null : C.why, ok);
  }
}

// ------------------------------------------------------------------ geometry tests
const _bx = (() => { let g = null; return () => g || (g = (() => { const b = new THREE.BoxGeometry(1, 1, 1); b.userData.shared = true; return b; })()); })();
function THREE_BOX() { return _bx(); }
// ray (in the box's own space, y from its base) against a box [-hx,hx] x [0,h] x [-hz,hz]
function slab(ox, oy, oz, dx, dy, dz, hx, h, hz, tmax, inside0) {
  let t0 = 0, t1 = tmax, n = null;
  const ax = [[ox, dx, -hx, hx, [1, 0, 0]], [oy, dy, 0, h, [0, 1, 0]], [oz, dz, -hz, hz, [0, 0, 1]]];
  for (const [o, d, lo, hi, N] of ax) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return null; continue; }
    let a = (lo - o) / d, b = (hi - o) / d, s = -1;
    if (a > b) { const q = a; a = b; b = q; s = 1; }
    if (a > t0) { t0 = a; n = [N[0] * s, N[1] * s, N[2] * s]; }
    if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  if (!n) return null;   // the ray starts inside
  return t0 < tmax ? { t: t0, n } : null;
}
function cylHit(o, d, C, tmax) {
  const ox = o.x - C.x, oz = o.z - C.z;
  let best = null;
  const a = d.x * d.x + d.z * d.z;
  if (a > 1e-9) {
    const b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - C.r * C.r, disc = b * b - 4 * a * c;
    if (disc >= 0) { const t = (-b - Math.sqrt(disc)) / (2 * a); if (t > 0 && t < tmax) { const y = o.y + d.y * t; if (y >= C.y0 && y <= C.y1) best = { t, n: [(ox + d.x * t) / C.r, 0, (oz + d.z * t) / C.r] }; } }
  }
  if (d.y < 0) { const t = (C.y1 - o.y) / d.y; if (t > 0 && t < (best ? best.t : tmax)) { const x = ox + d.x * t, z = oz + d.z * t; if (x * x + z * z <= C.r * C.r) best = { t, n: [0, 1, 0] }; } }
  else if (d.y > 0) { const t = (C.y0 - o.y) / d.y; if (t > 0 && t < (best ? best.t : tmax)) { const x = ox + d.x * t, z = oz + d.z * t; if (x * x + z * z <= C.r * C.r) best = { t, n: [0, -1, 0] }; } }
  return best;
}
// do two shapes overlap (boxes turned about y, upright cylinders); y ranges are checked by the caller
// does a candidate's real footprint (turned with it), less some slack, cross an upright rectangle?
function footHits(C, x0, z0, x1, z1, tol = 0.15) {
  const yaw = (C.r * PI) / 4, c = Math.cos(yaw), s = Math.sin(yaw);
  const hw = Math.max(0.01, C.size[0] / 2 - tol), hd = Math.max(0.01, C.size[2] / 2 - tol);
  const ex = Math.abs(c) * hw + Math.abs(s) * hd, ez = Math.abs(s) * hw + Math.abs(c) * hd;
  if (C.x + ex <= x0 || C.x - ex >= x1 || C.z + ez <= z0 || C.z - ez >= z1) return false;
  const dx = (x0 + x1) / 2 - C.x, dz = (z0 + z1) / 2 - C.z, rhx = (x1 - x0) / 2, rhz = (z1 - z0) / 2;
  if (Math.abs(dx * c - dz * s) >= hw + rhx * Math.abs(c) + rhz * Math.abs(s)) return false;
  if (Math.abs(dx * s + dz * c) >= hd + rhx * Math.abs(s) + rhz * Math.abs(c)) return false;
  return true;
}
function overlap(A, B) {
  if (A.t === 1 && B.t === 1) return Math.hypot(A.x - B.x, A.z - B.z) < A.r + B.r;
  if (A.t === 1 || B.t === 1) {
    const Cy = A.t === 1 ? A : B, Bx = A.t === 1 ? B : A;
    const dx = Cy.x - Bx.x, dz = Cy.z - Bx.z, lx = dx * Bx.c - dz * Bx.s, lz = dx * Bx.s + dz * Bx.c;
    const ex = Math.max(0, Math.abs(lx) - Bx.hx), ez = Math.max(0, Math.abs(lz) - Bx.hz);
    return ex * ex + ez * ez < Cy.r * Cy.r;
  }
  // two boxes: separating axes are the four edge directions in plan
  const axes = [[A.c, -A.s], [A.s, A.c], [B.c, -B.s], [B.s, B.c]];
  const dx = B.x - A.x, dz = B.z - A.z;
  for (const [ux, uz] of axes) {
    const ra = A.hx * Math.abs(A.c * ux - A.s * uz) + A.hz * Math.abs(A.s * ux + A.c * uz);
    const rb = B.hx * Math.abs(B.c * ux - B.s * uz) + B.hz * Math.abs(B.s * ux + B.c * uz);
    if (Math.abs(dx * ux + dz * uz) >= ra + rb) return false;
  }
  return true;
}

// ------------------------------------------------------------------ build mode screens
export class BuildUI {
  constructor(B) {
    this.B = B; B.ui = this; this.flashT = 0;
    this.catTab = 'piece'; this.objCat = 'home'; this.shopTab = 'mat';
    $('bCatBtn').addEventListener('click', () => this.openCat('piece'));
    $('bMatBtn').addEventListener('click', () => this.openCat('mat'));
    $('bShopBtn').addEventListener('click', () => this.openShop());
    document.querySelectorAll('#bcat .tabs button').forEach((b) => b.addEventListener('click', () => { this.catTab = b.dataset.t; this.renderCat(); Audio.play('click'); }));
    document.querySelectorAll('#bshop .tabs button').forEach((b) => b.addEventListener('click', () => { this.shopTab = b.dataset.t; this.renderShop(); Audio.play('click'); }));
    $('bcShop').addEventListener('click', () => this.openShop());
    $('codeBtn').addEventListener('click', () => this.code());
    $('codeIn').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') this.code(); });
    // tools
    const tap = (id, fn) => $(id).addEventListener('click', () => { Audio.init(); fn(); });
    tap('tMove', () => B.setTool('move')); tap('tPaint', () => B.setTool('paint')); tap('tCopy', () => B.setTool('copy'));
    tap('tFly', () => B.toggleFly()); tap('tFree', () => B.toggleFree()); tap('tLock', () => B.toggleLock());
    tap('tSize', () => this.toggleSize()); tap('szDone', () => this.toggleSize(false)); tap('szReset', () => { B.resetSize(); Audio.play('click'); });
    // size rows: tap to step, hold to keep going faster; or type the metres
    document.querySelectorAll('#bSize .szr').forEach((row) => {
      const a = +row.dataset.a;
      for (const [cls, dir] of [['.szm', -1], ['.szp', 1]]) {
        const b = row.querySelector(cls); let T = null, n = 0;
        const stop = () => { clearTimeout(T); T = null; b.classList.remove('down'); };
        const go = () => { B.bump(a, dir); n++; T = setTimeout(go, n < 4 ? 260 : n < 12 ? 110 : 55); };
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); Audio.init(); Audio.play('click'); b.classList.add('down'); n = 0; clearTimeout(T); go(); });
        b.addEventListener('pointerup', stop); b.addEventListener('pointerleave', stop); b.addEventListener('pointercancel', stop);
      }
      const inp = row.querySelector('input');
      if (inp) {
        inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') inp.blur(); });
        inp.addEventListener('change', () => { const v = parseFloat(String(inp.value).replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace('٫', '.')); if (v > 0) B.setSize(a, v); else this.sizeRefresh(); });
      }
    });
  }
  toggleSize(on = !this.sizeOn) {
    this.sizeOn = on; $('bSize').classList.toggle('hidden', !on); $('bPanel').classList.toggle('sz', on); $('tSize').classList.toggle('on', on);
    Audio.play('click'); this.sizeRefresh();
  }
  sizeRefresh() {
    const B = this.B; if (!this.sizeOn || !B.sel) return;
    document.querySelectorAll('#bSize .szr').forEach((row) => {
      const a = +row.dataset.a, inp = row.querySelector('input');
      if (inp && document.activeElement !== inp) inp.value = String(r2(B.sizeOf(a)));
    });
    const sc = B.selSc(), d = B.sel.def.size, base = Math.cbrt(Math.max(1e-6, d[0] * d[1] * d[2])), now = Math.cbrt(Math.max(1e-6, d[0] * sc[0] * d[1] * sc[1] * d[2] * sc[2]));
    $('szAll').textContent = '×' + faDec(now / base);
  }
  code() {
    const raw = $('codeIn').value || '';
    const v = raw.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/\s+/g, '');
    if (v === '1818') {
      G.save.bAll = true; G.save.bGift = true; $('codeIn').value = '';
      Audio.play('complete'); G.ui.big('همه مصالح باز شد!', 'همه مصالح و همه وسایل ساخت، بی‌نهایت در انبارت است. هرچه خواستی بساز.');
      this.refresh(); G.saveNow && G.saveNow();
    } else { Audio.play('deny'); G.ui.toast('کد درست نیست.', '', null, 2200); }
  }
  // ----- the panel in the corner
  refresh() {
    const B = this.B, S = B.sel;
    if (!S) return;
    const d = S.def, img = $('bSelImg');
    this.thumb(img, S.kind, d);
    const mi = matInfo(B.mat), sc = B.selSc(), dims = [0, 1, 2].map((a) => faDec(d.size[a] * sc[a])).join('×');
    $('bSelN').textContent = d.name + (d.kind === 'piece' ? ' · ' + mi.name : '');
    const { key, n } = B.need(d, B.mat, sc), h = B.have(key);
    $('bSelI').textContent = dims + ' متر · ' + (G.save.bAll ? 'انبار: بی‌نهایت ∞' : d.kind === 'piece' ? faNum(n) + ' واحد · در انبار: ' + faNum(h) : 'در انبار: ' + faNum(h) + ' عدد');
    $('bSelSw').style.background = mi.sw;
    $('bSelSw').classList.toggle('hidden', d.kind !== 'piece' && B.tool !== 'paint');
    const T = B.tool;
    $('bPlace').classList.toggle('del', T === 'del');
    $('bPlace').dataset.tool = T;
    $('bPlaceL').textContent = { build: 'ساختن', del: 'خراب کردن', move: 'برداشتن', paint: 'رنگ زدن', copy: 'کپی' }[T];
    $('bDel').classList.toggle('on', T === 'del');
    $('tMove').classList.toggle('on', T === 'move'); $('tPaint').classList.toggle('on', T === 'paint'); $('tCopy').classList.toggle('on', T === 'copy');
    $('tFly').classList.toggle('on', B.fly); $('tFree').classList.toggle('on', B.free); $('tLock').classList.toggle('on', !!B.lockMove);
    $('hud').classList.toggle('fly', B.fly && B.active); $('hud').classList.toggle('lock', !!B.lockMove && B.active);
    this.sizeRefresh();
    // quick bar: the last things used
    const q = $('bQuick'); q.textContent = '';
    for (const k of G.save.brecent || []) {
      const [kind, id] = k.split(':'); const def = B.def(id); if (!def) continue;
      const b = document.createElement('button'); b.className = 'bq' + (S.def === def ? ' on' : ''); b.title = def.name;
      const im = document.createElement('img'); this.thumb(im, kind, def); b.appendChild(im);
      b.addEventListener('click', () => { B.select(kind, id); Audio.play('click'); });
      q.appendChild(b);
    }
  }
  status(text, ok) {
    if (this.flashT > G.t) return;
    const el = $('bHint'); const t = text || 'نشانه بگیر و «ساختن» را بزن · چرخاندن برای جهت';
    if (el.textContent !== t) el.textContent = t;
    el.classList.toggle('bad', !ok);
  }
  flash(text) { const el = $('bHint'); el.textContent = text; el.classList.add('bad'); this.flashT = G.t + 1.6; G.ui.toast(text, '', null, 2000); }
  hint(text) { G.ui.toast(text, '', null, 2600); }
  thumb(img, kind, def) {
    const B = this.B;
    if (kind === 'mat') { B.thumbs.want('m:' + def.id, img, () => B.P.block.parts.map((p) => ({ geo: p.geo, mat: bmat(def.id) })), [1, 1, 1]); return; }
    if (def.kind === 'piece') { const m = def.thumbMat; B.thumbs.want('p:' + def.id, img, () => def.parts.map((p) => ({ geo: p.geo, mat: p.mat === 'main' ? bmat(m) : fixedMat(p.mat) })), def.size); return; }
    B.thumbs.want('o:' + def.id, img, () => def.parts.map((p) => ({ geo: p.geo, mat: p.matObj })), def.size);
  }
  // ----- catalogue
  openCat(tab) { this.B.defs(); this.catTab = tab; G.ui.open('bcat'); this.renderCat(); Audio.play('click'); }
  renderCat() {
    const B = this.B, box = $('bcList'), chips = $('bcChips');
    document.querySelectorAll('#bcat .tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === this.catTab));
    box.textContent = ''; chips.textContent = '';
    const card = (kind, def, sub, on, fn) => {
      const b = document.createElement('button'); b.className = 'bcard' + (on ? ' on' : '');
      const im = document.createElement('img'); im.alt = ''; this.thumb(im, kind, def); b.appendChild(im);
      const n = document.createElement('b'); n.textContent = def.name; b.appendChild(n);
      const s = document.createElement('small'); s.textContent = sub; b.appendChild(s);
      b.addEventListener('click', () => { fn(); Audio.play('click'); });
      box.appendChild(b);
    };
    const all = G.save.bAll;
    if (this.catTab === 'piece') {
      for (const d of Object.values(B.P)) card('piece', d, faNum(d.cost) + ' واحد مصالح', B.sel && B.sel.def === d, () => { B.select('piece', d.id); G.ui.close('bcat'); });
    } else if (this.catTab === 'mat') {
      this.colorCard(box);
      for (const m of BMATS) card('mat', m, all ? '∞' : 'انبار: ' + faNum(B.inv[m.id] || 0), B.mat === m.id, () => { B.setMat(m.id); if (!B.sel || B.sel.kind !== 'piece') B.select('piece', 'block'); G.ui.close('bcat'); });
    } else {
      for (const [id, name] of OBJ_CATS) {
        const c = document.createElement('button'); c.textContent = name; c.className = this.objCat === id ? 'on' : '';
        c.addEventListener('click', () => { this.objCat = id; this.renderCat(); Audio.play('click'); }); chips.appendChild(c);
      }
      for (const d of OBJ_LIST.filter((q) => q.cat === this.objCat)) card('obj', d, all ? '∞' : 'انبار: ' + faNum(B.inv['o:' + d.id] || 0), B.sel && B.sel.def === d, () => { B.select('obj', d.id); G.ui.close('bcat'); });
    }
    chips.classList.toggle('hidden', this.catTab !== 'obj');
  }
  // any colour: a picker, a glowing switch and the last colours used
  colorCard(box) {
    const B = this.B, w = document.createElement('div'); w.className = 'bcolor';
    const cur = matInfo(B.mat).custom ? '#' + B.mat.slice(2, 8) : '#3fa9f5';
    w.innerHTML = '<b>هر رنگی که بخواهی</b><label class="cpick"><input type="color"><span>انتخاب رنگ</span></label><label class="cglow"><input type="checkbox"><span>نورانی</span></label><button class="buy">استفاده</button><div class="crec"></div>';
    const inp = w.querySelector('input[type=color]'), gl = w.querySelector('input[type=checkbox]');
    inp.value = cur; gl.checked = B.mat.endsWith(':g');
    const use = (id) => { B.setMat(id); if (!B.sel || B.sel.kind !== 'piece') B.select('piece', 'block'); G.ui.close('bcat'); Audio.play('click'); };
    w.querySelector('button').addEventListener('click', () => use(customMat(inp.value, gl.checked)));
    const rec = w.querySelector('.crec');
    for (const id of G.save.bcolors || []) {
      const m = matInfo(id); if (!m.custom) continue;
      const b = document.createElement('button'); b.style.background = m.sw; b.title = m.name; b.addEventListener('click', () => use(id)); rec.appendChild(b);
    }
    box.appendChild(w);
  }
  // ----- shop
  openShop() { this.B.defs(); G.ui.open('bshop'); this.renderShop(); Audio.play('click'); }
  renderShop() {
    const B = this.B, box = $('bsList'), chips = $('bsChips');
    document.querySelectorAll('#bshop .tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === this.shopTab));
    box.textContent = ''; chips.textContent = '';
    $('bsNote').textContent = G.save.bAll ? 'همه مصالح و وسایل برایت بی‌نهایت است؛ لازم نیست چیزی بخری.' : 'پول تو: ' + faNum(G.save.money) + ' سکه';
    const row = (kind, def, price, have, buys) => {
      const it = document.createElement('div'); it.className = 'item';
      const ic = document.createElement('div'); ic.className = 'ic'; const im = document.createElement('img'); im.alt = ''; this.thumb(im, kind, def); ic.appendChild(im); it.appendChild(ic);
      const tx = document.createElement('div'); const h = document.createElement('h4'); h.textContent = def.name; tx.appendChild(h);
      const p = document.createElement('p'); p.textContent = (kind === 'mat' ? 'هر واحد ' : 'قیمت ') + faNum(price) + ' سکه · در انبار: ' + (G.save.bAll ? '∞' : faNum(have)); tx.appendChild(p); it.appendChild(tx);
      const bb = document.createElement('div'); bb.className = 'bbuy';
      for (const [n, label] of buys) {
        const b = document.createElement('button'); b.className = 'buy'; b.textContent = label + ' · ' + faNum(price * n);
        b.disabled = G.save.bAll || G.save.money < price * n;
        b.addEventListener('click', () => {
          if (G.save.money < price * n) { Audio.play('deny'); return; }
          G.ui.addMoney(-price * n); Audio.play('buy');
          const key = kind === 'mat' ? def.id : 'o:' + def.id; B.inv[key] = (B.inv[key] || 0) + n;
          G.saveNow && G.saveNow(); this.renderShop(); this.refresh();
        });
        bb.appendChild(b);
      }
      it.appendChild(bb); box.appendChild(it);
    };
    if (this.shopTab === 'mat') for (const m of BMATS) row('mat', m, m.price, B.inv[m.id] || 0, [[10, '۱۰ تا'], [50, '۵۰ تا']]);
    else {
      for (const [id, name] of OBJ_CATS) {
        const c = document.createElement('button'); c.textContent = name; c.className = this.objCat === id ? 'on' : '';
        c.addEventListener('click', () => { this.objCat = id; this.renderShop(); Audio.play('click'); }); chips.appendChild(c);
      }
      for (const d of OBJ_LIST.filter((q) => q.cat === this.objCat)) row('obj', d, d.price, B.inv['o:' + d.id] || 0, [[1, 'خرید']]);
    }
    chips.classList.toggle('hidden', this.shopTab !== 'obj');
  }
}
