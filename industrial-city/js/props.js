import { THREE, G, PI, clamp, rand, faNum } from './core.js';
import { moveBody } from './physics.js';
import { Audio } from './audio.js';
import { emit } from './particles.js';
import { colBox, colCyl } from './build.js';
import { terrainAt } from './terrain.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------------------------
// Loose props with physics: traffic cones, oil drums, wooden crates and a football. Cars send
// them flying, a running player kicks them, a ground pound blows them away; they tumble, bounce
// and settle on their side or upright, and quietly go back home once nobody is looking. A small
// football pitch with a robot goalkeeper is placed in a free flat spot of each zone.
// Each kind is one instanced mesh, so a zone full of props costs four draw calls.
// ---------------------------------------------------------------------------------------------
const KINDS = {
  cone: { r: 0.24, h: 0.78, cr: 0.27, bounce: 0.25, fric: 3.5, mass: 0.25, snd: 'click', max: 40 },
  barrel: { r: 0.34, h: 0.92, cr: 0.4, bounce: 0.18, fric: 2.5, mass: 1.1, snd: 'clank', max: 24 },
  crate: { r: 0.42, h: 0.8, cr: 0.4, hx: 0.4, hy: 0.4, hz: 0.4, bounce: 0.12, fric: 4.5, mass: 0.9, snd: 'drop', max: 28 },
  ball: { r: 0.42, h: 0.84, cr: 0.42, bounce: 0.62, fric: 0.45, mass: 0.35, snd: 'boing', max: 2, ball: true },
};
const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _a = new THREE.Vector3(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1);
const ach = (id) => G.game && G.game.achieve && G.game.achieve(id);
const trick = (id, pts, l) => G.game && G.game.tricks && G.game.tricks.add(id, pts, l);
const bump = (k, n = 1) => G.game && G.game.prog && G.game.prog.bump(k, n);
const stat = (k, n = 1) => { const s = G.save.stats; s[k] = (s[k] || 0) + n; };

