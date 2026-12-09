import { THREE, G, rand, randi, pick, PI, clamp, damp, dampAngle, angDiff, smooth, faNum } from './core.js';
import { M, paint } from './materials.js';
import { box, cyl, cone, pipe, pipeLine, railing, stairs, crate, pallet, barrel, container, addGlow, colBox, colCyl, GEO } from './build.js';
import { ownMat, road, pave, signBoard, tunnel, facadeBuilding } from './zonekit.js';
import { signTexture } from './textures.js';
import { hall } from './halls.js';
import { Kit, truckCabKit } from './kit.js';
import { Humanoid, randomLook, carryItemMesh } from './character.js';
import { staticSteer, aheadOf, someoneAhead, Route } from './cars.js';
import { addEmitter, emit, FX } from './particles.js';
import { spotAt } from './freework.js';
import { Audio } from './audio.js';
import { cityBuilding, doorSystem, shopSign, cityLife, playerCity, cityAction } from './city.js';

// The industrial zone's two new wings, 100 m each side of the old site:
//   west: freight railway with a train that comes out of its own tunnel, a steel foundry with a
//         furnace and a ladle crane, a sawmill, the workers' canteen
//   east: a cold store with docked trucks, a concrete plant whose mixer trucks drive to the
//         building site, a recycling yard with a baler and a magnet crane, a truck depot, a buffet
// Every machine can be run by the player (paid), every product can be carried as free work, and
// fixed crews keep the chains going when the player is elsewhere.

const free = () => G.game && G.game.missions && G.game.missions.free;
const mul = () => (G.game && G.game.missions ? G.game.missions.rewardMul : 1);
const pay = (v, x, y, z) => { const n = Math.round(v * mul()); G.ui.addMoney(n, G.player && G.player.pos); Audio.play('coin'); emit.coin(x, y + 1, z); return n; };
const playerNear = (x, z, r) => G.player && Math.hypot(G.player.pos.x - x, G.player.pos.z - z) < r;

// a visible stock: n of the slots are filled (one instanced mesh)
class Stock {
  constructor(K, geo, mat, slots, n = 0, scale = [1, 1, 1]) {
    this.slots = slots; this.cap = slots.length;
    this.mesh = new THREE.InstancedMesh(geo, mat, this.cap);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(...scale), p = new THREE.Vector3();
    slots.forEach((sl, i) => { e.set(sl[4] || 0, sl[3] || 0, sl[5] || 0); q.setFromEuler(e); p.set(sl[0], sl[1], sl[2]); this.mesh.setMatrixAt(i, m.compose(p, q, s)); });
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.computeBoundingSphere();
    K.add(this.mesh);
    this.set(n);
  }
  set(n) { this.n = clamp(n, 0, this.cap); this.mesh.count = this.n; this.mesh.visible = this.n > 0; }
  add(k = 1) { const a = Math.min(k, this.cap - this.n); this.set(this.n + a); return a; }
  take(k = 1) { const a = Math.min(k, this.n); this.set(this.n - a); return a; }
  get full() { return this.n >= this.cap; }
  get room() { return this.cap - this.n; }
}
// slots on a grid: nx along x, nz along z, ny layers
function grid(x0, y0, z0, nx, nz, ny, dx, dz, dy, ry = 0) {
  const out = [];
  for (let l = 0; l < ny; l++) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) out.push([x0 + i * dx, y0 + l * dy, z0 + j * dz, ry]);
  return out;
}
// unit geometries for the stocks
const unitGeo = {};
function ugeo(kind) {
  if (unitGeo[kind]) return unitGeo[kind];
  let g;
  if (kind === 'freight') g = new THREE.BoxGeometry(0.7, 0.55, 0.6).translate(0, 0.275, 0);
  else if (kind === 'ingot') g = new THREE.BoxGeometry(0.5, 0.12, 0.16).translate(0, 0.06, 0);
  else if (kind === 'plank') g = new THREE.BoxGeometry(0.3, 0.08, 3.6).translate(0, 0.04, 0);
  else if (kind === 'sack') g = new THREE.SphereGeometry(0.5, 10, 6).scale(0.46, 0.2, 0.32).translate(0, 0.1, 0);
  else if (kind === 'bale') g = new THREE.BoxGeometry(1.1, 0.8, 0.8).translate(0, 0.4, 0);
  else g = new THREE.BoxGeometry(1, 1, 1);
  g.userData.shared = true;
  return (unitGeo[kind] = g);
}
const C = {
  crateWood: () => paint(0xa87a4a, 0.85, 0),
  ingot: () => paint(0x9aa2aa, 0.32, 0.85),
  scrap: () => paint(0x6b4a33, 0.9, 0.45),
  rust: () => paint(0x8a4b2a, 0.85, 0.35),
  sack: () => paint(0xd8cdb2, 0.95, 0),
  bale: () => paint(0x4f7a9a, 0.8, 0.1),
  yellow: () => paint(0xf2b705, 0.45, 0.3),
  orange: () => paint(0xe07a10, 0.45, 0.3),
  blue: () => paint(0x1f5f9e, 0.45, 0.35),
  green: () => paint(0x2c7a43, 0.5, 0.3),
  red: () => paint(0xb3261e, 0.5, 0.3),
};
// an emissive material whose glow is driven from code
function glowMat(color, k = 1) { return ownMat(new THREE.MeshStandardMaterial({ color: 0x1a0d05, emissive: color, emissiveIntensity: k, roughness: 0.6 })); }

// a "use" spot the player can run (K.uses, the same list the city's shops use)
function use(K, x, z, r, label, go, y = 0) { K.uses.push({ x, z, y, r, label, go }); }
function workAt(p, x, z, lx, lz, dur, anim, onDone, y = 0) {
  p.startWork({ pos: new THREE.Vector3(x, y, z), look: new THREE.Vector3(lx, y + 1.0, lz), onDone }, dur, anim);
}

// =============================================================================================
export function industryWings(K) {
  K.uses = K.uses || []; K.doors = K.doors || []; K.buildings = K.buildings || [];
  K.stations = K.stations || [];
  K.freeWork = K.freeWork || [];
  K.noSpots = K.noSpots || [];
  const b = K.bounds;
  // the cross road runs the full width now, and each wing gets a few lamps along it
  for (let x = b.x0 + 14; x < b.x1 - 10; x += 22) if (Math.abs(x) > 74) K.roadLamps.push([x, 15.6, PI], [x + 11, 4.4, 0]);
  railway(K);
  foundry(K);
  sawmill(K);
  coldStore(K);
  concretePlant(K);
  recycling(K);
  truckDepot(K);
  canteens(K);
  doorSystem(K);
  K.findUse = (p) => cityAction(K, p);
  // the generic crews have more to do now
  K.workerN = [9, 15];
  K.npcJobs.push(
    { title: 'بازرسی ریل و تراورس', spots: [[-150, -21.2, 'inspect'], [-120, -21.2, 'crouch'], [-96, -21.2, 'inspect'], [-135, -27.3, 'crouch']] },
    { title: 'نظافت سالن ذوب', spots: [[-160, 24, 'clean'], [-142, 22, 'clean'], [-128, 40, 'clean']] },
    { title: 'چیدمان الوار', spots: [[-160, 50, 'crouch'], [-164.5, 64, 'inspect'], [-121, 64, 'crouch']] },
    { title: 'تفکیک ضایعات', spots: [[152, 23.5, 'crouch'], [157, 25, 'inspect'], [131, 42, 'crouch']] },
    { title: 'کنترل سکوی سردخانه', spots: [[85, -21.5, 'inspect'], [93, -21.5, 'panel'], [101.5, -21.5, 'inspect']] },
    { title: 'سرویس کامیون‌ها', spots: [[82.4, 46, 'wrench'], [89.4, 54, 'wrench'], [96.4, 46, 'inspect']] },
    { title: 'نمونه‌برداری بتن', spots: [[121.5, -28.6, 'inspect'], [134.5, -36.5, 'crouch'], [158.2, -46, 'inspect']] },
    { title: 'نگهبانی و گشت', spots: [[-165, 6, 'inspect'], [165, 6, 'inspect'], [-100, -40, 'inspect'], [110, -44, 'inspect']] },
  );
}

// =============================================================================================
// west: freight railway
// =============================================================================================
const RZ = -18, SZ = -24.5;            // main track, siding
const HEAD_STOP = -88, TUN_X = -206, AWAY = TUN_X - 48;   // where the engine stops, the tunnel portal, where it waits
const LOCO_L = 16, WAG_L = 13.5, NW = 4, NF = 3, PLAT_Y = 0.38, PLAT_Z = -16.35;   // four cars: three box wagons and a passenger coach
function railway(K) {
  const B = K.B, b = K.bounds;
  // ballast, sleepers and rails: in the yard and out to the tunnel
  pave(K, M.gravel, -332, -28.6, -84, -13.6, 0.04);
  box(B, M.gravel, 246, 0.1, 4.4, -207, 0, RZ, 0, { cast: false });
  box(B, M.gravel, 76, 0.1, 4.4, -128, 0, SZ, 0, { cast: false });
  const sleeper = M.wood, railM = paint(0x6d6a66, 0.35, 0.85);
  const track = (x0, x1, z) => {
    for (let x = x0 + 0.3; x < x1; x += 0.65) box(B, sleeper, 0.25, 0.1, 2.6, x, 0.1, z, 0, { cast: false });
    for (const s of [-0.72, 0.72]) { box(B, railM, x1 - x0, 0.14, 0.08, (x0 + x1) / 2, 0.2, z + s, 0, { cast: false }); box(B, railM, x1 - x0, 0.03, 0.16, (x0 + x1) / 2, 0.2, z + s, 0, { cast: false }); }
  };
  track(-332, -84.5, RZ); track(-166, -100, SZ);
  K.noTrees = ((f) => (x, z) => (f && f(x, z)) || (x < b.x0 + 4 && Math.abs(z - RZ) < 9) || (x < b.x0 && x > -330 && Math.abs(z - RZ) < 40))(K.noTrees);
  tunnel(K, TUN_X, RZ, -PI / 2, 'تونل راه‌آهن', 30, 124, { w: 8, h: 6.6, rv: 64, hh: 30 });
  // buffer stops
  for (const [x, z] of [[-83.6, RZ], [-99.4, SZ]]) {
    box(B, C.red(), 0.6, 1.3, 3.0, x, 0, z, 0, { col: true });
    for (const s of [-0.75, 0.75]) { box(B, M.hazard, 0.3, 0.3, 0.3, x - 0.4, 0.95, z + s); cyl(B, M.chrome, 0.2, 0.08, x - 0.6, 1.1, z + s, 10); }
  }
  // low freight platform along the main track, against the rail warehouse
  box(B, M.concreteDark, 70, PLAT_Y, -9.5 - PLAT_Z, -123, 0, (PLAT_Z - 9.5) / 2, 0, { col: true });
  box(B, M.hazard, 70, 0.02, 0.3, -123, PLAT_Y, PLAT_Z + 0.15, 0, { cast: false });
  // canopy hung from the warehouse wall
  for (let x = -154; x <= -92; x += 8) { pipe(B, M.darkSteel, x, 8.2, -9.6, x, 6.2, -15.8, 0.08, 6); }
  box(B, M.sheetGrey, 66, 0.18, 7.0, -123, 6.1, -12.9, 0);
  box(B, M.lamp, 40, 0.06, 0.25, -123, 6.02, -13.5, 0, { cast: false });
  // rail warehouse behind the platform: three roller doors that open onto the platform
  const doors = [-142, -127, -112];
  hall(K, { x: -127, z: -3, w: 48, d: 13, h: 9, wall: M.sheetBlue, band: M.sheetRed, bandH: 1.0, floorY: PLAT_Y, front: -1, doors: doors.map((x) => ({ dx: x + 127, w: 4.6, h: 4.6 })), kind: 'rail', name: 'انبار ایستگاه', seed: 11 });
  for (const dx of doors) for (const s of [-2.65, 2.65]) box(B, M.hazard, 0.3, 5.0, 0.2, dx + s, PLAT_Y, -9.62);
  signBoard(K, ['انبار ایستگاه راه‌آهن', 'تخلیه واگن‌ها'], -127, -9.56, PI, 7, 1.6, { bg: '#1d4ea8', y: 6.6, wall: true });
  // the side facing the road: a row of windows and the staff door
  for (let x = -147; x <= -107; x += 8) { box(B, M.darkSteel, 3.3, 1.5, 0.06, x, 4.85, 3.53, 0, { cast: false }); box(B, M.glassDark, 3.0, 1.2, 0.06, x, 5.0, 3.56, 0, { cast: false }); }
  box(B, M.sheetGrey, 1.3, 2.3, 0.08, -120, 0, 3.54, 0, { cast: false });
  box(B, M.chrome, 0.08, 0.06, 0.25, -119.6, 1.05, 3.62, 0, { cast: false });
  box(B, M.darkSteel, 2.2, 0.12, 1.0, -120, 2.6, 4.0);
  box(B, M.concrete, 2.0, 0.16, 1.0, -120, 0, 4.0, 0, { cast: false });
  signBoard(K, ['ورود فقط کارکنان'], -120, 3.6, 0, 1.6, 0.4, { bg: '#2d3a48', y: 2.85 });
  // the passenger stop at the west end of the platform: boarding marks at the coach doors, a sign,
  // benches and a departures board
  for (const x of [HEAD_STOP - LOCO_L - NF * WAG_L - WAG_L / 2 + 4.15, HEAD_STOP - LOCO_L - NF * WAG_L - WAG_L / 2 - 4.15]) {
    box(B, paint(0xffd21a, 0.5, 0.1), 1.6, 0.012, 0.9, x, PLAT_Y, PLAT_Z + 0.75, 0, { cast: false });
    for (let k = 0; k < 3; k++) box(B, M.white, 0.12, 0.014, 0.5, x - 0.4 + k * 0.4, PLAT_Y, PLAT_Z + 0.75, 0, { cast: false });
  }
  signBoard(K, ['سکوی مسافری', 'سوار شدن به قطار'], -151.3, -9.56, PI, 3.6, 1.1, { bg: '#1d4ea8', y: 3.2, wall: true });
  for (const bx of [-158.5, -150.0]) {
    box(B, M.wood, 2.0, 0.07, 0.45, bx, PLAT_Y + 0.45, -10.3);
    box(B, M.wood, 2.0, 0.4, 0.06, bx, PLAT_Y + 0.55, -10.05, 0, { cast: false });
    for (const e of [-0.85, 0.85]) box(B, M.darkSteel, 0.06, 0.45, 0.4, bx + e, PLAT_Y, -10.3);
    colBox(bx, -10.25, 1.0, 0.25, PLAT_Y, PLAT_Y + 0.5);
  }
  {
    const t = signTexture(['حرکت بعدی قطار', 'مقصد: شهر · سکوی ۱'], { bg: '#101418', fg: '#ffb020', w: 512, h: 160 });
    const mat = ownMat(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.5 }), true);
    K.mesh(new THREE.PlaneGeometry(2.4, 0.75), mat, -151.3, 5.0, -9.55, 0, PI, 0, false);
    pipe(B, M.darkSteel, -151.3, 5.4, -9.6, -151.3, 6.1, -9.6, 0.04, 6);
  }
  // a siding with parked tank wagons and a flat wagon with containers
  for (let i = 0; i < 3; i++) tankWagon(K, -160 + i * 14.5, SZ);
  flatWagon(K, -116, SZ);
  // signals
  const sigs = [[-92, -21.2], [-166, -21.2], [-104, -27.8]].map(([x, z]) => signal(K, x, z));
  K.railSignals = sigs;
  for (const [x, z] of [[-92, -21.2], [-166, -21.2], [-104, -27.8]]) K.slot('signal', x + 0.9, z, x, z, { anim: 'panel', dur: 3.2, label: 'تعمیر سیگنال', ly: 1.0, on: (s) => { s.em = addEmitter(() => emit.sparks(x, 1.3, z, 3), 4, x, 1.3, z); }, off: (s) => { if (s.em) s.em.on = false; } });
  // the train
  const T = new FreightTrain(K);
  K.train = T;
  (K.navBlocks || (K.navBlocks = [])).push([-170, -19.7, -84, -16.45]);
  K.noSpots.push([-170, -30, -84, -9]);
  // pallets in front of the warehouse doors take the freight
  const pal = doors.map((dx) => {
    for (const s of [-0.62, 0.62]) pallet(B, dx + s, -10.6, 0);
    const st = new Stock(K, ugeo('freight'), C.crateWood(), grid(dx - 0.62, PLAT_Y + 0.14, -10.6, 2, 1, 4, 1.24, 0, 0.56), randi(1, 4));
    st.x = dx; st.z = -11.9;
    return st;
  });
  // the warehouse crew takes them in while nobody is looking
  K.anim.push((dt) => { for (const s of pal) { s.t = (s.t || 0) + dt; if (s.t > 14) { s.t = 0; if (s.n > 2 && !playerNear(s.x, s.z, 7)) s.take(1); } } });
  // free work: crates out of the wagons onto the pallets
  K.freeWork.push({ id: 'train', title: 'تخلیه قطار باری', desc: 'وقتی قطار به ایستگاه راه‌آهن (غرب) رسید و درها باز شد، صندوق‌ها را از واگن‌ها بردار و روی پالت‌های جلوی درهای انبار ایستگاه بگذار.', payText: '۲۲ سکه هر صندوق', item: 'freight', max: 2,
    picks: T.wagons.map((w, i) => ({ at: () => [w.door()[0], PLAT_Y, w.door()[1]], near: (P) => { const d = w.door(); return T.open && Math.abs(P.x - d[0]) < 2.2 && P.z > PLAT_Z - 0.2 && P.z < PLAT_Z + 2.6; }, label: 'برداشتن صندوق از واگن ' + faNum(i + 1), ready: () => T.open && w.n > 0, take: (n) => w.take(n), giveBack: (n) => w.give(n) })),
    drops: pal.map((s) => ({ ...spotAt(s.x, s.z + 0.2, PLAT_Y, 2.0), label: 'گذاشتن صندوق روی پالت انبار', ready: () => !s.full, wait: 'این پالت پر است؛ پالت کناری را امتحان کن', put: (k, n) => s.add(n), pay: () => 22 })),
    hint: 'صندوق را روی یکی از پالت‌های جلوی درهای انبار ایستگاه بگذار.' });
  // two unloaders work the train when it is in
  for (let k = 0; k < 2; k++) {
    const home = [-128 + k * 8, -13.2];
    K.stations.push({ title: 'باربر ایستگاه راه‌آهن', extra: true, x: home[0], z: home[1], y: PLAT_Y, yaw: PI, plan: { title: 'باربر ایستگاه', next: (w) => {
      if (!T.open) return [{ walk: [home], face: PI }, { anim: 'inspect', dur: rand(3, 6) }, { until: () => T.open, max: 30 }];
      const wg = T.wagons.filter((q) => q.n > 0 && !q.user).sort((a, c) => Math.abs(a.door()[0] - w.pos.x) - Math.abs(c.door()[0] - w.pos.x))[0];
      if (!wg) return [{ dur: 3 }];
      const P = pal.filter((s) => !s.full).sort((a, c) => a.n - c.n)[0];
      if (!P) return [{ anim: 'inspect', dur: 4 }];
      wg.user = w;
      const d = wg.door();
      return [{ walk: [[d[0] + (k ? 0.7 : -0.7), PLAT_Z + 0.75]], face: PI }, { anim: 'panel', dur: 1.0 },
        { fn: (q) => { wg.user = null; if (!wg.take(1)) return false; q.setCarryItem('freight', 1); } },
        { walk: [[P.x + (k ? 0.5 : -0.5), -12.2]], face: 0 }, { anim: 'crouch', dur: 0.7 }, { fn: (q) => { P.add(1); q.setCarryItem(null); } }];
    } } });
  }
}

