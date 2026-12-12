import { THREE, G, rand, PI, clamp, damp, faNum } from './core.js';
import { M, paint, flat, nightEmissive } from './materials.js';
import { T } from './textures.js';
import { box, cyl, cone, sphere, pipe, colBox, colCyl, GEO, railing, addGlow } from './build.js';
import { ownMat, signBoard } from './zonekit.js';
import { Audio } from './audio.js';
import { emit, FX, addEmitter } from './particles.js';
import { isFree } from './physics.js';

// Attractions: things in a zone that are there for fun. Rides put the player on a perch that the
// ride moves; pads and vents push the player; collectibles pay out and are remembered.

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
const play = () => G.state === 'play' && !G.paused;
const P0 = () => G.player;
const ui = () => G.ui;
const ach = (id) => G.game && G.game.achieve && G.game.achieve(id);
const bump = (k, n = 1) => G.game && G.game.prog && G.game.prog.bump(k, n);
const stat = (k, n = 1) => { const st = G.save.stats; st[k] = (st[k] || 0) + n; };

// ---------------------------------------------------------------- shared materials (never disposed)
const MC = new Map();
export function glow(hex, k = 1.4, rough = 0.4) {
  const key = 'g' + hex + k + rough;
  if (!MC.has(key)) MC.set(key, new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: k, roughness: rough }));
  return MC.get(key);
}
export function additive(hex, o = 0.6) {
  const key = 'a' + hex + o;
  if (!MC.has(key)) MC.set(key, new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  return MC.get(key);
}
const shared = (g) => { g.userData.shared = true; return g; };
const SG = {};
const sg = (k, f) => SG[k] || (SG[k] = shared(f()));

// a box from a to b (length along the segment), w wide, h thick
export function seg3(B, mat, ax, ay, az, bx, by, bz, w, h, opt) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz); if (L < 1e-3) return;
  _e.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0, 'YXZ'); _q.setFromEuler(_e);
  _v.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); _s.set(w, h, L);
  _m.compose(_v, _q, _s); B.addMatrix(GEO.box, mat, _m, opt);
}

// ---------------------------------------------------------------- rides (the player on a moving perch)
export function rideStart(p, o) {
  if (p.drive || p.seated || p.seq) return null;
  if (p.carry.n > 0) { ui().toast('با بار در دست نمی‌شود سوار شد. اول بار را تحویل بده یا سر جایش بگذار.', '', null, 3000); Audio.play('deny'); return null; }
  if (p.perch) p.unperch();
  p.cancelWork(); p.emote = null; p.action = null; p.vel.set(0, 0, 0);
  const P = { x: o.x, y: o.y, z: o.z, yaw: o.yaw || 0, oy: o.y, lock: o.lock !== false, stand: !!o.stand, emote: o.emote || null, hideDog: true, fun: true, exitLabel: o.exitLabel, exit: o.exit, onLeave: o.onLeave };
  p.perch = P; p.seatSit = 0;
  return P;
}
export function rideMove(P, x, y, z, yaw) { P.x = x; P.y = y; P.z = z; P.oy = y; if (yaw != null) P.yaw = yaw; }
export function rideEnd(p, P, out, vel) {
  if (p.perch !== P) return;
  P.onLeave = null; P.out = out || null; p.unperch();
  if (vel) { p.vel.set(vel[0], vel[1], vel[2]); p.grounded = false; if (vel[3]) p.boostT = vel[3]; }
}
const use = (K, u) => { K.uses.push(u); return u; };

// an elevator cage up a lattice tower: returns the platform top
export function liftTower(K, x, z, H, opt = {}) {
  const B = K.B, w = opt.w || 4, d = opt.d || 4, col = opt.color || 0xd8262a, frame = paint(col, 0.5, 0.5);
  for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pipe(B, frame, x + lx * w / 2, 0, z + lz * d / 2, x + lx * w / 2, H + 1.1, z + lz * d / 2, 0.11, 8);
  for (let y = 3; y < H; y += 3) for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) pipe(B, frame, x + a[0] * w / 2, y - 3, z + a[1] * d / 2, x + b[0] * w / 2, y, z + b[1] * d / 2, 0.04, 5);
  box(B, M.plate, w + 1.2, 0.2, d + 1.2, x, H - 0.2, z, 0, { col: true });
  railing(B, x - w / 2 - 0.6, z + d / 2 + 0.6, x + w / 2 + 0.6, z + d / 2 + 0.6, H); railing(B, x - w / 2 - 0.6, z - d / 2 - 0.6, x - w / 2 - 0.6, z + d / 2 + 0.6, H);
  railing(B, x + w / 2 + 0.6, z - d / 2 - 0.6, x + w / 2 + 0.6, z + d / 2 + 0.6, H);
  // the cage
  const cage = new THREE.Group(); cage.position.set(x, 0, z - d / 2 - 1.1); K.group.add(cage);
  const cm = paint(0xf2c200, 0.5, 0.4);
  for (const [lx, lz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) { const b = new THREE.Mesh(GEO.box, cm); b.scale.set(0.08, 2.3, 0.08); b.position.set(lx, 1.15, lz); cage.add(b); }
  for (const y of [0.05, 2.3]) { const f = new THREE.Mesh(GEO.box, M.plate); f.scale.set(1.4, 0.1, 1.4); f.position.y = y; f.castShadow = true; cage.add(f); }
  pipe(B, M.darkSteel, x - 0.75, 0, z - d / 2 - 1.1, x - 0.75, H + 1, z - d / 2 - 1.1, 0.06, 6); pipe(B, M.darkSteel, x + 0.75, 0, z - d / 2 - 1.1, x + 0.75, H + 1, z - d / 2 - 1.1, 0.06, 6);
  const top = { x, z: z - d / 2 - 1.1, y: H, cx: x, cz: z };
  const L = { y: 0, busy: false };
  const go = (p, up) => {
    const P = rideStart(p, { x: top.x, y: L.y + 0.1, z: top.z, yaw: PI, stand: true }); if (!P) return;
    L.busy = true; Audio.play('hydraulic');
    const y0 = L.y, y1 = up ? H : 0, dur = Math.abs(y1 - y0) / 4.5 + 0.4; let t = 0;
    const f = (dt) => {
      t += dt; const k = clamp(t / dur, 0, 1), e = k * k * (3 - 2 * k); L.y = y0 + (y1 - y0) * e; cage.position.y = L.y;
      rideMove(P, top.x, L.y + 0.1, top.z);
      if (k >= 1) { K.anim.splice(K.anim.indexOf(f), 1); L.busy = false; rideEnd(p, P, up ? { x: x, y: H, z: z - d / 2 + 0.4, yaw: 0 } : { x: top.x, y: 0, z: top.z - 1.4, yaw: PI }); Audio.play('ding'); }
    };
    K.anim.push(f);
  };
  use(K, { x: top.x, z: top.z - 1.2, y: 0, r: 1.7, label: () => (L.busy ? null : 'آسانسور بالا (' + faNum(Math.round(H)) + ' متر)'), go: (p) => go(p, true) });
  use(K, { x: x, z: z - d / 2 + 0.2, y: H, r: 1.6, label: () => (L.busy ? null : 'آسانسور پایین'), go: (p) => go(p, false) });
  (K.highSpots || (K.highSpots = [])).push([x + 1, H + 0.2, z + 0.8]);
  return top;
}

// ---------------------------------------------------------------- trampoline
export function trampoline(K, x, z, r = 2.2, power = 17.5, color = 0x2f7fd0) {
  const B = K.B, legs = paint(0x2a2d33, 0.5, 0.6);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; pipe(B, legs, x + Math.cos(a) * r, 0, z + Math.sin(a) * r, x + Math.cos(a) * r, 0.75, z + Math.sin(a) * r, 0.05, 6); }
  const ring = K.mesh(new THREE.TorusGeometry(r, 0.13, 8, 36), paint(color, 0.4, 0.2), x, 0.78, z, PI / 2, 0, 0);
  const mat = K.mesh(new THREE.CircleGeometry(r - 0.12, 32), flat(0x15171a, 0.6, 0), x, 0.74, z, -PI / 2, 0, 0, false);
  const c = colCyl(x, z, r, 0, 0.78); c.tramp = power;
  let sq = 0;
  K.anim.push((dt) => {
    const p = P0(); if (!p) return;
    if (p.groundC === c && !p.grounded) { sq = 1; Audio.play('boing'); stat('bounces'); bump('bounce'); }
    if (p.groundC === c && p.vel.y > 10) sq = Math.max(sq, 0.9);
    sq = Math.max(0, sq - dt * 3); mat.position.y = 0.74 - Math.sin(sq * PI) * 0.35; ring.scale.z = 1 + sq * 0.2;
  });
  (K.highSpots || (K.highSpots = [])).push([x, 0.78 + (power * power) / 48 - 1.6, z]);
}