// ---------------------------------------------------------------- shared geometry and materials
const SH = {};
function tint(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}
function shared() {
  if (SH.cone) return SH;
  const fin = (g) => { g.userData.shared = true; g.computeBoundingSphere(); return g; };
  // a traffic cone: orange body, two white bands, a black square base; centred on its middle
  const h = KINDS.cone.h;
  const body = new THREE.ConeGeometry(0.2, h - 0.06, 16, 1, true); body.translate(0, (h - 0.06) / 2 + 0.06 - h / 2, 0);
  const band1 = new THREE.CylinderGeometry(0.125, 0.15, 0.1, 16, 1, true); band1.translate(0, 0.38 - h / 2 + 0.06, 0);
  const band2 = new THREE.CylinderGeometry(0.075, 0.095, 0.08, 16, 1, true); band2.translate(0, 0.56 - h / 2 + 0.06, 0);
  const base = new THREE.BoxGeometry(0.48, 0.06, 0.48); base.translate(0, 0.03 - h / 2, 0);
  band1.scale(1.02, 1, 1.02); band2.scale(1.03, 1, 1.03);
  SH.cone = fin(mergeGeometries([tint(body, 0xff5a12), tint(band1, 0xf4f4f4), tint(band2, 0xf4f4f4), tint(base, 0x1d1d1f)]));
  // an oil drum: a coloured body, two ridges, darker lids
  const bh = KINDS.barrel.h, br = KINDS.barrel.r;
  const dr = new THREE.CylinderGeometry(br, br, bh, 18);
  const r1 = new THREE.TorusGeometry(br + 0.005, 0.022, 6, 18); r1.rotateX(PI / 2); r1.translate(0, bh * 0.18, 0);
  const r2 = r1.clone(); r2.translate(0, -bh * 0.36, 0);
  const lid = new THREE.CylinderGeometry(br * 0.92, br * 0.92, 0.012, 18); lid.translate(0, bh / 2 + 0.004, 0);
  SH.barrel = fin(mergeGeometries([tint(dr, 0xffffff), tint(r1, 0xd8d8d8), tint(r2, 0xd8d8d8), tint(lid, 0x9a9a9a)]));
  // a wooden crate: planks with darker battens on each face
  const s = 0.8, parts = [tint(new THREE.BoxGeometry(s, s, s), 0xb5834a)];
  for (const ax of [0, 1, 2]) for (const sg of [-1, 1]) {
    for (const k of [-1, 1]) {
      const b = new THREE.BoxGeometry(ax === 0 ? 0.02 : s * 1.01, ax === 1 ? 0.02 : (ax === 0 ? s * 1.01 : 0.1), ax === 2 ? 0.02 : (ax === 0 ? 0.1 : 0.1));
      if (ax === 0) b.translate(sg * (s / 2 + 0.006), 0, k * (s / 2 - 0.05)); else if (ax === 1) b.translate(0, sg * (s / 2 + 0.006), k * (s / 2 - 0.05)); else b.translate(0, k * (s / 2 - 0.05), sg * (s / 2 + 0.006));
      parts.push(tint(b, 0x7a5228));
    }
  }
  SH.crate = fin(mergeGeometries(parts));
  SH.ball = fin(new THREE.SphereGeometry(KINDS.ball.r, 24, 16));
  const std = (o) => Object.assign(new THREE.MeshStandardMaterial(o), {});
  SH.mats = {
    cone: std({ vertexColors: true, roughness: 0.55 }),
    barrel: std({ vertexColors: true, roughness: 0.45, metalness: 0.35 }),
    crate: std({ vertexColors: true, roughness: 0.85 }),
    ball: std({ map: ballTex(), roughness: 0.5 }),
  };
  return SH;
}
// a football: white with black patches, drawn on a canvas in latitude/longitude
function ballTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d'); x.fillStyle = '#f7f7f7'; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#151515';
  const dots = [[0.5, 0], [0.5, 1]];
  for (let i = 0; i < 5; i++) { dots.push([i / 5, 0.32]); dots.push([i / 5 + 0.1, 0.68]); }
  for (const [u, v] of dots) for (const du of [-1, 0, 1]) {
    const px = (u + du) * 256, py = v * 128, sx = v === 0 || v === 1 ? 140 : 20 / Math.max(0.35, Math.sin(v * PI)), sy = 18;
    x.beginPath(); for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2 - PI / 2; x.lineTo(px + Math.cos(a) * sx, py + Math.sin(a) * sy); } x.closePath(); x.fill();
  }
  x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 2;
  for (let i = 0; i < 10; i++) { x.beginPath(); x.moveTo(i * 25.6, 0); x.lineTo(i * 25.6 + 12, 128); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------- placing props in a zone
function store(K) {
  if (K.propsData) return K.propsData;
  const S = shared();
  const D = K.propsData = { list: [], inst: {}, goals: [], keepers: [] };
  for (const k of Object.keys(KINDS)) {
    const im = new THREE.InstancedMesh(S[k], S.mats[k], KINDS[k].max);
    im.count = 0; im.castShadow = true; im.receiveShadow = k !== 'ball'; im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (k === 'barrel') im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(KINDS[k].max * 3), 3);
    D.inst[k] = im; K.group.add(im);
  }
  return D;
}
const BARREL_COLORS = [0x2f7fd0, 0xd8262a, 0x3aa655, 0xf2c200, 0x222428];
export function addProp(K, kind, x, z, yaw = 0, y = null) {
  const D = store(K), o = KINDS[kind], im = D.inst[kind];
  if (im.count >= o.max) return null;
  const gy = y ?? Math.max(0, terrainAt(x, z));
  const pr = { kind, o, i: im.count++, pos: new THREE.Vector3(x, gy, z), vel: new THREE.Vector3(), q: new THREE.Quaternion().setFromAxisAngle(UP, yaw), w: new THREE.Vector3(), r: o.r, h: o.h, grounded: true, sleep: true, climbMax: 1.2, hitT: 0, touchT: -99 };
  pr.home = { x, y: gy, z, q: pr.q.clone() };
  if (kind === 'barrel') { const c = new THREE.Color(BARREL_COLORS[D.list.filter((q) => q.kind === 'barrel').length % BARREL_COLORS.length]); im.setColorAt(pr.i, c); }
  D.list.push(pr); place(pr, im);
  return pr;
}
// half the height of the prop as it lies now (its centre sits this far above its lowest point)
function halfV(pr) {
  const o = pr.o;
  if (o.ball) return o.r;
  if (o.hx) {
    let s = 0;
    for (const [ax, hh] of [[[1, 0, 0], o.hx], [[0, 1, 0], o.hy], [[0, 0, 1], o.hz]]) { _a.set(ax[0], ax[1], ax[2]).applyQuaternion(pr.q); s += Math.abs(_a.y) * hh; }
    return s;
  }
  _a.copy(UP).applyQuaternion(pr.q);
  const uy = Math.abs(_a.y);
  return uy * o.h / 2 + Math.sqrt(Math.max(0, 1 - uy * uy)) * o.r;
}
function place(pr, im) {
  const hv = halfV(pr);
  _v.set(pr.pos.x, pr.pos.y + hv, pr.pos.z);
  _m.compose(_v, pr.q, _s); im.setMatrixAt(pr.i, _m); im.instanceMatrix.needsUpdate = true;
  pr.hv = hv;
}
export function coneLine(K, x0, z0, x1, z1, n) { for (let i = 0; i < n; i++) { const t = n === 1 ? 0 : i / (n - 1); addProp(K, 'cone', x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, Math.random() * PI); } }
export function crateStack(K, x, z, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (l, y) => addProp(K, 'crate', x + l * c, z - l * s, yaw, y);
  at(-0.82, 0); at(0, 0); at(0.82, 0); at(-0.82, 0.8); at(0, 0.8); at(0.82, 0.8); at(0, 1.6);
}
export function barrelGroup(K, x, z, n = 5) { for (let i = 0; i < n; i++) { const a = i * 2.4; addProp(K, 'barrel', x + Math.cos(a) * (i ? 0.75 : 0), z + Math.sin(a) * (i ? 0.75 : 0), a); } }
export function football(K, x, z) { const b = addProp(K, 'ball', x, z); if (b) b.ballHome = { x, z }; return b; }