class Wagon {
  constructor(T, i) { this.T = T; this.i = i; this.n = 0; this.cap = 8; }
  get cx() { return this.T.head - LOCO_L - WAG_L * (this.i + 0.5); }
  door() { return [this.cx, PLAT_Z + 0.9]; }
  take(n) { const a = Math.min(n, this.n); this.n -= a; this.T.sync(); return a; }
  give(n) { this.n = Math.min(this.cap, this.n + n); this.T.sync(); }
}
// diesel engine with four box wagons; it comes out of the tunnel, waits with its doors open
// until it is unloaded (or a while), then backs into the tunnel, and later comes again loaded
class FreightTrain {
  constructor(K) {
    this.K = K;
    const g = this.g = new THREE.Group(); K.add(g);
    this.wagons = [];
    const kit = new Kit();
    // ---- locomotive (front at local x = 0, the train runs along -x behind it)
    const body = paint(0xd2261f, 0.4, 0.4), stripe = paint(0xf2f2ee, 0.5, 0.2), dark = M.darkSteel;
    kit.box(dark, LOCO_L - 0.6, 0.5, 2.7, -LOCO_L / 2, 1.15, 0);                          // frame
    kit.box(body, 10, 2.6, 2.4, -9.1, 2.7, 0);                                           // hood
    kit.box(stripe, 10.02, 0.22, 2.42, -9.1, 2.2, 0);
    kit.box(body, 3.6, 3.3, 2.9, -2.3, 3.05, 0);                                          // cab
    kit.box(M.carGlass, 0.04, 1.0, 2.4, -0.48, 3.75, 0, 0, 0, 0, false);
    for (const s of [-1, 1]) kit.box(M.carGlass, 1.4, 0.9, 0.03, -2.0, 3.7, s * 1.46, 0, 0, 0, false);
    kit.box(dark, 3.7, 0.2, 3.0, -2.3, 4.75, 0);
    kit.box(body, 0.9, 1.3, 2.9, -0.3, 2.05, 0);                                          // nose
    kit.box(M.hazard, 0.06, 0.35, 2.8, 0.17, 1.55, 0);
    for (const s of [-0.85, 0.85]) kit.box(M.lamp, 0.06, 0.24, 0.32, 0.17, 2.35, s, 0, 0, 0, false);
    kit.box(M.lamp, 0.06, 0.3, 0.5, -0.45, 4.55, 0, 0, 0, 0, false);
    for (const x of [-6, -9, -12]) kit.cyl(dark, 0.32, 0.4, x, 4.2, 0, 0, 0, 0, 10);       // exhaust stacks / fans
    for (let k = 0; k < 6; k++) for (const s of [-1, 1]) kit.box(M.black, 0.9, 1.0, 0.03, -5.0 - k * 1.4, 2.9, s * 1.21, 0, 0, 0, false);
    for (const s of [-1, 1]) { kit.box(dark, LOCO_L - 1.6, 0.06, 0.06, -LOCO_L / 2, 2.0, s * 1.45); kit.box(M.plate, 0.6, 0.06, 0.6, -0.9, 1.05, s * 1.2); }
    bogie(kit, -3.2); bogie(kit, -LOCO_L + 3.2);
    kit.box(dark, 0.6, 0.4, 0.4, -LOCO_L + 0.1, 1.05, 0);
    // ---- wagons
    const wb = paint(0x8a3a25, 0.75, 0.25), wr = paint(0x6a2a1a, 0.8, 0.3);
    for (let i = 0; i < NF; i++) {
      const x0 = -LOCO_L - i * WAG_L, cx = x0 - WAG_L / 2;
      kit.box(dark, WAG_L - 0.8, 0.4, 2.7, cx, 1.1, 0);
      const L = WAG_L - 1.0, seg = (L - 2.8) / 2;
      kit.box(M.plate, L, 0.1, 2.9, cx, 1.35, 0);                                         // floor
      kit.box(wb, L, 2.7, 0.08, cx, 2.75, -1.41);                                         // far wall
      for (const e of [-1, 1]) kit.box(wb, 0.08, 2.7, 2.9, cx + e * (L / 2 - 0.04), 2.75, 0);
      for (const e of [-1, 1]) kit.box(wb, seg, 2.7, 0.08, cx + e * (1.4 + seg / 2), 2.75, 1.41);
      kit.box(wb, 2.8, 0.3, 0.08, cx, 3.95, 1.41);                                        // lintel
      kit.box(paint(0x2a2420, 0.95, 0), L - 0.2, 0.02, 2.7, cx, 4.0, 0, 0, 0, 0, false);  // dark ceiling
      kit.box(wr, WAG_L - 0.9, 0.2, 3.0, cx, 4.15, 0);
      for (let k = 0; k < 9; k++) if (Math.abs(k - 4) > 1) for (const s of [-1, 1]) kit.box(wr, 0.12, 2.6, 0.05, cx - (WAG_L - 1.6) / 2 + k * ((WAG_L - 1.6) / 8), 2.7, s * 1.47);
      kit.box(wr, 2.8, 2.6, 0.06, cx, 2.6, -1.48);
      kit.box(dark, WAG_L - 1.0, 0.06, 0.08, cx, 4.0, 1.5);
      bogie(kit, x0 - 2.0); bogie(kit, x0 - WAG_L + 2.0);
      kit.box(dark, 0.9, 0.3, 0.3, x0 - 0.1, 1.05, 0);
      this.wagons.push(new Wagon(this, i));
    }
    this.coach(kit, wb);
    kit.toGroup(g);
    // sliding doors and the crates you can see inside
    this.doors = this.wagons.map((w, i) => { const d = new THREE.Mesh(GEO.box, wr); d.scale.set(2.9, 2.6, 0.08); d.position.set(-LOCO_L - WAG_L * (i + 0.5), 2.65, 1.5); d.userData.x0 = d.position.x; d.castShadow = true; g.add(d); return d; });
    this.stock = this.wagons.map((w, i) => {
      const cx = -LOCO_L - WAG_L * (i + 0.5);
      const st = new THREE.InstancedMesh(ugeo('freight'), C.crateWood(), 8);
      const m = new THREE.Matrix4();
      for (let k = 0; k < 8; k++) st.setMatrixAt(k, m.makeTranslation(cx + (k % 4 - 1.5) * 0.8, 1.4 + (k >= 4 ? 0.56 : 0), ((k >> 1) % 2 ? 0.45 : -0.35)));
      st.computeBoundingSphere();
      st.castShadow = true; g.add(st); return st;
    });
    // driver in the cab
    this.driver = new Humanoid(Object.assign(randomLook(), { helmet: '#f4f4f0' })); this.driver.root.position.set(-1.6, 1.4, -0.55); this.driver.root.rotation.y = PI / 2; g.add(this.driver.root);
    // colliders (one per vehicle, moving with the train)
    this.cols = [{ lx: -LOCO_L / 2, hx: LOCO_L / 2 - 0.1, y1: 4.8 }, ...this.wagons.map((w, i) => ({ lx: -LOCO_L - WAG_L * (i + 0.5), hx: WAG_L / 2 - 0.45, y1: 4.25 })), { lx: this.cx, hx: WAG_L / 2 - 0.45, y1: 4.4 }]
      .map((c) => { const k = colBox(0, RZ, c.hx, 1.47, 0.3, c.y1); k.dyn = true; k.lx = c.lx; return k; });
    this.head = AWAY; this.v = 0; this.state = 'away'; this.t = rand(6, 14); this.open = false; this.doorK = 0; this.cDoorK = 0; this.departT = null; this.hold = 0;
    this.boarding(K);
    this.load();
    g.position.set(this.head, 0.34, RZ);
    this.place();
    K.anim.push((dt, t) => this.update(dt, t));
  }
  // ---- the passenger coach at the back: two sliding doors on the platform side, seats in bays
  // facing each other, luggage racks and ceiling lights. The roof (and ceiling) come off for the
  // camera while you ride.
  coach(kit) {
    const cx = this.cx = -LOCO_L - NF * WAG_L - WAG_L / 2, L = WAG_L - 1.0, H0 = 1.4, H1 = 3.95, dark = M.darkSteel;
    const cream = paint(0xece6d4, 0.5, 0.12), blue = paint(0x1d4f9c, 0.42, 0.3);
    const seatM = paint(0x2b5bb0, 0.85, 0.02), seatB = paint(0x22489a, 0.85, 0.02), floorM = paint(0x5d6166, 0.9, 0.05);
    const x0 = cx - L / 2, x1 = cx + L / 2, DW = 1.3, ZW = 1.43;
    this.H0 = H0;
    kit.box(dark, WAG_L - 0.8, 0.4, 2.7, cx, 1.1, 0);
    kit.box(floorM, L, 0.1, 2.86, cx, H0 - 0.05, 0);
    kit.box(paint(0x3a3d42, 0.9, 0.05), 0.5, 0.012, 2.6, cx, H0 + 0.006, 0, 0, 0, 0, false);
    this.cDoors = [cx + 4.15, cx - 4.15];
    const band = (za, xa, xb) => {
      const w = xb - xa, m = (xa + xb) / 2; if (w < 0.05) return;
      kit.box(cream, w, 0.9, 0.08, m, H0 + 0.45, za);
      kit.box(cream, w, 0.6, 0.08, m, H1 - 0.3, za);
      kit.box(blue, w + 0.01, 0.18, 0.1, m, H0 + 0.8, za);
      kit.box(blue, w + 0.01, 0.06, 0.1, m, H1 - 0.62, za);
      kit.box(M.carGlass, w, 1.05, 0.03, m, H0 + 1.42, za, 0, 0, 0, false);
      for (let x = xa + 0.06; x < xb; x += 1.7) kit.box(cream, 0.12, 1.05, 0.09, x, H0 + 1.42, za);
      kit.box(cream, 0.12, 1.05, 0.09, xb - 0.06, H0 + 1.42, za);
    };
    band(-ZW, x0, x1);
    const [d1, d2] = this.cDoors;
    band(ZW, x0, d2 - DW / 2); band(ZW, d2 + DW / 2, d1 - DW / 2); band(ZW, d1 + DW / 2, x1);
    for (const d of this.cDoors) {
      kit.box(cream, DW + 0.02, H1 - 3.55, 0.08, d, (3.55 + H1) / 2, ZW);
      for (const e of [-1, 1]) kit.box(blue, 0.08, 2.2, 0.12, d + e * (DW / 2 + 0.04), H0 + 1.1, ZW);
      // fold-out steps down to the low platform
      kit.box(M.plate, DW - 0.1, 0.05, 0.34, d, 0.98, ZW + 0.12); kit.box(M.plate, DW - 0.1, 0.05, 0.3, d, 0.55, ZW + 0.2);
      for (const e of [-1, 1]) kit.box(dark, 0.04, 0.9, 0.3, d + e * (DW / 2 - 0.07), 0.78, ZW + 0.16);
      for (const e of [-1, 1]) kit.rod(M.chrome, d + e * (DW / 2 + 0.12), H0 + 0.2, ZW + 0.1, d + e * (DW / 2 + 0.12), H0 + 1.6, ZW + 0.1, 0.022, 6);
    }
    for (const e of [-1, 1]) {
      const xe = e > 0 ? x1 - 0.04 : x0 + 0.04;
      kit.box(cream, 0.08, H1 - H0, 2.9, xe, (H0 + H1) / 2, 0);
      kit.box(dark, 0.1, 2.0, 0.9, xe + e * 0.03, H0 + 1.0, 0);   // gangway door
      kit.box(paint(0x222428, 0.95, 0), 0.5, 2.3, 1.3, xe + e * 0.3, H0 + 1.15, 0);   // bellows
    }
    // seats: bays of four between the doors, a row at each end; luggage racks over the windows
    this.seats = [];
    const seat = (sx, f) => {
      for (const sz of [-0.82, 0.82]) {
        kit.box(dark, 0.42, 0.36, 0.8, sx, H0 + 0.18, sz);
        kit.box(seatM, 0.5, 0.12, 0.96, sx, H0 + 0.41, sz);
        kit.box(seatB, 0.1, 0.78, 0.96, sx - f * 0.27, H0 + 0.86, sz, 0, 0, f * 0.1);
        kit.box(paint(0xf2f2ee, 0.6, 0.02), 0.11, 0.18, 0.5, sx - f * 0.3, H0 + 1.2, sz, 0, 0, f * 0.1, false);
        for (const k of [-0.24, 0.24]) this.seats.push({ x: sx + f * 0.42, z: sz + k, yaw: f > 0 ? PI / 2 : -PI / 2, sx, taken: false });
      }
    };
    seat(cx - 2.6, 1); seat(cx - 0.85, -1); seat(cx + 0.85, 1); seat(cx + 2.6, -1);
    seat(x0 + 0.5, 1); seat(x1 - 0.5, -1);
    for (const bx of [cx - 1.72, cx + 1.72]) for (const sz of [-1, 1]) { kit.box(M.wood, 0.62, 0.04, 0.36, bx, H0 + 0.72, sz * 1.2); kit.box(dark, 0.05, 0.3, 0.05, bx, H0 + 0.55, sz * 1.36); }
    for (const sz of [-1, 1]) { kit.box(M.chrome, L - 0.4, 0.03, 0.34, cx, H1 - 0.5, sz * 1.18); kit.rod(M.chrome, x0 + 0.2, H1 - 0.46, sz * 1.02, x1 - 0.2, H1 - 0.46, sz * 1.02, 0.015, 6); }
    bogie(kit, cx + WAG_L / 2 - 2.0); bogie(kit, cx - WAG_L / 2 + 2.0);
    kit.box(dark, 0.9, 0.3, 0.3, cx + WAG_L / 2 - 0.1, 1.05, 0);
    // roof and ceiling: their own mesh, hidden while you are aboard
    const rk = new Kit();
    rk.box(paint(0xdcd8cc, 0.7, 0.02), L - 0.1, 0.03, 2.8, cx, H1 - 0.02, 0, 0, 0, 0, false);
    rk.box(M.lamp, L - 1.2, 0.03, 0.22, cx, H1 - 0.05, 0, 0, 0, 0, false);
    rk.box(paint(0xb9bcc0, 0.55, 0.4), L + 0.2, 0.14, 3.0, cx, H1 + 0.07, 0);
    const roofArc = new THREE.CylinderGeometry(1.0, 1.0, 1, 18, 1, false, -1.0, 2.0); roofArc.rotateZ(PI / 2);
    rk.put(roofArc, paint(0xb9bcc0, 0.55, 0.4), cx, H1 + 0.02, 0, 0, 0, 0, L + 0.2, 0.32, 1.52);
    rk.box(paint(0x8f959b, 0.5, 0.5), 3.2, 0.36, 1.5, cx, H1 + 0.42, 0);
    for (const k of [-1, 1]) rk.cyl(M.darkSteel, 0.32, 0.06, cx + k * 0.8, H1 + 0.62, 0, 0, 0, 0, 12);
    this.roofG = new THREE.Group(); rk.toGroup(this.roofG); this.g.add(this.roofG);
    // sliding doors (outside the body, they slide back along it)
    const dm = paint(0x1d4f9c, 0.42, 0.3);
    this.cDoorM = this.cDoors.map((d) => {
      const m = new THREE.Group(); m.position.set(d, 0, ZW + 0.07); this.g.add(m);
      const k2 = new Kit();
      k2.box(dm, DW, 2.25, 0.05, 0, H0 + 1.12, 0); k2.box(M.carGlass, 0.9, 0.8, 0.02, 0, H0 + 1.6, 0.02, 0, 0, 0, false);
      k2.box(M.hazard, DW, 0.06, 0.06, 0, H0 + 0.05, 0.02); k2.toGroup(m);
      m.userData.x0 = d; return m;
    });
    // a few passengers already aboard
    const n = G.quality === 'low' ? 1 : 3;
    this.riders = [];
    for (let i = 0; i < n; i++) {
      const st = this.seats[[2, 9, 17, 22][i]]; st.taken = true;
      const h = new Humanoid(randomLook()); h.root.position.set(st.x, H0, st.z); h.root.rotation.y = st.yaw; this.g.add(h.root);
      this.riders.push({ h, ph: rand(0, 6) });
    }
  }
  // boarding: from the platform at either coach door while the train stands at it
  boarding(K) {
    this.doorUses = this.cDoors.map((d, k) => {
      const u = { x: 0, z: PLAT_Z + 0.9, y: PLAT_Y, r: 2.0, label: (p) => (this.standing() && !this.rider ? 'سوار قطار مسافری شدن' : null), go: (p) => this.board(p, k) };
      K.uses.push(u); return u;
    });
    // the camera looks in through the open roof while you ride
    K.camInside = ((f) => (p) => { const on = !!(p.perch && p.perch.train === this); this.roofG.visible = !on; return on || (f ? f(p) : false); })(K.camInside);
  }
  standing() { return (this.state === 'unload' || (this.state === 'doors' && this.cDoorK > 0.6)) && this.head === HEAD_STOP; }
  dest() {
    const zs = G.game.zones, nd = G.save.nextDest;
    if (nd != null && nd !== G.zoneIndex && zs[nd]) return nd;
    const city = zs.findIndex((z) => z.id === 'city');
    return city >= 0 ? city : (G.zoneIndex + 1) % zs.length;
  }
  board(p, k) {
    const ui = G.ui;
    if (p.carry.n > 0) { ui.toast('با بار در دست نمی‌شود سوار قطار شد. اول بار را بگذار.', '', null, 3000); Audio.play('deny'); return; }
    if (!this.standing()) return;
    const d = this.cDoors[k];
    let best = null, bd = 1e9;
    for (const st of this.seats) { if (st.taken) continue; const q = Math.abs(st.x - d) + Math.abs(st.z) * 0.3; if (q < bd) { bd = q; best = st; } }
    if (!best) { ui.toast('همه صندلی‌های قطار پر است!', '', null, 2500); return; }
    p.cancelWork(); p.emote = null; p.vel.set(0, 0, 0);
    best.taken = true; this.seat = best; this.rider = p; this.door = k;
    p.perch = { x: 0, y: 0, z: 0, yaw: best.yaw, train: this, lock: false, out: { x: 0, y: PLAT_Y, z: PLAT_Z + 1.2, yaw: 0 }, onLeave: () => this.leave() };
    this.follow();
    if (this.state === 'unload') this.departT = 12;
    this.destI = this.dest();
    Audio.play('sit', 0.7); Audio.play('radio');
    ui.toast('سوار قطار شدی! ۱۲ ثانیه دیگر به سمت «' + G.game.zones[this.destI].name + '» حرکت می‌کند. برای پیاده شدن دکمهٔ «پیاده شدن از قطار» را بزن.', 'good', 'قطار', 6000);
  }
  leave() { if (this.seat) this.seat.taken = false; this.seat = null; this.rider = null; this.departT = null; }
  // the player's seat, in the world, as the train moves
  follow() {
    const P = this.rider && this.rider.perch;
    if (!P || P.train !== this) { if (this.rider) this.leave(); return; }
    const st = this.seat, g = this.g;
    P.x = g.position.x + st.x; P.y = g.position.y + this.H0; P.z = g.position.z + st.z; P.yaw = st.yaw;
    P.lock = !this.standing();
    this.rider.pos.set(P.x, P.y, P.z); this.rider.root.position.copy(this.rider.pos);
    const d = this.cDoors[this.door];
    P.out.x = g.position.x + d; P.out.z = PLAT_Z + 1.2;
  }
  // the near part of the call button: is (x, z) at the station or by the train?
  near(q) {
    if (this.rider) return true;
    if (q.x > -180 && q.x < -78 && q.z > -32 && q.z < -2) return true;
    return this.state !== 'away' && q.x < this.head + 8 && q.x > this.head - LOCO_L - NW * WAG_L - 8 && Math.abs(q.z - RZ) < 12;
  }
  // the call button by the train: one that is away comes now, one leaving comes back, one standing waits
  recall() {
    const say = (t, k = 'radio') => { Audio.play('radio'); G.ui.toast(t, k, 'بی‌سیم قطار', 4200); };
    switch (this.state) {
      case 'away': this.t = 0; say('قطار از تونل بیرون می‌آید؛ چند لحظه دیگر به سکوی ایستگاه راه‌آهن می‌رسد.', 'good'); return;
      case 'in': say('قطار دارد به سکو می‌رسد. کنار سکو منتظر باش.'); return;
      case 'doors': case 'unload': this.t = 0; this.hold = 120; say('قطار در ایستگاه منتظرت می‌ماند. از در واگن مسافری سوار شو!', 'good'); return;
      case 'close': if (this.rider) return; this.state = 'doors'; this.hold = 120; say('راننده درهای قطار را دوباره باز کرد. زود سوار شو!', 'good'); return;
      case 'out':
        if (this.rider) { say('داری با قطار می‌روی!'); return; }
        this.state = 'in'; this.hold = 120; Audio.near('horn', this.head, RZ, 140);
        say('راننده قطار صدایت را شنید و دارد به سکو برمی‌گردد.', 'good'); return;
    }
  }
  load() { for (const w of this.wagons) w.n = w.cap; this.sync(); }
  sync() { this.wagons.forEach((w, i) => { this.stock[i].count = w.n; }); }
  get left() { return this.wagons.reduce((a, w) => a + w.n, 0); }
  place() {
    this.g.position.x = this.head;
    for (const k of this.cols) k.x = this.head + k.lx;
  }
  // someone on the track ahead (or behind, when it backs out)?
  blocked(dir) {
    const x0 = dir > 0 ? this.head : this.head - LOCO_L - NW * WAG_L;
    const chk = (P) => Math.abs(P.z - RZ) < 1.75 && P.y < 2.4 && (dir > 0 ? P.x > x0 && P.x < x0 + 9 : P.x < x0 && P.x > x0 - 9);
    if (G.player && !G.player.seated && chk(G.player.pos)) return true;
    return G.npcs.some((w) => !w.seated && chk(w.pos));
  }
  update(dt, t) {
    const S = this.K.railSignals;
    switch (this.state) {
      case 'away': // waiting in the tunnel, loaded
        this.t -= dt; if (this.t <= 0) { this.state = 'in'; this.load(); Audio.near('horn', TUN_X, RZ, 160); }
        break;
      case 'in': { // come in and brake to the stop
        const left = HEAD_STOP - this.head;
        let want = Math.min(8, Math.sqrt(Math.max(0, 2 * 0.9 * left)) + 0.15);
        if (this.blocked(1)) { want = 0; if (G.t > (this.hornT || 0)) { this.hornT = G.t + 4; Audio.near('horn', this.head, RZ, 70); } }
        this.v = want < this.v ? Math.max(want, this.v - 3 * dt) : Math.min(want, this.v + 0.8 * dt);
        this.head = Math.min(HEAD_STOP, this.head + this.v * dt);
        if (left < 0.02) { this.head = HEAD_STOP; this.v = 0; this.state = 'doors'; this.t = 0; Audio.near('hydraulic', this.head - 40, RZ, 50); }
        break;
      }
      case 'doors': this.doorK = Math.min(1, this.doorK + dt / 2.5); if (this.doorK >= 1) { this.open = true; this.state = 'unload'; this.t = 0; } break;
      case 'unload': { // waits until it is empty, or 4 minutes (longer when called); with a passenger aboard it leaves soon
        this.t += dt; this.hold = Math.max(0, this.hold - dt);
        const go = this.rider ? (this.departT != null && (this.departT -= dt) <= 0) : this.hold <= 0 && ((this.left === 0 && this.t > 6) || this.t > 240);
        if (go) { this.open = false; this.state = 'close'; Audio.near('hydraulic', this.head - 40, RZ, 50); if (this.rider) { Audio.play('horn'); G.ui.toast('درها بسته شد؛ قطار حرکت می‌کند...', 'radio', 'قطار', 3000); } }
        break;
      }
      case 'close': this.doorK = Math.max(0, this.doorK - dt / 2.5); if (this.doorK <= 0) { this.state = 'out'; this.t = 0; Audio.near('horn', this.head, RZ, 120); } break;
      case 'out': { // back into the tunnel
        let want = this.blocked(-1) ? 0 : 7;
        this.v = want < this.v ? Math.max(want, this.v - 3 * dt) : Math.min(want, this.v + 0.6 * dt);
        this.head -= this.v * dt;
        if (this.head <= AWAY) { this.head = AWAY; this.v = 0; this.state = 'away'; this.t = rand(40, 70); }
        // a passenger aboard: once the coach is in the tunnel the trip goes on to the destination
        if (this.rider && !this.gone && this.head + this.cx < TUN_X - 12) {
          this.gone = true;
          const di = this.destI != null ? this.destI : this.dest();
          G.game.rideTo(di, 'با قطار به «' + G.game.zones[di].name + '» رسیدی. سفر خوبی بود!');
        }
        break;
      }
    }
    this.place();
    this.follow();
    this.cDoorK = this.doorK;
    for (const m of this.cDoorM) m.position.x = m.userData.x0 + smooth(this.cDoorK) * 1.3;
    for (const r of this.riders) r.h.update(dt, { sit: 1, grounded: true, lookYaw: Math.sin(t * 0.25 + r.ph) * 0.6 });
    if (this.rider) { const P = this.rider.perch; if (P) this.rider.sway = Math.sin(t * 7.3) * this.v * 0.004; }
    for (const u of this.doorUses) u.x = this.head + this.cDoors[this.doorUses.indexOf(u)];
    // wheels turn, doors slide, the engine idles
    for (const d of this.doors) { d.position.x = d.userData.x0 + this.doorK * 2.85; d.position.z = 1.5 + Math.min(1, this.doorK * 6) * 0.06; }
    this.driver.update(dt, { sit: 1, drive: true, grounded: true, lookYaw: Math.sin(t * 0.3) * 0.5 });
    if ((this.v > 0.2 || this.state === 'unload') && this.head - 9 > TUN_X + 2) { this.smT = (this.smT || 0) - dt; if (this.smT <= 0) { this.smT = this.v > 1 ? 0.12 : 0.45; emit.smoke(this.head - 9, 4.9, RZ, 0.7); } }
    // signals: green while the train moves in or out, red otherwise
    if (S) { const go = this.state === 'in' || this.state === 'out'; for (const s of S) s(go); }
  }
}
function bogie(kit, x) {
  kit.box(M.darkSteel, 2.6, 0.35, 2.2, x, 0.75, 0);
  for (const dx of [-0.75, 0.75]) for (const s of [-0.72, 0.72]) { kit.cyl(M.black, 0.46, 0.14, x + dx, 0.46, s, PI / 2, 0, 0, 14); kit.cyl(M.chrome, 0.2, 0.16, x + dx, 0.46, s, PI / 2, 0, 0, 10); }
  for (const s of [-1.05, 1.05]) kit.cyl(M.darkSteel, 0.14, 0.4, x, 0.85, s, 0, 0, 0, 8);
}
function tankWagon(K, x, z) {
  const B = K.B, k = new Kit();
  k.box(M.darkSteel, 13, 0.4, 2.6, 0, 1.1, 0);
  k.cyl(M.white, 1.35, 12, 0, 2.75, 0, 0, 0, PI / 2, 20);
  for (const s of [-1, 1]) k.sph(M.white, 1.35, s * 6, 2.75, 0);
  k.cyl(M.darkSteel, 0.4, 0.3, 0, 4.15, 0, 0, 0, 0, 12);
  k.box(paint(0x1f5f9e, 0.5, 0.3), 12.02, 0.4, 2.72, 0, 2.75, 0);
  bogie(k, -4.4); bogie(k, 4.4);
  k.toBatch(B, x, 0.34, z, 0);
  colBox(x, z, 6.6, 1.4, 0.3, 4.2);
}
function flatWagon(K, x, z) {
  const k = new Kit();
  k.box(M.darkSteel, 14, 0.5, 2.7, 0, 1.15, 0);
  bogie(k, -4.8); bogie(k, 4.8);
  k.toBatch(K.B, x, 0.34, z, 0);
  container(K.B, paint(0x2c7a43, 0.5, 0.4), x - 3.3, 1.75, z, 0);
  container(K.B, paint(0x1f5f9e, 0.5, 0.4), x + 3.3, 1.75, z, 0);
  colBox(x, z, 7, 1.4, 0.3, 4.4);
}
function signal(K, x, z) {
  const B = K.B;
  cyl(B, M.darkSteel, 0.09, 4.2, x, 0, z, 8); colCyl(x, z, 0.2, 0, 4.2);
  box(B, M.darkSteel, 0.6, 0.6, 0.6, x, 0, z);
  box(B, M.black, 0.45, 1.1, 0.3, x, 4.0, z);
  const red = K.mesh(new THREE.SphereGeometry(0.12, 10, 8), glowMat(0xff2010, 2.2), x + 0.18, 4.8, z, 0, 0, 0, false);
  const grn = K.mesh(new THREE.SphereGeometry(0.12, 10, 8), glowMat(0x20ff60, 2.2), x + 0.18, 4.3, z, 0, 0, 0, false);
  return (go) => { red.material.emissiveIntensity = go ? 0.05 : 2.4; grn.material.emissiveIntensity = go ? 2.4 : 0.05; };
}