// ---------------------------------------------------------------- speed pad (people and cars)
export function speedPad(K, x, z, yaw, power = 26) {
  const B = K.B, c = Math.cos(yaw), s = Math.sin(yaw);
  box(B, M.darkSteel, 3.2, 0.12, 4.4, x, 0, z, yaw, { cast: false });
  const chev = [];
  for (let i = 0; i < 3; i++) {
    const mat = ownMat(new THREE.MeshBasicMaterial({ color: 0x38e1ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    const g = new THREE.Group(); g.position.set(x + s * (i - 1) * 1.2, 0.14, z + c * (i - 1) * 1.2); g.rotation.y = yaw; K.group.add(g);
    for (const k of [-1, 1]) { const m = new THREE.Mesh(GEO.box, mat); m.scale.set(1.3, 0.02, 0.28); m.position.x = k * 0.5; m.rotation.y = k * 0.75; g.add(m); }
    chev.push(g);
  }
  let cd = 0;
  K.anim.push((dt, t) => {
    chev.forEach((g, i) => { const k = 0.35 + 0.65 * Math.max(0, Math.sin(t * 7 - i * 1.4)); g.children[0].material.opacity = 0.4 + 0.6 * k; });
    cd -= dt; const p = P0(); if (!p || !play() || cd > 0) return;
    const D = p.drive, q = D ? D.g.position : p.pos;
    const lx = (q.x - x) * c - (q.z - z) * s, lz = (q.x - x) * s + (q.z - z) * c;
    if (Math.abs(lx) > 1.7 || Math.abs(lz) > 2.3 || q.y > 1.2) return;
    cd = 1.2; Audio.play('whoosh');
    if (D && D.kind === 'car') { D.speed = Math.max(D.speed, 24); D.nitroT = Math.max(D.nitroT || 0, 1.6); }
    else if (!D && !p.perch) { p.vel.x = s * power; p.vel.z = c * power; p.vel.y = 5; p.grounded = false; p.boostT = 1.3; p.facing = yaw; stat('pads'); bump('pad'); }
    emit.sparks(x, 0.3, z, 10);
  });
}

// ---------------------------------------------------------------- human cannon
export function cannon(K, x, z, yaw, pitch = 0.75, power = 30) {
  const B = K.B, red = paint(0xb8231c, 0.35, 0.5), gold = paint(0xd9a441, 0.3, 0.8);
  box(B, M.wood, 3.4, 0.9, 4.2, x, 0, z, yaw, { col: true });
  for (const k of [-1, 1]) { const wx = x + Math.cos(yaw) * k * 1.9, wz = z - Math.sin(yaw) * k * 1.9; K.mesh(sg('wheel', () => new THREE.CylinderGeometry(1.1, 1.1, 0.25, 18)), M.wood, wx, 1.1, wz, 0, yaw, PI / 2); }
  const g = new THREE.Group(); g.position.set(x, 1.6, z); g.rotation.order = 'YXZ'; g.rotation.y = yaw; K.group.add(g);
  const barrel = new THREE.Mesh(sg('cbar', () => new THREE.CylinderGeometry(0.75, 0.95, 5, 20, 1, true)), ownMat(new THREE.MeshStandardMaterial({ color: 0xb8231c, roughness: 0.35, metalness: 0.5, side: THREE.DoubleSide }))); barrel.rotation.x = PI / 2; barrel.position.z = 1.2; barrel.castShadow = true; g.add(barrel);
  for (const zz of [-1.1, 1.2, 3.6]) { const b = new THREE.Mesh(sg('cband', () => new THREE.TorusGeometry(0.88, 0.1, 6, 20)), gold); b.position.z = zz; g.add(b); }
  g.rotation.x = -pitch;
  signBoard(K, ['توپ انسانی!', 'شلیک به آسمان'], x - Math.sin(yaw) * 3.4 + Math.cos(yaw) * 3, z - Math.cos(yaw) * 3.4 - Math.sin(yaw) * 3, yaw + PI, 2.8, 1.2, { bg: '#8a1a1a', y: 1.2 });
  let busy = false;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  use(K, {
    x: x - fx * 2.6, z: z - fz * 2.6, y: 0, r: 1.8, label: () => (busy ? null : 'ورود به توپ انسانی'), go: (p) => {
      const P = rideStart(p, { x: x - fx * 0.4, y: 1.0, z: z - fz * 0.4, yaw, stand: true }); if (!P) return;
      busy = true; p.root.visible = false; Audio.play('clank');
      let t = 0;
      ui().big('۳', 'آماده شلیک...', 900);
      const f = (dt) => {
        t += dt;
        if (t > 1 && t - dt <= 1) ui().big('۲', 'آماده شلیک...', 900);
        if (t > 2 && t - dt <= 2) ui().big('۱', 'محکم بنشین!', 900);
        if (t < 3) { g.rotation.x = -pitch + Math.sin(t * 30) * 0.01 * t; return; }
        K.anim.splice(K.anim.indexOf(f), 1); busy = false; p.root.visible = true;
        const mx = x + fx * Math.cos(pitch) * 4, my = 1.6 + Math.sin(pitch) * 4, mz = z + fz * Math.cos(pitch) * 4;
        const hv = Math.cos(pitch) * power, vy = Math.sin(pitch) * power;
        rideEnd(p, P, { x: mx, y: my, z: mz, yaw }, [fx * hv, vy, fz * hv, 4]);
        Audio.play('boom'); G.game && G.game.shake && G.game.shake(0.8);
        for (let i = 0; i < 14; i++) emit.smoke(mx, my, mz, 1.4); emit.sparks(mx, my, mz, 20); emit.confetti(mx, my, mz);
        ach('cannon'); stat('cannon'); bump('cannon');
      };
      K.anim.push(f);
    },
  });
}

// ---------------------------------------------------------------- zipline
export function zipline(K, ax, az, bx, bz, H = 16) {
  const B = K.B, top = liftTower(K, ax, az, H, { color: 0x2f7fd0 });
  const sy = H + 4.6, ey = 3.4, yaw = Math.atan2(bx - ax, bz - az);
  // anchor post at the far end
  pipe(B, M.darkSteel, bx, 0, bz, bx, ey + 0.8, bz, 0.16, 10); box(B, M.concreteDark, 1.2, 0.4, 1.2, bx, 0, bz, 0, { col: true });
  pipe(B, M.darkSteel, ax, H, az, ax, sy + 0.3, az, 0.12, 8);
  const sag = 1.6, pts = [];
  for (let i = 0; i <= 24; i++) { const k = i / 24; pts.push([ax + (bx - ax) * k, sy + (ey - sy) * k - Math.sin(k * PI) * sag, az + (bz - az) * k]); }
  for (let i = 0; i < 24; i++) pipe(B, M.black, ...pts[i], ...pts[i + 1], 0.03, 5, { cast: false });
  box(B, M.rubber, 3, 0.3, 3, bx - Math.sin(yaw) * 3, 0, bz - Math.cos(yaw) * 3, yaw, { cast: false });
  const trolley = new THREE.Group(); K.group.add(trolley);
  { const m = new THREE.Mesh(GEO.box, paint(0xf2c200, 0.4, 0.5)); m.scale.set(0.3, 0.25, 0.5); trolley.add(m); const h = new THREE.Mesh(GEO.box, M.darkSteel); h.scale.set(0.7, 0.05, 0.05); h.position.y = -1.0; trolley.add(h); const r = new THREE.Mesh(GEO.box, M.black); r.scale.set(0.02, 1.0, 0.02); r.position.y = -0.5; trolley.add(r); }
  const at = (k) => { const i = Math.min(23, Math.floor(k * 24)), f = k * 24 - i, a = pts[i], b = pts[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; };
  const park = () => { const [x, y, z] = at(0.01); trolley.position.set(x, y - 0.1, z); trolley.rotation.y = yaw; };
  park();
  let busy = false;
  const len = Math.hypot(bx - ax, bz - az, ey - sy);
  use(K, {
    x: ax + Math.sin(yaw) * 1.6, z: az + Math.cos(yaw) * 1.6, y: H, r: 2.2, label: () => (busy ? null : 'سُرخوردن با زیپ‌لاین'), go: (p) => {
      const [x0, y0, z0] = at(0.01);
      const P = rideStart(p, { x: x0, y: y0 - 2.15, z: z0, yaw, stand: true, emote: 'hang' }); if (!P) return;
      busy = true; Audio.play('whoosh');
      let k = 0.01, v = 2;
      const f = (dt) => {
        v = Math.min(17, v + dt * 9); k += (v * dt) / len;
        const [x, y, z] = at(Math.min(k, 1)); trolley.position.set(x, y - 0.1, z);
        rideMove(P, x, y - 2.15, z, yaw);
        if (Math.random() < 0.4) emit.sparks(x, y, z, 1);
        if (k >= 0.985) {
          K.anim.splice(K.anim.indexOf(f), 1); busy = false; park();
          rideEnd(p, P, { x, y: Math.max(0, y - 2.15), z, yaw }, [Math.sin(yaw) * 7, 2, Math.cos(yaw) * 7, 0]);
          ach('zip'); stat('zips'); bump('zip'); Audio.play('land');
        }
      };
      K.anim.push(f);
    },
  });
  return top;
}

// ---------------------------------------------------------------- geyser: erupts now and then; launches whoever stands on it
export function geyser(K, x, z, hot = false) {
  const B = K.B;
  for (let i = 0; i < 9; i++) { const a = (i / 9) * PI * 2; box(B, M.rock, 0.8, rand(0.3, 0.7), 0.7, x + Math.cos(a) * 1.6, 0, z + Math.sin(a) * 1.6, a); }
  K.mesh(sg('gpool', () => new THREE.CircleGeometry(1.25, 24)), hot ? glow(0xff6a20, 0.8) : M.water, x, 0.1, z, -PI / 2, 0, 0, false);
  let t = rand(0, 6), on = 0;
  K.anim.push((dt) => {
    t += dt; const cyc = t % 9; const want = cyc > 6.5 ? 1 : 0; on = damp(on, want, 6, dt);
    if (on > 0.05) {
      const q = G.quality === 'low' ? 0.5 : 1;
      for (let i = 0; i < 6 * on * q; i++) FX.smoke.spawn(x + rand(-0.4, 0.4), 0.3, z + rand(-0.4, 0.4), rand(-1, 1), rand(14, 22) * on, rand(-1, 1), rand(1, 1.6), 0.4, 2.4, hot ? 1 : 0.85, hot ? 0.75 : 0.95, hot ? 0.6 : 1, 0.7, 0.3, 9);
      if (Math.random() < 0.3) emit.steam(x, 2, z, 0.6);
    } else if (Math.random() < dt * 3) emit.steam(x, 0.3, z, 0.3);
    if (cyc > 6.5 && cyc - dt <= 6.5) Audio.near('hiss', x, z, 40);
    const p = P0(); if (!p || !play() || p.drive || p.perch || on < 0.5) return;
    if (Math.hypot(p.pos.x - x, p.pos.z - z) < 1.6 && p.pos.y < 3) { p.vel.y = Math.max(p.vel.y, 21); p.grounded = false; if (!p._gy || G.t - p._gy > 2) { p._gy = G.t; ach('geyser'); bump('geyser'); Audio.play('whoosh'); } }
  });
  (K.highSpots || (K.highSpots = [])).push([x, 7.5, z]);
}

// ---------------------------------------------------------------- updraft: a column of rising air over a fan
export function updraft(K, x, z, h = 48) {
  const B = K.B;
  cyl(B, M.darkSteel, 2.6, 0.6, x, 0, z, 24, { col: true });
  cyl(B, M.black, 2.3, 0.05, x, 0.6, z, 24);
  const fan = new THREE.Group(); fan.position.set(x, 0.66, z); K.group.add(fan);
  for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(GEO.box, M.steel); b.scale.set(0.5, 0.05, 2.1); b.position.z = 1.05; const piv = new THREE.Group(); piv.rotation.y = (i / 5) * PI * 2; b.rotation.z = 0.4; piv.add(b); fan.add(piv); }
  // ribbons of wind
  const rib = [];
  const mat = additive(0xbfe8ff, 0.22);
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(sg('rib', () => new THREE.PlaneGeometry(0.25, 6)), mat); m.position.set(x + rand(-1.8, 1.8), rand(2, h), z + rand(-1.8, 1.8)); m.rotation.y = rand(0, 6); K.group.add(m); rib.push(m); }
  K.anim.push((dt) => {
    fan.rotation.y += dt * 14;
    for (const m of rib) { m.position.y += dt * 14; if (m.position.y > h) m.position.y = 2; m.material.opacity = 0.22; }
    const p = P0(); if (!p || !play() || p.drive || p.perch) return;
    const d = Math.hypot(p.pos.x - x, p.pos.z - z);
    if (d < 3 && p.pos.y < h) {
      const k = 1 - d / 3, lift = p.glide ? 46 : 34;
      if (p.grounded && p.pos.y < 1) { p.vel.y = 6; p.grounded = false; }
      p.vel.y = Math.min(p.vel.y + lift * k * dt + 24 * dt, p.glide ? 9 : 13);
      if (!p._ud || G.t - p._ud > 3) { p._ud = G.t; Audio.play('whoosh', 0.5); bump('updraft'); }
    }
  });
  K.mapPaint.push({ t: 'poi', x, z, c: '#bfe8ff' });
  (K.highSpots || (K.highSpots = [])).push([x + 2.2, 24, z]);
}

// ---------------------------------------------------------------- teleport gates
export function teleports(K, a, b, color = 0xb388ff) {
  const gates = [a, b].map(([x, z, yaw = 0]) => {
    const B = K.B;
    box(B, M.darkSteel, 4.4, 0.25, 4.4, x, 0, z, yaw, { cast: false });
    const ring = K.mesh(sg('tring', () => new THREE.TorusGeometry(1.7, 0.18, 10, 40)), glow(color, 2), x, 2.0, z, 0, yaw, 0);
    const disc = K.mesh(sg('tdisc', () => new THREE.CircleGeometry(1.55, 32)), additive(color, 0.35), x, 2.0, z, 0, yaw, 0, false);
    for (const k of [-1, 1]) pipe(B, M.darkSteel, x + Math.cos(yaw) * k * 1.9, 0, z - Math.sin(yaw) * k * 1.9, x + Math.cos(yaw) * k * 1.9, 2.4, z - Math.sin(yaw) * k * 1.9, 0.12, 8);
    return { x, z, yaw, ring, disc };
  });
  let cd = 0;
  K.anim.push((dt, t) => {
    for (const g of gates) { g.disc.rotation.z = t; g.disc.material.opacity = 0.25 + 0.15 * Math.sin(t * 4); if (Math.random() < 0.15) emit.trail(g.x + rand(-1.4, 1.4), rand(0.5, 3.5), g.z, 0.7, 0.5, 1); }
    cd -= dt; const p = P0(); if (!p || !play() || p.drive || p.perch || cd > 0) return;
    for (let i = 0; i < 2; i++) {
      const g = gates[i], o = gates[1 - i];
      if (Math.hypot(p.pos.x - g.x, p.pos.z - g.z) < 1.3 && p.pos.y < 3) {
        cd = 2; Audio.play('tele'); emit.confetti(g.x, 1.5, g.z);
        const ox = Math.sin(o.yaw) * 2.6, oz = Math.cos(o.yaw) * 2.6;
        p.place(o.x + ox, 0, o.z + oz, o.yaw); if (G.game) G.game.cam.yaw = o.yaw + PI;
        emit.confetti(o.x, 1.5, o.z); ach('tele'); bump('tele');
        break;
      }
    }
  });
}

// ---------------------------------------------------------------- giant bouncy mushroom
export function mushroom(K, x, z, s = 1, color = 0xd8262a) {
  const B = K.B, h = 2.6 * s, r = 2.4 * s;
  cyl(B, flat(0xf2ead8, 0.8), 0.45 * s, h, x, 0, z, 12, { col: true });
  const capG = sg('mcap', () => new THREE.SphereGeometry(1, 20, 10, 0, PI * 2, 0, PI / 2));
  B.add(capG, paint(color, 0.45, 0), x, h - 0.2, z, 0, 0, 0, r, r * 0.55, r);
  for (let i = 0; i < 7; i++) { const a = rand(0, 6.28), d = rand(0.3, 0.8) * r; sphere(B, flat(0xffffff, 0.6), 0.28 * s, x + Math.cos(a) * d, h - 0.2 + Math.sqrt(Math.max(0, 1 - (d / r) ** 2)) * r * 0.55, z + Math.sin(a) * d); }
  const c = colCyl(x, z, r * 0.85, h - 0.6, h + r * 0.45); c.tramp = 15 + s * 3;
  K.anim.push(() => { const p = P0(); if (p && p.groundC === c && !p.grounded && p.vel.y > 8) { Audio.play('boing'); bump('bounce'); } });
  (K.highSpots || (K.highSpots = [])).push([x, h + r * 0.55 + 6, z]);
}

// ---------------------------------------------------------------- ice: slippery ground
export function icePatch(K, x0, z0, x1, z1) {
  const m = K.mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), ownMat(new THREE.MeshStandardMaterial({ color: 0xd7f2ff, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.85 })), (x0 + x1) / 2, 0.04, (z0 + z1) / 2, -PI / 2, 0, 0, false);
  m.receiveShadow = true;
  (K.ice || (K.ice = [])).push([x0, z0, x1, z1]);
  if (!K._iceTick) {
    K._iceTick = true;
    K.anim.push(() => {
      const p = P0(); if (!p) return;
      p.slip = !!(p.grounded && p.pos.y < 0.4 && !p.drive && K.ice.some((r) => p.pos.x > r[0] && p.pos.x < r[2] && p.pos.z > r[1] && p.pos.z < r[3]));
      if (p.slip && Math.hypot(p.vel.x, p.vel.z) > 5) bump('ice', 0.02);
    });
  }
}

