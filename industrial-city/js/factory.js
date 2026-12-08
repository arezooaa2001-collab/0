import { THREE, G, PI, clamp, rand, pick } from './core.js';
import { M, paint, flat } from './materials.js';
import { T, signTexture } from './textures.js';
import { box, cyl, cone, pipe, colBox, colCyl, addGlow, crate, GEO } from './build.js';
import { Kit, BoxSet, BOX, cardboardGeo, PALLET_H } from './kit.js';
import { Pallet, Spot, Forklift, DeliveryTruck } from './logistics.js';
import { Route } from './cars.js';
import { Audio } from './audio.js';
import { ownMat, NORTH_TUNNEL_Z, HALF } from './zonekit.js';
const UI = { toast: (t, k, tag, d) => G.ui && G.ui.toast(t, k, tag, d) };
import { addEmitter, emit } from './particles.js';

// =============================================================================================
// Cardboard box factory of the industrial zone. Raw material (cardboard sheet bundles and crates
// of parts) comes in by truck and is carried into the hall. Two feeders load it into the box
// machine, which takes a while to fold each box and pushes it out onto a conveyor through an
// opening in the east wall. At the end of the belt a worker stacks the boxes onto pallets, a
// forklift moves full pallets next to the truck, and the dock crew loads them up the ramp.
// =============================================================================================

export const HALL = { x0: -58, x1: -22, z0: 29, z1: 51, h: 12, t: 0.4 };
const DOOR = { x: -30, w: 3, h: 4.5 };                       // south wall, the way in for people
const EOPEN = { z0: 32.6, z1: 34.6, h: 2.6 };                // east wall, where the belt comes out
export const BELT = { x0: -30.6, x1: -8.5, z: 33.6, y: 1.0, w: 0.9, end: -8.8, gap: 0.62, v: 1.1, birth: -30.0 };
const MACH = { x0: -31.8, x1: -27.0, z0: 32.5, z1: 34.7, h: 2.4 };
const CYCLE = 9;
const TRUCK_AT = { x: -36, z: 12, yaw: -PI / 2 };

const v3 = new THREE.Vector3();
const near2 = (ax, az, bx, bz, r) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz) < r * r;