// =============================================================================================
// west: steel foundry (scrap -> furnace -> ladle crane -> ingot moulds -> rack -> flatbed)
// =============================================================================================
const FD = { x0: -166, x1: -120, z0: 18, z1: 44, h: 15 };
function foundry(K) {
  const B = K.B, { x0, x1, z0, z1, h } = FD, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const wall = paint(0x76808c, 0.7, 0.35), t = 0.4;
  // walls: back, west, east with a wide opening to the scrap yard; the front is open on columns
  box(B, wall, x1 - x0, h, t, cx, 0, z1 - t / 2, 0, { col: true });
  box(B, wall, t, h, z1 - z0, x0 + t / 2, 0, cz, 0, { col: true });
  box(B, wall, t, h, 4, x1 - t / 2, 0, z0 + 2, 0, { col: true });
  box(B, wall, t, h, z1 - 34, x1 - t / 2, 0, (z1 + 34) / 2, 0, { col: true });
  box(B, wall, t, h - 7, 34 - 22, x1 - t / 2, 7, 28, 0);
  for (let x = x0 + 0.3; x <= x1 - 0.3; x += 7.6) { box(B, M.darkSteel, 0.5, h, 0.5, x, 0, z0 + 0.25, 0, { col: true }); }
  box(B, wall, x1 - x0, 4, t, cx, h - 4, z0 + 0.2);
  box(B, M.sheetGrey, x1 - x0 + 1, 0.4, z1 - z0 + 1, cx, h, cz);
  for (let i = 0; i < 5; i++) box(B, M.glass, 3, 0.1, z1 - z0 - 6, x0 + 5 + i * 9, h + 0.4, cz, 0, { cast: false });
  for (let i = 0; i < 3; i++) { cyl(B, M.darkSteel, 0.8, 3, x0 + 8 + i * 14, h + 0.4, z1 - 5, 12); addEmitter(() => emit.smoke(x0 + 8 + i * 14, h + 3.6, z1 - 5, 1.4), 1.2, x0 + 8 + i * 14, h + 3.6, z1 - 5); }
  pave(K, paint(0x4a4a4c, 0.95, 0), x0, z0, x1, z1, 0.02);
  // high-bay lamps under the roof
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
    const lx = x0 + 5 + i * 9, lz = z0 + 5 + j * 8.5;
    pipe(B, M.darkSteel, lx, h - 0.05, lz, lx, h - 1.3, lz, 0.03, 4);
    cone(B, M.darkSteel, 0.62, 0.2, 0.5, lx, h - 1.75, lz, 12);
    cyl(B, M.lamp, 0.5, 0.04, lx, h - 1.79, lz, 12, { cast: false });
  }
  signBoard(K, ['کارخانه ذوب فولاد', 'کوره قوس الکتریکی'], cx, z0 - 0.04, PI, 8, 1.8, { bg: '#8a3a00', y: h - 3.2, wall: true });
  // ---- furnace on its plinth
  const fx = -155, fz = 35, fr = 2.6;
  box(B, M.concreteDark, 9, 1.2, 9, fx, 0, fz, 0, { col: true });
  stairs(B, fx + 2, fz - 6.3, 0, 1.6, 1.2);
  railing(B, fx - 4.5, fz - 4.5, fx + 1.1, fz - 4.5, 1.2); railing(B, fx + 2.9, fz - 4.5, fx + 4.5, fz - 4.5, 1.2);
  cyl(B, paint(0x3d4248, 0.6, 0.6), fr, 3, fx, 1.2, fz, 24, { col: true });
  cyl(B, M.darkSteel, fr + 0.15, 0.3, fx, 1.2, fz, 24);
  cone(B, paint(0x2e3236, 0.6, 0.6), fr + 0.1, 1.0, 1.0, fx, 4.2, fz, 24);
  for (let i = 0; i < 3; i++) { const a = i * 2.094; const ex = fx + Math.cos(a) * 0.8, ez = fz + Math.sin(a) * 0.8; cyl(B, paint(0x22262a, 0.3, 0.8), 0.24, 4.2, ex, 4.6, ez, 10); pipe(B, M.black, ex, 8.4, ez, fx + 4, 9.5, fz - 3 + i, 0.1, 6); }
  box(B, M.darkSteel, 2.6, 0.35, 0.7, fx + fr + 1.1, 2.75, fz, 0);                       // launder from the tap hole
  box(B, M.darkSteel, 2.6, 0.25, 0.08, fx + fr + 1.1, 3.0, fz - 0.36); box(B, M.darkSteel, 2.6, 0.25, 0.08, fx + fr + 1.1, 3.0, fz + 0.36);
  const glow = glowMat(0xff6a10, 1.4);
  const ring = K.mesh(new THREE.CylinderGeometry(fr + 0.02, fr + 0.02, 0.12, 24, 1, true), glow, fx, 4.17, fz, 0, 0, 0, false);
  const gl = addGlow(K.group, fx, 4.4, fz, 7, 0xff7a20); ownMat(gl.material);
  const em = addEmitter(() => emit.sparks(fx + rand(-1, 1), 4.6, fz + rand(-1, 1), 2), 5, fx, 4.6, fz, { range: 60 });
  // charging bin: the scrap level rises with the charge
  const binX = -148, binZ = 29.4;
  box(B, M.darkSteel, 2.6, 0.12, 2.0, binX, 0, binZ, 0);
  for (const [w, d, ox, oz] of [[2.6, 0.1, 0, -0.95], [2.6, 0.1, 0, 0.95], [0.1, 2.0, -1.25, 0], [0.1, 2.0, 1.25, 0]]) box(B, C.yellow(), w, 1.2, d, binX + ox, 0, binZ + oz, 0);
  colBox(binX, binZ, 1.3, 1.0, 0, 1.2);
  const fill = K.mesh(GEO.box, C.scrap(), binX, 0.2, binZ, 0, 0, 0, true); fill.scale.set(2.4, 0.1, 1.8);
  signBoard(K, ['سطل شارژ کوره'], binX, binZ - 1.05, PI, 2.4, 0.5, { bg: '#2d3a48', y: 1.3 });
  // ---- casting bed: eight open ingot moulds, each filled on its own and cooling on its own
  const mx = -134, mz = 36, NM = 8, MW = 0.64, MD = 1.9, MY = 0.8, MDEEP = 0.16;
  box(B, M.concreteDark, 9.4, MY - 0.12, 3.4, mx, 0, mz, 0, { col: true });
  const iron = paint(0x2a2c30, 0.55, 0.75), ironE = paint(0x3a3c40, 0.5, 0.7);
  const moulds = [];
  for (let i = 0; i < NM; i++) {
    const x = mx - 3.85 + i * 1.1;
    box(B, iron, MW + 0.24, 0.12, MD + 0.24, x, MY - 0.12, mz, 0);
    for (const e of [-1, 1]) { box(B, ironE, 0.12, MDEEP + 0.02, MD + 0.24, x + e * (MW / 2 + 0.06), MY, mz, 0); box(B, ironE, MW, MDEEP + 0.02, 0.12, x, MY, mz + e * (MD / 2 + 0.06), 0); }
    const mat = ownMat(new THREE.MeshStandardMaterial({ color: 0x2c2e32, emissive: 0xff6a10, emissiveIntensity: 0, roughness: 0.45, metalness: 0.6 }));
    const top = K.mesh(GEO.box, mat, x, MY, mz, 0, 0, 0, false); top.scale.set(MW - 0.02, 0.01, MD - 0.02); top.visible = false;
    moulds.push({ x, top, mat, f: 0, age: 999 });
  }
  colBox(mx, mz, 4.7, 1.7, 0, MY + MDEEP);
  const coolCol = new THREE.Color(), HOT = new THREE.Color(0xfff0b0), MID = new THREE.Color(0xff6a10), DULL = new THREE.Color(0x7a1400);
  const cool = (m, dt) => {
    if (!m.top.visible) return;
    m.age += dt;
    const k = clamp(m.age / 26, 0, 1);
    if (k < 0.35) coolCol.copy(HOT).lerp(MID, k / 0.35); else coolCol.copy(MID).lerp(DULL, (k - 0.35) / 0.65);
    m.mat.emissive.copy(coolCol); m.mat.emissiveIntensity = 2.8 * Math.pow(1 - k, 1.4) + 0.04;
    m.mat.color.setHex(k > 0.9 ? 0x4a4d52 : 0x2c2e32);
    if (k < 0.6 && Math.random() < dt * (1 - k) * 0.7) emit.steam(m.x, MY + 0.3, mz + rand(-0.6, 0.6), 0.1);
  };
  const setFill = (m, f) => { m.f = f; m.top.visible = f > 0.01; const hgt = Math.max(0.01, MDEEP * f); m.top.scale.y = hgt; m.top.position.y = MY - 0.02 + hgt / 2; };
  const rackX = -130, rackZ = 24;
  box(B, M.darkSteel, 3.2, 0.9, 1.6, rackX, 0, rackZ, 0, { col: true });
  const rack = new Stock(K, ugeo('ingot'), C.ingot(), grid(rackX - 1.15, 0.9, rackZ - 0.45, 4, 3, 2, 0.75, 0.45, 0.13), 6);
  signBoard(K, ['شمش‌های آماده'], rackX, rackZ - 0.85, PI, 2.2, 0.5, { bg: '#2d3a48', y: 1.25 });
  // ---- overhead crane with the ladle
  for (const rz of [26, 42]) box(B, M.darkSteel, x1 - x0 - 1, 0.6, 0.5, cx, 11, rz, 0);
  const crane = new THREE.Group(); K.add(crane);
  const ck = new Kit();
  ck.box(C.yellow(), 1.0, 1.0, 16.6, 0, 11.9, 34);
  ck.box(C.yellow(), 1.0, 0.8, 16.6, 1.8, 11.9, 34);
  for (const rz of [26, 42]) ck.box(M.darkSteel, 3.2, 0.8, 0.9, 0.9, 11.6, rz);
  ck.box(M.hazard, 2.9, 0.5, 0.2, 0.9, 11.2, 34 - 8.3);
  ck.toGroup(crane);
  const trolley = new THREE.Group(); crane.add(trolley); trolley.position.set(0.9, 12.4, fz);
  const tk = new Kit(); tk.box(M.darkSteel, 2.6, 0.9, 2.2, 0, 0, 0); tk.box(C.orange(), 2.2, 0.5, 1.8, 0, 0.6, 0);
  for (const e of [-0.5, 0.5]) tk.cyl(M.darkSteel, 0.35, 1.9, e, -0.2, 0, PI / 2, 0, 0, 12);
  tk.toGroup(trolley);
  const cables = new THREE.Group(); trolley.add(cables);
  for (const e of [-0.32, 0.32]) { const c = new THREE.Mesh(GEO.box, M.chain); c.position.x = e; c.castShadow = false; cables.add(c); }
  // the ladle: a hook block on the ropes, a bail down to the trunnions, and the refractory-lined pot
  // that turns on its trunnions to pour over its lip (the lip is on the -x side)
  const ladle = new THREE.Group(); trolley.add(ladle);
  const lk = new Kit(), shell = paint(0x3a3e44, 0.7, 0.55), lining = paint(0x8a4a2a, 0.95, 0), PIV = 0.7;
  lk.box(C.yellow(), 0.9, 0.45, 0.5, 0, 1.75, 0); lk.cyl(M.darkSteel, 0.3, 0.5, 0, 1.4, 0, PI / 2, 0, 0, 12);
  lk.box(M.darkSteel, 0.24, 0.16, 2.95, 0, 1.4, 0);
  for (const e of [-1, 1]) lk.box(M.darkSteel, 0.24, 2.1, 0.14, 0, 0.35, e * 1.4);
  lk.toGroup(ladle);
  const pot = new THREE.Group(); pot.position.y = -PIV; ladle.add(pot);
  const pk = new Kit();
  const body = new THREE.CylinderGeometry(1.22, 1.02, 1.8, 22, 1, true);
  pk.put(body, shell, 0, PIV - 0.9, 0, 0, 0, 0, 1, 1, 1);
  pk.put(new THREE.CylinderGeometry(1.12, 0.94, 1.7, 22, 1, true).scale(-1, 1, 1), lining, 0, PIV - 0.88, 0, 0, 0, 0, 1, 1, 1, false);
  pk.cyl(shell, 1.03, 0.08, 0, PIV - 1.8, 0, 0, 0, 0, 22);
  pk.put(new THREE.TorusGeometry(1.18, 0.07, 6, 26), M.darkSteel, 0, PIV, 0, PI / 2, 0, 0, 1, 1, 1);
  for (const yy of [-0.3, -1.2]) pk.put(new THREE.TorusGeometry(1.2 - (0.3 - yy) * 0.07, 0.05, 6, 26), M.darkSteel, 0, PIV + yy, 0, PI / 2, 0, 0, 1, 1, 1);
  for (const e of [-1, 1]) { pk.cyl(M.darkSteel, 0.16, 0.34, 0, 0, e * 1.3, PI / 2, 0, 0, 10); pk.box(M.darkSteel, 0.5, 0.5, 0.2, 0, 0, e * 1.18); }
  pk.box(shell, 0.4, 0.16, 0.5, -1.3, PIV - 0.02, 0); pk.box(lining, 0.42, 0.04, 0.34, -1.3, PIV + 0.05, 0);   // the pouring lip
  pk.box(M.darkSteel, 0.3, 0.3, 0.3, 1.25, PIV - 1.5, 0);   // tipping lug
  pk.toGroup(pot);
  const meltMat = glowMat(0xff8a20, 0), melt = new THREE.Mesh(new THREE.CircleGeometry(1.08, 22), meltMat);
  melt.rotation.x = -PI / 2; melt.visible = false; ladle.add(melt);
  // a dark slag crust round the edge of the melt, thicker as it cools
  const crust = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.07, 22, 1), ownMat(new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 1, transparent: true, opacity: 0.55 })));
  crust.position.z = 0.002; melt.add(crust);
  // the glowing streams: a falling jet drawn as a chain of short tapered pieces along its path
  const jetMat = glowMat(0xffb040, 3.0);
  const jet = (n) => {
    const g = new THREE.Group(); K.add(g); g.visible = false;
    const segs = []; for (let i = 0; i < n; i++) { const m = new THREE.Mesh(GEO.cyl ? GEO.cyl(8) : new THREE.CylinderGeometry(1, 1, 1, 8), jetMat); m.castShadow = false; g.add(m); segs.push(m); }
    const gl2 = addGlow(g, 0, 0, 0, 2.6, 0xff9a30); ownMat(gl2.material);
    return { g, segs, gl: gl2, pts: [] };
  };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _dq = new THREE.Vector3();
  // a jet leaving (x, y, z) with horizontal speed (vx, vz) and falling to height yEnd; r0 thins to r1
  const drawJet = (J, x, y, z, vx, vz, yEnd, r0, r1, t) => {
    const fall = Math.max(0.05, y - yEnd), T = Math.sqrt((2 * fall) / 9.8), n = J.segs.length;
    J.g.visible = true;
    for (let i = 0; i < n; i++) {
      const t0 = (T * i) / n, t1 = (T * (i + 1)) / n, w = Math.sin(t * 23 + i * 1.7) * 0.012;
      _a.set(x + vx * t0 + w, y - 4.9 * t0 * t0, z + vz * t0);
      _b.set(x + vx * t1 + w, y - 4.9 * t1 * t1, z + vz * t1);
      const m = J.segs[i]; _dq.subVectors(_b, _a); const len = _dq.length();
      m.position.addVectors(_a, _b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(_up, _dq.multiplyScalar(1 / Math.max(1e-4, len)));
      const r = r0 + (r1 - r0) * ((i + 0.5) / n);
      m.scale.set(r, len * 1.04, r);
    }
    J.end = [_b.x, yEnd, _b.z];
    J.gl.position.set(_b.x, yEnd + 0.25, _b.z); J.gl.material.opacity = 0.8 + Math.random() * 0.2;
  };
  const tapJet = jet(6), pourJet = jet(9);
  const S = K.steel = { charge: 4, pouring: false, phase: 0, t: 0, x: mx, rack };
  // the ladle hangs at its rim height y: high to travel, low beside the furnace, mid over the moulds
  const HOME = mx, AT_F = fx + 6.0 - 0.9, HI = 5.6, LO_F = 2.45, LO_M = 3.7;
  crane.position.x = HOME;
  let hy = HI, level = 0;   // level: how full the ladle is (0..1)
  const hang = (y) => {
    hy = y; ladle.position.y = -(12.4 - y) + PIV - PIV;
    const L = 12.4 - y - 1.95; cables.position.y = -0.2 - L / 2; for (const c of cables.children) c.scale.set(0.05, Math.max(0.1, L), 0.05);
  };
  hang(HI);
  const lipW = new THREE.Vector3();
  // world point of the pouring lip, and the melt surface (kept level however far the pot is turned)
  const lip = () => { lipW.set(-1.5, PIV + 0.06, 0); pot.localToWorld(lipW); return lipW; };
  const showMelt = (tilt, k) => {
    melt.visible = level > 0.02;
    if (!melt.visible) return;
    // surface height above the trunnions: full at 0.45 below the rim, lower as it empties; never above the lip
    const ly = -Math.sin(tilt) * 1.5 + Math.cos(tilt) * (PIV + 0.06);
    const full = PIV - 0.25 - (1 - level) * 1.5;
    const yS = Math.min(full, ly - 0.01);
    melt.position.set(-Math.tan(tilt) * Math.max(-0.4, yS + 0.0) * 0.6, yS - PIV, 0);
    const sc = Math.min(1.55, 1 / Math.max(0.3, Math.cos(tilt))) * (0.55 + 0.45 * Math.min(1, level * 1.4));
    melt.scale.set(sc, 0.92 + 0.08 * level, 1);
    meltMat.emissiveIntensity = k;
    crust.material.opacity = 0.25 + (1 - Math.min(1, k / 2.4)) * 0.6;
  };
  const pour = () => { if (S.pouring || S.charge < 2 || rack.room < 4) return false; S.pouring = true; S.phase = 1; S.t = 0; S.charge -= 2; S.mi = 0; Audio.near('clank', crane.position.x, 34, 40); return true; };
  S.pour = pour;
  const mouldX = (i) => moulds[i].x;
  K.anim.push((dt, t) => {
    // the furnace glows brighter the more it holds
    const k = 0.5 + S.charge * 0.18 + (S.phase === 2 ? 1.2 : 0);
    glow.emissiveIntensity = damp(glow.emissiveIntensity, k, 2, dt); gl.material.opacity = clamp(0.35 + k * 0.25, 0, 1);
    em.on = S.charge > 0 || S.phase === 2;
    fill.scale.y = 0.1 + S.charge * 0.11; fill.position.y = 0.12 + fill.scale.y / 2;
    for (const m of moulds) cool(m, dt);
    if (!S.pouring) { tapJet.g.visible = pourJet.g.visible = false; return; }
    S.t += dt;
    const P = S.phase;
    if (P === 1) { // ride over to the furnace, then let the ladle down beside the launder
      crane.position.x = HOME + (AT_F - HOME) * smooth(clamp(S.t / 6, 0, 1)); trolley.position.z = fz;
      hang(HI + (LO_F - HI) * smooth(clamp((S.t - 6) / 2, 0, 1)));
      pot.rotation.z = 0;
      if (S.t > 8) { S.phase = 2; S.t = 0; Audio.near('hiss', fx, fz, 40); }
    } else if (P === 2) { // tap the furnace: the stream leaves the launder spout and arcs into the ladle
      const on = S.t > 0.4 && S.t < 6.2;
      if (on) {
        const sx2 = fx + fr + 2.42, sy = 2.95;
        drawJet(tapJet, sx2, sy, fz, 1.1, 0, ladle.localToWorld(_b.set(0, -0.4 + level * 0.9 - PIV, 0)).y, 0.15, 0.1, t);
        if (Math.random() < dt * 16) emit.sparks(tapJet.end[0], tapJet.end[1] + 0.1, fz, 3);
        if (Math.random() < dt * 4) emit.smoke(tapJet.end[0], tapJet.end[1] + 0.5, fz, 0.6);
        level = Math.min(1, level + dt / 5.6);
      } else tapJet.g.visible = false;
      showMelt(0, Math.min(2.6, 0.6 + level * 2));
      if (S.t > 7) { S.phase = 3; S.t = 0; tapJet.g.visible = false; }
    } else if (P === 3) { // lift and ride over to the first mould
      hang(LO_F + (HI - LO_F) * smooth(clamp(S.t / 2, 0, 1)));
      const u = smooth(clamp((S.t - 2) / 6, 0, 1));
      crane.position.x = AT_F + (mouldX(0) + 1.55 - 0.9 - AT_F) * u;
      trolley.position.z = fz + (mz - fz) * u;
      showMelt(0, 2.4);
      if (S.t > 8) { S.phase = 4; S.t = 0; S.mi = 0; S.pt = 0; Audio.near('hiss', mx, mz, 40); }
    } else if (P === 4) { // over each mould in turn: tip until it runs over the lip, fill it, tip back, move on
      hang(HI + (LO_M - HI) * smooth(clamp(S.t / 1.4, 0, 1)));
      const m = moulds[S.mi];
      if (!S.at) {
        // the lip sits about 1.5 m in front of the pot's axis and the jet carries on a little
        const want = m.x + 1.85 - 0.9;
        crane.position.x = damp(crane.position.x, want, 5, dt);
        if (Math.abs(crane.position.x - want) < 0.05 && S.t > 1.4) { S.at = true; S.pt = 0; S.dn = 0; }
      }
      let flowK = 0;
      if (S.at) {
        S.pt += dt;
        if (m.f >= 1) S.dn += dt;
        flowK = clamp(S.pt / 0.5, 0, 1) * (1 - clamp(S.dn / 0.35, 0, 1));
      }
      const base = 0.34 + (1 - level) * 0.85;   // the emptier the ladle, the further it has to turn
      pot.rotation.z = damp(pot.rotation.z, base * (0.6 + 0.4 * flowK), 6, dt);
      const L = lip();
      if (flowK > 0.25) {
        drawJet(pourJet, L.x, L.y, L.z, -0.55 * flowK, 0, MY - 0.02 + MDEEP * m.f, 0.06 + 0.06 * flowK, 0.045, t);
        if (m.f < 1) { const df = Math.min(1 - m.f, dt / 1.2); setFill(m, m.f + df); level = Math.max(0, level - df / NM); }
        m.age = 0;
        crane.position.x += (m.x - pourJet.end[0]) * Math.min(1, dt * 3);   // keep the jet in the middle of the mould
        if (Math.random() < dt * 22) emit.sparks(pourJet.end[0], MY + 0.15, mz + rand(-0.3, 0.3), 3);
        if (Math.random() < dt * 5) emit.smoke(pourJet.end[0], MY + 0.4, mz, 0.5);
        if (Math.random() < dt * 2) Audio.near('hiss', m.x, mz, 30);
      } else pourJet.g.visible = false;
      showMelt(pot.rotation.z, 2.4);
      if (S.at && S.dn >= 0.35) { pourJet.g.visible = false; S.at = false; if (++S.mi >= NM) { S.phase = 5; S.t = 0; } }
    } else if (P === 5) { // turn upright, lift and park; the steel sets in the moulds, then the ingots go on the rack
      pot.rotation.z = damp(pot.rotation.z, 0, 3, dt);
      hang(LO_M + (HI - LO_M) * smooth(clamp(S.t / 1.5, 0, 1)));
      crane.position.x = damp(crane.position.x, HOME, 1.5, dt); trolley.position.z = damp(trolley.position.z, fz, 1.5, dt);
      level = 0; showMelt(0, 0);
      if (S.t > 24) {
        for (const m of moulds) setFill(m, 0);
        rack.add(Math.min(NM, rack.room)); Audio.near('clank', mx, mz, 30);
        S.pouring = false; S.phase = 0; G.save.stats.pours = (G.save.stats.pours || 0) + 1;
      }
    }
  });
  // ---- scrap yard outside the east opening, a flatbed for the ingots
  const sx = -110, sz = 28;
  for (const [ox, oz, r, hh] of [[0, 0, 5, 3.6], [3.5, 4, 3.4, 2.4], [-2, -4, 3.2, 2.2]]) { cone(B, C.rust(), r, 0.4, hh, sx + ox, 0, sz + oz, 10); colCyl(sx + ox, sz + oz, r * 0.7, 0, hh * 0.6); }
  for (let i = 0; i < 14; i++) { const a = rand(0, 6.28), r = rand(1, 5); box(B, pick([C.rust(), C.scrap(), M.darkSteel]), rand(0.4, 1.4), rand(0.05, 0.2), rand(0.3, 1.0), sx + Math.cos(a) * r, rand(0.2, 2.0), sz + Math.sin(a) * r, rand(0, 3)); }
  const flat = { x: -106, z: 40 };
  {
    const k = new Kit(), cab = truckCabKit(k, 0x2c7a43, 4.5, 7.2); staticSteer(k, cab.steer);
    k.box(M.darkSteel, 2.4, 0.3, 11, 0, 1.0, -1); k.box(M.wood, 2.5, 0.12, 8.6, 0, 1.2, -1.8);
    for (const lz of [-5.6, -4.2, 2.3, 5.4]) for (const lx of [-1.05, 1.05]) { k.cyl(M.rubberBlack, 0.5, 0.35, lx, 0.5, lz, 0, 0, PI / 2, 14); k.cyl(M.chrome, 0.3, 0.36, lx, 0.5, lz, 0, 0, PI / 2, 12); }
    k.toBatch(B, flat.x, 0, flat.z, PI / 2);
    colBox(flat.x - 1.8, flat.z, 4.4, 1.3, 0, 1.4); colBox(flat.x + 5.9, flat.z, 1.3, 1.3, 0, 3.1);
  }
  const deck = new Stock(K, ugeo('ingot'), C.ingot(), grid(flat.x - 5.5, 1.26, flat.z - 0.5, 8, 3, 1, 0.95, 0.5, 0.13), 4);
  // when the flatbed is full a driver takes it away and an empty one stands there again
  K.anim.push((dt) => { if (deck.full) { deck.t = (deck.t || 0) + dt; if (deck.t > 6 && !playerNear(flat.x, flat.z, 10)) { deck.set(0); deck.t = 0; } } });
  // ---- what the player can run and carry
  const panel = [-137.5, 27.2];
  box(B, M.darkSteel, 1.4, 1.15, 0.6, panel[0], 0, panel[1] + 0.7, 0, { col: true });
  box(B, M.screen, 1.1, 0.4, 0.02, panel[0], 0.85, panel[1] + 0.39, -0.5, { cast: false });
  box(B, C.yellow(), 0.3, 0.5, 0.2, panel[0] + 0.5, 1.15, panel[1] + 0.6);
  use(K, panel[0], panel[1], 1.3, (p) => {
    if (p.carry.n) return null;
    if (S.pouring) return 'جرثقیل در حال ریختن مذاب است…';
    if (S.charge < 2) return 'کوره شارژ نیست؛ اول قراضه در سطل شارژ بریز';
    if (rack.room < 4) return 'قفسه شمش پر است؛ اول شمش‌ها را ببر';
    return 'اپراتوری جرثقیل: ریختن مذاب در قالب (+' + faNum(Math.round(30 * mul())) + ')';
  }, (p) => {
    if (S.pouring || S.charge < 2 || rack.room < 4) { Audio.play('deny'); G.ui.toast(S.pouring ? 'جرثقیل همین الان دارد مذاب می‌ریزد؛ صبر کن تا تمام شود.' : S.charge < 2 ? 'برای ذوب، قراضه از حیاط قراضه (شرق سالن) در سطل شارژ کوره بریز.' : 'قفسه شمش‌ها جا ندارد؛ شمش‌ها را روی کامیون کفی بگذار.', '', 'ذوب فولاد', 3600); return; }
    workAt(p, panel[0], panel[1], panel[0], panel[1] + 0.7, 2.6, 'panel', () => { if (pour()) { pay(30, panel[0], 1, panel[1]); G.ui.toast('جرثقیل پاتیل را به کوره می‌برد، مذاب را می‌گیرد و در قالب‌ها می‌ریزد. شمش‌ها روی قفسه می‌آیند.', 'good', 'ذوب فولاد', 4600); } });
  });
  K.freeWork.push(
    { id: 'scrap', title: 'شارژ کوره ذوب با قراضه', desc: 'از حیاط قراضه (شرق سالن ذوب، غرب منطقه) قراضه بردار و در سطل زرد شارژ کنار کوره بریز.', payText: '۱۸ سکه هر بار', item: 'scrap', max: 3,
      picks: [{ ...spotAt(-115.8, 28, 0, 2.6), label: 'برداشتن قراضه', take: (n) => n, giveBack: () => {} }],
      drops: [{ ...spotAt(binX, binZ - 1.6, 0, 1.9), label: 'ریختن قراضه در سطل شارژ کوره', ready: () => S.charge < 10, wait: 'سطل شارژ پر است؛ اول ذوب کن', put: (k, n) => { const a = Math.min(n, 10 - S.charge); S.charge += a; Audio.play('clank'); return a; }, pay: () => 18 }],
      hint: 'قراضه را در سطل زرد کنار کوره بریز. وقتی سطل پر شد، با پنل جرثقیل مذاب را در قالب بریز.' },
    { id: 'ingot', title: 'بارگیری شمش فولاد', desc: 'شمش‌های آماده را از قفسه داخل سالن ذوب بردار و روی کامیون کفی سبز بیرون سالن بگذار.', payText: '۲۰ سکه هر شمش', item: 'ingot', max: 2,
      picks: [{ ...spotAt(rackX, rackZ - 1.5, 0, 1.9), label: 'برداشتن شمش از قفسه', ready: () => rack.n > 0, take: (n) => rack.take(n), giveBack: (n) => rack.add(n) }],
      drops: [{ at: () => [flat.x - 1.8, 0, flat.z - 1.6], near: (P) => Math.abs(P.x - (flat.x - 1.8)) < 4.6 && Math.abs(P.z - (flat.z - 2.2)) < 1.4 && P.y < 1.2, label: 'گذاشتن شمش روی کامیون کفی', ready: () => !deck.full, wait: 'کامیون پر است؛ کمی صبر کن تا کامیون خالی برسد', put: (k, n) => deck.add(n), pay: () => 20 }] },
    { id: 'pour', title: 'اپراتوری جرثقیل ذوب', desc: 'وقتی سطل شارژ کوره پر است، با پنل جرثقیل (داخل سالن ذوب) مذاب را از کوره بگیر و در قالب‌ها بریز.', payText: '۳۰ سکه هر بار', picks: [], drops: [], spot: () => [panel[0], 0, panel[1]] },
  );
  // ---- crew: a scrap loader, the crane operator, an ingot carrier
  K.stations.push({ title: 'شارژگر کوره', extra: true, x: -114, z: 28, yaw: -PI / 2, plan: { title: 'شارژ کوره', next: () => {
    if (S.charge >= 6) return [{ go: [-116, 26], face: -PI / 2 }, { anim: 'inspect', dur: rand(4, 8) }];
    return [{ go: [-116.0, 28], face: PI / 2 }, { anim: 'crouch', dur: 1.2 }, { carry: 'scrap', n: 2 }, { go: [binX - 0.6, binZ - 1.7], face: 0 }, { anim: 'crouch', dur: 0.8 }, { fn: (q) => { S.charge = Math.min(10, S.charge + 1); Audio.near('clank', binX, binZ, 25); } }, { carry: null }];
  } } });
  K.stations.push({ title: 'اپراتور جرثقیل ذوب', extra: true, x: panel[0] - 0.8, z: panel[1], yaw: 0, plan: { title: 'جرثقیل ذوب', next: () => {
    if (!S.pouring && S.charge >= 4 && rack.room >= 4 && !playerNear(panel[0], panel[1], 5)) return [{ walk: [[panel[0] - 0.8, panel[1]]], face: 0 }, { anim: 'panel', dur: 2.4 }, { fn: () => { pour(); } }, { until: () => !S.pouring, max: 60 }, { dur: rand(8, 20) }];
    return [{ walk: [[panel[0] - 0.8, panel[1]]], face: 0 }, { anim: 'inspect', dur: rand(4, 7) }];
  } } });
  K.stations.push({ title: 'بارگیر شمش', extra: true, x: rackX + 1.5, z: rackZ - 1.6, yaw: 0, plan: { title: 'بارگیری شمش', next: () => {
    if (rack.n < 6 || deck.full) return [{ go: [rackX + 1.5, rackZ - 1.6], face: 0 }, { anim: 'inspect', dur: rand(4, 7) }];
    return [{ go: [rackX, rackZ - 1.5], face: 0 }, { anim: 'crouch', dur: 0.9 }, { fn: (q) => { if (!rack.take(2)) return false; q.setCarryItem('ingot', 2); } }, { go: [flat.x - 1.8, flat.z - 2.6], face: 0 }, { anim: 'panel', dur: 0.8 }, { fn: (q) => { deck.add(2); q.setCarryItem(null); } }];
  } } });
  K.slot('furnace', fx - 1.2, fz - 3.5, fx, fz, { y: 1.2, anim: 'inspect', dur: 3.0, label: 'نمونه‌گیری مذاب', ly: 1.8 });
  K.slot('furnace', fx + 3.6, fz + 1.5, fx, fz, { y: 1.2, anim: 'inspect', dur: 3.0, label: 'نمونه‌گیری مذاب', ly: 1.8 });
  K.slot('furnace', mx - 2, mz - 2.4, mx - 2, mz, { anim: 'clean', dur: 3.0, label: 'تمیزکاری قالب‌ها', ly: 0.9 });
  K.slot('furnace', mx + 2.5, mz - 2.4, mx + 2.5, mz, { anim: 'clean', dur: 3.0, label: 'تمیزکاری قالب‌ها', ly: 0.9 });
  K.noSpots.push([x0, z0, x1, z1]);
}