// ---------------------------------------------------------------- lava: glowing, bubbling, throws you out
export function lavaPool(K, x, z, rx, rz) {
  const B = K.B;
  const mat = ownMat(new THREE.MeshStandardMaterial({ color: 0xff5a10, emissive: 0xff4a00, emissiveIntensity: 1.6, roughness: 0.6 }));
  const m = K.mesh(new THREE.CircleGeometry(1, 40), mat, x, 0.06, z, -PI / 2, 0, 0, false); m.scale.set(rx, rz, 1);
  for (let i = 0; i < 22; i++) { const a = (i / 22) * PI * 2; box(B, flat(0x2a2522, 0.95), rand(1.2, 2.2), rand(0.4, 1.1), rand(1, 1.8), x + Math.cos(a) * (rx + 0.6), 0, z + Math.sin(a) * (rz + 0.6), a); }
  addEmitter((ex, ey, ez) => { const a = rand(0, 6.28), d = Math.sqrt(Math.random()); emit.fire(ex + Math.cos(a) * rx * d * 0.9, 0.1, ez + Math.sin(a) * rz * d * 0.9, 0.7); }, 10, x, 0.1, z, { range: 120 });
  K.anim.push((dt, t) => {
    mat.emissiveIntensity = 1.4 + Math.sin(t * 2.3) * 0.3;
    const p = P0(); if (!p || !play() || p.drive || p.perch) return;
    const dx = (p.pos.x - x) / rx, dz = (p.pos.z - z) / rz;
    if (dx * dx + dz * dz < 1 && p.pos.y < 0.5) {
      const d = Math.hypot(p.pos.x - x, p.pos.z - z) || 1;
      p.vel.set(((p.pos.x - x) / d) * 9, 12, ((p.pos.z - z) / d) * 9); p.grounded = false; p.boostT = 1;
      Audio.play('hiss'); emit.fire(p.pos.x, 0.3, p.pos.z, 1.5); emit.smoke(p.pos.x, 1, p.pos.z, 1);
      ui().toast('آخ! داغه! از روی گدازه راه نرو.', 'warn', null, 1800); bump('lava');
    }
  });
  K.light.color.setHex(0xff6a20); K.light.intensity = 30; K.light.distance = 40; K.light.position.set(x, 3, z);
}

// ---------------------------------------------------------------- cable car: a gondola between a low station and a high one
export function cableCar(K, ax, az, bx, bz, hb = 26) {
  const B = K.B, yaw = Math.atan2(bx - ax, bz - az), fx = Math.sin(yaw), fz = Math.cos(yaw);
  const ha = 3.2;
  // stations: a deck at each end; the high one on a rock column
  const deck = (x, z, y) => {
    box(B, M.concreteDark, 7, 0.5, 7, x, y - 0.5, z, yaw, { col: true });
    if (y > 1) { cyl(B, K.rockMat || M.rock, 4.2, y - 0.5, x, 0, z, 9, { col: true }); }
    for (const k of [-1, 1]) pipe(B, paint(0xd8262a, 0.5, 0.4), x + Math.cos(yaw) * k * 3.2, y, z - Math.sin(yaw) * k * 3.2, x + Math.cos(yaw) * k * 3.2, y + 6.5, z - Math.sin(yaw) * k * 3.2, 0.18, 8);
    box(B, paint(0xd8262a, 0.5, 0.4), 7, 0.5, 1.2, x, y + 6.5, z, yaw);
  };
  deck(ax, az, ha); deck(bx, bz, hb);
  // stairs up to the low deck
  { const sx = ax - fx * 6.6, sz = az - fz * 6.6; for (let i = 0; i < 12; i++) { const f = i * 0.3; box(B, M.plate, 2, 0.08, 0.3, sx + fx * f, (i + 1) * (ha / 12) - 0.08, sz + fz * f, yaw); colBox(sx + fx * f, sz + fz * f, 1, 0.15, 0, (i + 1) * (ha / 12), yaw); } }
  const y0 = ha + 6.2, y1 = hb + 6.2, sag = 3;
  const pos = (k) => [ax + (bx - ax) * k, y0 + (y1 - y0) * k - Math.sin(k * PI) * sag, az + (bz - az) * k];
  for (const off of [-0.5, 0.5]) for (let i = 0; i < 20; i++) { const a = pos(i / 20), b = pos((i + 1) / 20); pipe(B, M.black, a[0] + Math.cos(yaw) * off, a[1], a[2] - Math.sin(yaw) * off, b[0] + Math.cos(yaw) * off, b[1], b[2] - Math.sin(yaw) * off, 0.035, 5, { cast: false }); }
  // the gondola
  const gd = new THREE.Group(); K.group.add(gd);
  const red = paint(0xd8262a, 0.35, 0.3);
  const part = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(GEO.box, m); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = true; gd.add(o); return o; };
  part(2.2, 0.12, 2.6, 0, -4.2, 0, M.plate); part(2.2, 0.12, 2.6, 0, -1.9, 0, red); part(2.2, 0.9, 0.08, 0, -3.75, 1.3, red); part(2.2, 0.9, 0.08, 0, -3.75, -1.3, red);
  part(0.08, 0.9, 2.6, 1.1, -3.75, 0, red); part(2.24, 1.3, 2.64, 0, -2.6, 0, M.carGlass); part(0.1, 1.8, 0.1, 0, -0.9, 0, M.darkSteel); part(0.5, 0.3, 1.2, 0, 0, 0, M.darkSteel);
  const st = { k: 0, dir: 0, wait: 0, rider: null };
  const place = () => { const [x, y, z] = pos(st.k); gd.position.set(x, y, z); gd.rotation.y = yaw; };
  place();
  const board = (p) => {
    const at = st.k < 0.5 ? 0 : 1;
    const [x, y, z] = pos(st.k);
    const P = rideStart(p, { x, y: y - 4.1, z, yaw, stand: true }); if (!P) return;
    st.rider = { p, P }; st.dir = at === 0 ? 1 : -1; Audio.play('door'); bump('cable');
  };
  const call = (to) => { st.dir = to === 0 ? -1 : 1; Audio.play('beep'); ui().toast('تله‌کابین در راه است...', '', null, 2200); };
  for (const [i, x, z, y] of [[0, ax, az, ha], [1, bx, bz, hb]]) {
    use(K, {
      x: x - (i ? -1 : 1) * fx * 0.5, z: z - (i ? -1 : 1) * fz * 0.5, y, r: 3, label: () => {
        if (st.rider || st.dir) return null;
        const here = (st.k < 0.01 && i === 0) || (st.k > 0.99 && i === 1);
        return here ? 'سوار تله‌کابین شو' : 'احضار تله‌کابین';
      }, go: (p) => { const here = (st.k < 0.01 && i === 0) || (st.k > 0.99 && i === 1); if (here) board(p); else call(i); },
    });
  }
  K.anim.push((dt) => {
    if (st.dir) {
      st.k = clamp(st.k + st.dir * dt / 22, 0, 1); place();
      gd.rotation.z = Math.sin(G.t * 1.3) * 0.02;
      if (st.rider) { const [x, y, z] = pos(st.k); rideMove(st.rider.P, x, y - 4.1, z); }
      if (st.k <= 0 || st.k >= 1) {
        const end = st.k >= 1 ? 1 : 0; st.dir = 0; Audio.play('ding');
        if (st.rider) {
          const { p, P } = st.rider; st.rider = null;
          const [ex, ez, ey] = end ? [bx, bz, hb] : [ax, az, ha];
          rideEnd(p, P, { x: ex - (end ? -1 : 1) * fx * 1.8, y: ey, z: ez - (end ? -1 : 1) * fz * 1.8, yaw: end ? yaw : yaw + PI });
          if (end) ach('cable');
        }
      }
    }
  });
  (K.highSpots || (K.highSpots = [])).push([bx + Math.cos(yaw) * 2.2, hb + 0.2, bz - Math.sin(yaw) * 2.2]);
  K.navBlocks = (K.navBlocks || []).concat([[ax - 4, az - 4, ax + 4, az + 4], [bx - 4.5, bz - 4.5, bx + 4.5, bz + 4.5]]);
}