// ---------------------------------------------------------------------------------------------
// the hall: real walls with a door and a belt opening, a roof with a skylight, lit inside
// ---------------------------------------------------------------------------------------------
function wallSign(K, lines, x, y, z, ry, w, h, bg, fg = '#fff') {
  const tex = signTexture(lines, { bg, fg, w: 512, h: Math.round((512 * h) / w) });
  return K.mesh(new THREE.PlaneGeometry(w, h), ownMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), true), x, y, z, 0, ry, 0, false);
}
function hall(K) {
  const B = K.B, { x0, x1, z0, z1, h, t } = HALL;
  const wall = (cx, cz, w, d, y0, y1) => { box(B, M.brick, w, y1 - y0, d, cx, y0, cz); colBox(cx, cz, w / 2, d / 2, y0, y1); };
  const xa = x0 - t / 2, xb = x1 + t / 2;
  wall((x0 + x1) / 2, z1, xb - xa, t, 0, h);                                   // north
  wall(x0, (z0 + z1) / 2, t, z1 - z0 - t, 0, h);                               // west
  // south wall with the people door
  const dl = DOOR.x - DOOR.w / 2, dr = DOOR.x + DOOR.w / 2;
  wall((xa + dl) / 2, z0, dl - xa, t, 0, h);
  wall((dr + xb) / 2, z0, xb - dr, t, 0, h);
  wall(DOOR.x, z0, DOOR.w, t, DOOR.h, h);
  // east wall with the belt opening
  const za = z0 + t / 2, zb = z1 - t / 2;
  wall(x1, (za + EOPEN.z0) / 2, t, EOPEN.z0 - za, 0, h);
  wall(x1, (EOPEN.z1 + zb) / 2, t, zb - EOPEN.z1, 0, h);
  wall(x1, (EOPEN.z0 + EOPEN.z1) / 2, t, EOPEN.z1 - EOPEN.z0, EOPEN.h, h);
  // door frame, rolled-up shutter, safety posts
  for (const sx of [dl, dr]) { box(B, M.hazard, 0.16, DOOR.h, 0.5, sx, 0, z0); }
  box(B, M.darkSteel, DOOR.w + 0.4, 0.5, 0.5, DOOR.x, DOOR.h, z0 - 0.35);
  for (const sx of [dl - 0.45, dr + 0.45]) { cyl(B, M.lineYellow, 0.09, 1.0, sx, 0, z0 - 0.5, 10); colCyl(sx, z0 - 0.5, 0.09, 0, 1); }
  box(B, M.lamp, 1.0, 0.1, 0.25, DOOR.x, DOOR.h + 0.6, z0 - 0.33, 0, { cast: false });
  addGlow(K.group, DOOR.x, DOOR.h + 0.55, z0 - 0.55, 2.2);
  // belt opening frame and strip curtain
  box(B, M.hazard, 0.5, 0.14, EOPEN.z1 - EOPEN.z0 + 0.3, x1, EOPEN.h, (EOPEN.z0 + EOPEN.z1) / 2);
  for (const zz of [EOPEN.z0, EOPEN.z1]) box(B, M.hazard, 0.5, EOPEN.h, 0.14, x1, 0, zz);
  const strip = ownMat(new THREE.MeshStandardMaterial({ color: 0x9fb7c4, transparent: true, opacity: 0.45, roughness: 0.3, depthWrite: false, side: THREE.DoubleSide }));
  for (let i = 0; i < 8; i++) { const zz = EOPEN.z0 + 0.13 + i * 0.25; const m = K.mesh(new THREE.PlaneGeometry(0.22, EOPEN.h - 1.06), strip, x1 + 0.22, 1.06 + (EOPEN.h - 1.06) / 2, zz, 0, PI / 2, 0, false); m.renderOrder = 2; }
  // closed bay doors along the south face
  for (const dx of [-52, -46, -40]) { box(B, M.sheetGrey, 3, 4.5, 0.15, dx, 0, z0 - 0.28); box(B, M.hazard, 3.2, 0.25, 0.2, dx, 4.5, z0 - 0.28); }
  // roof: concrete slab with a skylight strip along the hall, parapet
  const sk0 = 37.8, sk1 = 40.2, rx = (xa + xb) / 2, rw = xb - xa + 0.4;
  box(B, M.concreteDark, rw, 0.6, sk0 - (z0 - t / 2 - 0.2), rx, h, (sk0 + z0 - t / 2 - 0.2) / 2);
  box(B, M.concreteDark, rw, 0.6, z1 + t / 2 + 0.2 - sk1, rx, h, (sk1 + z1 + t / 2 + 0.2) / 2);
  for (let i = 0; i < 9; i++) box(B, M.glass, 3.7, 0.08, sk1 - sk0, xa + 2 + i * 4, h + 0.3, (sk0 + sk1) / 2, 0, { cast: false });
  for (let i = 0; i <= 9; i++) box(B, M.darkSteel, 0.14, 0.22, sk1 - sk0, xa + 0.1 + i * 4, h + 0.25, (sk0 + sk1) / 2);
  colBox(rx, (z0 + z1) / 2, rw / 2, (z1 - z0) / 2 + t, h, h + 0.6);
  for (const zz of [z0 - t / 2 - 0.1, z1 + t / 2 + 0.1]) box(B, M.concreteDark, rw, 0.7, 0.2, rx, h + 0.6, zz);
  for (const xx of [xa - 0.1, xb + 0.1]) box(B, M.concreteDark, 0.2, 0.7, z1 - z0 + t + 0.4, xx, h + 0.6, (z0 + z1) / 2);
  // chimneys stand on the roof
  for (const cx of [-50, -43]) {
    for (let s = 0; s < 6; s++) cyl(B, s % 2 ? M.white : paint(0xb3261e, 0.6, 0.1), 1.3 - s * 0.05, 5, cx, h + 0.6 + s * 5, z0 + 19, 20);
    colCyl(cx, z0 + 19, 1.4, h, 42);
    addEmitter((x, y, z) => emit.smoke(x, y, z, 2.2), 3.5, cx, 42.5, z0 + 19);
  }
  wallSign(K, ['کارخانه کارتن‌سازی صنعت‌شهر'], DOOR.x, DOOR.h + 1.9, z0 - t / 2 - 0.03, PI, 7, 1.3, '#8a3a00');
  wallSign(K, ['خروجی نوار نقاله'], x1 + t / 2 + 0.03, EOPEN.h + 0.6, (EOPEN.z0 + EOPEN.z1) / 2, PI / 2, 2.6, 0.5, '#1d4ea8');
  // ---- inside ----
  K.B.add(GEO.plane || (GEO.plane = new THREE.PlaneGeometry(1, 1)), paint(0x7d8782, 0.85, 0), (x0 + x1) / 2, 0.02, (z0 + z1) / 2, -PI / 2, 0, 0, x1 - x0 - t, z1 - z0 - t, 1, { cast: false });
  // walkway lines from the door to the machine and along the hall
  for (const [ax, az, bx, bz] of [[DOOR.x - 1.6, z0 + 0.3, DOOR.x - 1.6, 31.7], [DOOR.x + 1.6, z0 + 0.3, DOOR.x + 1.6, 31.7], [x0 + 1, 36.6, MACH.x0 - 2, 36.6], [x0 + 1, 30.2, DOOR.x - 1.6, 30.2]]) {
    const len = Math.hypot(bx - ax, bz - az), along = Math.abs(bx - ax) > Math.abs(bz - az);
    K.B.add(GEO.plane, M.lineYellow, (ax + bx) / 2, 0.03, (az + bz) / 2, -PI / 2, 0, 0, along ? len : 0.12, along ? 0.12 : len, 1, { cast: false });
  }
  // inner wall lining up to 2.6 m
  const lin = paint(0xb9bcb6, 0.85, 0);
  box(B, lin, x1 - x0 - t, 2.6, 0.03, (x0 + x1) / 2, 0, z1 - t / 2 - 0.02, 0, { cast: false });
  box(B, lin, 0.03, 2.6, z1 - z0 - t, x0 + t / 2 + 0.02, 0, (z0 + z1) / 2, 0, { cast: false });
  // hanging lamps
  for (const lx of [-53, -44, -35, -26.5]) for (const lz of [33.5, 41, 47.5]) {
    box(B, M.lamp, 1.6, 0.1, 0.32, lx, 9.0, lz, 0, { cast: false }); box(B, M.darkSteel, 1.7, 0.12, 0.4, lx, 9.1, lz, 0, { cast: false });
    for (const ox of [-0.7, 0.7]) pipe(B, M.darkSteel, lx + ox, 9.2, lz, lx + ox, h, lz, 0.015, 4, { cast: false });
  }
  K.light.color.setHex(0xfff0d8); K.light.intensity = 22; K.light.distance = 26; K.light.decay = 1.4; K.light.position.set(-33, 8.6, 38);
  // racks with stock along the north wall
  for (const rxp of [-55, -50.6, -46.2, -41.8]) {
    const rz = z1 - t / 2 - 0.65;
    for (const ox of [-1.9, 1.9]) for (const oz of [-0.45, 0.45]) box(B, paint(0x2f62b0, 0.5, 0.4), 0.08, 4.2, 0.08, rxp + ox, 0, rz + oz);
    for (const sy of [0.15, 1.5, 2.85, 4.1]) box(B, paint(0xe07a10, 0.5, 0.3), 3.9, 0.08, 1.0, rxp, sy, rz);
    for (const sy of [0.23, 1.58, 2.93]) for (let k = 0; k < 5; k++) if ((k * 7 + Math.round(sy * 3) * 5 + Math.round(-rxp)) % 5 !== 0) box(B, M.cardboard, 0.62, 0.5, 0.7, rxp - 1.5 + k * 0.75, sy, rz);
    colBox(rxp, rz, 2.0, 0.55, 0, 4.2);
  }
  // sheet coils and a workbench on the west side
  for (let i = 0; i < 3; i++) { const cz = 41 + i * 1.6; cyl(B, M.cardboard, 0.7, 1.1, -56.2, 0, cz, 20); cyl(B, M.darkSteel, 0.18, 1.12, -56.2, 0, cz, 10); }
  colBox(-56.2, 42.6, 0.75, 2.4, 0, 1.1);
  box(B, M.wood, 2.4, 0.08, 0.9, -55.6, 0.9, 36.6); for (const ox of [-1.1, 1.1]) for (const oz of [-0.38, 0.38]) box(B, M.darkSteel, 0.06, 0.9, 0.06, -55.6 + ox, 0, 36.6 + oz);
  box(B, M.darkSteel, 0.3, 0.2, 0.2, -56.3, 0.98, 36.4); box(B, paint(0xd2261f, 0.4, 0.3), 0.5, 0.24, 0.24, -55.0, 0.98, 36.7);
  colBox(-55.6, 36.6, 1.2, 0.45, 0, 1.0);
  // an older line on the far side, switched off
  box(B, paint(0x5c7d8f, 0.45, 0.35), 9, 1.6, 1.8, -47, 0, 40.5); box(B, M.darkSteel, 9.4, 0.25, 2.0, -47, 0, 40.5);
  for (let i = 0; i < 7; i++) pipe(B, M.chrome, -50.6 + i * 1.2, 1.75, 39.55, -50.6 + i * 1.2, 1.75, 41.45, 0.12, 10);
  box(B, M.hazard, 9, 0.12, 0.05, -47, 0.3, 39.58, 0, { cast: false });
  wallSign(K, ['خط قدیمی - در حال تعمیر'], -47, 2.1, 39.58, PI, 3, 0.5, '#5a5f66');
  colBox(-47, 40.5, 4.7, 1.0, 0, 1.9);
  box(B, paint(0xd2261f, 0.35, 0.2), 0.22, 0.55, 0.2, x0 + t / 2 + 0.12, 1.0, 33.5); // extinguisher
}

