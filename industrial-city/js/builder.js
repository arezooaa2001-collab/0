import { THREE, G, PI, clamp, faNum, damp, dampAngle } from './core.js';
import { colBox, colCyl } from './build.js';
import { Audio } from './audio.js';
import { emit } from './particles.js';
import { groundHeight } from './physics.js';
import { removeColliders } from './cars.js';
import { PlayerCar, PlayerForklift } from './drive.js';
import { pieceDefs, bmat, fixedMat, BMATS, BMAT } from './buildparts.js';
import { objDefs, objMats, OBJ_LIST, OBJ_CATS, animateScreens } from './buildobjs.js';

// =============================================================================================
// Free building. In build mode the player aims (the screen centre, the mouse, or a tap) and puts
// pieces of any material and any object anywhere in the zone: on the ground, on top of or beside
// what is already there, under a ceiling. Everything gets real colliders (walk on it, climb the
// stairs, sit on the chairs), coworkers path around it, and each zone keeps what was built in it.
// Materials and objects come from the build shop, or all of them without limit with the code.
// =============================================================================================

const MAX_N = 4000, REACH = 45, EPS = 0.02;
export const STARTER = { brick: 80, block: 40, concrete: 60, wood: 30, glass: 16, pW: 40, tile: 30, parquet: 30, roof: 30, 'o:chair': 2, 'o:table': 1, 'o:bed': 1, 'o:sofa': 1, 'o:tv': 1, 'o:floorLamp': 1, 'o:plantPot': 2 };
const $ = (id) => document.getElementById(id);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _w = new THREE.Vector3(), _wc = new THREE.Vector3(), _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2();