// ---------------------------------------------------------------- ferris wheel
export function ferris(K, x, z, yaw = 0, R = 13) {
  const B = K.B, hub = R + 3.0, c = Math.cos(yaw), s = Math.sin(yaw);
  const white = paint(0xf2f2ee, 0.4, 0.5);
  for (const k of [-1, 1]) for (const l of [-1, 1]) pipe(B, white, x + c * k * 1.6 + s * l * 5, 0, z - s * k * 1.6 + c * l * 5, x + c * k * 1.6, hub, z - s * k * 1.6, 0.22, 8);
  box(B, M.concreteDark, 8, 0.4, 12, x, 0, z, yaw, { col: true });
  const wheel = new THREE.Group(); wheel.position.set(x, hub, z); wheel.rotation.order = 'YXZ'; wheel.rotation.y = yaw; K.group.add(wheel);
  const rim = sg('frim', () => new THREE.TorusGeometry(1, 0.012, 6, 64));
  const neon = glow(0xff5fa2, 1.6);
  for (const k of [-1.3, 1.3]) { const m = new THREE.Mesh(rim, neon); m.scale.setScalar(R); m.position.x = k; m.rotation.y = PI / 2; wheel.add(m); const m2 = new THREE.Mesh(rim, white); m2.scale.setScalar(R * 0.6); m2.position.x = k; m2.rotation.y = PI / 2; wheel.add(m2); }
  const N = 10, cabs = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * PI * 2;
    for (const k of [-1.3, 1.3]) { const sp = new THREE.Mesh(GEO.box, white); sp.scale.set(0.12, R, 0.12); sp.position.set(k, Math.sin(a) * R / 2, Math.cos(a) * R / 2); sp.rotation.x = PI / 2 - a; wheel.add(sp); }
    const cab = new THREE.Group(); K.group.add(cab);
    const col = [0xd8262a, 0x2f7fd0, 0xf2c200, 0x3aa655, 0x9b5cff][i % 5];
    const body = new THREE.Mesh(sg('fcab', () => new THREE.CylinderGeometry(1.15, 1.0, 1.4, 12)), paint(col, 0.4, 0.3)); body.position.y = -1.9; body.castShadow = true; cab.add(body);
    const roof = new THREE.Mesh(sg('froof', () => new THREE.ConeGeometry(1.3, 0.6, 12)), paint(col, 0.4, 0.3)); roof.position.y = -0.5; cab.add(roof);
    const rod = new THREE.Mesh(GEO.box, M.darkSteel); rod.scale.set(0.08, 1.0, 0.08); rod.position.y = -0.7; cab.add(rod);
    cabs.push({ a, g: cab });
  }
  const hubM = new THREE.Mesh(sg('fhub', () => new THREE.CylinderGeometry(1, 1, 3.2, 16)), M.darkSteel); hubM.rotation.z = PI / 2; hubM.scale.set(1.1, 1, 1.1); wheel.add(hubM);
  const W = (2 * PI) / 50;
  let ang = 0;
  const cabPos = (cb, out) => { const a = cb.a + ang; out.set(x + c * 0, hub + Math.sin(a) * R, z); const dz = Math.cos(a) * R; out.x += s * dz; out.z += c * dz; return out; };
  // boarding deck at the bottom
  const bx = x + s * 0, bz = z;
  box(B, M.plate, 3.4, 0.6, 3, bx - c * 3.2, 0, bz + s * 3.2, yaw, { col: true });
  const rides = [];
  use(K, {
    x: bx - c * 3.2, z: bz + s * 3.2, y: 0.6, r: 2.4, label: () => (rides.length ? null : 'سوار چرخ و فلک شو'), go: (p) => {
      // the cabin nearest the bottom
      let best = cabs[0], bd = 1e9;
      for (const cb of cabs) { cabPos(cb, _v); if (_v.y < bd) { bd = _v.y; best = cb; } }
      cabPos(best, _v);
      const out = { x: bx - c * 3.2, y: 0.6, z: bz + s * 3.2, yaw };
      const P = rideStart(p, { x: _v.x, y: _v.y - 2.55, z: _v.z, yaw: yaw + PI / 2, stand: false, exitLabel: 'پیاده شدن از چرخ و فلک', exit: (pp) => {
        if (P.y > 3.2) { ui().toast('صبر کن تا کابینت پایین بیاید، بعد پیاده شو.', '', null, 2200); Audio.play('deny'); return; }
        const i = rides.findIndex((r) => r.P === P); if (i >= 0) rides.splice(i, 1);
        rideEnd(pp, P, out);
      } }); if (!P) return;
      rides.push({ p, P, cb: best, t: 0 }); Audio.play('ding'); bump('ferris');
    },
  });
  K.anim.push((dt) => {
    ang += W * dt; wheel.rotation.x = -ang;
    for (const cb of cabs) { cabPos(cb, _v); cb.g.position.copy(_v); cb.g.rotation.z = Math.sin(G.t * 0.7 + cb.a) * 0.04; }
    for (let i = rides.length - 1; i >= 0; i--) {
      const r = rides[i]; r.t += dt; cabPos(r.cb, _v);
      rideMove(r.P, _v.x, _v.y - 2.55, _v.z);
      if (r.t > 50) { rides.splice(i, 1); rideEnd(r.p, r.P, { x: bx - c * 3.2, y: 0.6, z: bz + s * 3.2, yaw }); ach('ferris'); }
      else if (r.p.perch !== r.P) rides.splice(i, 1);
    }
  });
  K.navBlocks = (K.navBlocks || []).concat([[x - 6, z - 7, x + 6, z + 7]]);
}

// ---------------------------------------------------------------- giant slide
export function slide(K, x, z, yaw = 0, H = 13) {
  const B = K.B, top = liftTower(K, x, z, H, { color: 0x3aa655 });
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  // a winding chute: from the deck down to a sand pit
  const path = [];
  for (let i = 0; i <= 40; i++) { const k = i / 40; const w = Math.sin(k * PI * 3) * 4; path.push([x + fx * (3 + k * 34) + rx * w, H - 0.2 - (H - 0.6) * Math.pow(k, 0.9), z + fz * (3 + k * 34) + rz * w]); }
  const chute = paint(0xffc21a, 0.25, 0.1), side = paint(0xff7a00, 0.3, 0.1);
  for (let i = 0; i < 40; i++) {
    const a = path[i], b = path[i + 1];
    seg3(B, chute, a[0], a[1], a[2], b[0], b[1], b[2], 1.6, 0.12);
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l;
    for (const k of [-1, 1]) seg3(B, side, a[0] + nx * k * 0.85, a[1] + 0.35, a[2] + nz * k * 0.85, b[0] + nx * k * 0.85, b[1] + 0.35, b[2] + nz * k * 0.85, 0.1, 0.7);
    if (i % 6 === 3) pipe(B, M.darkSteel, a[0], 0, a[2], a[0], a[1] - 0.06, a[2], 0.09, 6);
  }
  const end = path[40];
  K.mesh(new THREE.CircleGeometry(3.2, 24), flat(0xe6cf9a, 1), end[0] + fx * 2.2, 0.03, end[2] + fz * 2.2, -PI / 2, 0, 0, false);
  let busy = false;
  use(K, {
    x: x + fx * 1.8, z: z + fz * 1.8, y: H, r: 2, label: () => (busy ? null : 'سُر بخور! (سرسره غول‌پیکر)'), go: (p) => {
      const P = rideStart(p, { x: path[0][0], y: path[0][1] + 0.1, z: path[0][2], yaw, stand: false }); if (!P) return;
      busy = true; Audio.play('whoosh');
      let k = 0, v = 3;
      const f = (dt) => {
        v = Math.min(16, v + dt * 8); k += v * dt / 36;
        const i = Math.min(39, Math.floor(k * 40)), fr = k * 40 - i, a = path[i], b = path[i + 1];
        const px = a[0] + (b[0] - a[0]) * fr, py = a[1] + (b[1] - a[1]) * fr, pz = a[2] + (b[2] - a[2]) * fr;
        rideMove(P, px, py + 0.1, pz, Math.atan2(b[0] - a[0], b[2] - a[2]));
        if (k >= 1) { K.anim.splice(K.anim.indexOf(f), 1); busy = false; rideEnd(p, P, { x: px, y: 0.4, z: pz, yaw }, [fx * 9, 3, fz * 9, 0.6]); emit.dust(px + fx * 2, 0, pz + fz * 2, 14, 1.5); ach('slide'); bump('slide'); }
      };
      K.anim.push(f);
    },
  });
}