// =============================================================================================
// west: sawmill (logs -> band saw -> planks -> lumber yard)
// =============================================================================================
function sawmill(K) {
  const B = K.B, x0 = -152, x1 = -126, z0 = 50, z1 = 64, h = 6.4;
  for (let x = x0; x <= x1; x += 6.5) for (const z of [z0, z1]) { box(B, M.wood, 0.35, h, 0.35, x, 0, z, 0, { col: true }); }
  box(B, paint(0x8a5a35, 0.8, 0.1), x1 - x0 + 2, 0.25, z1 - z0 + 2, (x0 + x1) / 2, h, (z0 + z1) / 2, 0);
  box(B, M.sheetRed, x1 - x0 + 2.2, 0.6, 0.12, (x0 + x1) / 2, h - 0.5, z0 - 1);
  pave(K, M.dirt, -170, 46, -112, 68, 0.03);
  signBoard(K, ['کارگاه چوب‌بری'], (x0 + x1) / 2, z0 - 1.1, PI, 5, 1.2, { bg: '#5a3a1a', y: h - 1.9 });
  // log piles in the yard
  const bark = M.bark;
  for (let p = 0; p < 3; p++) {
    const px = -167 + p * 5, pz = 52 + (p % 2) * 7;
    for (let l = 0; l < 3; l++) for (let i = 0; i < 4 - l; i++) B.add(GEO.cyl(12), bark, px - 1.3 + i * 0.86 + l * 0.43, 0.42 + l * 0.74, pz, PI / 2, 0, 0, 0.42, 5.2, 0.42);
    colBox(px, pz, 1.8, 2.7, 0, 2.2);
  }
  // saw line: a carriage runs the log through the band saw
  const lz = 57, sawX = -139;
  box(B, M.darkSteel, 24, 0.5, 1.4, -139, 0, lz, 0, { col: true });
  for (const s of [-0.5, 0.5]) box(B, M.steel, 24, 0.06, 0.08, -139, 0.5, lz + s);
  // band saw frame
  box(B, paint(0x2f5f8a, 0.5, 0.4), 0.6, 4.2, 0.6, sawX, 0, lz - 1.6, 0, { col: true });
  box(B, paint(0x2f5f8a, 0.5, 0.4), 0.6, 4.2, 0.6, sawX, 0, lz + 1.6, 0, { col: true });
  box(B, paint(0x2f5f8a, 0.5, 0.4), 0.8, 0.5, 4.0, sawX, 4.0, lz, 0);
  const wheels = [];
  for (const y of [1.0, 3.6]) { const w = K.mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.18, 20), M.darkSteel, sawX, y, lz - 1.15, PI / 2, 0, 0); wheels.push(w); }
  box(B, M.chrome, 0.06, 2.6, 0.02, sawX, 1.0, lz - 0.15);
  // the log on its carriage and the planks it becomes
  const logMesh = K.mesh(new THREE.CylinderGeometry(0.42, 0.42, 5.2, 12), bark, -148, 0.95, lz, 0, 0, PI / 2); logMesh.visible = true;
  const cart = K.mesh(GEO.box, M.darkSteel, -148, 0.62, lz, 0, 0, 0); cart.scale.set(5.6, 0.2, 1.2);
  const outX = -128.5;
  box(B, M.wood, 4.2, 0.9, 2.2, outX, 0, lz, 0, { col: true });
  const out = new Stock(K, ugeo('plank'), M.wood, grid(outX, 0.9, lz - 0.8, 1, 6, 2, 0, 0.32, 0.09).map((q) => [q[0], q[1], q[2], PI / 2]), 4);
  // lumber yard (drops)
  const yard = [[-118, 52], [-118, 60]].map(([x, z]) => {
    for (const dz of [-1.4, 0, 1.4]) box(B, M.darkSteel, 4.2, 0.18, 0.2, x, 0, z + dz);
    const st = new Stock(K, ugeo('plank'), M.wood, grid(x - 1.65, 0.18, z, 12, 1, 4, 0.3, 0, 0.085), randi(6, 18));
    colBox(x, z, 1.85, 1.85, 0, 0.6);
    st.x = x; st.z = z; return st;
  });
  K.anim.push((dt) => { for (const s of yard) { s.t = (s.t || 0) + dt; if (s.t > 18) { s.t = 0; if (s.n > 24 && !playerNear(s.x, s.z, 8)) s.take(6); } } });
  const S = K.saw = { busy: false, t: 0 };
  const dust = addEmitter(() => emit.dust(sawX + 0.4, 0.95, lz, 3, 0.5), 10, sawX, 1, lz, { on: false, range: 60 });
  const run = () => { if (S.busy || out.room < 3) return false; S.busy = true; S.t = 0; Audio.near('press', sawX, lz, 30); return true; };
  K.anim.push((dt) => {
    for (const w of wheels) w.rotation.y += dt * (S.busy ? 22 : 0);
    if (!S.busy) { logMesh.position.x = -148; cart.position.x = -148; return; }
    S.t += dt;
    const u = clamp(S.t / 8, 0, 1), back = clamp((S.t - 8.5) / 3, 0, 1);
    const x = -148 + (u * 14) - back * 14;
    cart.position.x = x; logMesh.position.x = x; logMesh.visible = S.t < 8.2 || back >= 1;
    dust.on = Math.abs(x + 2.6 - sawX) < 2.6 && S.t < 8;
    if (S.t > 8 && !S.done) { S.done = true; out.add(3); Audio.near('drop', outX, lz, 20); }
    if (S.t > 11.6) { S.busy = false; S.done = false; logMesh.visible = true; dust.on = false; }
  });
  const panel = [sawX - 2.2, lz - 2.6];
  box(B, M.darkSteel, 0.9, 1.15, 0.5, panel[0], 0, panel[1] + 0.55, 0, { col: true });
  box(B, M.redLight, 0.18, 0.18, 0.05, panel[0], 1.15, panel[1] + 0.3, 0, { cast: false });
  use(K, panel[0], panel[1], 1.3, (p) => (p.carry.n ? null : S.busy ? 'اره در حال بریدن است…' : out.room < 3 ? 'میز خروجی پر است؛ اول الوارها را ببر' : 'روشن کردن اره نواری: بریدن کُنده (+' + faNum(Math.round(12 * mul())) + ')'), (p) => {
    if (S.busy || out.room < 3) { Audio.play('deny'); G.ui.toast(S.busy ? 'اره همین الان دارد می‌بُرد؛ صبر کن.' : 'میز خروجی اره جا ندارد. الوارها را به انبار چوب (شرق کارگاه) ببر.', '', 'چوب‌بری', 3200); return; }
    workAt(p, panel[0], panel[1], panel[0], panel[1] + 0.6, 2.2, 'panel', () => { if (run()) { pay(12, panel[0], 1, panel[1]); G.ui.toast('اره روشن شد؛ کُنده از اره رد می‌شود و الوار روی میز خروجی می‌آید.', 'good', 'چوب‌بری', 3600); } });
  });
  K.freeWork.push(
    { id: 'plank', title: 'چیدن الوار در انبار چوب', desc: 'الوارهای بریده را از میز خروجی اره نواری (کارگاه چوب‌بری، شمال غرب) بردار و در انبار چوب کنارش بچین.', payText: '۱۶ سکه هر بسته', item: 'plank', max: 3,
      picks: [{ ...spotAt(outX, lz - 1.7, 0, 1.9), label: 'برداشتن الوار از میز خروجی', ready: () => out.n > 0, take: (n) => out.take(n), giveBack: (n) => out.add(n) }],
      drops: yard.map((s) => ({ ...spotAt(s.x - 2.8, s.z, 0, 2.0), label: 'چیدن الوار در انبار چوب', ready: () => !s.full, wait: 'این دسته پر است', put: (k, n) => s.add(n), pay: () => 16 })) },
    { id: 'sawrun', title: 'اپراتوری اره نواری', desc: 'با پنل کنار اره نواری (کارگاه چوب‌بری) کُنده‌ها را ببُر تا الوار تولید شود.', payText: '۱۲ سکه هر کُنده', picks: [], drops: [], spot: () => [panel[0], 0, panel[1]] },
  );
  K.stations.push({ title: 'اره‌کار', extra: true, x: panel[0] - 0.7, z: panel[1], yaw: 0, plan: { title: 'اره‌کاری', next: () => {
    if (!S.busy && out.room >= 3 && !playerNear(panel[0], panel[1], 4)) return [{ walk: [[panel[0] - 0.7, panel[1]]], face: 0 }, { anim: 'panel', dur: 2 }, { fn: () => { run(); } }, { until: () => !S.busy, max: 20 }, { dur: rand(6, 14) }];
    return [{ walk: [[panel[0] - 0.7, panel[1]]], face: 0 }, { anim: 'inspect', dur: rand(3, 6) }];
  } } });
  K.stations.push({ title: 'الوارچین', extra: true, x: outX + 0.5, z: lz - 1.8, yaw: 0, plan: { title: 'چیدن الوار', next: () => {
    const Y = yard.filter((s) => !s.full).sort((a, c) => a.n - c.n)[0];
    if (out.n < 4 || !Y) return [{ go: [outX + 0.5, lz - 1.8], face: 0 }, { anim: 'inspect', dur: rand(3, 6) }];
    return [{ go: [outX, lz - 1.7], face: 0 }, { anim: 'crouch', dur: 0.9 }, { fn: (q) => { if (!out.take(2)) return false; q.setCarryItem('plank', 2); } }, { go: [Y.x - 2.8, Y.z], face: PI / 2 }, { anim: 'crouch', dur: 0.8 }, { fn: (q) => { Y.add(2); q.setCarryItem(null); } }];
  } } });
  K.slot('saw', sawX - 1.1, lz - 2.3, sawX, lz - 1.6, { anim: 'wrench', dur: 3.2, label: 'تعویض تیغه اره', ly: 1.4, on: (s) => { s.em = addEmitter(() => emit.sparks(sawX, 1.8, lz - 1.5, 3), 5, sawX, 1.8, lz - 1.5); }, off: (s) => { if (s.em) s.em.on = false; } });
  K.slot('saw', -148, lz - 1.6, -148, lz, { anim: 'wrench', dur: 3.2, label: 'روغن‌کاری ریل واگن اره', ly: 0.6 });
  K.noSpots.push([x0 - 18, z0 - 4, x1 + 12, z1 + 4]);
}