// ---------------------------------------------------------------------------------------------
// belt: boxes queue up behind each other, each one solid (it can be stood on and bumped into)
// ---------------------------------------------------------------------------------------------
class Belt {
  constructor(K) {
    this.K = K; const B = K.B, { x0, x1, z, y, w } = BELT, len = x1 - x0, cx = (x0 + x1) / 2;
    box(B, M.darkSteel, len, 0.22, w + 0.1, cx, y - 0.24, z);
    for (const s of [1, -1]) box(B, M.darkSteel, len, 0.2, 0.07, cx, y - 0.14, z + s * (w / 2 + 0.04));
    for (let x = x0 + 4.8; x <= x1 - 0.3; x += 2) for (const s of [1, -1]) pipe(B, M.darkSteel, x, 0, z + s * 0.4, x, y - 0.24, z + s * 0.4, 0.05, 6);
    pipe(B, M.chrome, x1 - 0.12, y - 0.12, z - w / 2, x1 - 0.12, y - 0.12, z + w / 2, 0.12, 12); // end drum
    box(B, M.hazard, 0.06, 0.18, w + 0.12, x1 + 0.03, y - 0.02, z);
    // pull-cord emergency stop along the north side
    for (let x = -21; x <= x1; x += 4) pipe(B, M.darkSteel, x, y - 0.1, z + w / 2 + 0.12, x, y + 0.25, z + w / 2 + 0.12, 0.015, 4);
    pipe(B, M.redLight, -21, y + 0.24, z + w / 2 + 0.12, x1, y + 0.24, z + w / 2 + 0.12, 0.008, 4, { cast: false });
    // belt surface: its top is exactly the collider top
    this.tex = T.rubber.clone(); this.tex.needsUpdate = true; this.tex.wrapS = this.tex.wrapT = THREE.RepeatWrapping; this.tex.repeat.set(len / 1.2, 1);
    K.mesh(new THREE.PlaneGeometry(len, w), ownMat(new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.8, color: 0x8a9096 })), cx, y + 0.003, z, -PI / 2, 0, 0, false);
    this.col = colBox((MACH.x1 + x1) / 2, z, (x1 - MACH.x1) / 2, w / 2 + 0.1, 0, y); this.col.tag = 'belt'; this.col.vx = 0; this.col.vz = 0;
    this.set = new BoxSet(K.group, 40, cardboardGeo(), M.cardboard);
    this.items = []; // front (largest x) first
    this.moving = false;
  }
  add(x) {
    const it = this.set.add(x, BELT.y, BELT.z, 0);
    if (!it) return null;
    it.col = colBox(x, BELT.z, BOX.w / 2, BOX.d / 2, BELT.y, BELT.y + BOX.h); it.col.dyn = true; it.col.tag = 'beltbox'; it.col.vx = 0; it.col.vz = 0;
    this.items.push(it); return it;
  }
  get canAdd() { const l = this.items[this.items.length - 1]; return !l || l.x >= BELT.birth + BELT.gap; }
  get frontReady() { const f = this.items[0]; return !!f && f.x >= BELT.end - 0.02; }
  takeFront() {
    if (!this.frontReady) return false;
    const it = this.items.shift(); this.set.remove(it);
    const i = G.colliders.indexOf(it.col); if (i >= 0) G.colliders.splice(i, 1);
    return true;
  }
  update(dt) {
    const on = !!this.K.convOn, v = BELT.v;
    let any = false;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i], lim = i === 0 ? BELT.end : this.items[i - 1].x - BELT.gap;
      const nx = on ? Math.min(it.x + v * dt, lim) : it.x;
      const moved = nx > it.x + 1e-5;
      it.col.vx = moved ? (nx - it.x) / dt : 0;
      if (moved) { it.x = nx; it.col.x = nx; any = true; }
    }
    if (any) this.set.sync();
    this.moving = on;
    this.col.vx = on ? v : 0;
    if (on) this.tex.offset.x -= (dt * v) / 1.2;
  }
}