// ---------------------------------------------------------------- hot air balloon
export function balloon(K, x, z, color = 0xd8262a) {
  const g = new THREE.Group(); g.position.set(x, 0, z); K.group.add(g);
  const env = new THREE.Mesh(sg('benv', () => { const pts = []; for (let i = 0; i <= 16; i++) { const t = i / 16, a = t * PI; pts.push(new THREE.Vector2(Math.sin(0.25 + t * (PI - 0.25)) * 5.6 * (0.75 + 0.25 * t), -Math.cos(0.25 + t * (PI - 0.25)) * 6.2)); } return new THREE.LatheGeometry(pts, 24); }), ownMat(new THREE.MeshStandardMaterial({ map: stripeTex(color), roughness: 0.75 })));
  env.position.y = 12.5; env.castShadow = true; g.add(env);
  const basket = new THREE.Mesh(GEO.box, M.wood); basket.scale.set(1.8, 1.1, 1.8); basket.position.y = 0.55; basket.castShadow = true; g.add(basket);
  for (const [lx, lz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) { const r = new THREE.Mesh(GEO.box, M.black); r.scale.set(0.03, 5.6, 0.03); r.position.set(lx * 1.1, 3.9, lz * 1.1); r.rotation.set(lz * 0.12, 0, -lx * 0.12); g.add(r); }
  const burner = new THREE.Mesh(sg('bflame', () => new THREE.ConeGeometry(0.25, 1.1, 10)), additive(0xffa040, 0.85)); burner.position.y = 3.4; burner.scale.set(1.3, 1.8, 1.3); g.add(burner);
  const deckM = K.mesh(new THREE.CylinderGeometry(3, 3, 0.25, 24), M.concreteDark, x, 0.12, z, 0, 0, 0, false);
  const st = { t: -1, rider: null };
  const col = colBox(x, z, 0.95, 0.95, 0, 1.15); col.dyn = true;
  use(K, {
    x: x + 1.6, z, y: 0, r: 2.2, label: () => (st.t >= 0 ? null : 'سوار بالن شو'), go: (p) => {
      const P = rideStart(p, { x, y: 0.25, z, yaw: 0, stand: true, exitLabel: 'پریدن از بالن', exit: (pp) => { st.rider = null; rideEnd(pp, P, { x: P.x + 1.2, y: P.y, z: P.z }, [2, 3, 0, 0]); } }); if (!P) return;
      st.t = 0; st.rider = { p, P }; Audio.play('whoosh'); bump('balloon');
    },
  });
  const C = 60;
  K.anim.push((dt, t) => {
    env.rotation.y = t * 0.05;
    const on = st.t >= 0;
    burner.visible = on && (Math.sin(t * 3) > -0.2);
    if (!on) { g.position.set(x, 0, z); col.x = x; col.z = z; col.y0 = 0; col.y1 = 1.15; return; }
    st.t += dt;
    const k = st.t / C, h = k < 0.25 ? 70 * smoothK(k / 0.25) : k > 0.75 ? 70 * smoothK((1 - k) / 0.25) : 70;
    const a = clamp((k - 0.15) / 0.7, 0, 1) * PI * 2, r = Math.sin(a / 2) * 40;
    const gx = x + Math.sin(a) * r * 0.6, gz = z + (1 - Math.cos(a)) * r * 0.5;
    g.position.set(gx, h, gz); col.x = gx; col.z = gz; col.y0 = h; col.y1 = h + 1.15;
    if (burner.visible && Math.random() < 0.5) Audio.near('hiss', gx, gz, 30);
    if (st.rider) { rideMove(st.rider.P, gx, h + 0.25, gz); if (h > 60) ach('balloon'); }
    if (st.t >= C) { st.t = -1; if (st.rider) { const { p, P } = st.rider; st.rider = null; rideEnd(p, P, { x: x + 2.2, y: 0, z }); } }
  });
}
const smoothK = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
function stripeTex(color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  const cols = ['#' + new THREE.Color(color).getHexString(), '#ffc21a', '#f4f4ef', '#2f7fd0'];
  for (let i = 0; i < 16; i++) { x.fillStyle = cols[i % cols.length]; x.fillRect(i * 16, 0, 16, 64); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}

// ---------------------------------------------------------------- rocket launch show
export function rocketPad(K, x, z, cx, cz) {
  const B = K.B;
  box(B, M.concreteDark, 14, 0.8, 14, x, 0, z, 0, { col: true });
  box(B, M.black, 5, 0.85, 5, x, 0, z, 0);
  // service tower
  for (const [lx, lz] of [[5, -1.5], [5, 1.5], [8, -1.5], [8, 1.5]]) pipe(B, paint(0xd8262a, 0.5, 0.5), x + lx, 0.8, z + lz, x + lx, 34, z + lz, 0.2, 8);
  for (let y = 4; y < 34; y += 4) box(B, paint(0xd8262a, 0.5, 0.5), 3.4, 0.3, 3.4, x + 6.5, y, z);
  const rk = new THREE.Group(); K.group.add(rk);
  const white = paint(0xf4f4ef, 0.35, 0.3), black = M.black;
  const p = (geo, mat, y, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.scale.set(sx, sy, sz); m.castShadow = true; rk.add(m); return m; };
  p(sg('rbody', () => new THREE.CylinderGeometry(1.5, 1.5, 22, 20)), white, 12.8);
  p(sg('rnose', () => new THREE.ConeGeometry(1.5, 5, 20)), white, 26.3);
  p(sg('rband', () => new THREE.CylinderGeometry(1.52, 1.52, 1.2, 20)), black, 20);
  p(sg('rband', () => new THREE.CylinderGeometry(1.52, 1.52, 1.2, 20)), paint(0x2f7fd0, 0.4, 0.3), 6);
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(GEO.box, paint(0xd8262a, 0.4, 0.3)); f.scale.set(0.2, 4, 2.4); const a = (i / 4) * PI * 2; f.position.set(Math.cos(a) * 1.9, 3.6, Math.sin(a) * 1.9); f.rotation.y = -a; rk.add(f); }
  p(sg('rnoz', () => new THREE.CylinderGeometry(0.9, 1.3, 1.4, 16)), M.darkSteel, 1.5);
  const flame = p(sg('rflame', () => { const g = new THREE.ConeGeometry(1.4, 9, 14, 1, true); g.rotateX(PI); g.translate(0, -4.5, 0); return g; }), additive(0xffa040, 0.85), 0.9); flame.visible = false;
  rk.position.set(x, 0.8, z);
  const col = colCyl(x, z, 1.55, 0.8, 30); col.dyn = true;
  // control console
  const B2 = K.B; box(B2, M.sheetGrey, 2.4, 1.1, 1, cx, 0, cz, 0, { col: true }); box(B2, M.screen, 2, 0.6, 0.06, cx, 1.15, cz - 0.3);
  box(B2, M.redLight, 0.4, 0.15, 0.4, cx, 1.1, cz - 0.2);
  const S = { t: -1, y: 0 };
  use(K, {
    x: cx, z: cz - 1.3, y: 0, r: 1.6, label: () => (S.t >= 0 ? null : 'شمارش معکوس پرتاب موشک!'), go: () => {
      S.t = 0; Audio.play('alarm'); ui().toast('ده ثانیه تا پرتاب! از سکو فاصله بگیر و بالا را نگاه کن.', 'radio', 'برج کنترل', 4000); bump('rocket');
    },
  });
  K.anim.push((dt) => {
    if (S.t < 0) return;
    const t0 = S.t; S.t += dt; const t = S.t;
    const cnt = 10 - Math.floor(t);
    if (t < 10 && Math.floor(t0) !== Math.floor(t)) { ui().big(faNum(cnt), 'شمارش معکوس', 900); Audio.play('beep'); }
    if (t > 8 && t < 10) for (let i = 0; i < 4; i++) emit.steam(x + rand(-4, 4), 1, z + rand(-4, 4), 1.2);
    if (t >= 10) {
      if (t0 < 10) { Audio.play('boom'); Audio.play('thunder'); ui().big('پرتاب!', 'موشک به سوی فضا رفت 🚀', 2500); G.game && G.game.shake && G.game.shake(1); ach('rocket'); }
      const k = t - 10; S.y = 0.8 + 0.9 * k * k + k * 2;
      rk.position.y = S.y; flame.visible = true; flame.scale.set(1 + Math.random() * 0.2, 1 + Math.random() * 0.4 + Math.min(1, k * 0.3), 1 + Math.random() * 0.2);
      col.y0 = S.y; col.y1 = S.y + 30;
      const q = G.quality === 'low' ? 0.5 : 1;
      for (let i = 0; i < 5 * q; i++) FX.smoke.spawn(x + rand(-1, 1), S.y - 1, z + rand(-1, 1), rand(-3, 3), -rand(4, 10), rand(-3, 3), rand(4, 7), 2.5, 12, 0.9, 0.88, 0.85, 0.6, 0.6, -0.3);
      for (let i = 0; i < 4 * q; i++) emit.fire(x + rand(-0.8, 0.8), S.y - 0.5, z + rand(-0.8, 0.8), 2.2);
      if (k < 4 && G.game && G.game.shake) G.game.shake(0.25);
      if (Math.random() < dt * 4) Audio.near('boom', x, z, 400);
      if (S.y > 900) { S.t = -1; rk.position.y = 0.8; flame.visible = false; col.y0 = 0.8; col.y1 = 30; }
    }
  });
}

// ---------------------------------------------------------------- fireworks: launchers fire at night, or on demand
export function fireworks(K, pts, auto = true, panel) {
  const B = K.B;
  for (const [x, z] of pts) { box(B, M.darkSteel, 1.2, 0.6, 1.2, x, 0, z); cyl(B, M.black, 0.2, 0.6, x, 0.6, z, 8); }
  const shells = [];
  let next = rand(4, 9), show = 0;
  const launch = () => { const [x, z] = pts[Math.floor(Math.random() * pts.length)]; shells.push({ x, y: 1.2, z, vy: rand(26, 34), vx: rand(-2, 2), vz: rand(-2, 2), col: [[1, 0.3, 0.3], [0.3, 1, 0.5], [0.4, 0.6, 1], [1, 0.9, 0.3], [1, 0.4, 1], [0.3, 1, 1]][Math.floor(Math.random() * 6)] }); Audio.near('whoosh', x, z, 90); };
  if (panel) use(K, { x: panel[0], z: panel[1], y: 0, r: 1.6, label: () => (show > 0 ? null : 'شروع آتش‌بازی!'), go: () => { show = 18; ui().toast('آتش‌بازی شروع شد! بالا را نگاه کن.', 'good', null, 3000); bump('fireworks'); ach('fireworks'); } });
  if (panel) { box(B, paint(0x9b5cff, 0.4, 0.3), 1.4, 1.1, 0.8, panel[0], 0, panel[1] + 0.9, 0, { col: true }); box(B, M.amberLight, 0.4, 0.12, 0.4, panel[0], 1.1, panel[1] + 0.8); }
  K.anim.push((dt) => {
    const night = (G.night || 0) > 0.6;
    if (show > 0) show -= dt;
    next -= dt;
    if (next <= 0) { next = show > 0 ? rand(0.25, 0.6) : rand(2.5, 6); if ((auto && night) || show > 0) launch(); }
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i]; s.vy -= 18 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      FX.add.spawn(s.x, s.y, s.z, 0, -1, 0, 0.5, 0.3, 0.05, 1, 0.8, 0.5, 0.9, 1, 0);
      if (s.vy < 2) {
        shells.splice(i, 1);
        const n = G.quality === 'low' ? 40 : 80, [r, g, b] = s.col;
        for (let k = 0; k < n; k++) { const u = rand(-1, 1), a = rand(0, 6.28), w = Math.sqrt(1 - u * u), sp = rand(9, 13); FX.add.spawn(s.x, s.y, s.z, Math.cos(a) * w * sp, u * sp, Math.sin(a) * w * sp, rand(1.2, 1.8), 0.55, 0.1, r, g, b, 1, 1.6, 4); }
        Audio.near('boom', s.x, s.z, 160); if (Math.random() < 0.5) Audio.near('ratchet', s.x, s.z, 120);
      }
    }
  });
}