// =============================================================================================
// east: cold store with docked reefer trucks
// =============================================================================================
function coldStore(K) {
  const B = K.B, cx = 89, cz = -35, w = 28, d = 18, h = 11;
  hall(K, { x: cx, z: cz, w, d, h, wall: M.white, band: M.sheetBlue, bandH: 1.2, floorY: 1.2, front: 1, doors: [-8, 0, 8].map((dx) => ({ dx, w: 3.4, h: 3.6 })), kind: 'cold', name: 'سردخانه', seed: 5, shutterColor: 0xeef2f6 });
  for (let i = 0; i < 4; i++) { box(B, M.sheetGrey, 3, 1.4, 2, cx - 10 + i * 6.5, h + 0.4, cz - 3); for (let k = 0; k < 2; k++) cyl(B, M.darkSteel, 0.55, 0.12, cx - 10.7 + i * 6.5 + k * 1.4, h + 1.8, cz - 3, 14); }
  box(B, M.concreteDark, w, 1.2, 2.6, cx, 0, cz + d / 2 + 1.3, 0, { col: true });
  stairs(B, cx + w / 2 + 0.9, cz + d / 2 + 1.6, -PI / 2, 1.2, 1.2);
  signBoard(K, ['سردخانه و مرکز پخش'], cx, cz + d / 2 + 0.2, 0, 7, 1.4, { bg: '#1d6fa8', y: 8.6 });
  const fans = [];
  for (let i = 0; i < 4; i++) { const f = K.mesh(new THREE.BoxGeometry(1.1, 0.04, 0.12), M.black, cx - 10.7 + i * 6.5, h + 1.9, cz - 3); fans.push(f); }
  K.anim.push((dt) => { for (const f of fans) f.rotation.y += dt * 9; });
  const docks = [cx - 8, cx, cx + 8];
  for (const dx of docks) {
    box(B, M.rubberBlack, 4.2, 0.4, 0.5, dx, 5.3, cz + d / 2 + 0.45);
    for (const s of [-2.15, 2.15]) box(B, M.rubberBlack, 0.3, 4.1, 0.5, dx + s, 1.2, cz + d / 2 + 0.45);
    reefer(K, dx, cz + d / 2 + 2.6 + 10.7);
    K.slot('reefer', dx + 1.9, -14.4, dx + 1.3, -14.4, { anim: 'panel', dur: 2.6, label: 'ثبت دمای یخچال کامیون', ly: 1.6 });
  }
}
function reefer(K, x, z) {
  // a refrigerated semi backed onto a dock: box trailer with a fridge unit, cab facing north
  // local +z is forward (north): the cab at the front, the box trailer behind it on the dock
  const k = new Kit();
  k.box(M.white, 2.5, 2.8, 9.6, 0, 2.6, -5.8);
  k.box(paint(0x1d6fa8, 0.5, 0.3), 2.52, 0.4, 9.62, 0, 1.5, -5.8);
  k.box(M.darkSteel, 1.6, 1.2, 0.5, 0, 3.0, -0.75);
  k.box(M.black, 1.2, 0.8, 0.02, 0, 3.0, -0.49, 0, 0, 0, false);
  k.box(M.darkSteel, 2.2, 0.3, 9.6, 0, 1.0, -5.8);
  k.box(M.darkSteel, 2.0, 0.3, 6.2, 0, 0.95, 2.2);
  for (const lz of [-9.6, -8.4, 0.2, 1.4, 4.6]) for (const lx of [-1.05, 1.05]) { k.cyl(M.rubberBlack, 0.5, 0.35, lx, 0.5, lz, 0, 0, PI / 2, 14); k.cyl(M.chrome, 0.3, 0.36, lx, 0.5, lz, 0, 0, PI / 2, 12); }
  const cab = truckCabKit(k, pick([0xd2261f, 0x2a5ea8, 0xf2f2ee, 0x2c7a43]), 2.9, 5.6, {});
  staticSteer(k, cab.steer);
  k.toBatch(K.B, x, 0, z, 0);
  colBox(x, z - 5.8, 1.3, 4.8, 0, 4.0); colBox(x, z + 4.25, 1.3, 1.45, 0, 3.0);
}