// ---------------------------------------------------------------------------------------------
// box machine: takes cardboard sheets and parts, folds a box in CYCLE seconds, pushes it out
// ---------------------------------------------------------------------------------------------
class BoxMachine {
  constructor(K, belt) {
    this.K = K; this.belt = belt;
    const B = K.B, { x0, x1, z0, z1, h } = MACH, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = x1 - x0, W = z1 - z0;
    const body = paint(0x2b7a5c, 0.45, 0.35), trim = paint(0xe6e8ea, 0.5, 0.2), dark = M.darkSteel;
    box(B, dark, L + 0.1, 0.25, W + 0.1, cx, 0, cz);
    // lower panels; the belt runs through at y 1
    for (const s of [1, -1]) box(B, body, L, 0.75, 0.05, cx, 0.25, cz + s * (W / 2 - 0.025));
    box(B, body, 0.05, 0.75, W, x0 + 0.025, 0.25, cz); box(B, body, 0.05, 0.75, W, x1 - 0.025, 0.25, cz);
    // corner posts and top cap
    for (const px of [x0 + 0.06, x1 - 0.06]) for (const pz of [z0 + 0.06, z1 - 0.06]) box(B, dark, 0.12, h - 0.25, 0.12, px, 0.25, pz);
    box(B, body, L, 0.35, W, cx, h - 0.35, cz);
    box(B, trim, L + 0.02, 0.06, W + 0.02, cx, h - 0.41, cz);
    // upper side panels with windows over the forming station
    const wx0 = -31.0, wx1 = -28.6;
    for (const s of [1, -1]) {
      const pz = cz + s * (W / 2 - 0.025);
      box(B, body, wx0 - x0, h - 1.4, 0.05, (x0 + wx0) / 2, 1.0, pz);
      box(B, body, x1 - wx1, h - 1.4, 0.05, (x1 + wx1) / 2, 1.0, pz);
      box(B, M.carGlass, wx1 - wx0, h - 1.4, 0.02, (wx0 + wx1) / 2, 1.0, pz, 0, { cast: false });
      box(B, M.hazard, L, 0.08, 0.06, cx, 0.95, pz + s * 0.01);
    }
    // west face: infeed slots; east face: exit opening with a strip curtain
    box(B, body, 0.05, h - 1.4, W, x0 + 0.025, 1.0, cz);
    for (const s of [1, -1]) box(B, body, 0.05, h - 1.4, W / 2 - 0.55, x1 - 0.025, 1.0, cz + s * (W / 4 + 0.275));
    box(B, body, 0.05, h - 1.6 - 0.4, 1.1, x1 - 0.025, 1.6, cz);
    const strip = ownMat(new THREE.MeshStandardMaterial({ color: 0x8aa0ad, transparent: true, opacity: 0.5, roughness: 0.3, depthWrite: false, side: THREE.DoubleSide }));
    for (let i = 0; i < 5; i++) { const m = K.mesh(new THREE.PlaneGeometry(0.2, 0.58), strip, x1 + 0.01, 1.31, cz - 0.44 + i * 0.22, 0, PI / 2, 0, false); m.renderOrder = 2; }
    // inside: forming table and the press cylinder
    box(B, dark, 1.2, 0.04, 1.0, BELT.birth, BELT.y - 0.04, cz);
    cyl(B, dark, 0.16, 0.12, BELT.birth, h - 0.47, cz, 12);
    // control panel on the north face
    const pz = z1 + 0.07;
    box(B, paint(0x3a3f46, 0.5, 0.4), 0.9, 0.62, 0.14, -29.0, 1.05, pz);
    box(B, M.screen, 0.36, 0.22, 0.01, -29.15, 1.32, pz + 0.075, 0, { cast: false });
    for (const [bx, mat] of [[-28.75, M.redLight], [-28.6, paint(0x26c46a, 0.4, 0)], [-28.68, M.amberLight]]) box(B, mat, 0.06, 0.06, 0.03, bx, 1.2 + (bx === -28.68 ? 0.16 : 0), pz + 0.08, 0, { cast: false });
    box(B, M.redLight, 0.12, 0.05, 0.12, -28.68, 1.68, pz, 0, { cast: false }); // e-stop on top
    // sign
    const tex = signTexture(['دستگاه کارتن‌ساز'], { bg: '#e6e8ea', fg: '#1f3a2f', w: 512, h: 96 });
    const sm = ownMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), true);
    K.mesh(new THREE.PlaneGeometry(1.7, 0.32), sm, cx + 0.9, h - 0.18, z0 - 0.005, 0, PI, 0, false);
    // infeeds on the west end: sheet magazine (north) and parts hopper (south)
    const mx = x0 - 0.42;
    for (const ox of [-0.36, 0.36]) for (const oz of [33.75, 34.55]) box(B, dark, 0.05, 1.15, 0.05, mx + ox, 0, oz);
    box(B, dark, 0.8, 0.04, 0.85, mx, 0.72, 34.15);
    box(B, trim, 0.82, 0.05, 0.05, mx, 1.12, 33.73); box(B, trim, 0.82, 0.05, 0.05, mx, 1.12, 34.57);
    this.sheets = K.mesh(new THREE.BoxGeometry(0.7, 1, 0.76), M.cardboard, mx, 0.74, 34.15);
    for (const ox of [-0.3, 0.3]) for (const oz of [32.75, 33.35]) box(B, dark, 0.05, 0.95, 0.05, mx + ox, 0, oz);
    const hop = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.14, 0.55, 16, 1, true), ownMat(paint(0x9aa1a8, 0.4, 0.7).clone()));
    hop.material.side = THREE.DoubleSide; hop.position.set(mx, 1.22, 33.05); hop.castShadow = true; K.add(hop);
    this.hopFill = K.mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 16), M.crateBlue, mx, 1.0, 33.05, 0, 0, 0, false);
    // stack light at the exit corner
    pipe(B, dark, x1 - 0.2, h, z1 - 0.2, x1 - 0.2, h + 0.3, z1 - 0.2, 0.025, 6);
    this.lamps = {};
    [['red', 0xff3020], ['amber', 0xffb020], ['green', 0x2bff6a]].forEach(([k, c], i) => {
      const m = ownMat(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.05, roughness: 0.4 }));
      this.lamps[k] = m; K.mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.11, 12), m, x1 - 0.2, h + 0.36 + i * 0.12, z1 - 0.2, 0, 0, 0, false);
    });
    // moving parts: press ram and the box being folded
    this.ram = K.mesh(new THREE.BoxGeometry(0.7, 0.1, 0.8), dark, BELT.birth, 1.9, cz);
    this.rod = K.mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 8), M.chrome, BELT.birth, 1.9, cz, 0, 0, 0, false);
    this.form = K.mesh(cardboardGeo(), M.cardboard, BELT.birth, BELT.y, cz);
    colBox(cx, cz, L / 2, W / 2, 0, h);
    colBox(mx, 33.6, 0.42, 1.05, 0, 1.45);
    this.buf = { sheet: 6, crate: 6 };
    this.state = 'idle'; this.t = 0; this.made = 0;
    this.sync();
  }
  feed(kind) { this.buf[kind] = Math.min(10, this.buf[kind] + 5); this.sync(); Audio.near('drop', MACH.x0, 33.6, 18); }
  needs(kind) { return this.buf[kind] <= 5; }
  sync() {
    this.sheets.scale.y = Math.max(0.001, this.buf.sheet * 0.035); this.sheets.visible = this.buf.sheet > 0;
    this.sheets.position.y = 0.74 + this.sheets.scale.y / 2;
    this.hopFill.position.y = 0.97 + this.buf.crate * 0.045; this.hopFill.visible = this.buf.crate > 0;
    this.hopFill.scale.setScalar(0.45 + this.buf.crate * 0.055); this.hopFill.scale.y = 1;
  }
  update(dt) {
    const fx = BELT.birth;
    if (this.state === 'idle') {
      this.form.visible = false;
      if (this.buf.sheet >= 1 && this.buf.crate >= 1 && this.belt.canAdd) { this.buf.sheet--; this.buf.crate--; this.sync(); this.state = 'form'; this.t = 0; }
    } else if (this.state === 'form') {
      this.t += dt;
      const t = this.t, f = this.form;
      f.visible = true;
      // the sheet slides in, is folded up into a box, then pressed and glued
      const slide = clamp(t / 1.2, 0, 1), fold = clamp((t - 1.4) / 4.2, 0, 1);
      f.position.x = fx - 0.6 + slide * 0.6;
      f.scale.set(1 + (1 - fold) * 0.5, 0.06 + fold * 0.94, 1 + (1 - fold) * 0.35);
      const press = t > 6 && t < 7.8 ? Math.sin(((t - 6) / 1.8) * PI) : 0;
      if (t > 6 && !this.pressed) { this.pressed = true; Audio.near('press', fx, BELT.z, 20); }
      this.setRam(press);
      if (t >= CYCLE) { this.state = 'hold'; this.pressed = false; }
    }
    if (this.state === 'hold') {
      this.setRam(0);
      if (this.belt.canAdd) { this.belt.add(fx); this.form.visible = false; this.state = 'idle'; this.made++; }
    }
    // stack light: green working, amber waiting for the belt, red out of material or belt stopped
    const L = this.lamps, blink = Math.sin(G.t * 7) > 0;
    const hold = this.state === 'hold' || (this.state === 'idle' && !this.belt.canAdd);
    const out = this.state === 'idle' && !hold && (this.buf.sheet < 1 || this.buf.crate < 1);
    L.green.emissiveIntensity = this.state === 'form' && this.K.convOn ? 2.2 : 0.05;
    L.amber.emissiveIntensity = hold ? 2.2 : 0.05;
    L.red.emissiveIntensity = (out || !this.K.convOn) && blink ? 2.4 : 0.05;
  }
  setRam(k) {
    const top = MACH.h - 0.47, rest = top - 0.1, low = BELT.y + BOX.h + 0.07, y = rest - k * (rest - low);
    this.ram.position.y = y;
    this.rod.position.y = (y + top) / 2; this.rod.scale.y = Math.max(0.05, top - y);
  }
}

// ---------------------------------------------------------------------------------------------
// work plans for the people who run the line (see Worker.setPlan for the act list format)
// ---------------------------------------------------------------------------------------------
const E_STAND = [-7.75, BELT.z];
function oStand(o) { return [o.x + 1.05, o.z]; }
function oVia(o) { return o.x > -11.5 ? [[-7.75, 32.35]] : [[-7.75, 32.35], [o.x + 1.05, 32.0]]; }