// ---------------------------------------------------------------- vending machine: energy drink
export function vending(K, x, z, yaw = 0) {
  const B = K.B, c = Math.cos(yaw), s = Math.sin(yaw);
  box(B, paint(0xd8262a, 0.35, 0.3), 1.3, 2.1, 0.9, x, 0, z, yaw, { col: true });
  box(B, M.screen, 0.9, 1.2, 0.04, x + s * 0.46, 0.7, z + c * 0.46, yaw);
  box(B, glow(0x38e1ff, 1.2), 1.32, 0.2, 0.92, x, 1.9, z, yaw);
  use(K, {
    x: x + s * 1.1, z: z + c * 1.1, y: 0, r: 1.3, label: () => 'نوشیدنی انرژی‌زا (۳۰ سکه)', go: (p) => {
      if (G.save.money < 30) { Audio.play('deny'); ui().toast('پول کافی نداری.', '', null, 2000); return; }
      ui().addMoney(-30); Audio.play('buy');
      G.save.energy = Math.min(100, (G.save.energy ?? 100) + 45); ui().energy(G.save.energy, true);
      p.buffT = 30; emit.sparks(p.pos.x, p.pos.y + 1.5, p.pos.z, 12);
      ui().toast('انرژی +۴۵ و ۳۰ ثانیه سرعت و پرش بیشتر!', 'good', 'نوشیدنی', 3200); bump('drink'); ach('drink');
    },
  });
}

// ---------------------------------------------------------------- moving platforms + parkour course with a timer
export function parkour(K, x, z, yaw = 0, n = 8, color = 0x9b5cff) {
  const B = K.B, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const mat = paint(color, 0.4, 0.3), edge = glow(color, 1.2);
  const steps = [];
  let h = 1.2;
  for (let i = 0; i < n; i++) {
    const d = 4 + i * 4.6, side = (i % 2 ? 1 : -1) * (i % 3) * 1.6;
    const px = x + fx * d + rx * side, pz = z + fz * d + rz * side;
    const moving = i % 3 === 2;
    const g = new THREE.Group(); g.position.set(px, h, pz); K.group.add(g);
    const m = new THREE.Mesh(GEO.box, mat); m.scale.set(2.4, 0.4, 2.4); m.position.y = -0.2; m.castShadow = true; m.receiveShadow = true; g.add(m);
    const e = new THREE.Mesh(GEO.box, edge); e.scale.set(2.46, 0.08, 2.46); e.position.y = -0.03; g.add(e);
    if (!moving) pipe(B, M.darkSteel, px, 0, pz, px, h - 0.4, pz, 0.12, 6);
    const c = colBox(px, pz, 1.2, 1.2, h - 0.4, h, 0); if (moving) { c.dyn = true; c.vx = 0; c.vz = 0; }
    steps.push({ g, c, x: px, z: pz, h, moving, ph: i });
    h += i % 2 ? 1.1 : 0.7;
  }
  const last = steps[steps.length - 1];
  // finish flag on the last step
  const fl = new THREE.Mesh(GEO.box, glow(0x3ddc84, 1.6)); fl.scale.set(0.8, 0.5, 0.05); fl.position.set(0.5, 2.4, 0); last.g.add(fl);
  const pole = new THREE.Mesh(GEO.box, M.steel); pole.scale.set(0.06, 2.6, 0.06); pole.position.set(0, 1.3, 0); last.g.add(pole);
  // start pad
  const sx = x - fx * 1, sz = z - fz * 1;
  box(B, glow(0x3ddc84, 0.6), 2.4, 0.08, 2.4, sx, 0, sz, yaw, { cast: false });
  const st = { run: null, best: (G.save.best || {})['pk' + G.zoneIndex + '_' + Math.round(x)] };
  const key = 'pk' + G.zoneIndex + '_' + Math.round(x);
  use(K, { x: sx, z: sz, y: 0, r: 1.6, label: () => (st.run ? null : 'شروع پارکور زمان‌دار' + (st.best ? ' (رکورد ' + st.best.toFixed(1) + ')' : '')), go: () => { st.run = { t: 0, i: 0 }; Audio.play('beep'); ui().toast('برو! از سکوها بالا برو تا پرچم سبز.', 'good', 'پارکور', 2500); bump('parkourStart'); } });
  K.anim.push((dt, t) => {
    for (const S of steps) if (S.moving) {
      const ox = Math.sin(t * 0.9 + S.ph) * 3.2, px = S.x + rx * ox, pz = S.z + rz * ox;
      const vx = (px - S.g.position.x) / Math.max(dt, 1e-3), vz = (pz - S.g.position.z) / Math.max(dt, 1e-3);
      S.g.position.x = px; S.g.position.z = pz; S.c.x = px; S.c.z = pz; S.c.vx = vx; S.c.vz = vz;
    }
    const p = P0(); if (!st.run || !p) return;
    st.run.t += dt;
    let i = 0; while (i < steps.length && !(p.groundC === steps[i].c && p.grounded)) i++;
    if (i < steps.length && i + 1 > st.run.i) st.run.i = i + 1;
    ui().race({ t: st.run.t, i: st.run.i, n: steps.length, best: st.best });
    if (st.run.i >= steps.length) {
      const tt = st.run.t; st.run = null; ui().race(null);
      const best = !st.best || tt < st.best; if (best) { st.best = tt; (G.save.best || (G.save.best = {}))[key] = tt; }
      const pay = Math.round(120 + Math.max(0, 60 - tt) * 4);
      ui().addMoney(pay, p.pos); Audio.play('complete'); emit.confetti(p.pos.x, p.pos.y + 2, p.pos.z);
      ui().big('پارکور تمام شد!', 'زمان ' + tt.toFixed(1) + ' ثانیه' + (best ? ' · رکورد جدید!' : '') + ' · +' + faNum(pay) + ' سکه', 3600);
      ach('parkour'); bump('parkour');
    } else if (st.run.t > 120 || (p.grounded && p.pos.y < 0.3 && st.run.i > 0 && st.run.t > 2)) { st.run = null; ui().race(null); ui().toast('افتادی! دوباره از سکوی سبز شروع کن.', '', null, 2400); }
  });
  (K.highSpots || (K.highSpots = [])).push([last.x, last.h + 0.3, last.z]);
}

// ---------------------------------------------------------------- air rings course (fly through them: jetpack, glider, helicopter)
export function ringCourse(K, x, z, n = 10, high = 18) {
  const rings = [];
  const mat = glow(0xffc21a, 1.8), done = glow(0x3ddc84, 1.6);
  const geo = sg('aring', () => new THREE.TorusGeometry(3.2, 0.28, 8, 36));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 1.8, r = 26 + Math.sin(i * 1.7) * 8;
    const rx = x + Math.cos(a) * r, rz = z + Math.sin(a) * r, ry = high + Math.sin(i * 0.9) * 6 + i * 0.8;
    const m = K.mesh(geo, mat, rx, ry, rz, 0, -a, 0, false); rings.push({ m, x: rx, y: ry, z: rz, a });
  }
  const B = K.B;
  box(B, glow(0xffc21a, 0.6), 3, 0.1, 3, x, 0, z, 0, { cast: false });
  signBoard(K, ['مسابقه حلقه‌های هوایی', 'با جت‌پک، بال یا هلیکوپتر'], x + 3.5, z, -PI / 2, 3.6, 1.4, { bg: '#7a5a00', y: 1.2 });
  const key = 'rg' + G.zoneIndex;
  const st = { run: null, best: (G.save.best || {})[key] };
  use(K, { x, z, y: 0, r: 1.8, label: () => (st.run ? null : 'شروع مسابقه حلقه‌ها' + (st.best ? ' (رکورد ' + st.best.toFixed(1) + ')' : '')), go: () => { st.run = { t: 0, i: 0 }; rings.forEach((r) => (r.m.material = mat)); Audio.play('beep'); ui().toast('از وسط حلقه‌های طلایی به ترتیب رد شو! جت‌پک، بال‌پرواز یا هلیکوپتر لازم است.', 'good', 'حلقه‌ها', 4000); } });
  K.anim.push((dt, t) => {
    for (const r of rings) r.m.rotation.z = t * 0.5;
    const p = P0(); if (!st.run || !p) return;
    st.run.t += dt;
    const q = p.drive ? p.drive.g.position : p.pos, R = rings[st.run.i];
    if (R && Math.hypot(q.x - R.x, q.y + 1 - R.y, q.z - R.z) < 3.6) { R.m.material = done; st.run.i++; Audio.play('coin'); emit.sparks(R.x, R.y, R.z, 16); }
    ui().race({ t: st.run.t, i: st.run.i, n: rings.length, best: st.best });
    if (st.run.i >= rings.length) {
      const tt = st.run.t; st.run = null; ui().race(null);
      const best = !st.best || tt < st.best; if (best) { st.best = tt; (G.save.best || (G.save.best = {}))[key] = tt; }
      const pay = Math.round(200 + Math.max(0, 90 - tt) * 5);
      ui().addMoney(pay, p.pos); Audio.play('big'); emit.confetti(q.x, q.y + 2, q.z);
      ui().big('همه حلقه‌ها!', 'زمان ' + tt.toFixed(1) + ' ثانیه' + (best ? ' · رکورد جدید!' : '') + ' · +' + faNum(pay) + ' سکه', 3600);
      ach('rings'); bump('rings');
    } else if (st.run.t > 180) { st.run = null; ui().race(null); }
  });
}