// =============================================================================================
// east: concrete plant, its mixer trucks drive to the building site and back
// =============================================================================================
const BAY = [144.4, -31], POUR = [44, 12], TOWER = [140, -31];
function concretePlant(K) {
  const B = K.B, b = K.bounds;
  road(K, 110, -46, 110, 6, 8);
  pave(K, M.asphalt, 114, -35, 158, -18.5, 0.025);
  pave(K, paint(0x9a958c, 0.95, 0), 118, -46, 164, -35, 0.02);
  // mixing tower on legs, the trucks drive under it
  const [tx, tz] = TOWER, tw = 9.5;
  for (const [ox, oz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) { box(B, C.yellow(), 0.7, 6.2, 0.7, tx + ox, 0, tz + oz, 0, { col: true }); box(B, M.hazard, 0.75, 1.0, 0.75, tx + ox, 0, tz + oz); }
  box(B, M.darkSteel, tw + 0.6, 0.7, tw + 0.6, tx, 6.2, tz);
  box(B, M.sheetGrey, tw, 9, tw, tx, 6.9, tz);
  box(B, C.yellow(), tw + 0.1, 1.0, tw + 0.1, tx, 13.0, tz);
  box(B, M.darkSteel, tw + 0.8, 0.4, tw + 0.8, tx, 15.9, tz);
  cone(B, M.darkSteel, 1.2, 0.35, 1.4, tx, 4.8, tz, 12);
  for (let i = 0; i < 3; i++) box(B, M.glassDark, 2, 1.2, 0.05, tx - 3 + i * 3, 10, tz + tw / 2 + 0.03);
  signBoard(K, ['کارخانه بتن آماده'], tx, tz + tw / 2 + 0.4, 0, 6, 1.4, { bg: '#7a5a10', y: 8.0 });
  // cement silos and their screw conveyors
  for (const sx of [126, 132, 148, 154]) {
    for (const [ox, oz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) pipe(B, M.darkSteel, sx + ox, 0, -42.5 + oz, sx + ox, 4.2, -42.5 + oz, 0.12, 6);
    cyl(B, M.white, 2.2, 13, sx, 4.6, -42.5, 20); cone(B, M.white, 0.3, 2.2, 2.0, sx, 2.6, -42.5, 20); cone(B, M.white, 2.2, 0.2, 0.8, sx, 17.6, -42.5, 20);
    colCyl(sx, -42.5, 2.0, 0, 4.4);
    pipe(B, M.steel, sx, 17.2, -42.5 + 1.8, tx + (sx < tx ? -3 : 3), 15.2, tz - 3, 0.22, 8);
    box(B, paint(0x9c1f1f, 0.5, 0.3), 4.42, 1.1, 4.42, sx, 12.0, -42.5, 0, { cast: false });
  }
  // aggregate bins and a belt up to the tower
  for (const [px, pz, r, m] of [[161.8, -42.5, 3.2, M.gravel], [161.8, -36.6, 2.5, M.dirt]]) { cone(B, m, r, 0.3, r * 0.8, px, 0, pz, 14); colCyl(px, pz, r * 0.7, 0, 1.6); }
  // inclined belt from the aggregate piles up into the tower (high over the trucks' lane)
  pipe(B, M.darkSteel, 160.2, 1.4, -39.4, 145.4, 15.4, -33.4, 0.42, 6);
  for (const [x, y, z] of [[156, 5.4, -37.7], [151, 10.1, -35.7]]) pipe(B, M.darkSteel, x, 0, z, x, y, z, 0.12, 6);
  for (const [x, z] of [[156, -37.7], [151, -35.7]]) colCyl(x, z, 0.2, 0, 6);
  // control cabin
  // control cabin between the two lanes; its window looks south onto the bay
  const cab = [126, -28.3];
  box(B, M.sheetCream, 4, 3, 3, cab[0], 0, -25.8, 0, { col: true });
  box(B, M.glassDark, 3, 1.1, 0.05, cab[0], 1.4, -27.33);
  box(B, M.sheetGrey, 4.4, 0.2, 3.4, cab[0], 3, -25.8);
  signBoard(K, ['اتاق کنترل'], cab[0], -27.36, PI, 2.2, 0.5, { bg: '#2d3a48', y: 2.6 });
  // concrete pump by the building site, a hose up onto the slab
  const pp = [POUR[0] + 5.8, 15.6];
  box(B, C.orange(), 2.2, 1.5, 1.6, pp[0], 0, pp[1], 0, { col: true });
  box(B, M.darkSteel, 1.6, 0.4, 1.2, pp[0], 1.5, pp[1] - 0.2);
  pipeLine(B, M.darkSteel, [[pp[0], 1.2, pp[1] + 0.8], [pp[0] - 4, 0.25, 22], [pp[0] - 10, 0.25, 26], [30.5, 3.9, 30.5]], 0.11, 8);
  // the mixer trucks: a closed loop over the plant, up the side road and along the cross road
  const route = new Route([[108, 4], [108, BAY[1]], [156, BAY[1]], [156, -22], [112, -22], [112, 12], [24, 12], [24, 8], [108, 8]], 4.5, true);
  const stops = [{ at: BAY, kind: 'load' }, { at: POUR, kind: 'pour' }].map((s) => ({ ...s, d: nearestD(route, s.at[0], s.at[1]) }));
  const mixers = [0, 0.5].map((f, i) => new Mixer(K, route, stops, route.len * f + 20, [0xf2f2ee, 0xe07a10][i]));
  K.mixers = mixers;
  // the player can fill a waiting mixer from the cabin
  use(K, cab[0], cab[1], 1.4, (p) => {
    if (p.carry.n) return null;
    const m = mixers.find((q) => q.stop && q.stop.kind === 'load' && q.wait > 0);
    return m ? 'پر کردن میکسر با بتن از اتاق کنترل (+' + faNum(Math.round(25 * mul())) + ')' : 'منتظر میکسر زیر برج…';
  }, (p) => {
    if (!mixers.some((q) => q.stop && q.stop.kind === 'load' && q.wait > 0)) { Audio.play('deny'); G.ui.toast('میکسری زیر برج نیست؛ صبر کن تا یکی برسد.', '', 'بتن آماده', 2600); return; }
    workAt(p, cab[0], cab[1], cab[0], -27.2, 2.8, 'type', () => {
      const m = mixers.find((q) => q.stop && q.stop.kind === 'load' && q.wait > 0);
      if (!m) { Audio.play('deny'); G.ui.toast('میکسری زیر برج نیست؛ صبر کن تا یکی برسد.', '', 'بتن آماده', 2600); return; }
      m.wait = Math.min(m.wait, 1.2); pay(25, cab[0], 1, cab[1]);
      G.ui.toast('میکسر پر شد و به سمت کارگاه ساختمانی حرکت می‌کند.', 'good', 'بتن آماده', 3200);
    });
  });
  // cement sacks for the building site (free work + a carry mission)
  const sp = [121, -38.5];
  for (const s of [-0.6, 0.6]) pallet(B, sp[0] + s, sp[1], 0);
  for (let l = 0; l < 3; l++) for (let i = 0; i < 4; i++) box(B, C.sack(), 0.5, 0.2, 0.75, sp[0] - 0.75 + i * 0.5, 0.14 + l * 0.2, sp[1], 0);
  colBox(sp[0], sp[1], 1.1, 0.7, 0, 0.75);
  const site = [44, 25.5];
  pallet(B, site[0], site[1], 0);
  const pile = new Stock(K, ugeo('sack'), C.sack(), grid(site[0] - 0.25, 0.14, site[1] - 0.4, 2, 3, 2, 0.5, 0.38, 0.2), 2);
  K.anim.push((dt) => { pile.t = (pile.t || 0) + dt; if (pile.t > 28) { pile.t = 0; if (pile.n > 0 && !playerNear(site[0], site[1], 6)) pile.take(1); } });
  K.slot('sackSrc', sp[0], sp[1] + 1.4, sp[0], sp[1], { kind: 'pickup', item: 'sack', label: 'برداشتن کیسه سیمان', radius: 2.2 });
  K.slot('sackDst', site[0] - 1.6, site[1], site[0], site[1], { kind: 'drop', label: 'گذاشتن کیسه سیمان در کارگاه', radius: 2.4 });
  const dst = K.slots.sackDst[0]; dst.onDrop = (n) => pile.add(n);
  K.freeWork.push(
    { id: 'sack', title: 'سیمان برای کارگاه ساختمانی', desc: 'کیسه‌های سیمان را از پالت کنار سیلوهای کارخانه بتن (جنوب شرق) بردار و به کارگاه ساختمانی، کنار بتونیر نارنجی ببر.', payText: '۳۲ سکه هر کیسه', item: 'sack', max: 2,
      picks: [{ ...spotAt(sp[0], sp[1] + 1.4, 0, 2.2), label: 'برداشتن کیسه سیمان', take: (n) => n, giveBack: () => {} }],
      drops: [{ ...spotAt(site[0] - 1.6, site[1], 0, 2.4), label: 'گذاشتن کیسه سیمان کنار بتونیر', ready: () => !pile.full, wait: 'جای کیسه‌ها پر است؛ کمی صبر کن', put: (k, n) => pile.add(n), pay: () => 32 }] },
    { id: 'mixerload', title: 'بارگیری میکسر بتن', desc: 'وقتی میکسر زیر برج کارخانه بتن ایستاده، از اتاق کنترل کنار برج بتن را در میکسر بریز.', payText: '۲۵ سکه هر میکسر', picks: [], drops: [], spot: () => [cab[0], 0, cab[1]] },
  );
  K.stations.push({ title: 'اپراتور کارخانه بتن', extra: true, x: cab[0] + 1.3, z: cab[1], yaw: 0, plan: { title: 'کنترل بچینگ', next: () => [{ walk: [[cab[0] + 1.3, cab[1]]], face: 0 }, { anim: 'type', dur: rand(4, 8) }, { anim: 'inspect', dur: rand(2, 4) }] } });
  K.stations.push({ title: 'بنّا', extra: true, x: site[0] + 1.6, z: site[1] - 1.0, yaw: PI / 2, plan: { title: 'بنّایی', next: () => [{ go: [site[0] + 1.5, site[1] - 1.1], face: -PI / 2 }, { anim: 'crouch', dur: rand(2, 4) }, { go: [48.6, 25.6], face: PI / 2 }, { anim: 'clean', dur: rand(3, 6) }] } });
  K.noSpots.push([104, -35, 160, -18], [20, 4, 114, 16]);
}
function nearestD(route, x, z) {
  let best = 0, bd = 1e9; const s = {};
  for (let d = 0; d < route.len; d += 0.5) { route.at(d, s); const q = Math.hypot(s.x - x, s.z - z); if (q < bd) { bd = q; best = d; } }
  return best;
}
// a concrete mixer truck: cab, a turning drum, a chute; drives its loop, loads and pours
class Mixer {
  constructor(K, route, stops, d0, color) {
    this.K = K; this.route = route; this.stops = stops; this.d = d0; this.speed = 0; this.vmax = 7.5; this.stop = null; this.wait = 0;
    const g = this.g = new THREE.Group(); K.add(g);
    const k = new Kit();
    const cab = truckCabKit(k, color, 2.6, 5.2, {});
    k.box(M.darkSteel, 2.2, 0.35, 9.6, 0, 0.95, 0.2);
    k.box(M.darkSteel, 2.3, 0.3, 0.4, 0, 1.0, 2.3);
    for (const lz of [-3.6, -2.2, 4.0]) for (const lx of [-1.05, 1.05]) { k.cyl(M.rubberBlack, 0.5, 0.35, lx, 0.5, lz, 0, 0, PI / 2, 14); k.cyl(M.chrome, 0.3, 0.36, lx, 0.5, lz, 0, 0, PI / 2, 12); }
    for (const s of [-1, 1]) k.box(M.darkSteel, 0.1, 0.25, 6.4, s * 1.12, 1.25, -1.2);
    k.box(M.darkSteel, 1.2, 1.8, 0.8, 0, 2.0, 1.7);                     // drum drive
    k.box(M.darkSteel, 0.8, 1.6, 0.6, 0, 2.0, -4.6);                    // drum support
    k.beam(M.darkSteel, 0.7, 2.6, -4.7, 0.7, 3.8, -4.2, 0.08, 0.08); k.beam(M.darkSteel, -0.7, 2.6, -4.7, -0.7, 3.8, -4.2, 0.08, 0.08);
    k.box(M.chrome, 0.9, 0.5, 0.6, 0, 3.75, -4.4);                      // hopper
    k.toGroup(g);
    this.cabInfo = cab;
    // drum: a spinning barrel with painted spiral bands
    const drum = this.drum = new THREE.Group(); drum.position.set(0, 2.55, -1.3); drum.rotation.x = 0.16; g.add(drum);
    const dm = paint(color === 0xe07a10 ? 0xf2f2ee : 0xe07a10, 0.4, 0.4);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 0.95, 4.6, 18), dm); body.rotation.x = PI / 2; body.castShadow = true; drum.add(body);
    for (const [r, z] of [[0.95, -2.4], [1.2, 2.4]]) { const cap = new THREE.Mesh(new THREE.ConeGeometry(r, 0.9, 18), dm); cap.rotation.x = z > 0 ? PI / 2 : -PI / 2; cap.position.z = z + (z > 0 ? 0.42 : -0.42); drum.add(cap); }
    for (let i = 0; i < 5; i++) { const band = new THREE.Mesh(new THREE.TorusGeometry(1.03 + i * 0.04, 0.05, 6, 20), M.darkSteel); band.position.z = -1.8 + i * 0.9; band.rotation.z = i * 0.6; drum.add(band); }
    for (let i = 0; i < 4; i++) { const st = new THREE.Mesh(GEO.box, color === 0xe07a10 ? C.blue() : C.red()); st.scale.set(0.12, 0.05, 4.2); st.position.set(Math.cos(i * 1.57) * 1.06, Math.sin(i * 1.57) * 1.06, 0); st.rotation.z = i * 1.57; drum.add(st); }
    // chute at the back, swings out to pour
    const chute = this.chute = new THREE.Group(); chute.position.set(0, 2.4, -5.0); g.add(chute);
    const ch = new THREE.Mesh(GEO.box, M.darkSteel); ch.scale.set(0.5, 0.12, 3.0); ch.position.set(0, 0, -1.45); ch.castShadow = true; chute.add(ch);
    this.wheels = [];
    // driver
    this.driver = new Humanoid(Object.assign(randomLook(), { helmet: '#f4f4f0' }));
    this.driver.root.position.set(cab.driver.x, cab.driver.y, cab.driver.z); g.add(this.driver.root);
    this.col = colBox(0, 0, 1.3, 4.9, 0, 3.6); this.col.dyn = true; this.colZ = 0.1;
    this.me = { g, d: d0, speed: 0 }; (K.traffic || (K.traffic = [])).push(this.me);
    this.s = {};
    this.place(0);
    K.anim.push((dt, t) => this.update(dt, t));
  }
  place(dt) {
    const s = this.route.at(this.d, this.s), g = this.g;
    const prev = g.rotation.y;
    g.position.set(s.x, 0, s.z);
    g.rotation.y = dt ? dampAngle(prev, s.yaw, 8, dt) : s.yaw;
    const c = Math.cos(g.rotation.y), sn = Math.sin(g.rotation.y);
    this.col.x = s.x + sn * this.colZ; this.col.z = s.z + c * this.colZ; this.col.ry = g.rotation.y; this.col.c = c; this.col.s = sn;
  }
  update(dt, t) {
    const L = this.route.len;
    // the next stop ahead on the loop
    let next = null, nd = 1e9;
    for (const st of this.stops) { let dd = st.d - this.d; dd = ((dd % L) + L) % L; if (dd < nd) { nd = dd; next = st; } }
    let want = this.vmax;
    if (this.stop) { want = 0; this.wait -= dt; if (this.wait <= 0) { this.stop.done = this.stop; this.left = this.stop; this.stop = null; } }
    else if (next && next !== this.left && nd < 0.4) { this.stop = next; this.wait = next.kind === 'load' ? 11 : 13; this.speed = 0; Audio.near('hydraulic', this.g.position.x, this.g.position.z, 30); }
    else if (next && next !== this.left) want = Math.min(want, Math.sqrt(2 * 2.2 * Math.max(0, nd - 0.3)) + 0.3);
    if (this.left && nd > 5 && this.left !== next) this.left = null;
    const g = this.g;
    const who = someoneAhead(g, 2.2, 6 + this.speed * 0.9, 1.7);
    if (who) { want = 0; if (who === 'player' && G.t > (this.hornT || 0) && this.speed < 1) { this.hornT = G.t + 5; Audio.near('toot', g.position.x, g.position.z, 30); } }
    for (const o of this.K.traffic) if (o !== this.me && aheadOf(g, o.g.position.x, o.g.position.z, o.player ? -1.5 : 1, 11, o.player ? 2.1 : 1.9)) want = 0;
    this.speed = want < this.speed ? Math.max(want, this.speed - 9 * dt) : Math.min(want, this.speed + 1.8 * dt);
    this.d = (this.d + this.speed * dt) % L; this.me.d = this.d; this.me.speed = this.speed;
    const prev = g.rotation.y;
    this.place(dt);
    // drum turns all the time, faster when loading or pouring; chute swings out to pour
    const k = this.stop ? 3.2 : 1.1;
    this.drum.rotation.z += dt * k * (this.stop && this.stop.kind === 'pour' ? -1 : 1);
    const out = this.stop && this.stop.kind === 'pour' ? 1 : 0;
    this.chute.rotation.y = damp(this.chute.rotation.y, -out * 1.3, 2, dt);
    this.chute.rotation.x = damp(this.chute.rotation.x, out * 0.15, 2, dt);
    if (this.stop && this.wait < 11) {
      this.fx = (this.fx || 0) - dt;
      if (this.fx <= 0) {
        this.fx = 0.05;
        if (this.stop.kind === 'load') concrete(TOWER[0], 4.6, TOWER[1]);
        else { const c = Math.cos(g.rotation.y), sn = Math.sin(g.rotation.y); const lx = 2.9, lz = -5.8; concrete(g.position.x + lx * c + lz * sn, 1.95, g.position.z - lx * sn + lz * c); }
      }
    }
    if (this.g.visible) this.driver.update(dt, { sit: 1, drive: true, grounded: true, lookYaw: clamp(angDiff(prev, g.rotation.y) * 20, -0.6, 0.6) });
  }
}
function concrete(x, y, z) { FX.smoke.spawn(x + rand(-0.15, 0.15), y, z + rand(-0.15, 0.15), rand(-0.2, 0.2), -rand(0.5, 1.5), rand(-0.2, 0.2), rand(0.4, 0.7), 0.22, 0.5, 0.55, 0.55, 0.53, 0.9, 0.3, 9.8); }