function makePlans(K, L) {
  const { belt, mach, O, S, T, M1, M2 } = L;
  const playerLoading = () => { const m = G.game && G.game.missions && G.game.missions.cur; return !!(m && m.def.src === 'loadSrc'); };
  // boxes the player still has to put in: the crew leaves that much room for them
  const reserve = () => { const m = G.game && G.game.missions && G.game.missions.cur; return m && m.def.src === 'loadSrc' ? Math.max(0, m.total - m.done) : 0; };
  L.playerLoading = playerLoading;
  const oTarget = () => O.find((o) => o.pallet && !o.pallet.full && !o.busy) || null;
  const sSource = (w) => {
    let best = null;
    for (const s of S) if (s.pallet && s.pallet.n > 0 && !s.busy && (!s.user || s.user === w || G.t - s.userT > 20) && (!best || s.pallet.n > best.pallet.n)) best = s;
    return best;
  };
  const enter = (w) => [{ until: () => T.lock(w), max: 30 }, { walk: T.entryPts }, { fn: () => T.unlock(w) }];
  const exit = (w) => [{ walk: [T.entryPts[2]] }, { until: () => T.lock(w), max: 30 }, { walk: [T.entryPts[1], T.entryPts[0]] }, { fn: () => T.unlock(w) }];
  const mPallet = (kind) => (kind === 'sheet' ? M1 : M2);
  // walk to the foot of the ramp, or, while someone else is using the ramp, wait beside it
  // (three people heading for the same spot just push each other around)
  const toRamp = (i) => ({ fn: (wk) => {
    const L = T.rampLock, busy = L && L.w !== wk && G.t - L.t < 9, f = T.rampFoot;
    if (!busy) { wk.acts.unshift({ go: f }); return; }
    const sn = Math.sin(T.yaw), c = Math.cos(T.yaw), side = [-1.5, 1.5, -1.5][i % 3], back = i === 2 ? 2.2 : 0.9;
    wk.acts.unshift({ go: [f[0] - sn * back + c * side, f[1] - c * back - sn * side] });
  } });
  const putIntoTruck = (w) => [
    { until: () => T.rawLeft === 0, max: 45 },     // boxes go where the raw material was
    ...enter(w),
    { fn: (wk) => { const i = T.boxes.n; wk.acts.unshift({ walk: [T.slotReach(i)], face: T.yaw }, { anim: T.boxSlot(i).layer ? 'panel' : 'crouch', dur: 0.75 }); } },
    { fn: (wk) => { for (let i = 0; i < wk.carryN; i++) T.addBox(); } },
    { carry: null },
    { fn: () => T.release(w) },
    ...exit(w),
  ];
  // anything left in the hands after a plan was cut short goes where it belongs
  const recover = (w) => {
    if (w.carryKind === 'box') {
      if (T.open && T.spaceLeft - T.claimed('box') >= w.carryN) { T.claim(w, 'box', w.carryN); return [{ go: T.rampFoot }, ...putIntoTruck(w)]; }
      const s = S.find((q) => q.pallet && !q.pallet.full && !q.busy) || O.find((q) => q.pallet && !q.pallet.full && !q.busy);
      if (s) { const st = s.ry ? [s.x - 1.25, s.z] : oStand(s); return [{ go: st, face: s.ry ? PI / 2 : -PI / 2 }, { anim: 'crouch', dur: 0.6 }, { fn: (wk) => { for (let i = 0; i < wk.carryN; i++) s.pallet && s.pallet.add(); } }, { carry: null }]; }
      return [{ dur: 3 }];
    }
    if (w.carryKind === 'sheet' || w.carryKind === 'crate') {
      const P = mPallet(w.carryKind);
      return [{ go: [P.group.position.x, 29.95], face: 0 }, { anim: 'crouch', dur: 0.6 }, { fn: () => { P.add(); } }, { carry: null }];
    }
    return [{ carry: null }];
  };
  const st = [];
  // machine operator
  st.push({ title: 'اپراتور دستگاه کارتن‌ساز', x: -29.0, z: 35.45, yaw: PI, plan: {
    next(w) {
      const r = Math.random();
      if (r < 0.62) return [{ walk: [[-29.0, 35.45]], face: PI }, { anim: 'panel', dur: rand(5, 9) }];
      if (r < 0.82) return [{ walk: [[-30.0, 35.35]], face: PI }, { anim: 'inspect', dur: rand(2.5, 4) }];
      return [{ walk: [[-26.4, 35.25]], face: PI * 0.8 }, { anim: 'inspect', dur: rand(2.5, 4) }, { walk: [[-29.0, 35.45]], face: PI }];
    } } });
  // two feeders
  for (const kind of ['sheet', 'crate']) {
    const P = mPallet(kind), px = P.group.position.x, feedAt = kind === 'sheet' ? [-33.1, 34.15] : [-33.1, 33.05];
    st.push({ title: kind === 'sheet' ? 'تغذیه ورق مقوا' : 'تغذیه قطعات', x: feedAt[0], z: feedAt[1], yaw: PI / 2, plan: {
      next(w) {
        if (w.carryN) return [{ walk: [feedAt], face: PI / 2 }, { anim: 'panel', dur: 1.1 }, { fn: () => mach.feed(kind) }, { carry: null }];
        if (mach.needs(kind) && P.n > 0) return [
          { walk: [[px, 32.15]], face: PI }, { anim: 'crouch', dur: 0.8 }, { fn: () => P.take() }, { carry: kind },
          { walk: [feedAt], face: PI / 2 }, { anim: 'panel', dur: 1.2 }, { fn: () => mach.feed(kind) }, { carry: null },
          ...(Math.random() < 0.15 ? [{ say: kind === 'sheet' ? 'ورق‌ها رو گذاشتم!' : 'قطعات رو ریختم توی قیف.' }] : []),
        ];
        if (mach.needs(kind) && Math.random() < 0.1) return [{ say: 'مواد اولیه تموم شده! منتظر کامیونیم.' }, { walk: [feedAt], face: PI / 2 }, { anim: 'inspect', dur: 3 }];
        return [{ walk: [feedAt], face: PI / 2 }, { anim: 'inspect', dur: rand(2.5, 4.5) }];
      } } });
  }
  // end of the belt: stack the boxes on pallets
  st.push({ title: 'چیدن کارتن روی پالت', x: E_STAND[0], z: E_STAND[1], yaw: -PI / 2, plan: {
    next(w) {
      if (w.carryN) {
        const o = oTarget();
        if (!o) return [{ walk: [E_STAND], face: -PI / 2 }, { until: () => !!oTarget(), max: 40 }];
        const via = oVia(o);
        return [
          { walk: [...via, oStand(o)], face: -PI / 2 }, { anim: 'crouch', dur: 0.7 },
          { fn: () => !!(!o.busy && o.pallet && o.pallet.add()) }, { carry: null },
          { walk: [...via.slice().reverse(), E_STAND], face: -PI / 2 },
        ];
      }
      return [{ walk: [E_STAND], face: -PI / 2 }, { until: () => belt.frontReady && !!oTarget(), max: 6 }, { anim: 'panel', dur: 0.55 }, { fn: () => belt.takeFront() }, { carry: 'box' }];
    } } });
  // dock crew: unload the raw material into the hall, then load the finished boxes
  const WAIT = [[-27.6, 15.6], [-29.2, 15.8], [-30.8, 15.6]];
  for (let i = 0; i < 3; i++) {
    st.push({ title: 'تخلیه و بارگیری کامیون', x: WAIT[i][0], z: WAIT[i][1], yaw: PI, plan: {
      next(w) {
        T.release(w);
        for (const s of S) if (s.user === w) s.user = null;
        if (w.carryN) return recover(w);
        // interrupted while in the truck body: out over the ramp first (or a hop off the side if it went)
        if (T.contains(w.pos)) return T.rampK > 0.99 ? [...exit(w)] : [{ fn: () => { const f = T.rampFoot; w.place(f[0], f[1], T.yaw + PI); } }];
        if (T.state === 'unload') {
          let best = null;
          for (const kind of ['sheet', 'crate']) { const left = T.raw[kind].n - T.claimed(kind); if (left > 0 && (!best || left > best.left)) best = { kind, left }; }
          if (best) {
            const kind = best.kind, c = T.rawTarget(kind, T.claimed(kind));
            T.claim(w, kind);
            const P = mPallet(kind);
            return [
              { task: 'تخلیه بار کامیون' }, toRamp(i), ...enter(w),
              { walk: [T.reachPoint(c)], face: T.yaw }, { anim: 'crouch', dur: 0.8 },
              { fn: () => T.takeRaw(kind) }, { fn: () => T.release(w) }, { carry: kind },
              ...exit(w),
              { go: [P.group.position.x, 29.95], face: 0 }, { anim: 'crouch', dur: 0.7 }, { fn: () => { P.add(); } }, { carry: null },
            ];
          }
        }
        // once every raw unit left has someone on the way for it, start loading boxes
        const rawFree = T.raw.sheet.n - T.claimed('sheet') + T.raw.crate.n - T.claimed('crate');
        const room = T.spaceLeft - T.claimed('box') - reserve();
        if ((T.state === 'load' || (T.state === 'unload' && rawFree <= 0)) && room > 0) {
          const s = sSource(w);
          if (s) {
            // two boxes at a time when there are two to take and room for both
            const n = Math.min(2, room, s.pallet.n);
            s.user = w; s.userT = G.t; T.claim(w, 'box', n);
            return [
              { task: 'بارگیری کامیون' }, { go: [s.x - 1.25, s.z], face: PI / 2 },
              { until: () => !s.busy && s.pallet && s.pallet.n > 0, max: 4 }, { anim: 'crouch', dur: 0.8 },
              { fn: (wk) => { let k = 0; while (k < n && !s.busy && s.pallet && s.pallet.take()) k++; s.user = null; if (!k) return false; wk.setCarryItem('box', k); T.claim(w, 'box', k); } },
              toRamp(i), ...putIntoTruck(w),
            ];
          }
        }
        const idle = T.state === 'away' || T.state === 'arrive' ? 'منتظر کامیون' : 'تخلیه و بارگیری کامیون';
        return [{ task: idle }, { go: WAIT[i], face: PI }, { anim: Math.random() < 0.3 ? 'inspect' : null, dur: rand(2, 4) }];
      } } });
  }
  return st;
}