// ------------------------------------------------------------------ a placed thing
class Inst {
  constructor(def, mat, x, y, z, r) {
    this.def = def; this.mat = mat; this.x = x; this.y = y; this.z = z; this.r = r;
    this.yaw = (r * PI) / 4; this.c = Math.cos(this.yaw); this.s = Math.sin(this.yaw);
    this.cols = []; this.slots = []; this.st = {}; this.live = null; this.pop = 1;
  }
  world(lx, ly, lz, out = _w) { return out.set(this.x + lx * this.c + lz * this.s, this.y + ly, this.z - lx * this.s + lz * this.c); }
  center() { return this.world(0, this.def.size[1] / 2, 0, _wc); }
  // boxes in the thing's own space, for aiming at it and for keeping room around it
  boxes() {
    const d = this.def;
    if (d._boxes) return d._boxes;
    const out = (d.cols || []).map((c) => c.slice());
    for (const c of d.cyls || []) out.push([c[0], c[1], c[2], c[2], c[3], c[4]]);
    if (!out.length || d.vehicle) { out.length = 0; out.push([0, 0, d.size[0] / 2, d.size[2] / 2, 0, d.size[1]]); }
    d._boxes = out; return out;
  }
  row() {
    if (this.drv) { const g = this.drv.g; return [this.def.id, '', r3(g.position.x), 0, r3(g.position.z), r3(g.rotation.y / (PI / 4))]; }
    return [this.def.id, this.mat || '', r3(this.x), r3(this.y), r3(this.z), this.r];
  }
}
const r3 = (v) => Math.round(v * 1000) / 1000;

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
    this.sel = null; this.mat = 'brick'; this.rot = 0; this.del = false; this.undo = [];
    this.aim = null; this.cand = null; this.mouse = null; this.saveT = -1; this.thumbs = new Thumbs();
    this.uiT = 0; this.ready = false;
  }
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
    for (const r of rows) { const d = this.def(r[0]); if (d) this.add(d, r[1] || null, r[2], r[3], r[4], r[5], false); }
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
    _p.set(I.x, I.y, I.z); _q.setFromAxisAngle(_up, I.yaw); _s.set(sc, sc, sc);
    return _m.compose(_p, _q, _s);
  }
  add(def, mat, x, y, z, r, anim = true) {
    const I = new Inst(def, mat, x, y, z, r), K = this.K;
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
    for (const c of def.cols || []) {
      const wx = x + c[0] * I.c + c[1] * I.s, wz = z - c[0] * I.s + c[1] * I.c;
      const k = colBox(wx, wz, c[2], c[3], y + c[4], y + c[5], I.yaw, G.colliders, 'bld');
      if (def.tramp) k.tramp = true;
      I.cols.push(k);
    }
    for (const c of def.cyls || []) { const wx = x + c[0] * I.c + c[1] * I.s, wz = z - c[0] * I.s + c[1] * I.c; I.cols.push(colCyl(wx, wz, c[2], y + c[3], y + c[4], G.colliders, 'bld')); }
    if (G.nav && G.nav.mark) for (const c of I.cols) G.nav.mark(c, 1);
    // moving parts
    if (def.live === 'door') this.makeDoor(I);
    else if (typeof def.live === 'function') {
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = I.yaw; this.root.add(g);
      I.live = { g, upd: def.live(g, I, objMats()) || null };
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    }
    if (anim) { I.pop = 0; this.fx(I); }
    this.list.push(I);
    return I;
  }
  fx(I) {
    const d = I.def, w = Math.max(d.size[0], d.size[2]);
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
    const g = new THREE.Group(); g.position.set(I.x, I.y, I.z); g.rotation.y = I.yaw; this.root.add(g);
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
    I.doorCol = colBox(wx, wz, 0.43, 0.04, I.y, I.y + 2.14, I.yaw, G.colliders, 'bld');
    if (G.nav && G.nav.mark) G.nav.mark(I.doorCol, 1);
  }
  toggleDoor(I) {
    I.st.open = !I.st.open; Audio.play('door', 0.8);
    if (I.st.open) { if (I.doorCol) { if (G.nav && G.nav.bc) G.nav.mark(I.doorCol, -1); removeColliders([I.doorCol]); I.doorCol = null; } }
    else this.doorShut(I);
  }

  // ---------------------------------------------------------- inventory
  need(def, mat) { return def.kind === 'piece' ? { key: mat, n: def.cost } : { key: 'o:' + def.id, n: 1 }; }
  have(key) { return G.save.bAll ? Infinity : this.inv[key] || 0; }
  spend(def, mat, sign) {
    if (G.save.bAll) return;
    const { key, n } = this.need(def, mat), inv = this.inv;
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
  candidate(H) {
    const S = this.sel; if (!S || !H) return null;
    const def = S.def, [w, h, d] = def.size, piece = def.kind === 'piece', p = H.p;
    let r = piece ? this.rot & 6 : this.rot & 7;
    const turned = (r & 2) !== 0 && !(r & 1);
    const sw = turned ? d : w, sd = turned ? w : d;
    const ax = Math.abs(H.n[0]), ay = Math.abs(H.n[1]), az = Math.abs(H.n[2]);
    let up = H.n[1] > 0.7, down = H.n[1] < -0.7, level = null;
    let nx = ay >= 0.7 ? 0 : ax >= az ? Math.sign(H.n[0]) : 0, nz = ay >= 0.7 ? 0 : ax < az ? Math.sign(H.n[2]) : 0;
    // floors and roofs grow outwards: aiming near the edge of a flat piece puts the next one beside it
    const I = H.inst;
    if (piece && up && h <= 0.3 && I && I.def.kind === 'piece' && I.def.size[1] <= 0.3) {
      const dx = p[0] - I.x, dz = p[2] - I.z, lx = dx * I.c - dz * I.s, lz = dx * I.s + dz * I.c;
      const ex = I.def.size[0] / 2 - Math.abs(lx), ez = I.def.size[2] / 2 - Math.abs(lz), m = Math.min(0.3, I.def.size[0] * 0.3, I.def.size[2] * 0.3);
      if (Math.min(ex, ez) < m) {
        const lnx = ex <= ez ? Math.sign(lx) : 0, lnz = ex <= ez ? 0 : Math.sign(lz);
        const wnx = lnx * I.c + lnz * I.s, wnz = -lnx * I.s + lnz * I.c;
        nx = Math.abs(wnx) > 0.7 ? Math.sign(wnx) : 0; nz = nx ? 0 : Math.sign(wnz);
        // the hit point moved out onto that edge face
        const fl = ex <= ez ? I.def.size[0] / 2 : I.def.size[2] / 2;
        const fx = (ex <= ez ? Math.sign(lx) * fl : lx), fz = (ex <= ez ? lz : Math.sign(lz) * fl);
        p[0] = I.x + fx * I.c + fz * I.s; p[2] = I.z - fx * I.s + fz * I.c;
        up = false; level = I.y;
      }
    }
    const g = piece ? (Math.min(sw, sd) < 0.5 ? 0.25 : 0.5) : 0.25;
    const snapMin = (v, ext) => Math.round((v - ext / 2) / g) * g + ext / 2;
    const snapC = (v, q) => Math.round(v / q) * q;
    let x, y, z, why = null;
    const mount = def.mount || 'floor';
    if (piece) {
      if (up || down) {
        x = snapMin(p[0], sw); z = snapMin(p[2], sd); y = up ? p[1] : p[1] - h;
        // on top of (or under) a built piece: stay within its edges when it is big enough
        if (I && !(I.r & 1)) {
          const t2 = (I.r & 2) !== 0, iw = t2 ? I.def.size[2] : I.def.size[0], id = t2 ? I.def.size[0] : I.def.size[2];
          if (sw <= iw + 1e-3) x = clamp(x, I.x - iw / 2 + sw / 2, I.x + iw / 2 - sw / 2);
          if (sd <= id + 1e-3) z = clamp(z, I.z - id / 2 + sd / 2, I.z + id / 2 - sd / 2);
        }
      }
      else {
        if (nx) { x = p[0] + nx * sw / 2; z = snapMin(p[2], sd); } else { z = p[2] + nz * sd / 2; x = snapMin(p[0], sw); }
        const st = h >= 0.25 ? h : 0.25, y0 = H.inst ? H.inst.y : 0;
        y = level != null ? level : Math.max(0, y0 + Math.floor((p[1] - y0 + 1e-3) / st) * st);
      }
    } else if (mount === 'wall') {
      if (up || down) { why = 'این وسیله دیواری است؛ به یک دیوار نشانه بگیر.'; x = snapC(p[0], 0.25); z = snapC(p[2], 0.25); y = p[1]; }
      else { r = Math.round(Math.atan2(nx, nz) / (PI / 4)) & 7; x = p[0] + nx * d / 2; z = p[2] + nz * d / 2; if (nx) z = snapC(z, 0.1); else x = snapC(x, 0.1); y = Math.max(0, snapC(p[1] - h / 2, 0.1)); }
    } else if (mount === 'ceil') {
      x = snapC(p[0], 0.25); z = snapC(p[2], 0.25);
      if (down) y = p[1] - h; else { why = 'این وسیله سقفی است؛ به زیر سقف نشانه بگیر.'; y = up ? p[1] : p[1] - h / 2; }
    } else {
      const rad = Math.max(w, d) / 2;
      if (up) { x = snapC(p[0], 0.25); z = snapC(p[2], 0.25); y = p[1]; }
      else if (down) { why = 'به زمین یا کف نشانه بگیر.'; x = snapC(p[0], 0.25); z = snapC(p[2], 0.25); y = Math.max(0, p[1] - h); }
      else { x = snapC(p[0] + nx * (rad + 0.02), 0.25); z = snapC(p[2] + nz * (rad + 0.02), 0.25); if (nx) x = p[0] + nx * (rad + 0.02); if (nz) z = p[2] + nz * (rad + 0.02); y = groundHeight(x, p[1] + 0.2, z, 0.2); }
    }
    const C = { def, mat: piece ? this.mat : null, x: r3(x), y: r3(y), z: r3(z), r, why };
    if (!why) C.why = this.check(C);
    return C;
  }
  // world collision shapes of a candidate (boxes and cylinders)
  shapes(C, shrink = EPS) {
    const def = C.def, yaw = (C.r * PI) / 4, c = Math.cos(yaw), s = Math.sin(yaw), out = [];
    let cols = def.cols && def.cols.length ? def.cols : null;
    if (!cols && !(def.cyls && def.cyls.length)) cols = [[0, 0, def.size[0] / 2, def.size[2] / 2, 0, Math.max(0.02, def.size[1])]];
    for (const q of cols || []) out.push({ t: 0, x: C.x + q[0] * c + q[1] * s, z: C.z - q[0] * s + q[1] * c, hx: Math.max(0.005, q[2] - shrink), hz: Math.max(0.005, q[3] - shrink), y0: C.y + q[4] + shrink, y1: C.y + q[5] - shrink, c, s });
    for (const q of def.cyls || []) out.push({ t: 1, x: C.x + q[0] * c + q[1] * s, z: C.z - q[0] * s + q[1] * c, r: q[2] - shrink, y0: C.y + q[3] + shrink, y1: C.y + q[4] - shrink });
    return out;
  }
  check(C) {
    const K = this.K, def = C.def, b = K.bounds, [w, h, d] = def.size, rad = Math.hypot(w, d) / 2;
    if (this.list.length >= MAX_N) return 'به سقف تعداد ساخت در این منطقه رسیدی (' + faNum(MAX_N) + ').';
    if (C.x - rad < b.x0 + 1 || C.x + rad > b.x1 - 1 || C.z + rad > b.z1 - 1 || C.z - rad < Math.max(-47.5, b.z0 != null ? b.z0 + 1 : -47.5)) return 'اینجا بیرون از محوطه است.';
    if (C.y + h > 60) return 'از این بلندتر نمی‌شود ساخت.';
    if (def.vehicle && C.y > 0.05) return 'ماشین را روی زمین بگذار.';
    if (C.y < 4) {
      const x0 = C.x - rad, x1 = C.x + rad, z0 = C.z - rad, z1 = C.z + rad;
      for (const r of K.mapPaint || []) if (r.t === 'road' && x1 > r.x0 && x0 < r.x1 && z1 > r.z0 && z0 < r.z1) return 'روی خیابان و مسیر ماشین‌ها نمی‌شود ساخت.';
      for (const r of K.navBlocks || []) { const a0 = Math.min(r[0], r[2]), a1 = Math.max(r[0], r[2]), c0 = Math.min(r[1], r[3]), c1 = Math.max(r[1], r[3]); if (x1 > a0 && x0 < a1 && z1 > c0 && z0 < c1) return 'اینجا مسیر یا جای پارک ماشین‌هاست.'; }
      if (K.spawn && Math.hypot(C.x - K.spawn.x, C.z - K.spawn.z) < 2.2 + rad) return 'جلوی محل ورود را نبند.';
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
    const { key, n } = this.need(def, C.mat);
    if (this.have(key) < n) return def.kind === 'piece' ? (BMAT[C.mat] ? BMAT[C.mat].name : 'مصالح') + ' کافی نداری؛ از فروشگاه ساخت بخر.' : 'این وسیله را نداری؛ از فروشگاه ساخت بخر.';
    return null;
  }

  // ---------------------------------------------------------- actions in build mode
  placeAt(sx, sy) {
    if (!this.active || !this.K) return;
    if (this.del) { this.removeAt(sx, sy); return; }
    const H = sx == null ? this.aim : this.hit(this.ray(sx, sy));
    const C = sx == null ? this.cand : this.candidate(H);
    if (!this.sel) { this.ui.hint('اول از «فهرست» یک قطعه یا وسیله انتخاب کن.'); Audio.play('deny'); return; }
    if (!C) { Audio.play('deny'); return; }
    if (C.why) { Audio.play('deny'); this.ui.flash(C.why); return; }
    const I = this.add(C.def, C.mat, C.x, C.y, C.z, C.r, true);
    this.spend(C.def, C.mat, 1);
    this.undo.push({ t: 'add', I }); if (this.undo.length > 60) this.undo.shift();
    this.swing(I);
    this.remember(this.sel);
    this.changed();
  }
  removeAt(sx, sy) {
    if (!this.active) return;
    const H = sx == null ? this.aim : this.hit(this.ray(sx, sy));
    const I = H && H.inst;
    if (!I) { Audio.play('deny'); this.ui.flash('به چیزی که خودت ساختی نشانه بگیر.'); return; }
    if (I.drv && I.drv.player) { Audio.play('deny'); return; }
    this.undo.push({ t: 'del', row: I.row(), mat: I.mat }); if (this.undo.length > 60) this.undo.shift();
    this.removeInst(I);
  }
  removeInst(I) {
    const c = I.drv ? I.drv.g.position : I.center();
    emit.dust(c.x, Math.max(0.05, c.y - 0.3), c.z, 10, 1);
    Audio.play('clank', 0.7);
    this.spend(I.def, I.mat, -1);
    this.swing(I);
    this.drop(I);
    this.changed();
  }
  pickAt(sx, sy) {
    const H = sx == null ? this.aim : this.hit(this.ray(sx, sy));
    if (!H || !H.inst) return;
    this.select(H.inst.def.kind === 'piece' ? 'piece' : 'obj', H.inst.def.id);
    if (H.inst.mat) this.setMat(H.inst.mat);
    this.rot = H.inst.r & 7;
  }
  undoLast() {
    const u = this.undo.pop(); if (!u) { Audio.play('deny'); return; }
    if (u.t === 'add') { if (this.list.includes(u.I)) { this.spend(u.I.def, u.I.mat, -1); this.drop(u.I); } }
    else { const d = this.def(u.row[0]); if (d) { const { key, n } = this.need(d, u.row[1] || null); if (this.have(key) >= n) { this.add(d, u.row[1] || null, u.row[2], u.row[3], u.row[4], u.row[5], true); this.spend(d, u.row[1] || null, 1); } } }
    Audio.play('click'); this.changed();
  }
  swing(I) {
    const p = G.player; if (!p) return;
    const c = I.drv ? I.drv.g.position : I.center();
    p.swingT = 0.45; p.faceAt = Math.atan2(c.x - p.pos.x, c.z - p.pos.z);
  }
  rotate() { this.rot = (this.rot + (this.sel && this.sel.def.kind === 'piece' ? 2 : 1)) & 7; Audio.play('click'); }
  changed() { this.saveT = 1.2; this.ui && this.ui.refresh(); }
  save() {
    if (this.zi < 0) return;
    const B = G.save.builds || (G.save.builds = {});
    B[this.zi] = this.list.map((I) => I.row());
    G.saveNow && G.saveNow();
  }

  // ---------------------------------------------------------- selection
  select(kind, id) {
    this.defs();
    const def = kind === 'piece' ? this.P[id] : this.O[id];
    if (!def) return;
    this.sel = { kind, def };
    this.del = false;
    if (kind === 'obj' && def.mount !== 'wall') this.rot = Math.round((G.game.cam.yaw) / (PI / 4)) & 7;
    else if (kind === 'piece') this.rot &= 6;
    this.makeGhost();
    this.ui && this.ui.refresh();
  }
  setMat(id) { if (!BMAT[id]) return; this.mat = id; G.save.bmat = id; this.makeGhost(); this.ui && this.ui.refresh(); }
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
    if (p.perch) p.unperch();
    this.defs();
    if (!G.save.bGift) {
      G.save.bGift = true; if (!G.save.binv) G.save.binv = { ...STARTER };
      G.ui.toast('هدیه شروع ساخت: آجر، بلوک، بتن، چوب، شیشه، کاشی، پارکت، سفال و چند وسیله خانه. هرچه خواستی از فروشگاه ساخت بخر.', 'good', 'ساخت و ساز', 6500);
    }
    if (!this.sel) { this.mat = G.save.bmat && BMAT[G.save.bmat] ? G.save.bmat : 'brick'; this.select('piece', 'wall3'); }
    this.active = true; this.del = false;
    $('hud').classList.add('build'); $('buildBtn').classList.add('on');
    G.game.cam.dist = Math.max(G.game.cam.dist, 6.5);
    this.makeGhost(); this.makeMark();
    this.ui.refresh();
    Audio.play('click');
  }
  exit() {
    this.active = false; this.del = false;
    $('hud').classList.remove('build', 'mouse'); $('buildBtn').classList.remove('on');
    if (this.ghost) this.ghost.visible = false;
    if (this.mark) this.mark.visible = false;
    if (G.game.cam.dist > 13) G.game.cam.dist = 13;
  }
  toggle() { if (this.active) this.exit(); else this.enter(); }

  // ---------------------------------------------------------- outside build mode: using things
  findAction(p) {
    if (this.active || !this.list.length || p.carry.n) return null;
    if (p.perch) return { label: 'بلند شدن', go: () => p.unperch() };
    let best = null, bd = 1.05;
    for (const I of this.list) {
      const d = I.def;
      if (I.drv || !(d.use || d.seats || d.live === 'door')) continue;
      if (Math.abs(I.x - p.pos.x) > 8 || Math.abs(I.z - p.pos.z) > 8) continue;
      // distance from the player to the thing's footprint
      const dx = p.pos.x - I.x, dz = p.pos.z - I.z, lx = dx * I.c - dz * I.s, lz = dx * I.s + dz * I.c;
      const hx = d.size[0] / 2, hz = d.size[2] / 2;
      const ex = Math.max(0, Math.abs(lx) - hx), ez = Math.max(0, Math.abs(lz) - hz), dist = Math.hypot(ex, ez);
      const yTop = d.mount === 'wall' || d.mount === 'ceil' ? I.y + d.size[1] : I.y + 1.2;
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
      const w = I.world(s[0], 0, s[2] + 0.42); const d = Math.hypot(w.x - p.pos.x, w.z - p.pos.z);
      if (d < bd) { bd = d; best = { s, k }; }
    });
    return best;
  }
  sit(I, seat, p) {
    if (p.busy || p.work || p.action) return;
    const [sx, sy, sz] = seat.s, w = I.world(sx, sy - 0.47, sz + 0.42);
    p.cancelWork(); p.emote = null;
    p.perch = { x: w.x, y: w.y, z: w.z, yaw: I.yaw, ox: p.pos.x, oy: p.pos.y, oz: p.pos.z, inst: I, k: seat.k, swing: I.def.id === 'swing' };
    if (I.def.id === 'swing') (I.st.sitters || (I.st.sitters = []))[seat.k] = true;
    Audio.play('sit', 0.7);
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
        const d2 = (I.x - cam.x) ** 2 + (I.z - cam.z) ** 2;
        if (d2 < 8100) I.live.upd(dt, t, d2 < 2000);
        I.live.g.visible = d2 < 14400;
      }
    }
    animateScreens(t);
    // trampolines throw you up
    if (p.grounded && p.groundC && p.groundC.tramp && !p.drive) { p.vel.y = 13.5; p.grounded = false; Audio.play('jump'); emit.dust(p.pos.x, p.pos.y, p.pos.z, 6, 0.8); }
    // sitting on a swing: ride it
    if (p.perch && p.perch.swing && this.list.includes(p.perch.inst)) {
      const I = p.perch.inst, s = I.def.seats[p.perch.k], a = Math.sin(t * 2.2) * 0.5;
      const ly = -2.12, lz = 0.42, y = 2.15 + ly * Math.cos(a) - lz * Math.sin(a), z = ly * Math.sin(a) + lz * Math.cos(a);
      const w = I.world(s[0], y, z); p.root.position.copy(w); p.pos.copy(w); p.root.rotation.order = 'YXZ'; p.root.rotation.x = a;
    }
    if (this.active) this.updateAim(dt, p);
  }
  updateAim(dt, p) {
    if (p.drive || p.seated || p.seq) { this.exit(); return; }
    const [sx, sy] = this.aimPoint();
    const H = this.hit(this.ray(sx, sy));
    this.aim = H;
    const gh = this.ghost, mk = this.mark;
    if (this.del) {
      if (gh) gh.visible = false; this.cand = null;
      const I = H && H.inst;
      if (I && mk) {
        const d = I.def, pos = I.drv ? I.drv.g.position : I, yaw = I.drv ? I.drv.g.rotation.y : I.yaw;
        mk.visible = true; mk.position.set(pos.x, I.drv ? 0 : I.y, pos.z); mk.rotation.y = yaw; mk.scale.set(d.size[0] + 0.06, Math.max(0.05, d.size[1]) + 0.06, d.size[2] + 0.06);
        mk.children[1].material.opacity = 0.14 + 0.08 * Math.sin(G.t * 8);
      } else if (mk) mk.visible = false;
      this.ui.status(I ? 'حذف: ' + I.def.name : 'به چیزی که ساختی نشانه بگیر', !!I);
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
    $('bSelN').textContent = d.name + (d.kind === 'piece' ? ' · ' + BMAT[B.mat].name : '');
    const { key, n } = B.need(d, B.mat), h = B.have(key);
    $('bSelI').textContent = G.save.bAll ? 'انبار: بی‌نهایت ∞' : d.kind === 'piece' ? 'هر قطعه ' + faNum(n) + ' واحد · در انبار: ' + faNum(h) : 'در انبار: ' + faNum(h) + ' عدد';
    $('bSelSw').style.background = BMAT[B.mat].sw;
    $('bSelSw').classList.toggle('hidden', d.kind !== 'piece');
    $('bPlace').classList.toggle('del', B.del);
    $('bPlaceL').textContent = B.del ? 'خراب کردن' : 'ساختن';
    $('bDel').classList.toggle('on', B.del);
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