// =============================================================================================
// east: recycling yard (magnet crane -> baler -> bales -> bale stacks)
// =============================================================================================
function recycling(K) {
  const B = K.B;
  pave(K, paint(0x6e6a62, 0.95, 0), 118, 18, 166, 48, 0.02);
  signBoard(K, ['مرکز بازیافت و پرس ضایعات'], 140, 17.6, PI, 7, 1.4, { bg: '#2c7a43', y: 4.8 });
  for (const sx of [135, 145]) { box(B, M.darkSteel, 0.3, 4.2, 0.3, sx - 3.6, 0, 17.6); box(B, M.darkSteel, 0.3, 4.2, 0.3, sx + 3.6, 0, 17.6); }
  // scrap mountains
  const junk = [C.rust(), C.scrap(), M.darkSteel, paint(0x2a5ea8, 0.6, 0.4), paint(0x9c1f1f, 0.6, 0.4), paint(0xd0d4d8, 0.5, 0.5)];
  for (const [px, pz, r, h] of [[158, 40, 7, 6], [150, 44, 4.5, 3.6], [162, 29, 4, 3]]) {
    cone(B, C.scrap(), r, 0.4, h, px, 0, pz, 12); colCyl(px, pz, r * 0.72, 0, h * 0.6);
    for (let i = 0; i < 22; i++) { const a = rand(0, 6.28), rr = rand(0.5, r * 0.9), y = h * (1 - rr / r) * 0.9; box(B, pick(junk), rand(0.4, 1.6), rand(0.1, 0.5), rand(0.3, 1.2), px + Math.cos(a) * rr, y, pz + Math.sin(a) * rr, rand(0, 3)); }
  }
  // baler with a press ram
  // vertical baler: open front with bars, the press plate comes down on the scrap inside
  const bx = 138, bz = 30;
  box(B, C.green(), 3.4, 5.2, 0.2, bx, 0, bz + 1.2);
  for (const s of [-1, 1]) box(B, C.green(), 0.2, 5.2, 2.4, bx + s * 1.6, 0, bz);
  box(B, C.green(), 3.4, 1.2, 2.6, bx, 5.2, bz);
  for (const s of [-0.8, 0.8]) cyl(B, M.chrome, 0.2, 1.4, bx + s, 6.4, bz, 12);
  box(B, M.darkSteel, 3.4, 0.25, 2.6, bx, 0, bz);
  for (let k = 0; k < 6; k++) box(B, M.darkSteel, 3.2, 0.08, 0.08, bx, 0.6 + k * 0.75, bz - 1.16);
  box(B, M.hazard, 3.42, 0.3, 0.1, bx, 4.9, bz - 1.25);
  colBox(bx, bz, 1.7, 1.3, 0, 6.4);
  const ram = K.mesh(GEO.box, M.darkSteel, bx, 4.6, bz, 0, 0, 0); ram.scale.set(3.0, 0.3, 2.2);
  const lumpIn = K.mesh(GEO.box, C.rust(), bx, 0.25, bz, 0, 0, 0); lumpIn.scale.set(2.9, 2.6, 2.1);
  const outB = new Stock(K, ugeo('bale'), C.bale(), grid(bx - 3.4, 0, bz - 0.9, 1, 3, 2, 0, 0.9, 0.82), 2);
  colBox(bx - 3.4, bz, 0.6, 1.35, 0, 1.6);
  // bale stacks (drops)
  const stacks = [[124.5, 24], [124.5, 36]].map(([x, z]) => {
    const st = new Stock(K, ugeo('bale'), C.bale(), grid(x - 1.15, 0, z - 1.3, 3, 4, 3, 1.15, 0.85, 0.82), randi(6, 20));
    colBox(x, z, 1.8, 1.75, 0, 2.4);
    st.x = x; st.z = z; return st;
  });
  K.anim.push((dt) => { for (const s of stacks) { s.t = (s.t || 0) + dt; if (s.t > 20) { s.t = 0; if (s.n > 28 && !playerNear(s.x, s.z, 8)) s.take(4); } } });
  const S = K.baler = { busy: false, t: 0 };
  const run = () => { if (S.busy || outB.room < 2) return false; S.busy = true; S.t = 0; Audio.near('press', bx, bz, 30); return true; };
  K.anim.push((dt) => {
    if (!S.busy) return;
    S.t += dt;
    const u = S.t < 3 ? smooth(S.t / 3) : 1 - smooth(clamp((S.t - 3.4) / 2, 0, 1));
    ram.position.y = 4.6 - u * 3.4;
    const top = S.t < 3 ? 2.85 - smooth(S.t / 3) * 1.8 : S.t < 3.6 ? 1.05 : 0.25 + 2.6 * smooth(clamp((S.t - 3.6) / 2, 0, 1));
    lumpIn.scale.y = Math.max(0.1, Math.min(2.6, top - 0.25)); lumpIn.position.y = 0.25 + lumpIn.scale.y / 2;
    if (S.t > 3 && !S.done) { S.done = true; emit.dust(bx, 1.2, bz - 1.4, 8, 0.8); Audio.near('clank', bx, bz, 25); }
    if (S.t > 5.6) { S.busy = false; S.done = false; outB.add(2); }
  });
  // material handler with a magnet: swings between the scrap mountain and the baler's hopper
  const hx = 148, hz = 33.5;
  const base = new Kit();
  base.box(M.black, 4.2, 0.9, 1.0, 0, 0.45, -1.3); base.box(M.black, 4.2, 0.9, 1.0, 0, 0.45, 1.3);
  base.box(M.darkSteel, 2.4, 0.6, 2.0, 0, 1.1, 0);
  base.toBatch(B, hx, 0, hz, 0); colBox(hx, hz, 2.1, 1.8, 0, 1.4);
  const up = new THREE.Group(); up.position.set(hx, 1.4, hz); K.add(up);
  const uk = new Kit();
  uk.box(C.yellow(), 3.2, 1.2, 2.6, -0.6, 0.6, 0);
  uk.box(C.yellow(), 1.6, 0.7, 1.4, 0.8, 1.55, -0.6); uk.box(M.carGlass, 1.6, 1.0, 1.4, 0.8, 2.4, -0.6, 0, 0, 0, false); uk.box(C.yellow(), 1.7, 0.12, 1.5, 0.8, 2.95, -0.6);
  uk.box(M.darkSteel, 1.4, 1.0, 2.4, -1.9, 0.9, 0);
  uk.toGroup(up);
  const boom = new THREE.Group(); boom.position.set(0.6, 1.4, 0.6); up.add(boom);
  const bk = new Kit(); bk.box(C.yellow(), 0.6, 0.7, 8.0, 0, 0, 4.0); bk.toGroup(boom);
  boom.rotation.x = -0.45;
  const cableM = new THREE.Mesh(GEO.box, M.chain); K.add(cableM);
  const mag = new THREE.Group(); K.add(mag);
  const mk = new Kit(); mk.cyl(M.darkSteel, 0.9, 0.35, 0, 0, 0, 0, 0, 0, 18); mk.cyl(C.red(), 0.3, 0.3, 0, 0.32, 0, 0, 0, 0, 10); mk.toGroup(mag);
  const lump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6, 0), C.rust()); lump.scale.set(1.2, 0.7, 1); lump.position.y = -0.55; lump.castShadow = true; mag.add(lump);
  const opDrv = new Humanoid(Object.assign(randomLook(), { helmet: '#f4f4f0' })); opDrv.root.position.set(0.8, 1.2, -0.75); up.add(opDrv.root);
  // the boom tip is 7.8 m out and a little to the side of the slew axis
  const REACH = 7.82, OFF = Math.atan2(0.6, 7.8);
  const yawPile = Math.atan2(158 - hx, 40 - hz) - OFF, yawHop = Math.atan2(-7, 2.7) - OFF;
  const feed = [hx + Math.sin(yawHop + OFF) * REACH, hz + Math.cos(yawHop + OFF) * REACH];
  box(B, M.darkSteel, 2.6, 1.1, 2.6, feed[0], 0, feed[1], 0, { col: true });
  box(B, C.rust(), 2.3, 0.1, 2.3, feed[0], 1.0, feed[1], 0);
  const tip = new THREE.Vector3();
  let mt = rand(0, 10);
  K.anim.push((dt, t) => {
    mt += dt;
    const c = mt % 16;
    // 0-4 swing to the pile, 4-6 down and grab, 6-10 swing to the hopper, 10-12 drop, 12-16 wait
    let yw, drop, carry;
    if (c < 4) { yw = yawHop + (yawPile - yawHop) * smooth(c / 4); drop = 0; carry = false; }
    else if (c < 6) { yw = yawPile; drop = Math.sin(((c - 4) / 2) * PI) * 0.8; carry = c > 5; }
    else if (c < 10) { yw = yawPile + (yawHop - yawPile) * smooth((c - 6) / 4); drop = 0; carry = true; }
    else if (c < 12) { yw = yawHop; drop = Math.sin(((c - 10) / 2) * PI) * 1.2; carry = c < 11; if (c >= 11 && !mag.userData.dropped) { mag.userData.dropped = true; Audio.near('clank', feed[0], feed[1], 25); emit.dust(feed[0], 1.3, feed[1], 6, 0.6); } }
    else { yw = yawHop; drop = 0; carry = false; mag.userData.dropped = false; }
    up.rotation.y = yw;
    boom.updateMatrixWorld(true); tip.set(0, 0, 8.0); boom.localToWorld(tip);
    mag.position.set(tip.x, tip.y - 2.8 - drop, tip.z);
    lump.visible = carry;
    cableM.position.set(tip.x, (tip.y + mag.position.y + 0.2) / 2, tip.z); cableM.scale.set(0.05, Math.max(0.1, tip.y - mag.position.y - 0.2), 0.05);
    opDrv.update(dt, { sit: 1, drive: true, grounded: true, lookYaw: 0 });
  });
  const panel = [bx - 1.2, bz - 2.4];
  box(B, M.darkSteel, 0.9, 1.15, 0.5, panel[0], 0, panel[1] + 0.5, 0, { col: true });
  box(B, M.greenLight, 0.16, 0.16, 0.05, panel[0], 1.15, panel[1] + 0.24, 0, { cast: false });
  use(K, panel[0], panel[1], 1.3, (p) => (p.carry.n ? null : S.busy ? 'پرس در حال کار است…' : outB.room < 2 ? 'جای عدل‌ها پر است؛ اول عدل‌ها را ببر' : 'روشن کردن پرس ضایعات (+' + faNum(Math.round(10 * mul())) + ')'), (p) => {
    if (S.busy || outB.room < 2) { Audio.play('deny'); G.ui.toast(S.busy ? 'پرس همین الان کار می‌کند؛ صبر کن.' : 'کنار پرس جا نیست؛ عدل‌ها را روی دسته‌های عدل (غرب حیاط) بچین.', '', 'بازیافت', 3200); return; }
    workAt(p, panel[0], panel[1], panel[0], panel[1] + 0.6, 2.0, 'panel', () => { if (run()) { pay(10, panel[0], 1, panel[1]); G.ui.toast('پرس ضایعات را فشرد؛ دو عدل تازه کنار دستگاه آمد.', 'good', 'بازیافت', 3000); } });
  });
  K.freeWork.push(
    { id: 'bale', title: 'چیدن عدل‌های ضایعات', desc: 'عدل‌های فشرده را از کنار پرس ضایعات (مرکز بازیافت، شرق) بردار و روی دسته‌های عدل بچین.', payText: '۱۶ سکه هر عدل', item: 'bale', max: 2,
      picks: [{ ...spotAt(bx - 4.6, bz - 2.2, 0, 2.0), label: 'برداشتن عدل', ready: () => outB.n > 0, take: (n) => outB.take(n), giveBack: (n) => outB.add(n) }],
      drops: stacks.map((s) => ({ ...spotAt(s.x + 2.3, s.z, 0, 2.2), label: 'چیدن عدل روی دسته', ready: () => !s.full, wait: 'این دسته پر است', put: (k, n) => s.add(n), pay: () => 16 })) },
    { id: 'balerrun', title: 'اپراتوری پرس ضایعات', desc: 'با پنل کنار پرس (مرکز بازیافت) ضایعات را عدل کن.', payText: '۱۰ سکه هر بار', picks: [], drops: [], spot: () => [panel[0], 0, panel[1]] },
  );
  K.stations.push({ title: 'اپراتور پرس', extra: true, x: panel[0] - 0.8, z: panel[1], yaw: 0, plan: { title: 'پرس ضایعات', next: () => {
    if (!S.busy && outB.room >= 2 && !playerNear(panel[0], panel[1], 4)) return [{ walk: [[panel[0] - 0.8, panel[1]]], face: 0 }, { anim: 'panel', dur: 1.8 }, { fn: () => { run(); } }, { until: () => !S.busy, max: 12 }, { dur: rand(8, 18) }];
    return [{ walk: [[panel[0] - 0.8, panel[1]]], face: 0 }, { anim: 'inspect', dur: rand(3, 6) }];
  } } });
  K.stations.push({ title: 'عدل‌چین', extra: true, x: bx - 4.6, z: bz - 3, yaw: 0, plan: { title: 'چیدن عدل', next: () => {
    const Y = stacks.filter((s) => !s.full).sort((a, c) => a.n - c.n)[0];
    if (outB.n < 4 || !Y) return [{ go: [bx - 4.4, bz - 3.2], face: 0 }, { anim: 'inspect', dur: rand(3, 6) }];
    return [{ go: [bx - 4.6, bz - 2.2], face: 0 }, { anim: 'crouch', dur: 0.9 }, { fn: (q) => { if (!outB.take(1)) return false; q.setCarryItem('bale', 1); } }, { go: [Y.x + 2.3, Y.z], face: -PI / 2 }, { anim: 'crouch', dur: 0.8 }, { fn: (q) => { Y.add(1); q.setCarryItem(null); } }];
  } } });
  K.slot('baler', bx + 3.5, bz - 1.8, bx + 3.9, bz, { anim: 'wrench', dur: 3.4, label: 'تعمیر جک هیدرولیک پرس', ly: 1.3, on: (s) => { s.em = addEmitter(() => emit.gas(bx + 4, 1.4, bz - 1.2, 0, 0.2, -1), 12, bx + 4, 1.4, bz - 1.2); }, off: (s) => { if (s.em) s.em.on = false; } });
  K.slot('baler', bx - 2, bz + 1.8, bx - 2, bz, { anim: 'wrench', dur: 3.4, label: 'تعمیر جک هیدرولیک پرس', ly: 1.3 });
  K.slot('baler', hx - 2.6, hz - 1, hx, hz, { anim: 'wrench', dur: 3.4, label: 'سرویس جرثقیل آهنربایی', ly: 1.0 });
}