// ---------------------------------------------------------------------------------------------
// forklift brain: empty pallets go back to the belt, full ones go next to the truck
// ---------------------------------------------------------------------------------------------
function forkBrain(L) {
  const F = L.fork, { O, S } = L;
  if (F.busy) return;
  const free = (s) => !s.pallet && !s.busy;
  const sEmpty = S.find((s) => s.pallet && s.pallet.n === 0 && !s.busy && !s.user);
  const oFree = O.find(free);
  if (sEmpty && oFree) { move(L, sEmpty, oFree); return; }
  const sBoxes = S.reduce((a, s) => a + (s.pallet ? s.pallet.n : 0), 0);
  const starving = sBoxes === 0 && L.T.state === 'load';
  const oFull = O.find((o) => o.pallet && !o.busy && (o.pallet.full || (starving && o.pallet.n >= 4)));
  const sFree = S.find(free);
  if (oFull && sFree) move(L, oFull, sFree);
}
// one pallet from spot a to spot b, with turning manoeuvres that keep clear of people and stock
function move(L, a, b) {
  const F = L.fork;
  a.busy = b.busy = true;
  approach(L, a);
  F.pickAt(a, () => {});
  leave(L, a);
  approach(L, b);
  F.dropAt(b, () => {});
  leave(L, b);
  F.queue({ type: 'fn', fn: () => { a.busy = b.busy = false; } });
}
function approach(L, s) {
  const F = L.fork, isO = !s.ry;
  if (isO) {
    if (F.at === 'Ow') F.goTo(s.pose(), { via: [[-15.0, 26.4], [-15.0, 21.5], [s.x, 21.5]] });
    else F.goTo(s.pose());
  } else {
    if (F.at === 'Sn') F.goTo(s.pose(), { via: [[F.atX, 22.5], [-12.0, 22.5], [-12.0, s.z]] });
    else F.goTo(s.pose(), { via: [[-14.6, 26.4], [-14.6, s.z]] });
  }
}
function leave(L, s) {
  const F = L.fork;
  // tasks are queued for the whole move at once, so the planned end state is set right away
  if (!s.ry) { F.queue({ type: 'drive', route: new Route([[s.x, 28.8], [s.x, 26.4], [s.x + 2.3, 26.4]], 1.8), dir: -1, vmax: 1.3 }); F.at = 'Ow'; }
  else { F.queue({ type: 'drive', route: new Route([[s.x + 1.6, s.z], [-15.5, s.z], [-15.5, s.z - 2.0]], 1.8), dir: -1, vmax: 1.3 }); F.at = 'Sn'; F.atX = -15.5; }
}

// ---------------------------------------------------------------------------------------------
// truck: arrives through the north gate, opens up, is unloaded and loaded, leaves again
// ---------------------------------------------------------------------------------------------
// it comes out of the city tunnel at the end of the north road and drives back into it
const TUN = NORTH_TUNNEL_Z + 32;
const ARRIVE = () => new Route([[-2, TUN], [-2, TRUCK_AT.z], [TRUCK_AT.x, TRUCK_AT.z]], 7);
const EXIT = () => new Route([[TRUCK_AT.x, TRUCK_AT.z], [-49, TRUCK_AT.z], [-49, -1], [2, -1], [2, TUN + 2]], 5.5);
function truckBrain(L, dt) {
  const T = L.T, P = G.player;
  T.t += dt;
  switch (T.state) {
    case 'away':
      if (L.playerLoading()) T.awayT = Math.min(T.awayT, 6);
      if ((T.awayT -= dt) <= 0) {
        T.fillRaw(3, 3); T.boxes.clear(); T.loaded = 0; T.claims.clear(); T.rampLock = null;
        T.place(-2, TUN, PI); T.g.visible = true; T.state = 'arrive'; T.t = 0;
        T.startRoute(ARRIVE(), () => { T.state = 'opening'; T.t = 0; T.doorTo = 1; Audio.near('door', T.g.position.x, T.g.position.z, 30); });
      }
      break;
    case 'opening':
      if (T.door > 0.995 && T.rampTo === 0) { T.rampTo = 1; Audio.near('hydraulic', T.g.position.x, T.g.position.z, 26); }
      if (T.rampK > 0.995) { T.setRampCols(true); T.state = T.rawLeft ? 'unload' : 'load'; T.syncCargoCols(); T.t = 0; }
      break;
    case 'unload':
      if (!T.rawLeft && !T.claimed('sheet') && !T.claimed('crate')) { T.state = 'load'; T.t = 0; }
      break;
    case 'load': {
      // with the player's loading job running, the truck waits a good while for them
      const done = T.spaceLeft === 0 || (L.playerLoading() ? T.loaded >= 8 && T.t > 240 : T.loaded >= 18 || (T.loaded >= 8 && T.t > 140));
      // nobody on the ramp or at its foot when it goes in; a player inside gets a warning and may ride along
      const aboard = T.onTruck(P.pos) && !P.drive;
      const clear = !T.busyInside && (aboard || !T.nearRear(P.pos)) && !G.npcs.some((w) => T.nearRear(w.pos));
      if (!aboard) T.warnT = 0;
      if (done && clear && aboard && !T.warnT) {
        T.warnT = 12; Audio.near('horn', T.g.position.x, T.g.position.z, 40);
        UI.toast('کامیون پر شد و تا ۱۲ ثانیه دیگر به شهر می‌رود. اگر نمی‌خواهی بروی، پیاده شو؛ اگر بمانی، با کامیون به شهر می‌روی!', 'radio', 'راننده کامیون', 7000);
      }
      if (done && clear && (!aboard || (T.warnT -= dt) <= 0)) { T.warnT = 0; T.state = 'closing'; T.t = 0; T.rampTo = 0; T.setRampCols(false); Audio.near('hydraulic', T.g.position.x, T.g.position.z, 26); }
      break;
    }
    case 'closing':
      if (T.rampK < 0.005 && T.doorTo === 1) { T.doorTo = 0; Audio.near('door', T.g.position.x, T.g.position.z, 30); }
      if (T.doorTo === 0 && T.door < 0.005) {
        T.state = 'leave'; T.syncCargoCols(); T.rideMsg = false;
        T.startRoute(EXIT(), () => { T.state = 'away'; T.awayT = rand(45, 80); T.g.visible = false; T.boxes.clear(); T.fillRaw(0, 0); });
      }
      break;
  }
  // whoever is on board when it drives off rides with it, held in place on the moving truck,
  // and is taken to the city once the truck is out on the road there
  const ride = T.state === 'leave' && !P.drive && !P.seated && !P.seq && T.onTruck(P.pos);
  const loc = ride ? T.toLocal(P.pos) : null, yaw0 = T.g.rotation.y;
  T.update(dt);
  P.noBound = ride;
  if (ride) {
    const w = T.world(loc[0], loc[1]); P.pos.x = w[0]; P.pos.z = w[1];
    const dy = T.g.rotation.y - yaw0; P.facing += dy; if (G.game) G.game.cam.yaw += dy;
    if (!T.rideMsg) { T.rideMsg = true; UI.toast('سوار کامیون بار شدی! کامیون از تونل شمالی به شهر می‌رود.', 'good', 'راننده کامیون', 5000); }
    if (T.g.position.z > HALF + 70 && G.game && G.game.rideTo) G.game.rideTo(5, 'با کامیون بار به شهر رسیدی! حالا می‌توانی در شهر بگردی، خرید کنی و کار کنی.');
  }
}