// ---------------------------------------------------------------- a football pitch with goals
export function pitch(K, cx, cz, yaw = 0, keeper = true) {
  const L = 22, W = 13, c = Math.cos(yaw), s = Math.sin(yaw);
  const W2 = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
  // the turf with its lines
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 304;
  const x = cv.getContext('2d');
  for (let i = 0; i < 10; i++) { x.fillStyle = i % 2 ? '#3f9a45' : '#47a84d'; x.fillRect((i * 512) / 10, 0, 512 / 10 + 1, 304); }
  x.strokeStyle = '#f5f5f0'; x.lineWidth = 5;
  x.strokeRect(10, 10, 492, 284); x.beginPath(); x.moveTo(256, 10); x.lineTo(256, 294); x.stroke();
  x.beginPath(); x.arc(256, 152, 44, 0, PI * 2); x.stroke();
  x.strokeRect(10, 92, 60, 120); x.strokeRect(442, 92, 60, 120);
  x.fillStyle = '#f5f5f0'; x.beginPath(); x.arc(256, 152, 5, 0, PI * 2); x.fill();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }); mat.userData.own = true; mat.userData.ownMap = true;
  const turf = new THREE.Mesh(new THREE.PlaneGeometry(L + 1, W + 1), mat);
  turf.rotation.x = -PI / 2; turf.rotation.z = yaw; turf.position.set(cx, 0.03, cz); turf.receiveShadow = true; K.group.add(turf);
  // the goals: white posts and bar, a net, colliders so the ball and the player stop at them
  const D = store(K), post = new THREE.MeshStandardMaterial({ color: 0xf8f8f8, roughness: 0.35, metalness: 0.2 });
  const net = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, roughness: 1, side: THREE.DoubleSide, depthWrite: false });
  post.userData.own = net.userData.own = true;
  const gw = 2.3, gh = 2.2, gd = 1.3;
  for (const end of [-1, 1]) {
    const gx = (L / 2) * end, g = new THREE.Group(); g.position.set(...(() => { const [a, b] = W2(gx, 0); return [a, 0, b]; })()); g.rotation.y = yaw + (end > 0 ? 0 : PI); K.group.add(g);
    // in the goal's own space +x points out of the pitch, z along the goal mouth
    const add = (geo, m, px, py, pz, sx, sy, sz) => { const me = new THREE.Mesh(geo, m); me.position.set(px, py, pz); me.scale.set(sx, sy, sz); me.castShadow = true; g.add(me); return me; };
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 10); cyl.userData.shared = false;
    add(cyl, post, 0, gh / 2, -gw, 0.07, gh, 0.07); add(cyl, post, 0, gh / 2, gw, 0.07, gh, 0.07);
    add(cyl, post, 0, gh, 0, 0.07, gw * 2 + 0.14, 0.07).rotation.x = PI / 2;
    const bx = new THREE.BoxGeometry(1, 1, 1);
    add(bx, net, gd, gh / 2, 0, 0.02, gh, gw * 2); add(bx, net, gd / 2, gh, 0, gd, 0.02, gw * 2);
    add(bx, net, gd / 2, gh / 2, -gw, gd, gh, 0.02); add(bx, net, gd / 2, gh / 2, gw, gd, gh, 0.02);
    const [px0, pz0] = W2(gx, -gw), [px1, pz1] = W2(gx, gw), [bkx, bkz] = W2(gx + end * gd, 0), [sx0, sz0] = W2(gx + end * gd / 2, -gw), [sx1, sz1] = W2(gx + end * gd / 2, gw), [cbx, cbz] = W2(gx, 0);
    colCyl(px0, pz0, 0.1, 0, gh); colCyl(px1, pz1, 0.1, 0, gh);
    colBox(bkx, bkz, 0.06, gw, 0, gh, yaw); colBox(sx0, sz0, gd / 2, 0.06, 0, gh, yaw); colBox(sx1, sz1, gd / 2, 0.06, 0, gh, yaw);
    colBox(cbx, cbz, 0.08, gw, gh - 0.07, gh + 0.07, yaw);
    D.goals.push({ x: cbx, z: cbz, nx: -end * c, nz: end * s, w: gw - 0.1, h: gh - 0.1, keeper: keeper && end > 0, t: 0 });
    if (keeper && end > 0) D.keepers.push(robotKeeper(K, D.goals[D.goals.length - 1], yaw));
  }
  // the ball on the centre spot
  const b = football(K, cx, cz); if (b) b.pitch = { cx, cz };
  D.pitch = { cx, cz, L, W, yaw };
  return D.pitch;
}
// a robot keeper sliding along its goal line after the ball
function robotKeeper(K, goal, yaw) {
  const g = new THREE.Group(); K.group.add(g);
  const body = new THREE.MeshStandardMaterial({ color: 0xdfe5ea, roughness: 0.35, metalness: 0.5 }), dark = new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.4, metalness: 0.4 });
  const eye = new THREE.MeshStandardMaterial({ color: 0x38e1ff, emissive: 0x38e1ff, emissiveIntensity: 2 });
  body.userData.own = dark.userData.own = eye.userData.own = true;
  const add = (geo, m, x, y, z, sx, sy, sz) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.scale.set(sx, sy, sz); me.castShadow = true; g.add(me); return me; };
  const cy = new THREE.CylinderGeometry(1, 1, 1, 14), sp = new THREE.SphereGeometry(1, 16, 12), bx = new THREE.BoxGeometry(1, 1, 1);
  add(cy, dark, 0, 0.15, 0, 0.42, 0.3, 0.42);
  add(cy, body, 0, 0.85, 0, 0.32, 1.1, 0.3);
  add(sp, body, 0, 1.62, 0, 0.3, 0.27, 0.28);
  add(bx, eye, 0, 1.64, 0.22, 0.34, 0.08, 0.1);
  const armL = add(bx, dark, 0.5, 1.3, 0, 0.5, 0.12, 0.14), armR = add(bx, dark, -0.5, 1.3, 0, 0.5, 0.12, 0.14);
  add(bx, eye, 0.82, 1.3, 0, 0.16, 0.2, 0.2); add(bx, eye, -0.82, 1.3, 0, 0.16, 0.2, 0.2);
  const col = colCyl(goal.x, goal.z, 0.5, 0, 1.9); col.dyn = true;
  // the goal-line direction (along the mouth) and the keeper's facing (into the pitch)
  const lx = -goal.nz, lz = goal.nx;
  g.rotation.y = Math.atan2(goal.nx, goal.nz);
  return { g, col, off: 0, lx, lz, goal, armL, armR, dive: 0 };
}