// =============================================================================================
// east: truck depot with a fuel station and a tyre shop
// =============================================================================================
function truckDepot(K) {
  const B = K.B;
  pave(K, M.asphalt, 74, 18, 104, 66, 0.025);
  // fuel canopy and pumps
  const fx = 89, fz = 26;
  for (const [ox, oz] of [[-7, -3.5], [7, -3.5], [-7, 3.5], [7, 3.5]]) box(B, M.white, 0.4, 5.4, 0.4, fx + ox, 0, fz + oz, 0, { col: true });
  box(B, M.white, 16, 0.6, 9, fx, 5.4, fz); box(B, C.red(), 16.1, 0.5, 9.1, fx, 5.3, fz);
  box(B, M.lamp, 14, 0.04, 7, fx, 5.38, fz, 0, { cast: false });
  signBoard(K, ['جایگاه سوخت کامیون'], fx, fz - 4.6, PI, 6, 1.2, { bg: '#9c1f1f', y: 6.4 });
  for (const px of [fx - 3.5, fx + 3.5]) {
    box(B, M.concreteDark, 1.4, 0.2, 5, px, 0, fz, 0, { col: true });
    box(B, M.white, 0.9, 1.9, 0.6, px, 0.2, fz, 0, { col: true });
    box(B, M.screen, 0.5, 0.3, 0.02, px, 1.5, fz - 0.31, 0, { cast: false });
    box(B, M.screen, 0.5, 0.3, 0.02, px, 1.5, fz + 0.31, 0, { cast: false });
    K.slot('pump', px, fz - 1.5, px, fz, { anim: 'panel', dur: 2.8, label: 'کالیبره کردن پمپ سوخت', ly: 1.3 });
  }
  // parked trucks in bays
  for (let i = 0; i < 4; i++) {
    const x = 78 + i * 7, z = 48;
    for (const s of [-3.4, 3.4]) box(B, M.lineWhite, 0.12, 0.02, 15, x + s, 0.04, z + 1.5, 0, { cast: false });
    semi(K, x, z, [0x2a5ea8, 0xd2261f, 0xf2b705, 0x2c7a43][i]);
    const wz = z - 4.6;
    if (i !== 2) K.slot('tyre', x + 1.75, wz, x + 1.1, wz, { anim: 'wrench', dur: 3.4, label: 'تعویض لاستیک کامیون', ly: 0.5, on: (s) => { s.em = addEmitter(() => emit.dust(x + 1.2, 0.3, wz, 2, 0.4), 3, x + 1.2, 0.3, wz); }, off: (s) => { if (s.em) s.em.on = false; } });
  }
  // tyre shop: open shed with tyre stacks
  const sx = 100, sz = 62;
  box(B, M.sheetGreen, 0.3, 5, 7, sx + 3.4, 0, sz, 0, { col: true });
  box(B, M.sheetGreen, 7, 5, 0.3, sx, 0, sz + 3.4, 0, { col: true });
  box(B, M.sheetGrey, 7.6, 0.3, 7.6, sx, 5, sz);
  for (const [px, pz] of [[sx - 2, sz + 2], [sx + 1.5, sz + 2.4], [sx + 2.4, sz - 1.5]]) { for (let k = 0; k < 5; k++) cyl(B, M.rubberBlack, 0.5, 0.3, px, k * 0.3, pz, 14); colCyl(px, pz, 0.5, 0, 1.5); }
  signBoard(K, ['تعمیرگاه و لاستیک'], sx, sz - 3.9, PI, 4, 0.9, { bg: '#2c7a43', y: 4.0 });
  // a water cooler: a sip of cold water (+energy)
  waterCooler(K, fx - 7.6, fz + 2);
  waterCooler(K, -100, -11.2, PLAT_Y);
  waterCooler(K, -121.5, 17);
  waterCooler(K, 118.6, 19.5);
}
function semi(K, x, z, color) {
  // local +z forward; parked with the cab to the south (towards the road)
  const k = new Kit();
  k.box(paint(color, 0.5, 0.3), 2.5, 2.7, 7.8, 0, 2.55, -4.7);
  k.box(M.darkSteel, 2.2, 0.3, 7.8, 0, 1.0, -4.7);
  k.box(M.darkSteel, 2.0, 0.3, 6.2, 0, 0.95, 2.2);
  for (const lz of [-6.6, -7.8, 0.2, 1.4, 4.6]) for (const lx of [-1.05, 1.05]) { k.cyl(M.rubberBlack, 0.5, 0.35, lx, 0.5, lz, 0, 0, PI / 2, 14); k.cyl(M.chrome, 0.3, 0.36, lx, 0.5, lz, 0, 0, PI / 2, 12); }
  const cab = truckCabKit(k, pick([0x2a5ea8, 0xd2261f, 0xf2f2ee]), 2.9, 5.6, {});
  staticSteer(k, cab.steer);
  k.toBatch(K.B, x, 0, z, PI);
  colBox(x, z + 4.7, 1.3, 3.9, 0, 3.9); colBox(x, z - 4.25, 1.3, 1.45, 0, 3.0);
}
function waterCooler(K, x, z, y = 0) {
  const B = K.B;
  box(B, M.white, 0.45, 1.0, 0.45, x, y, z, 0, { col: true });
  cyl(B, paint(0x7fc8ff, 0.1, 0.1), 0.17, 0.42, x, y + 1.0, z, 12);
  box(B, M.darkSteel, 0.08, 0.06, 0.1, x, y + 0.82, z + 0.25);
  use(K, x, z + 0.8, 1.0, (p) => (p.carry.n ? null : 'نوشیدن آب خنک (+۶ انرژی)'), (p) => {
    workAt(p, x, z + 0.8, x, z, 1.6, 'clean', () => {
      G.save.energy = clamp((G.save.energy ?? 100) + 6, 0, 100); G.ui.energy && G.ui.energy(G.save.energy, true);
      Audio.play('splash'); G.ui.toast('آب خنک خوردی. (+۶ انرژی)', 'good', null, 2000);
    }, y);
  }, y);
}

// =============================================================================================
// the workers' canteens: tea, a hot meal (energy)
// =============================================================================================
function canteens(K) {
  const C1 = { name: 'غذاخوری کارگران', keeper: 'آشپز', bg: '#8a3a00', apron: '#f2f2ee', cafe: true, order: 'یک پرس غذای گرم لطفاً!', instant: { name: 'غذای گرم و چای', price: 14, energy: 40 } };
  const C2 = { name: 'بوفه و چایخانه', keeper: 'بوفه‌دار', bg: '#5a3a2a', apron: '#3b2a1f', cafe: true, order: 'یه چای و ساندویچ!', instant: { name: 'چای و ساندویچ', price: 9, energy: 24 } };
  const a = cityBuilding(K, { x: -96, z: 26, door: -1, floors: 1, kind: 'shop', shop: C1, seed: 300, wall: '#d6d0c4', style: 0, name: C1.name });
  shopSign(K, a, C1.name, C1.bg);
  const c = cityBuilding(K, { x: 145, z: 60, door: -1, floors: 1, kind: 'shop', shop: C2, seed: 301, wall: '#c9c2b6', style: 1, name: C2.name });
  shopSign(K, c, C2.name, C2.bg);
  for (const bl of [a, c]) { const [x0, z0] = bl.W(-6, -6), [x1, z1] = bl.W(6, 6); K.mapPaint.push({ t: 'shop', x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) }); }
  // benches outside for the break
  for (const [x, z, ry] of [[-102, 17.4, 0], [-90, 17.4, 0], [139, 51.6, 0], [151, 51.6, 0]]) {
    box(K.B, M.wood, 2, 0.08, 0.5, x, 0.45, z, ry);
    box(K.B, M.wood, 2, 0.4, 0.06, x, 0.6, z - 0.24, ry);
    for (const k of [-0.85, 0.85]) box(K.B, M.darkSteel, 0.08, 0.45, 0.45, x + k, 0, z, ry);
    colBox(x, z, 1, 0.3, 0, 0.5);
  }
  cityLife(K, { n: 1 });
  playerCity(K);
}