// ---------------------------------------------------------------- collectibles: golden helmets, coin trails, a treasure chest
export function goldHelmets(K, spots) {
  const idx = G.zoneIndex, got = (G.save.gold || (G.save.gold = {}))[idx] || 0;
  const geo = sg('ghelm', () => { const g = new THREE.SphereGeometry(0.42, 16, 10, 0, PI * 2, 0, PI / 2); return g; });
  const brim = sg('gbrim', () => new THREE.CylinderGeometry(0.55, 0.55, 0.06, 18));
  const mat = glow(0xffcc33, 0.7, 0.2); mat.metalness = 0.9;
  const items = [];
  spots.forEach(([x, y, z], i) => {
    if (got & (1 << i)) return;
    const g = new THREE.Group(); g.position.set(x, y + 0.9, z); K.group.add(g);
    const a = new THREE.Mesh(geo, mat), b = new THREE.Mesh(brim, mat); b.position.y = 0.02; a.castShadow = true; g.add(a, b);
    const sp = new THREE.Sprite(additiveSprite()); sp.scale.setScalar(2.4); g.add(sp);
    items.push({ g, i, x, y, z });
  });
  K.gold = { items, spots };
  K.anim.push((dt, t) => {
    const p = P0();
    for (let k = items.length - 1; k >= 0; k--) {
      const it = items[k]; it.g.rotation.y = t * 2 + it.i; it.g.position.y = it.y + 0.9 + Math.sin(t * 2.4 + it.i) * 0.15;
      if (!p || !play()) continue;
      const D = G.game && G.game.drone, dr = D && D.on, q = dr ? D.pos : p.drive ? p.drive.g.position : p.pos;
      const r = dr ? 2.2 : p.magnet ? 3.2 : 1.4;
      if (Math.hypot(q.x - it.x, q.z - it.z) < r && Math.abs(q.y + 0.9 - (it.y + 0.9)) < 1.8) {
        items.splice(k, 1); K.group.remove(it.g);
        const G2 = G.save.gold; G2[idx] = (G2[idx] || 0) | (1 << it.i);
        const total = Object.values(G2).reduce((s, v) => s + bits(v), 0);
        stat('gold'); ui().addMoney(150, it.g.position); Audio.play('big'); emit.confetti(it.x, it.y + 1.2, it.z);
        const left = items.length;
        ui().big('کلاه طلایی!', (left ? faNum(left) + ' کلاه دیگر در این منطقه' : 'همه کلاه‌های این منطقه را پیدا کردی!') + ' · مجموع: ' + faNum(total) + ' · +۱۵۰ سکه', 3600);
        ach('gold1'); if (total >= 25) ach('gold25'); if (total >= 100) ach('gold100'); if (!left) ach('goldzone');
        bump('gold'); if (dr) ach('dronegold'); G.saveNow && G.saveNow();
      }
    }
  });
}
const bits = (v) => { let n = 0; while (v) { n += v & 1; v >>= 1; } return n; };
let _gs = null;
function additiveSprite() { return _gs || (_gs = new THREE.SpriteMaterial({ map: T.glow, color: 0xffd060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 })); }