// ---------------------------------------------------------------- the manager: runs the props of the zone shown
export class Props {
  constructor(game) { this.game = game; this.goalT = 0; }
  get D() { const K = G.zone; return K && K.group.visible ? K.propsData : null; }
  // a ground pound or an explosion: everything near is thrown out
  blast(x, y, z, r, power) {
    const D = this.D; if (!D) return;
    for (const pr of D.list) {
      const dx = pr.pos.x - x, dz = pr.pos.z - z, d = Math.hypot(dx, dz);
      if (d > r || Math.abs(pr.pos.y - y) > 3) continue;
      const k = 1 - d / r, ux = d > 0.01 ? dx / d : Math.random() - 0.5, uz = d > 0.01 ? dz / d : Math.random() - 0.5;
      this.hit(pr, ux * power * k, power * 0.55 * k + 2, uz * power * k, 6 * k);
    }
  }
  // pull everything near towards a point and up (a whirlwind)
  suck(x, z, r, dt) {
    const D = this.D; if (!D) return;
    for (const pr of D.list) {
      const dx = x - pr.pos.x, dz = z - pr.pos.z, d = Math.hypot(dx, dz);
      if (d > r) continue;
      if (pr.sleep) this.wake(pr);
      const k = 1 - d / r;
      pr.vel.x += (dx / (d || 1) * 9 + -dz / (d || 1) * 14) * k * dt; pr.vel.z += (dz / (d || 1) * 9 + dx / (d || 1) * 14) * k * dt;
      pr.vel.y += 32 * k * dt * (pr.pos.y < 18 ? 1 : 0.3);
      pr.w.x += 6 * k * dt; pr.w.z += 4 * k * dt;
      pr.touchT = G.t;
    }
  }
  wake(pr) { pr.sleep = false; pr.touchT = G.t; pr.moved = true; }
  hit(pr, vx, vy, vz, spin) {
    this.wake(pr);
    // whatever was stacked on it or leaning on it comes down too
    for (const q of this.D.list) if (q.sleep && q !== pr && Math.abs(q.pos.x - pr.pos.x) < 1.7 && Math.abs(q.pos.z - pr.pos.z) < 1.7 && q.pos.y >= pr.pos.y - 0.1) this.wake(q);
    const m = pr.o.mass;
    pr.vel.x = pr.vel.x * 0.3 + vx / Math.max(0.6, m); pr.vel.z = pr.vel.z * 0.3 + vz / Math.max(0.6, m); pr.vel.y = Math.max(pr.vel.y, vy / Math.max(0.8, m));
    pr.grounded = false;
    if (!pr.o.ball) pr.w.set((Math.random() - 0.5) * spin * 2, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin * 2);
  }
  // the football next to the player: a proper kick where the camera looks
  findAction(p) {
    const D = this.D; if (!D || p.drive || p.carry.n > 0) return null;
    for (const pr of D.list) {
      if (!pr.o.ball) continue;
      if (Math.hypot(pr.pos.x - p.pos.x, pr.pos.z - p.pos.z) < 1.7 && Math.abs(pr.pos.y - p.pos.y) < 1.2) return { label: 'شوت! ⚽', go: () => this.shoot(p, pr) };
    }
    return null;
  }
  shoot(p, pr) {
    const cam = G.camera; cam.getWorldDirection(_v);
    const l = Math.hypot(_v.x, _v.z) || 1, ux = _v.x / l, uz = _v.z / l;
    const pow = p.running ? 21 : 17;
    this.hit(pr, ux * pow * pr.o.mass, 5.5 + Math.max(0, _v.y) * 8, uz * pow * pr.o.mass, 0);
    pr.spin = { x: uz, z: -ux };
    p.facing = Math.atan2(ux, uz); p.emote = 'kick'; p.emoteT = 0.45;
    Audio.play('boing'); Audio.play('whoosh', 0.5); emit.dust(pr.pos.x, pr.pos.y, pr.pos.z, 6, 0.8);
    stat('kicks'); trick('kick'); bump('kick');
  }
  update(dt, p) {
    const D = this.D; if (!D || !D.list.length) return;
    const K = G.zone;
    const cars = (K.drivables || []).filter((d) => d.kind !== 'heli' && Math.abs(d.speed) > 0.8);
    const onFoot = !p.drive && !p.seated && !p.seq && !p.perch;
    const ps = Math.hypot(p.vel.x, p.vel.z);
    const near = (pr) => Math.abs(pr.pos.x - p.pos.x) < 30 && Math.abs(pr.pos.z - p.pos.z) < 30;
    for (const pr of D.list) {
      // the player running into it
      if (onFoot && G.t > pr.hitT) {
        const dx = pr.pos.x - p.pos.x, dz = pr.pos.z - p.pos.z, d = Math.hypot(dx, dz);
        if (d < pr.o.r + 0.36 && p.pos.y < pr.pos.y + (pr.hv || 0.4) * 2 && p.pos.y + 1.7 > pr.pos.y) {
          const ux = d > 0.01 ? dx / d : Math.sin(p.facing), uz = d > 0.01 ? dz / d : Math.cos(p.facing);
          pr.hitT = G.t + 0.22;
          if (pr.o.ball) {
            const k = p.dash ? 24 : p.slide ? 16 : ps > 5 ? 13 : Math.max(3, ps * 1.6);
            this.hit(pr, (ux * k + p.vel.x * 0.25) * pr.o.mass, (ps > 5 ? 3.5 : 1.2) + (p.dash ? 4 : 0), (uz * k + p.vel.z * 0.25) * pr.o.mass, 0);
            Audio.play('boing', clamp(k / 18, 0.3, 1)); stat('kicks');
          } else if (ps > 1.2 || p.dash || p.slide) {
            const k = ps * 1.25 + 1 + (p.dash ? 8 : 0);
            this.hit(pr, ux * k, ps > 5 ? 3 : 1, uz * k, ps);
            Audio.play(pr.o.snd, clamp(ps / 8, 0.3, 0.9));
          } else { pr.pos.x += ux * 0.02; pr.pos.z += uz * 0.02; this.wake(pr); }
        }
      }
      // cars, the forklift, the motorbike
      for (const V of cars) {
        if (G.t < pr.hitT) break;
        const g = V.g, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), dx = pr.pos.x - g.position.x, dz = pr.pos.z - g.position.z;
        const lx = dx * c - dz * s, lz = dx * s + dz * c, b = V.boxes()[0];
        if (Math.abs(lx - b.x) > b.hx + pr.o.r || Math.abs(lz - b.z) > b.hz + pr.o.r || pr.pos.y > (g.position.y || 0) + 1.5) continue;
        const sp = Math.abs(V.speed), fx = Math.sin(g.rotation.y) * Math.sign(V.speed), fz = Math.cos(g.rotation.y) * Math.sign(V.speed);
        const side = Math.sign(lx) || 1, sx = c * side, sz = -s * side;
        this.hit(pr, fx * sp * 1.25 + sx * (2 + sp * 0.2), 2.5 + sp * 0.38, fz * sp * 1.25 + sz * (2 + sp * 0.2), sp * 0.8);
        pr.hitT = G.t + 0.35;
        Audio.play(pr.o.snd, clamp(sp / 12, 0.4, 1)); if (sp > 8) Audio.play('land', 0.4);
        emit.dust(pr.pos.x, pr.pos.y + 0.2, pr.pos.z, 4, 0.6);
        V.speed *= pr.o.ball ? 0.99 : pr.kind === 'cone' ? 0.97 : 0.88;
        if (V.player) { stat('smashes'); trick('smash'); bump('smash'); if ((G.save.stats.smashes || 0) >= 25) ach('smash25'); }
      }
      // home again when it has been lying around a while and the player is away
      if (pr.sleep) { if (pr.moved && G.t - pr.touchT > 40 && !near(pr)) this.home(pr); continue; }
      this.step(pr, dt);
      if (pr.pos.y < -15 || (G.t - pr.touchT > 60 && !near(pr))) this.home(pr);
    }
    // props against props: a sphere each; resting on one counts as ground
    for (const a of D.list) {
      if (a.sleep) continue;
      for (const b of D.list) {
        if (b === a) continue;
        const ra = a.o.cr, rb = b.o.cr, dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z;
        if (Math.abs(dx) > ra + rb || Math.abs(dz) > ra + rb) continue;
        const dy = a.pos.y + (a.hv || ra) - b.pos.y - (b.hv || rb), d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= (ra + rb) * (ra + rb) || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, pen = ra + rb - d;
        const rel = (a.vel.x - b.vel.x) * nx + (a.vel.y - b.vel.y) * ny + (a.vel.z - b.vel.z) * nz;
        if (b.sleep && rel < -3.5) this.wake(b);
        if (b.sleep) {
          a.pos.x += nx * pen; a.pos.y += Math.max(0, ny * pen); a.pos.z += nz * pen;
          if (rel < 0) { a.vel.x -= nx * rel * 1.2; a.vel.y -= ny * rel * 1.2; a.vel.z -= nz * rel * 1.2; }
        } else {
          const ma = a.o.mass, mb = b.o.mass, ka = mb / (ma + mb), kb = ma / (ma + mb);
          a.pos.x += nx * pen * ka; a.pos.y += Math.max(0, ny * pen * ka); a.pos.z += nz * pen * ka;
          b.pos.x -= nx * pen * kb; b.pos.y -= Math.min(0, ny * pen * kb) * 0; b.pos.z -= nz * pen * kb;
          if (rel < 0) { const j = rel * 1.1; a.vel.x -= nx * j * ka; a.vel.y -= ny * j * ka; a.vel.z -= nz * j * ka; b.vel.x += nx * j * kb; b.vel.y += ny * j * kb; b.vel.z += nz * j * kb; }
        }
        if (ny > 0.6) { a.grounded = true; a.onProp = true; if (a.vel.y < 0) a.vel.y = 0; }
      }
      // asleep once it lies still
      const hs = Math.hypot(a.vel.x, a.vel.z);
      if (a.grounded && hs < 0.07 && Math.abs(a.vel.y) < 0.6 && a.w.lengthSq() < 0.01 && (a.still || a.o.ball) && G.t - a.touchT > 0.4) { a.sleep = true; a.vel.set(0, 0, 0); }
      place(a, D.inst[a.kind]);
    }
    // the keepers and the goals
    for (const k of D.keepers) this.keeper(k, D, dt);
    for (const gl of D.goals) this.goalCheck(gl, D);
    for (const k of Object.keys(D.inst)) D.inst[k].instanceMatrix.needsUpdate = true;
  }
  step(pr, dt) {
    const o = pr.o;
    pr.h = Math.max(0.3, (pr.hv || o.r) * 2);
    const vx0 = pr.vel.x, vz0 = pr.vel.z, vy0 = pr.vel.y, wasG = pr.grounded;
    pr.grounded = false;
    moveBody(pr, dt, G.colliders);
    // bounce off walls: the push-out took the speed into the wall away; give some of it back reversed
    const ex = pr.vel.x - vx0, ez = pr.vel.z - vz0;
    if (ex * ex + ez * ez > 0.5) { pr.vel.x += ex * o.bounce * 1.6; pr.vel.z += ez * o.bounce * 1.6; if (ex * ex + ez * ez > 9) Audio.play(o.snd, 0.35); }
    // and off the ground
    if (pr.grounded && vy0 < -2.6) { pr.vel.y = -vy0 * o.bounce; pr.grounded = false; if (!wasG && vy0 < -4) Audio.play(o.snd, clamp(-vy0 / 14, 0.15, 0.6)); }
    const hs = Math.hypot(pr.vel.x, pr.vel.z);
    if (pr.grounded) {
      const f = Math.exp(-dt * (o.ball ? o.fric : pr.upright ? o.fric * 2 : o.fric));
      pr.vel.x *= f; pr.vel.z *= f;
    } else { pr.vel.x *= Math.exp(-dt * 0.08); pr.vel.z *= Math.exp(-dt * 0.08); }
    // turning: a ball rolls, the rest tumble in the air and settle on the ground
    if (o.ball) {
      if (hs > 0.02) { _a.set(pr.vel.z, 0, -pr.vel.x).normalize(); _q.setFromAxisAngle(_a, (hs * dt) / o.r); pr.q.premultiply(_q); }
    } else if (!pr.grounded) {
      const w = pr.w.length();
      if (w > 1e-3) { _a.copy(pr.w).divideScalar(w); _q.setFromAxisAngle(_a, w * dt); pr.q.premultiply(_q); }
    } else {
      pr.w.multiplyScalar(Math.exp(-dt * 10));
      this.settle(pr, dt, hs);
    }
  }
  // on the ground: turn to the nearest resting pose (upright or on the side; a crate on any face)
  settle(pr, dt, hs) {
    const o = pr.o;
    if (o.hx) {
      let best = null, by = -1;
      for (const ax of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]]) { _a.set(ax[0], ax[1], ax[2]).applyQuaternion(pr.q); if (_a.y > by) { by = _a.y; best = _a.clone(); } }
      _q.setFromUnitVectors(best, UP);
      pr.upright = true;
    } else {
      _a.copy(UP).applyQuaternion(pr.q);
      if (_a.y > 0.62) { _q.setFromUnitVectors(_a, UP); pr.upright = true; }
      else { _v.set(_a.x, 0, _a.z); if (_v.lengthSq() < 1e-6) _v.set(1, 0, 0); _v.normalize(); _q.setFromUnitVectors(_a, _v); pr.upright = false; if (hs > 0.2) { _v.set(_a.z, 0, -_a.x); /* lying: roll a little along */ } }
    }
    _q2.identity().slerp(_q, Math.min(1, dt * 9));
    pr.q.premultiply(_q2).normalize();
    pr.still = 1 - Math.abs(_q.w) < 1e-4;
  }
  home(pr) {
    const H = pr.home;
    pr.pos.set(H.x, H.y, H.z); pr.vel.set(0, 0, 0); pr.w.set(0, 0, 0); pr.q.copy(H.q); pr.sleep = true; pr.grounded = true; pr.touchT = G.t; pr.moved = false;
    place(pr, this.D.inst[pr.kind]);
  }
  keeper(k, D, dt) {
    const ball = D.list.find((q) => q.o.ball && q.pitch) || D.list.find((q) => q.o.ball);
    const G0 = k.goal, lim = G0.w - 0.55;
    let want = 0;
    if (ball) {
      const bx = ball.pos.x - G0.x, bz = ball.pos.z - G0.z, along = bx * k.lx + bz * k.lz, depth = bx * G0.nx + bz * G0.nz;
      const toward = -(ball.vel.x * G0.nx + ball.vel.z * G0.nz), side = ball.vel.x * k.lx + ball.vel.z * k.lz;
      // a shot on goal: the keeper guesses a side and dives (a fair guess, not a sure save)
      if (!k.guess && toward > 6 && depth > 0 && depth < 15) {
        const pred = along + side * (depth / toward);
        if (Math.abs(pred) < G0.w + 0.6) k.guess = { at: Math.random() < 0.5 ? pred : (Math.random() < 0.5 ? -1 : 1) * rand(0.2, 1.6), t: 0 };
      }
      if (k.guess) {
        k.guess.t += dt; want = clamp(k.guess.at, -lim, lim);
        k.dive = Math.min(1, k.dive + dt * 5);
        if (k.guess.t > 1.4 || (toward < 2 && k.guess.t > 0.3)) k.guess = null;
      } else {
        // otherwise it shadows the ball loosely from the middle of its goal
        if (depth > -0.3 && depth < 18) want = clamp(along * 0.5, -lim, lim);
        k.dive = Math.max(0, k.dive - dt * 3);
      }
    }
    const sp = 2 + k.dive * 2.6;
    k.off += clamp(want - k.off, -sp * dt, sp * dt);
    const x = G0.x + k.lx * k.off + G0.nx * 0.7, z = G0.z + k.lz * k.off + G0.nz * 0.7;
    k.g.position.set(x, 0, z);
    k.g.rotation.z = clamp((want - k.off) * 0.6, -0.5, 0.5) * k.dive;
    const wave = Math.sin(G.t * 6) * 0.2;
    k.armL.rotation.z = 0.3 + wave + k.dive * 0.8; k.armR.rotation.z = -0.3 - wave - k.dive * 0.8;
    k.col.x = x; k.col.z = z;
  }
  goalCheck(gl, D) {
    if (G.t < gl.t) return;
    for (const pr of D.list) {
      if (!pr.o.ball) continue;
      const bx = pr.pos.x - gl.x, bz = pr.pos.z - gl.z, depth = bx * gl.nx + bz * gl.nz, along = -bx * gl.nz + bz * gl.nx;
      if (depth < -0.45 && depth > -1.4 && Math.abs(along) < gl.w && pr.pos.y < gl.h) {
        gl.t = G.t + 3;
        const kp = gl.keeper, pay = kp ? 120 : 50;
        stat('goals');
        G.ui.addMoney(pay, pr.pos); Audio.play('big'); Audio.play('complete');
        emit.confetti(pr.pos.x, pr.pos.y + 1.5, pr.pos.z); emit.confetti(gl.x, 2.5, gl.z);
        G.ui.big('گـــل! ⚽', (kp ? 'از روبات دروازه‌بان گذشت! ' : '') + '+' + faNum(pay) + ' سکه · گل‌ها: ' + faNum(G.save.stats.goals), 3200);
        trick('goal', kp ? 400 : 250);
        bump('goal'); ach('goal1'); if ((G.save.stats.goals || 0) >= 10) ach('goal10'); if (kp) ach('goalkeeper');
        for (const w of G.npcs) if (!w.vehicle && Math.hypot(w.pos.x - pr.pos.x, w.pos.z - pr.pos.z) < 30) w.say && w.say(['گل! عالی بود!', 'چه شوتی!', 'آفرین!'][Math.floor(Math.random() * 3)]);
        // back to the centre spot after a moment
        setTimeout(() => { if (this.D !== D) return; const c = pr.pitch || pr.ballHome; if (c) { pr.pos.set(c.cx ?? c.x, 0.6, c.cz ?? c.z); pr.vel.set(0, 2, 0); pr.sleep = false; pr.grounded = false; emit.sparks(pr.pos.x, 1, pr.pos.z, 10); } }, 2600);
      }
    }
  }
}