// ---------------------------------------------------------------------------------------------
// the yard forklift doing laps of the container aisles with a pallet of crates
// ---------------------------------------------------------------------------------------------
function yardForklift(K) {
  const F = new Forklift(K, 12.6, -20.75, PI, 0xe8a200);
  const pal = new Pallet(K.group, 'crate', 0, 0, 0, 6); F.attach(pal); F.lift = F.liftTo = 0.22;
  const legs = [
    [[12.6, -20.75], [12.6, -25.25], [66.5, -25.25], [66.5, -20.75]],
    [[66.5, -20.75], [66.5, -16.25], [12.6, -16.25], [12.6, -20.75]],
  ];
  let k = 0;
  K.anim.push((dt) => {
    if (!F.busy) {
      F.queue({ type: 'drive', route: new Route(legs[k], 4), dir: 1, vmax: 2.6 }, { type: 'wait', d0: rand(1.5, 3) }, { type: 'lift', to: 0.9 }, { type: 'wait', d0: 1.2 }, { type: 'lift', to: 0.22 }, { type: 'wait', d0: 0.6 });
      k = 1 - k;
    }
    F.update(dt);
  });
}

// ---------------------------------------------------------------------------------------------
export function factory(K) {
  hall(K);
  const belt = new Belt(K);
  const mach = new BoxMachine(K, belt);
  for (const x of [-10, -13, -16, -19]) belt.add(x);
  K.convOn = true;
  // pallets: raw material inside the hall, boxes at the belt end and next to the truck
  const M1 = new Pallet(K.group, 'sheet', -35.0, 31.0, -PI / 2, 3), M2 = new Pallet(K.group, 'crate', -38.0, 31.0, -PI / 2, 3);
  const O = [new Spot(-10.5, 30.4, 0, 'O1'), new Spot(-13.0, 30.4, 0, 'O2')];
  const S = [new Spot(-23.5, 18.0, -PI / 2, 'S1'), new Spot(-23.5, 20.4, -PI / 2, 'S2')];
  O[0].pallet = new Pallet(K.group, 'box', O[0].x, O[0].z, 0, 3);
  S[0].pallet = new Pallet(K.group, 'box', S[0].x, S[0].z, S[0].ry, 8);
  S[1].pallet = new Pallet(K.group, 'box', S[1].x, S[1].z, S[1].ry, 5);
  // floor markings for the pallet places
  for (const s of [...O, ...S]) {
    const w = s.ry ? 1.5 : 1.3, d = s.ry ? 1.3 : 1.5;
    for (const [ox, oz, ww, dd] of [[0, -d / 2, w, 0.08], [0, d / 2, w, 0.08], [-w / 2, 0, 0.08, d], [w / 2, 0, 0.08, d]]) K.B.add(GEO.plane, M.lineYellow, s.x + ox, 0.03, s.z + oz, -PI / 2, 0, 0, ww, dd, 1, { cast: false });
  }
  // the forklift that serves them, and the truck (already parked and open when the shift starts)
  const fork = new Forklift(K, -8.2, 26.4, -PI / 2, 0xf2b705); fork.at = 'Ow';
  const T = new DeliveryTruck(K, { color: 0x1d4ea8, sign: 'حمل و نقل کارتن صنعت‌شهر' });
  T.place(TRUCK_AT.x, TRUCK_AT.z, TRUCK_AT.yaw); T.fillRaw(4, 4);
  T.door = T.doorTo = 1; T.rampK = T.rampTo = 1; T.state = 'unload'; T.update(0); T.setRampCols(true); T.syncCargoCols();
  const L = { belt, mach, O, S, T, M1, M2, fork };
  K.line = L;
  K.stations = makePlans(K, L);
  // keep wandering coworkers out of the lanes, and free spots off them
  K.navBlocks = [[-41, 10.4, -26.6, 13.8], [-25.0, 16.9, -21.9, 21.5], [-14.2, 29.6, -9.6, 31.2]];
  K.noSpots = [[-50, -3, 4, 14], [-26, 14, -6, 29], [-6, -3, 6, 69], [-33, 29, -26, 37]];
  // hidden top-up so the machine never starves for good while nobody is around
  let refillT = 0;
  K.anim.push((dt) => {
    belt.update(dt); mach.update(dt);
    forkBrain(L); fork.update(dt);
    truckBrain(L, dt);
    refillT += dt;
    if (refillT > 30) {
      refillT = 0;
      const p = G.player.pos;
      for (const P of [M1, M2]) if (P.n === 0 && !near2(p.x, p.z, P.group.position.x, P.group.position.z, 20) && T.state !== 'unload') P.add();
    }
  });
  // what the camera does when the player is in the truck body
  K.camInside = (p) => { const inside = T.parked && T.contains(p.pos); T.roof.visible = !inside; return inside; };
  missionSlots(K, L);
  freeJobs(K, L);
  yardForklift(K);
}