export function coinTrails(K, trails) {
  const pts = [];
  for (const tr of trails) for (const q of tr) pts.push(q);
  if (!pts.length) return;
  const geo = sg('coin', () => new THREE.CylinderGeometry(0.32, 0.32, 0.07, 18).rotateX(PI / 2));
  const mat = glow(0xffc21a, 0.5, 0.25); mat.metalness = 0.85;
  const im = new THREE.InstancedMesh(geo, mat, pts.length); im.castShadow = true; K.group.add(im);
  const live = pts.map(([x, y, z], i) => ({ x, y: y + 1, z, i, on: true, fly: 0 }));
  const dummy = new THREE.Object3D();
  const prev = K.coinPull;
  K.coinPull = (x, z, r) => {
    let n = 0;
    for (const c of live) if (c.on && Math.hypot(c.x - x, c.z - z) < r) { c.on = false; n++; emit.coin(c.x, c.y, c.z); }
    if (n) { ui().addMoney(5 * n); Audio.play('coin'); stat('coins', n); bump('coins', n); }
    if (prev) prev(x, z, r);
  };
  K.anim.push((dt, t) => {
    const p = P0(), D = G.game && G.game.drone, q = p ? (D && D.on ? D.pos : p.drive ? p.drive.g.position : p.pos) : null;
    const mag = p && p.magnet ? 9 : 0;
    for (const c of live) {
      if (!c.on) { dummy.position.set(0, -50, 0); dummy.scale.setScalar(0.001); dummy.updateMatrix(); im.setMatrixAt(c.i, dummy.matrix); continue; }
      if (q && play()) {
        const dx = q.x - c.x, dy = q.y + 1 - c.y, dz = q.z - c.z, d = Math.hypot(dx, dy, dz);
        if (mag && d < mag) { const k = Math.min(1, dt * 10 / Math.max(d, 0.5)); c.x += dx * k; c.y += dy * k; c.z += dz * k; }
        if (d < 1.2) { c.on = false; ui().addMoney(5); Audio.play('coin'); emit.coin(c.x, c.y, c.z); stat('coins'); bump('coins'); continue; }
      }
      dummy.position.set(c.x, c.y + Math.sin(t * 3 + c.i * 0.5) * 0.12, c.z); dummy.rotation.set(0, t * 3 + c.i * 0.3, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); im.setMatrixAt(c.i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
  });
}

export function chest(K, x, y, z, yaw = 0) {
  const idx = G.zoneIndex, opened = (G.save.chests || (G.save.chests = [])).includes(idx);
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; K.group.add(g);
  const wood = M.wood, gold = paint(0xd9a441, 0.3, 0.85);
  const base = new THREE.Mesh(GEO.box, wood); base.scale.set(1.2, 0.6, 0.8); base.position.y = 0.3; base.castShadow = true; g.add(base);
  const lid = new THREE.Group(); lid.position.set(0, 0.6, -0.4); g.add(lid);
  const lm = new THREE.Mesh(GEO.box, wood); lm.scale.set(1.22, 0.3, 0.82); lm.position.set(0, 0.15, 0.4); lm.castShadow = true; lid.add(lm);
  for (const sx of [-0.45, 0.45]) { const b = new THREE.Mesh(GEO.box, gold); b.scale.set(0.1, 0.62, 0.84); b.position.set(sx, 0.3, 0); g.add(b); const b2 = new THREE.Mesh(GEO.box, gold); b2.scale.set(0.1, 0.32, 0.86); b2.position.set(sx, 0.15, 0.4); lid.add(b2); }
  const lock = new THREE.Mesh(GEO.box, gold); lock.scale.set(0.2, 0.22, 0.06); lock.position.set(0, 0.55, 0.42); g.add(lock);
  colBox(x, z, 0.62, 0.42, y, y + 0.9, yaw);
  if (opened) { lid.rotation.x = -1.9; return; }
  const sp = new THREE.Sprite(additiveSprite()); sp.position.y = 0.8; sp.scale.setScalar(3); g.add(sp);
  K.chest = { x, y, z };
  let open = -1;
  const u = use(K, {
    x: x + Math.sin(yaw) * 1.1, z: z + Math.cos(yaw) * 1.1, y, r: 1.5, label: () => (open >= 0 ? null : 'باز کردن صندوق گنج!'), go: (p) => {
      open = 0; Audio.play('door'); G.save.chests.push(idx); K.chest = null;
      const pay = 250 + Math.floor(Math.random() * 6) * 50;
      setTimeout(() => { ui().addMoney(pay, p.pos); Audio.play('big'); emit.coin(x, y + 1.2, z); emit.confetti(x, y + 1.2, z); ui().big('صندوق گنج!', '+' + faNum(pay) + ' سکه · صندوق‌ها: ' + faNum(G.save.chests.length) + ' از ۱۰۰', 3600); stat('chests'); bump('chest'); ach('chest1'); if (G.save.chests.length >= 10) ach('chest10'); G.saveNow && G.saveNow(); }, 600);
    },
  });
  K.anim.push((dt, t) => { if (open >= 0 && open < 1) { open = Math.min(1, open + dt * 2); lid.rotation.x = -1.9 * open; sp.material.opacity = 0.55 * (1 - open); if (open >= 1) sp.visible = false; } sp.scale.setScalar(2.6 + Math.sin(t * 3) * 0.3); });
  return u;
}

// ---------------------------------------------------------------- harvest work: nodes you mine, cut or catch, a place that buys them
// nodes regrow; each pick takes a few seconds of the right work
export function harvest(K, o) {
  const nodes = o.nodes.map(([x, z], i) => {
    const m = o.make(K, x, z, i);
    return { x, z, m, left: o.per || 3, t: 0, i };
  });
  const picks = nodes.map((N) => ({
    at: () => [N.x, 0, N.z], near: (P) => Math.hypot(P.x - N.x, P.z - N.z) < (o.reach || 2.0) && P.y < 1.5,
    label: o.pickLabel, ready: () => N.left > 0, kind: () => o.item, anim: o.anim || 'hammer', dur: o.dur || 2.2,
    take: (n) => { const k = Math.min(n, N.left, o.max || 2); N.left -= k; if (o.hit) o.hit(N); if (N.left <= 0) { N.t = o.regrow || 40; if (N.m) N.m.visible = false; } stat(o.stat || 'harvest', k); bump(o.stat || 'harvest', k); return k; },
    giveBack: (n) => { N.left += n; if (N.m) N.m.visible = true; },
  }));
  const [dx, dz] = o.drop;
  const drop = { at: () => [dx, 0, dz], near: (P) => Math.hypot(P.x - dx, P.z - dz) < 2.6 && P.y < 1.5, label: o.dropLabel, ready: () => true, put: (kind, n) => n, pay: () => o.pay };
  (K.freeWork || (K.freeWork = [])).push({ id: o.id, title: o.title, desc: o.desc, item: o.item, picks, drops: [drop], hint: o.hint, payText: 'هر تکه ' + faNum(o.pay) + ' سکه', max: o.max || 2 });
  K.anim.push((dt) => { for (const N of nodes) if (N.left <= 0) { N.t -= dt; if (N.t <= 0) { N.left = o.per || 3; if (N.m) { N.m.visible = true; } } } });
  return nodes;
}

// ---------------------------------------------------------------- ambient animals: instanced bodies and legs, two draw calls a kind
const SPECIES = {
  camel: { c: 0xc9a06a, body: [1.0, 0.75, 1.9], by: 1.75, neck: [0.32, 1.0, 0.32, 0.95, 0.55], head: [0.34, 0.34, 0.7], hump: 0.5, legs: 4, leg: [1.45, 0.14], sp: 1.3, area: 1 },
  penguin: { c: 0x22262b, belly: 0xf2f2ee, body: [0.55, 0.9, 0.5], by: 0.55, head: [0.36, 0.34, 0.4], beak: 0xf2a71b, legs: 2, leg: [0.12, 0.08], sp: 0.7, waddle: 1 },
  goat: { c: 0xe8e2d2, body: [0.5, 0.5, 1.0], by: 0.82, neck: [0.2, 0.45, 0.2, 0.55, 0.35], head: [0.24, 0.26, 0.45], horns: 0x6b5a4c, legs: 4, leg: [0.62, 0.08], sp: 1.4 },
  cow: { c: 0xf2f2ee, spots: 0x222222, body: [0.95, 0.85, 1.9], by: 1.25, head: [0.5, 0.5, 0.65], hy: 0.25, horns: 0xe8e2d2, legs: 4, leg: [0.85, 0.14], sp: 0.9 },
  sheep: { c: 0xf4f1ea, body: [0.8, 0.7, 1.1], by: 0.85, head: [0.28, 0.32, 0.4], headC: 0x2a2522, wool: 1, legs: 4, leg: [0.5, 0.08], sp: 0.9 },
  flamingo: { c: 0xff8fb0, body: [0.45, 0.42, 0.75], by: 1.45, neck: [0.09, 0.9, 0.09, 0.95, 0.1], head: [0.16, 0.16, 0.3], beak: 0x222222, legs: 2, leg: [1.25, 0.04], legC: 0xff8fb0, sp: 0.8 },
  crab: { c: 0xd8452a, body: [0.6, 0.22, 0.45], by: 0.25, legs: 4, leg: [0.25, 0.05], sp: 1.1, side: 1, claws: 1 },
  deer: { c: 0x9a6a45, body: [0.55, 0.6, 1.3], by: 1.15, neck: [0.2, 0.6, 0.2, 0.7, 0.45], head: [0.26, 0.28, 0.45], antler: 0x6b5a4c, legs: 4, leg: [1.05, 0.08], sp: 1.6 },
  chicken: { c: 0xf4f1ea, body: [0.32, 0.32, 0.42], by: 0.42, head: [0.16, 0.2, 0.2], comb: 0xd8262a, beak: 0xf2a71b, legs: 2, leg: [0.24, 0.03], legC: 0xf2a71b, sp: 1.0 },
  robot: { c: 0x8f9aa6, body: [0.6, 0.45, 1.0], by: 0.7, head: [0.4, 0.3, 0.4], eye: 0x38e1ff, legs: 4, leg: [0.6, 0.07], legC: 0x3a3f47, sp: 1.5 },
  fox: { c: 0xe0742a, body: [0.36, 0.4, 0.9], by: 0.55, head: [0.26, 0.24, 0.42], tail: 0xf4f1ea, legs: 4, leg: [0.45, 0.06], legC: 0x2a2522, sp: 1.8 },
};
function colGeo(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo; const n = g.attributes.position.count, c = new THREE.Color(hex), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
function partBox(w, h, d, x, y, z, hex, rx = 0) { const g = new THREE.BoxGeometry(w, h, d); g.rotateX(rx); g.translate(x, y, z); return colGeo(g, hex); }
function partSph(r, x, y, z, hex, sx = 1, sy = 1, sz = 1) { const g = new THREE.IcosahedronGeometry(r, 1); g.scale(sx, sy, sz); g.translate(x, y, z); return colGeo(g, hex); }
const bodyCache = {};
function speciesGeo(kind) {
  if (bodyCache[kind]) return bodyCache[kind];
  const S = SPECIES[kind], [bw, bh, bd] = S.body, by = S.by, parts = [];
  if (S.wool) parts.push(partSph(0.5, 0, by, 0, S.c, bw * 1.1, bh * 1.2, bd));
  else parts.push(partBox(bw, bh, bd, 0, by, 0, S.c));
  if (S.belly) parts.push(partBox(bw * 0.7, bh * 0.8, 0.06, 0, by - 0.02, bd / 2 + 0.01, S.belly));
  if (S.spots) for (let i = 0; i < 4; i++) parts.push(partBox(bw * 1.02, 0.3, 0.35, 0, by + 0.1 - (i % 2) * 0.2, -bd / 2 + 0.3 + i * 0.4, S.spots));
  if (S.hump) parts.push(partSph(S.hump, 0, by + bh / 2 + 0.05, -0.1, S.c, 1, 0.9, 1.2));
  let hx = 0, hy = by + bh * 0.2 + (S.hy || 0), hz = bd / 2;
  if (S.neck) { const [nw, nl, nd, nh, nf] = S.neck; const g = new THREE.BoxGeometry(nw, nl, nd); g.rotateX(0.45); g.translate(0, by + bh / 2 + nh * 0.35, bd / 2 + nf * 0.5); parts.push(colGeo(g, S.c)); hy = by + bh / 2 + nh * 0.8; hz = bd / 2 + nf; }
  if (kind === 'penguin') { hy = by + bh / 2 + 0.12; hz = 0.05; }
  if (kind === 'chicken') { hy = by + 0.25; hz = bd / 2; }
  if (S.head) { const [w, h, d] = S.head; parts.push(partBox(w, h, d, hx, hy, hz + d * 0.3, S.headC || S.c)); if (S.beak) parts.push(partBox(w * 0.4, h * 0.25, d * 0.5, 0, hy - h * 0.1, hz + d * 0.8, S.beak)); if (S.comb) parts.push(partBox(0.04, 0.1, 0.14, 0, hy + h * 0.6, hz + d * 0.3, S.comb)); if (S.eye) parts.push(partBox(w * 0.8, 0.07, 0.02, 0, hy + 0.03, hz + d * 0.81, S.eye)); for (const k of [-1, 1]) parts.push(partBox(0.04, 0.04, 0.02, k * w * 0.3, hy + h * 0.15, hz + d * 0.81, 0x111111)); }
  if (S.horns) for (const k of [-1, 1]) parts.push(partBox(0.05, 0.25, 0.05, k * 0.15, hy + 0.3, hz + 0.1, S.horns, -0.4));
  if (S.antler) for (const k of [-1, 1]) { parts.push(partBox(0.04, 0.5, 0.04, k * 0.14, hy + 0.4, hz + 0.05, S.antler, -0.2)); parts.push(partBox(0.2, 0.04, 0.04, k * 0.22, hy + 0.55, hz, S.antler)); }
  if (S.tail) parts.push(partSph(0.18, 0, by + 0.05, -bd / 2 - 0.25, S.c, 1, 1, 2.2), partSph(0.1, 0, by + 0.05, -bd / 2 - 0.62, S.tail));
  if (S.claws) for (const k of [-1, 1]) parts.push(partBox(0.18, 0.12, 0.24, k * 0.45, by, bd / 2 + 0.05, S.c));
  if (kind === 'penguin') for (const k of [-1, 1]) parts.push(partBox(0.06, 0.5, 0.25, k * 0.3, by + 0.05, 0, S.c));
  const merged = mergeG(parts);
  const lg = new THREE.BoxGeometry(S.leg[1] * 2, S.leg[0], S.leg[1] * 2); lg.translate(0, -S.leg[0] / 2, 0);
  bodyCache[kind] = { body: shared(merged), leg: shared(colGeo(lg, S.legC || S.c)) };
  return bodyCache[kind];
}
function mergeG(parts) {
  let n = 0; for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const p of parts) { pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); col.set(p.attributes.color.array, o * 3); o += p.attributes.position.count; p.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere(); return g;
}
let animalMat = null;
export function animals(K, kind, n, area) {
  const S = SPECIES[kind]; if (!S || n <= 0) return;
  const { body, leg } = speciesGeo(kind);
  animalMat = animalMat || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const bm = new THREE.InstancedMesh(body, animalMat, n), lm = new THREE.InstancedMesh(leg, animalMat, n * S.legs);
  bm.castShadow = lm.castShadow = true; bm.frustumCulled = lm.frustumCulled = false; K.group.add(bm, lm);
  const [x0, z0, x1, z1] = area, list = [];
  for (let i = 0; i < n; i++) {
    let x = rand(x0, x1), z = rand(z0, z1), k = 0; while (!isFree(x, z, 0.8) && k++ < 20) { x = rand(x0, x1); z = rand(z0, z1); }
    list.push({ x, z, yaw: rand(0, 6.28), tx: x, tz: z, wait: rand(0, 5), ph: rand(0, 6), mv: 0 });
  }
  const D = new THREE.Object3D(), L = new THREE.Object3D();
  (K.herds || (K.herds = [])).push({ scare(x, z, r) { for (const a of list) { const d = Math.hypot(a.x - x, a.z - z) || 1; if (d < r) { a.tx = clamp(a.x + ((a.x - x) / d) * 10, x0, x1); a.tz = clamp(a.z + ((a.z - z) / d) * 10, z0, z1); a.mv = 2; } } } });
  const legPos = S.legs === 2 ? [[-0.12, 0], [0.12, 0]] : [[-S.body[0] * 0.35, S.body[2] * 0.38], [S.body[0] * 0.35, S.body[2] * 0.38], [-S.body[0] * 0.35, -S.body[2] * 0.38], [S.body[0] * 0.35, -S.body[2] * 0.38]];
  const legTop = S.by - S.body[1] / 2 + 0.05;
  K.anim.push((dt, t) => {
    const p = P0();
    list.forEach((a, i) => {
      a.wait -= dt;
      if (a.wait <= 0 && a.mv === 0) { a.tx = clamp(a.x + rand(-12, 12), x0, x1); a.tz = clamp(a.z + rand(-12, 12), z0, z1); a.mv = 1; }
      // run from a player who comes too close
      if (p && Math.hypot(p.pos.x - a.x, p.pos.z - a.z) < 2.2 && p.pos.y < 2) { const d = Math.hypot(a.x - p.pos.x, a.z - p.pos.z) || 1; a.tx = clamp(a.x + (a.x - p.pos.x) / d * 6, x0, x1); a.tz = clamp(a.z + (a.z - p.pos.z) / d * 6, z0, z1); a.mv = 2; }
      if (a.mv) {
        const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
        if (d < 0.4) { a.mv = 0; a.wait = rand(2, 8); }
        else {
          const want = S.side ? Math.atan2(dx, dz) + PI / 2 : Math.atan2(dx, dz); let df = want - a.yaw; df = Math.atan2(Math.sin(df), Math.cos(df));
          a.yaw += clamp(df, -dt * 3, dt * 3);
          const sp = S.sp * (a.mv === 2 ? 2.4 : 1), mx = S.side ? (dx / d) : Math.sin(a.yaw), mz = S.side ? (dz / d) : Math.cos(a.yaw);
          const nx = a.x + mx * sp * dt, nz = a.z + mz * sp * dt;
          if (isFree(nx, nz, 0.5)) { a.x = nx; a.z = nz; a.ph += dt * sp * 5; } else { a.mv = 0; a.wait = rand(0.5, 2); }
        }
      }
      const step = a.mv ? Math.sin(a.ph) : 0;
      D.position.set(a.x, (a.mv ? Math.abs(step) * 0.04 : 0), a.z); D.rotation.set(0, a.yaw, S.waddle ? step * 0.12 : 0); D.updateMatrix(); bm.setMatrixAt(i, D.matrix);
      legPos.forEach(([lx, lz], j) => {
        const sw = (j % 2 === (j < 2 ? 0 : 1) ? 1 : -1) * step * 0.5;
        L.position.set(lx, legTop, lz); L.rotation.set(sw, 0, 0); L.updateMatrix(); L.matrix.premultiply(D.matrix); lm.setMatrixAt(i * S.legs + j, L.matrix);
      });
    });
    bm.instanceMatrix.needsUpdate = true; lm.instanceMatrix.needsUpdate = true;
  });
}