// ---------------------------------------------------------------- finding room for a pitch
// does an axis-aligned rectangle (half sizes hw, hd, plus margin m) touch the collider footprint?
// (separating axes: the world axes and the box's own two)
export function rectHits(c, cx, cz, hw, hd, m = 0) {
  const dx = cx - c.x, dz = cz - c.z;
  if (c.t === 1) { const qx = Math.max(Math.abs(dx) - hw, 0), qz = Math.max(Math.abs(dz) - hd, 0), r = c.r + m; return qx * qx + qz * qz < r * r; }
  const co = Math.abs(c.c ?? 1), si = Math.abs(c.s ?? 0);
  if (Math.abs(dx) >= hw + c.hx * co + c.hz * si + m) return false;
  if (Math.abs(dz) >= hd + c.hx * si + c.hz * co + m) return false;
  const lx = dx * (c.c ?? 1) - dz * (c.s ?? 0), lz = dx * (c.s ?? 0) + dz * (c.c ?? 1);
  if (Math.abs(lx) >= c.hx + hw * co + hd * si + m) return false;
  if (Math.abs(lz) >= c.hz + hw * si + hd * co + m) return false;
  return true;
}
// a flat, empty rectangle (length along x) clear of colliders, uses and the spawn
export function findFlat(K, L, W, opt = {}) {
  const box = opt.bounds || [-60, -40, 60, 62], step = opt.step || 3;
  const cols = G.colliders.filter((c) => c.y1 > 0.12 && c.y0 < 3 && c.tag !== 'bound');
  const sp = K.spawn || { x: 0, z: 0 };
  let best = null, bs = Infinity;
  for (let cz = box[1] + W / 2; cz <= box[3] - W / 2; cz += step) for (let cx = box[0] + L / 2; cx <= box[2] - L / 2; cx += step) {
    if (opt.avoid && opt.avoid(cx, cz)) continue;
    let ok = true;
    for (const c of cols) if (rectHits(c, cx, cz, L / 2, W / 2, 1.2)) { ok = false; break; }
    if (!ok) continue;
    for (let i = 0; i < 9 && ok; i++) { const t = terrainAt(cx + ((i % 3) - 1) * L / 2, cz + (Math.floor(i / 3) - 1) * W / 2); if (t > 0.05) ok = false; }
    if (!ok) continue;
    for (const u of K.uses || []) if (Math.abs(u.x - cx) < L / 2 + 2 && Math.abs(u.z - cz) < W / 2 + 2) { ok = false; break; }
    if (!ok) continue;
    const d = Math.hypot(cx - sp.x, cz - sp.z); if (d < 14) continue;
    const s = Math.abs(d - (opt.prefer || 35));
    if (s < bs) { bs = s; best = [cx, cz]; }
  }
  return best;
}