// ---------------------------------------------------------------------------------------------
// free work, any time: move boxes from the belt to the truck side and into the truck,
// and unload the raw material from the truck into the hall; paid per piece
// ---------------------------------------------------------------------------------------------
function freeJobs(K, L) {
  const { O, S, T, M1, M2 } = L;
  const hallPallet = (kind) => (kind === 'sheet' ? M1 : M2);
  const pal = (s, src, label) => ({
    src, at: () => [s.x, 0, s.z],
    near: (P) => Math.hypot(P.x - s.x, P.z - s.z) < 2.0 && P.y < 1,
    label, ready: () => !!(s.pallet && s.pallet.n > 0 && !s.busy),
    take: (n) => { let k = 0; while (k < n && s.pallet && !s.busy && s.pallet.take()) k++; return k; },
    giveBack: (n) => { for (let i = 0; i < n; i++) if (!(s.pallet && !s.busy && s.pallet.add()) && ![...S, ...O].some((q) => q.pallet && !q.busy && q.pallet.add())) break; },
  });
  const onPallet = (s) => ({
    at: () => [s.x, 0, s.z],
    near: (P) => Math.hypot(P.x - s.x, P.z - s.z) < 2.0 && P.y < 1,
    label: 'گذاشتن کارتن روی پالت کنار کامیون',
    ready: (kind, from) => !!(from && from.src === 'O' && s.pallet && !s.pallet.full && !s.busy),
    wait: 'این پالت پر است یا لیفتراک دارد جابجایش می‌کند',
    put: (kind, n) => { let k = 0; while (k < n && s.pallet && s.pallet.add()) k++; return k; },
    pay: () => 12,
  });
  const truckIn = {
    at: () => { const c = T.world(0, -1.9); return [c[0], 1.25, c[1]]; },
    near: (P) => T.parked && T.contains(P),
    label: 'چیدن کارتن در کامیون',
    ready: () => T.open && T.rawLeft === 0 && T.spaceLeft > 0,
    get wait() { return T.spaceLeft <= 0 ? 'کامیون پر است' : T.rawLeft ? 'اول باید بار کامیون خالی شود' : 'صبر کن در کامیون باز شود'; },
    put: (kind, n) => { let k = 0; while (k < n && T.addBox()) k++; return k; },
    pay: (kind, from) => (from && from.src === 'O' ? 26 : 16),
  };
  // raw material out of the truck (only units nobody of the crew is already going for)
  const freeRaw = (kind) => T.raw[kind].n - T.claimed(kind);
  const rawKind = () => (freeRaw('sheet') >= freeRaw('crate') ? 'sheet' : 'crate');
  const truckRaw = {
    at: () => { const c = T.world(0, -1.2); return [c[0], 1.25, c[1]]; },
    near: (P) => T.parked && T.contains(P),
    label: 'برداشتن بار از کامیون',
    kind: rawKind,
    ready: () => T.state === 'unload' && freeRaw(rawKind()) > 0,
    take: (n) => { const kind = rawKind(); let k = 0; while (k < n && freeRaw(kind) > 0 && T.takeRaw(kind)) k++; return k; },
    giveBack: (n, kind) => { const P = hallPallet(kind); for (let i = 0; i < n; i++) P.add(); },
  };
  const toHall = (P, kind, label) => ({
    at: () => [P.group.position.x, 0, 30],
    near: (Q) => Math.hypot(Q.x - P.group.position.x, Q.z - 30.2) < 2.2 && Q.y < 1,
    label, ready: (k) => k === kind && !P.full, wait: 'این پالت پر است',
    put: (k, n) => { let c = 0; while (c < n && P.add()) c++; return c; },
    pay: () => 20,
  });
  K.freeWork = [
    { id: 'belt', title: 'کارتن از انتهای نوار تا کامیون', desc: 'کارتن‌های آماده را از پالت ته نوار نقاله بردار و روی پالت کنار کامیون بگذار، یا مستقیم ببر داخل کامیون.', payText: '۱۲ سکه تا پالت، ۲۶ سکه تا داخل کامیون', item: 'box',
      picks: O.map((s) => pal(s, 'O', 'برداشتن کارتن از پالت ته نوار')), drops: [...S.map(onPallet), truckIn], hint: 'کارتن را روی پالت کنار کامیون بگذار (۱۲ سکه) یا از رمپ ببر داخل کامیون (۲۶ سکه).' },
    { id: 'load', title: 'بارگیری کامیون', desc: 'کارتن‌های روی پالت کنار کامیون را از رمپ بالا ببر و داخل کامیون بچین.', payText: '۱۶ سکه هر کارتن', item: 'box',
      picks: S.map((s) => pal(s, 'S', 'برداشتن کارتن از پالت کنار کامیون')), drops: [truckIn], hint: 'از رمپ برو داخل کامیون و کارتن را بچین.' },
    { id: 'unload', title: 'تخلیه بار کامیون', desc: 'وقتی کامیون با مواد اولیه رسید، ورق مقوا و قطعه‌ها را از داخلش بردار و روی پالت‌های کنار دستگاه داخل سالن بگذار.', payText: '۲۰ سکه هر بسته', items: ['sheet', 'crate'],
      picks: [truckRaw], drops: [toHall(M1, 'sheet', 'گذاشتن ورق روی پالت دستگاه'), toHall(M2, 'crate', 'گذاشتن قطعه روی پالت دستگاه')], hint: 'ورق‌ها روی پالت سمت چپ دستگاه، قطعه‌ها روی پالت سمت راست.' },
  ];
}

// ---------------------------------------------------------------------------------------------
// player mission: carry boxes from the pallets next to the truck up the ramp into the truck
// ---------------------------------------------------------------------------------------------
function missionSlots(K, L) {
  const { S, T } = L;
  const best = () => { let b = null; for (const s of S) if (s.pallet && s.pallet.n > 0 && !s.busy && (!b || s.pallet.n > b.pallet.n)) b = s; return b; };
  const src = K.slot('loadSrc', S[0].x, S[0].z, S[0].x, S[0].z, { kind: 'pickup', item: 'box', label: 'برداشتن کارتن از پالت', radius: 2.3, ly: 0.6 });
  src.dynamic = true;
  src.ready = () => !!best();
  src.wait = 'پالت‌ها خالی‌اند؛ صبر کن لیفتراک پالت پر بیاورد';
  src.onTake = (n) => { let k = 0; const s = best(); while (s && k < n && s.pallet.take()) k++; if (k) src.lastFrom = s; return k; };
  // boxes put back go onto the pallet they came from, or any other one with room
  src.onReturn = (n) => {
    const ok = (s) => s && s.pallet && !s.busy;
    for (let k = 0; k < n; k++) if (!(ok(src.lastFrom) && src.lastFrom.pallet.add()) && !S.some((s) => ok(s) && s.pallet.add())) break;
  };
  src.refresh = () => { const s = best() || S[0]; src.pos.set(s.x, 0, s.z); src.look.set(s.x, 0.6, s.z); };
  const dst = K.slot('loadDst', TRUCK_AT.x, TRUCK_AT.z, TRUCK_AT.x, TRUCK_AT.z, { kind: 'drop', label: 'چیدن کارتن در کامیون', radius: 3 });
  dst.dynamic = true;
  dst.near = (P) => T.parked && T.contains(P);
  dst.ready = () => T.open && T.rawLeft === 0 && T.spaceLeft > 0;
  Object.defineProperty(dst, 'wait', { get: () => (!T.parked ? 'کامیون هنوز نرسیده' : T.spaceLeft <= 0 ? 'کامیون پر است؛ صبر کن کامیون بعدی برسد' : !T.open ? 'صبر کن در کامیون باز شود' : 'اول باید مواد اولیه از کامیون تخلیه شود') });
  dst.show = () => T.parked;
  dst.onDrop = (n) => { for (let i = 0; i < n; i++) T.addBox(); };
  dst.refresh = () => {
    const c = T.world(0, -1.9); dst.pos.set(c[0], 1.25, c[1]);
    const s = T.boxSlot(Math.min(T.boxes.n, 23)), q = T.world(s.x, s.z); dst.look.set(q[0], s.y + 0.3, q[1]);
  };
  K.anim.push(() => { src.refresh(); dst.refresh(); });
  src.refresh(); dst.refresh();
}
