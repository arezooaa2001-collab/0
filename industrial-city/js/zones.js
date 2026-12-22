import { THREE, G, rand, randi, pick, PI, clamp } from './core.js';
import { furnish } from './extras.js';
import { M, paint, flat, nightEmissive } from './materials.js';
import { T, tankLabel } from './textures.js';
import { box, boxR, cyl, cone, sphere, pipe, pipeLine, railing, stairs, platform, pylon, cable, crate, pallet, barrel, container, fence, lamp, addGlow, colBox, colCyl, GEO, building } from './build.js';
import { tree } from './nature.js';
import { ZoneCtx, ownMat, road, pave, signBoard, baseZone, labelledTank, treeRow, flagPole, outerTrees, facadeBuilding, HALF } from './zonekit.js';
import { parkedCar, trafficCar, Route, staticSteer } from './cars.js';
import { Kit, truckCabKit } from './kit.js';
import { Humanoid, randomLook } from './character.js';
import { addEmitter, emit } from './particles.js';
import { factory, BELT } from './factory.js';
import { forkYard, raceCar } from './jobs.js';
import { spotAt, sidewalkPoints } from './freework.js';
import { cityBuilding, doorSystem, shopSign, cityLife, playerCity, cityTick, cityAction } from './city.js';
import { industryWings } from './industry2.js';
import { terrainClear } from './terrain.js';
import { hall } from './halls.js';
import { helipad, HELIPADS } from './heli.js';
import { REGIONS, buildRegion } from './regions.js';

export const ZONES = [
  { id: 'industrial', name: 'صنعت‌شهر مرکزی', short: 'صنعت‌شهر', color: '#ff7a00', desc: 'انبار، کانتینر، کارخانه و کارگاه ساختمانی', north: 'city' },
  { id: 'power', name: 'نیروگاه برق', short: 'نیروگاه', color: '#38a3ff', desc: 'برج‌های خنک‌کن، پست برق و مزرعه خورشیدی' },
  { id: 'gas', name: 'پالایشگاه گاز', short: 'پالایشگاه گاز', color: '#3ddc84', desc: 'مخازن کروی، برج تقطیر و مشعل' },
  { id: 'water', name: 'تصفیه‌خانه آب', short: 'تصفیه‌خانه', color: '#38e1ff', desc: 'حوضچه‌های ته‌نشینی، هوادهی و برج آب' },
  { id: 'fuel', name: 'انبار نفت (بنزین و گازوئیل)', short: 'انبار سوخت', color: '#ffc21a', desc: 'مخازن بنزین و گازوئیل، سکوی بارگیری تانکر' },
  { id: 'city', name: 'شهر', short: 'شهر', color: '#ff5fa2', desc: 'خیابان‌ها، ساختمان‌ها، چراغ‌ها و تاسیسات شهری', north: 'industrial' },
  ...REGIONS,
];

// where the tunnels lead: the transit road joins the zones in a ring (east tunnel to the next one,
// west tunnel to the one before), and the north road joins the industrial zone and the city
export function zoneLink(index, dir) {
  const n = ZONES.length, def = ZONES[index];
  let zone = -1;
  if (dir === 'e') zone = (index + 1) % n;
  else if (dir === 'w') zone = (index + n - 1) % n;
  else if (dir === 'n' && def.north) zone = ZONES.findIndex((z) => z.id === def.north);
  if (zone < 0) return null;
  return { zone, at: dir === 'e' ? 'w' : dir === 'w' ? 'e' : 'n', name: ZONES[zone].name, short: ZONES[zone].short };
}

export function buildZone(index) {
  const def = ZONES[index];
  G.colliders.clear(); G.emitters.length = 0; terrainClear(); G.roofs = [];
  const K = new ZoneCtx(def);
  K.links = { w: zoneLink(index, 'w'), e: zoneLink(index, 'e'), n: zoneLink(index, 'n') };
  if (def.region) buildRegion(K, def);
  else ({ industrial, power, gas, water, fuel, city })[def.id](K);
  // every zone has a rescue helicopter on a pad near the station
  const hp = HELIPADS[def.id] || (def.region && [-54, -35, PI / 2]); if (hp) helipad(K, hp[0], hp[1], hp[2]);
  // a football pitch, cones, crates, drums and a motorbike
  try { K.extras = furnish(K, def); } catch (e) { console.error('extras', e); }
  K.finish();
  // in every zone a pair of surveyors walks the sidewalks with phones, mapping the streets
  const sw = sidewalkPoints(K);
  if (sw.length > 6) {
    const pts = shuffleArr(sw.slice());
    K.npcJobs.push({ title: 'نقشه‌برداری با گوشی', phone: true, spots: pts.slice(0, 6).map(([x, z]) => [x, z, 'phone']) });
    K.npcJobs.push({ title: 'نقشه‌برداری خیابان', phone: true, spots: pts.slice(6, 12).map(([x, z]) => [x, z, 'phone']) });
  }
  return K;
}

const sparkFx = (s, x, y, z) => { s.em = addEmitter(() => emit.sparks(x, y, z, 5), 6, x, y, z); s.offFx = () => (s.em.on = false); };

// ===================================================== industrial
function industrial(K) {
  const B = K.B;
  // 340 m wide: the old site in the middle, a new wing of 100 m on each side
  baseZone(K, { title: 'صنعت‌شهر مرکزی', sub: 'منطقه ویژه صنعتی', ground: M.concrete, backdrop: 'city', signBg: '#8a3a00', northGate: true, bounds: { x0: -170, x1: 170, z0: -HALF, z1: HALF }, westGap: [-24, -12] });
  road(K, -168, 10, 168, 10, 8);
  // ---- warehouse ----
  const wx = -36, wz = -24, ww = 40, wd = 20, wh = 10;
  // a real hall: roller shutters that open (button beside each), racking and goods inside
  hall(K, { x: wx, z: wz, w: ww, d: wd, h: wh, wall: M.sheetCream, band: M.sheetRed, bandH: 1.2, floorY: 1.2, front: 1, doors: [-12, 0, 12].map((dx) => ({ dx, w: 5, h: 5 })), kind: 'store', name: 'انبار مرکزی', seed: 3 });
  for (let i = 0; i < 5; i++) box(B, M.glass, 4, 0.1, 6, wx - 16 + i * 8, wh + 0.4, wz, 0, { cast: false });
  for (let i = 0; i < 4; i++) cyl(B, M.steel, 0.5, 1.2, wx - 12 + i * 8, wh + 0.4, wz + 6, 12);
  for (const dx of [-12, 0, 12]) {
    box(B, M.hazard, 0.35, 6.2, 0.3, wx + dx - 2.95, 0, wz + wd / 2 + 0.15);
    box(B, M.hazard, 0.35, 6.2, 0.3, wx + dx + 2.95, 0, wz + wd / 2 + 0.15);
    box(B, M.lamp, 0.8, 0.12, 0.3, wx + dx, 6.9, wz + wd / 2 + 0.3, 0, { cast: false });
    addGlow(K.group, wx + dx, 6.8, wz + wd / 2 + 0.5, 2.4);
  }
  // loading dock + stairs
  box(B, M.concreteDark, ww, 1.2, 3, wx, 0, wz + wd / 2 + 1.5, 0, { col: true });
  for (let i = 0; i < 8; i++) box(B, M.rubberBlack, 0.3, 0.5, 0.25, wx - 18 + i * 5, 0.5, wz + wd / 2 + 3.1);
  stairs(B, -14.2, -12.5, -PI / 2, 1.6, 1.2);
  signBoard(K, ['انبار مرکزی', 'سکوی بارگیری'], wx, wz + wd / 2 + 0.2, 0, 6, 1.6, { bg: '#1d4ea8', y: 7.4 });
  // stacked crates by the dock (stock)
  for (let i = 0; i < 4; i++) { pallet(B, -46 + i * 1.6, -7.2); for (let k = 0; k < 2; k++) crate(B, -46 + i * 1.6, 0.14 + k * 0.6, -7.2, 0.6); }
  colBox(-43.6, -7.2, 3.2, 0.6, 0, 1.4);
  // ---- admin office ----
  facadeBuilding(K, -24, -42, 14, 7, 7.2, 11, '#d6d0c4', { ac: 2 });
  signBoard(K, ['دفتر سرکارگر'], -24, -38.4, 0, 4, 1.0, { bg: '#2d3a48', y: 3.3 });
  // ---- container yard ----
  const cols = [0x9c2f22, 0x1f5f9e, 0x2c7a43, 0xe07a10, 0x7d7f83, 0x6a2c6e, 0xc9a227];
  const rows = [-40, -31, -22, -13], xs = [18, 25, 32, 46, 53, 60];
  const tops = [];
  rows.forEach((rz, ri) => xs.forEach((x, xi) => {
    for (const dz of [0, 2.5]) {
      const lv = ((ri * 7 + xi * 3 + (dz ? 1 : 0)) % 3) + (xi === 2 && ri === 1 ? 0 : 0);
      const n = Math.max(1, lv);
      for (let l = 0; l < n; l++) container(B, colMat(cols[(ri * 5 + xi * 2 + l + (dz ? 3 : 0)) % cols.length]), x, l * 2.59, rz + dz, 0);
      if (n === 1) tops.push([x, rz + dz]);
    }
  }));
  // stairs and crate steps to reach the tops
  stairs(B, 39.4, -37.5, PI / 2, 1.2, 2.59);
  stairs(B, 39.4, -19.5, PI / 2, 1.2, 2.59);
  for (const [x, z] of [[21.5, -26.8], [56.5, -14.7], [28.4, -35.8]]) { crate(B, x, 0, z, 0.8); colBox(x, z, 0.4, 0.4, 0, 0.8); crate(B, x + 0.85, 0, z, 0.8); crate(B, x + 0.85, 0.8, z, 0.8); colBox(x + 0.85, z, 0.4, 0.4, 0, 1.6); }
  shuffleArr(tops).slice(0, 5).forEach(([x, z]) => K.slot('container', x, z, x, z, { y: 2.59, kind: 'inspect', anim: 'inspect', dur: 2.2, label: 'بازرسی پلمب', radius: 2.4, ly: 0.5 }));
  K.slot('container', 18 - 3.4, -40, 18 - 3.1, -40, { kind: 'inspect', anim: 'inspect', dur: 2.2, label: 'بازرسی پلمب' });
  K.slot('container', 63.9, -10.5, 63.1, -10.5, { kind: 'inspect', anim: 'inspect', dur: 2.2, label: 'بازرسی پلمب' });
  // gantry crane moving over the yard
  gantry(K);
  // ---- box factory: hall, machine, conveyor, pallets, forklift, delivery truck, crew ----
  factory(K);
  // the player's own forklift with a pallet yard, and a car with a race around the site
  forkYard(K, {
    fork: [51, 20, PI / 2],
    sources: [[64.6, 17.6, PI / 2], [64.6, 20.6, PI / 2], [64.6, 23.6, PI / 2]],
    bays: [[52.5, 26.4, 0], [56, 26.4, 0], [59.5, 26.4, 0]],
    sign: [57, 29.6, PI],
  });
  raceCar(K, { car: [2, -32, 0], color: 0xd21f2b, par: 30, gates: [[2, -18], [1, 10], [1, 56], [-14, 62], [-56, 62], [-66, 46], [-66, 24], [-65, 6], [-30, 7], [-14, 7], [1, -6]] });
  for (const x of [-19, -14, -10.5]) K.slot('conveyor', x, BELT.z + 1.9, x, BELT.z, { anim: 'wrench', dur: 3.2, label: 'تعمیر غلتک', ly: 1.0, on: (s) => { K.convOn = false; sparkFx(s, x, 0.9, BELT.z + 0.5); }, off: (s) => { s.offFx && s.offFx(); K.convOn = !K.slots.conveyor.some((q) => q.active); } });
  pipeLine(B, paint(0x9aa1a8, 0.4, 0.7), [[-22, 8, 46], [-16, 8, 46], [-16, 0.3, 46]], 0.35, 12);
  // silos
  for (const [x, z] of [[-60, 18], [-54, 18]]) { cyl(B, M.steel, 2.4, 14, x, 4, z, 24, { col: true }); cone(B, M.steel, 2.4, 0.3, 2, x, 18, z, 24); cone(B, M.steel, 0.4, 2.4, 2.2, x, 1.8, z, 24); for (let a = 0; a < 4; a++) pipe(B, M.darkSteel, x + Math.cos(a * 1.57 + 0.78) * 2.2, 0, z + Math.sin(a * 1.57 + 0.78) * 2.2, x + Math.cos(a * 1.57 + 0.78) * 2.2, 4.2, z + Math.sin(a * 1.57 + 0.78) * 2.2, 0.15, 6); colCyl(x, z, 2.4, 0, 4); }
  // ---- construction site ----
  const sxs = [22, 30, 38, 46], szs = [30, 38, 46];
  for (const x of sxs) for (const z of szs) { box(B, paint(0xb3261e, 0.5, 0.5), 0.35, 12, 0.35, x, 0, z, 0, { col: true }); box(B, M.concreteDark, 0.9, 0.3, 0.9, x, 0, z); }
  for (let f = 1; f <= 3; f++) {
    for (const z of szs) box(B, paint(0xb3261e, 0.5, 0.5), 24.4, 0.4, 0.3, 34, f * 4 - 0.4, z);
    for (const x of sxs) box(B, paint(0xb3261e, 0.5, 0.5), 0.3, 0.4, 16.4, x, f * 4 - 0.4, 38);
  }
  box(B, M.concrete, 16.4, 0.25, 16.4, 30, 3.75, 38); colBox(30, 38, 8.2, 8.2, 3.5, 4.0);
  stairs(B, 37, 24.1, 0, 1.4, 4.0);
  for (let i = 0; i < 4; i++) pipe(B, M.steel, 20 + i * 0.25, 0.1, 25, 28 + i * 0.25, 0.1, 25, 0.03, 5);
  cyl(B, paint(0xe07a10, 0.5, 0.3), 0.9, 1.3, 50, 0.6, 27, 14);
  for (const [x, z] of [[22, 30], [38, 46], [46, 30], [30, 46]]) K.slot('weld', x + (x < 34 ? -1.2 : 1.2), z + (z < 38 ? -1.1 : 1.1), x, z, { anim: 'weld', dur: 3.6, label: 'جوشکاری اتصال', ly: 0.4 });
  towerCrane(K, 56, 56);
  // parked cars + trees
  for (let i = 0; i < 4; i++) parkedCar(B, 10.5, -42 + i * 5.5, 0, [0xd0d4d8, 0x203a5c, 0x9c1f1f, 0x2b2b2b][i]);
  outerTrees(K, 50, tree);
  flagPole(K, -12, -44, 0x239f40);
  K.missions = [
    { title: 'بارگیری کامیون', desc: 'کارتن‌های تولید کارخانه را از پالت‌های کنار کامیون بردار، از رمپ بالا ببر و داخل کامیون بچین.', kind: 'carry', src: 'loadSrc', dst: 'loadDst', count: 6, reward: 380 },
    { title: 'تعمیر نوار نقاله', desc: 'غلتک‌های خراب نوار نقاله کارخانه جرقه می‌زنند و نوار ایستاده. با آچار درستشان کن.', kind: 'work', tag: 'conveyor', count: 3, reward: 330 },
    { title: 'بازرسی پلمب کانتینرها', desc: 'پلمب کانتینرهای علامت‌دار را چک کن. بعضی روی کانتینرها هستند: بپر یا از پله برو بالا.', kind: 'work', tag: 'container', count: 4, reward: 360 },
    { title: 'جوشکاری اسکلت فلزی', desc: 'اتصالات پای ستون‌های کارگاه ساختمانی را جوش بده.', kind: 'work', tag: 'weld', count: 3, reward: 400 },
  ];
  K.npcJobs = [
    { title: 'چیدمان پالت‌ها', spots: [[-50, -6, 'crouch'], [-26, -6, 'crouch'], [-46, -8.5, 'crouch']] },
    { title: 'بازرسی کانتینرها', spots: [[36.8, -28, 'inspect'], [49, -14.6, 'inspect'], [38, -10, 'inspect']] },
    { title: 'سرویس دودکش کارخانه', spots: [[-47, 53, 'wrench'], [-20.5, 44, 'panel']] },
    { title: 'اندازه‌گیری اسکلت', spots: [[26, 28.5, 'inspect'], [42, 28.5, 'inspect'], [48, 40, 'inspect']] },
    { title: 'نظافت سکوی بارگیری', spots: [[-50, -10.2, 'clean'], [-30, -10.2, 'clean']] },
    { title: 'تعمیر قفسه‌های انبار', spots: [[-56, -8.5, 'hammer'], [-20, -8.5, 'hammer']] },
    { title: 'کنترل کیفیت محموله', spots: [[-33, 16.5, 'inspect'], [-12, -5.5, 'inspect']] },
    { title: 'روغن‌کاری جرثقیل', spots: [[12.5, -42, 'wrench'], [12.5, -8, 'wrench']] },
  ];
  // the two new wings: railway, foundry, sawmill and canteen (west); cold store, concrete plant,
  // recycling, truck depot and buffet (east)
  industryWings(K);
  K.missions.push(
    { title: 'تعمیر سیگنال‌های راه‌آهن', desc: 'سیگنال‌های ایستگاه راه‌آهن (غرب منطقه) جرقه می‌زنند. تابلوی پای هر سیگنال را تعمیر کن.', kind: 'work', tag: 'signal', count: 3, reward: 380 },
    { title: 'نمونه‌گیری کوره ذوب', desc: 'در کارخانه ذوب فولاد (غرب) از کوره نمونه بگیر و قالب‌های شمش را تمیز کن.', kind: 'work', tag: 'furnace', count: 3, reward: 400 },
    { title: 'تعمیر اره نواری', desc: 'تیغه اره نواری کارگاه چوب‌بری (شمال غرب) کند شده؛ عوضش کن و ریل واگن اره را روغن بزن.', kind: 'work', tag: 'saw', count: 2, reward: 340 },
    { title: 'تعمیر پرس ضایعات', desc: 'جک هیدرولیک پرس مرکز بازیافت (شرق) روغن نشت می‌دهد؛ تعمیرش کن.', kind: 'work', tag: 'baler', count: 2, reward: 360 },
    { title: 'تعویض لاستیک کامیون‌ها', desc: 'لاستیک کامیون‌های پارکینگ کامیون (شرق) را عوض کن.', kind: 'work', tag: 'tyre', count: 3, reward: 380 },
    { title: 'دمای کامیون‌های یخچال‌دار', desc: 'دمای یخچال کامیون‌های کنار سکوی سردخانه (جنوب شرق) را بخوان و ثبت کن.', kind: 'work', tag: 'reefer', count: 3, reward: 330 },
    { title: 'کالیبره کردن پمپ‌های سوخت', desc: 'پمپ‌های جایگاه سوخت کامیون (شرق) را کالیبره کن.', kind: 'work', tag: 'pump', count: 2, reward: 300 },
    { title: 'حمل سیمان به کارگاه ساختمانی', desc: 'کیسه‌های سیمان را از کارخانه بتن (جنوب شرق) به کارگاه ساختمانی کنار بتونیر ببر.', kind: 'carry', src: 'sackSrc', dst: 'sackDst', count: 4, reward: 440 },
  );
}
function colMat(hex) { return colourSheet(hex); }
const sheetCache = new Map();
function colourSheet(hex) { if (!sheetCache.has(hex)) { const m = M.sheetGrey.clone(); m.color.setHex(hex); m.userData.tile = M.sheetGrey.userData.tile; sheetCache.set(hex, m); } return sheetCache.get(hex); }
function shuffleArr(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// a driver sitting at the wheel of a parked vehicle, glancing around now and then
function seatedDriver(K, x, y, z, ry, look) {
  const h = new Humanoid(Object.assign(randomLook(), { helmet: '#f4f4f0' }, look || {}));
  h.root.position.set(x, y, z); h.root.rotation.y = ry; K.add(h.root);
  const ph = Math.random() * 9;
  K.anim.push((dt, t) => h.update(dt, { sit: 1, drive: true, grounded: true, lookYaw: Math.sin(t * 0.23 + ph) * 0.7 }));
  return h;
}
// glazed truck cab (seats, dashboard, steering wheel, gear lever, pedals) baked into the zone;
// kz0..kz1 run along the cab's own forward axis, (x, z, ry) place the cab's origin in the world
function parkedCab(K, x, z, ry, color, kz0, kz1, driver = true) {
  const k = new Kit(), cab = truckCabKit(k, color, kz0, kz1);
  staticSteer(k, cab.steer);
  k.toBatch(K.B, x, 0, z, ry);
  if (driver) {
    const c = Math.cos(ry), s = Math.sin(ry), d = cab.driver;
    seatedDriver(K, x + d.x * c + d.z * s, d.y, z - d.x * s + d.z * c, ry);
  }
}

function truck(K, x, z, ry, color) {
  const B = K.B, c = Math.cos(ry), s = Math.sin(ry);
  const P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  let p = P(0, 0);
  box(B, paint(color, 0.5, 0.3), 2.5, 2.7, 9, p[0], 1.2, p[1], ry, { col: true });
  box(B, M.darkSteel, 2.2, 0.3, 11, ...[P(0, -1)[0]], 0.8, P(0, -1)[1], ry);
  p = P(0, 4.55); box(B, M.darkSteel, 2.52, 2.72, 0.05, p[0], 1.19, p[1], ry);
  // cab at the -Z end, facing away from the open back
  parkedCab(K, x, z, ry + PI, 0x2a5ea8, 4.85, 7.4);
  p = P(0, -6.12); colBox(p[0], p[1], 1.25, 1.27, 0, 3.15, ry);
  for (const lz of [-6.2, -2.6, 2.4, 3.8]) for (const lx of [-1.05, 1.05]) { const q = P(lx, lz); B.add(GEO.cyl(14), M.rubberBlack, q[0], 0.5, q[1], 0, ry, PI / 2, 0.5, 0.35, 0.5); B.add(GEO.cyl(12), M.chrome, q[0], 0.5, q[1], 0, ry, PI / 2, 0.3, 0.36, 0.3); }
  // open back: pallets inside, as the drop zone
  p = P(0, 4.6);
  K.truckBack = p;
}

// crane operator's cab: glass on every side and in the floor, a seat, joystick consoles and the operator
function operatorCab(K, parent, x, y, z, w, h, d, frame, yaw) {
  const g = new THREE.Group(); g.name = 'opCab'; g.position.set(x, y, z); parent.add(g);
  const k = new Kit(), hw = w / 2, hd = d / 2, glass = M.carGlass, dark = paint(0x30353c, 0.6, 0.3);
  k.box(dark, w, 0.08, d, 0, -h / 2 + 0.04, 0);
  k.box(frame, w + 0.1, 0.12, d + 0.1, 0, h / 2 + 0.06, 0);
  for (const sx of [1, -1]) for (const sz of [1, -1]) k.box(frame, 0.07, h, 0.07, sx * hw, 0, sz * hd);
  for (const sz of [1, -1]) { k.box(glass, w - 0.08, h - 0.1, 0.015, 0, 0, sz * hd, 0, 0, 0, false); k.box(frame, w, 0.06, 0.06, 0, -h / 2 + 0.45, sz * hd); }
  for (const sx of [1, -1]) k.box(glass, 0.015, h - 0.1, d - 0.08, sx * hw, 0, 0, 0, 0, 0, false);
  const fy = -h / 2 + 0.08, c = Math.cos(yaw), s = Math.sin(yaw);
  const L = (lx, lz) => [lx * c + lz * s, -lx * s + lz * c];
  // seat with two side consoles and joysticks
  const st = L(0, -0.15);
  k.box(dark, 0.3, 0.35, 0.3, st[0], fy + 0.175, st[1]);
  k.box(M.seatDark, 0.5, 0.12, 0.5, st[0], fy + 0.41, st[1], 0, yaw, 0);
  const bk = L(0, -0.44); k.box(M.seatDark, 0.5, 0.7, 0.12, bk[0], fy + 0.82, bk[1], 0, yaw, 0);
  for (const sx of [1, -1]) {
    const q = L(sx * 0.42, 0.0); k.box(dark, 0.22, 0.55, 0.5, q[0], fy + 0.28, q[1], 0, yaw, 0);
    const j = L(sx * 0.42, 0.08); k.rod(M.black, j[0], fy + 0.55, j[1], j[0], fy + 0.75, j[1], 0.015, 6); k.sph(M.redLight, 0.03, j[0], fy + 0.76, j[1]);
  }
  const sc = L(0, hd - 0.2); k.box(M.screen, 0.4, 0.25, 0.03, sc[0], fy + 0.95, sc[1], 0, yaw, 0, false);
  k.toGroup(g);
  const op = new Humanoid(Object.assign(randomLook(), { helmet: '#f4f4f0' }));
  const r = L(0, 0.15); op.root.position.set(r[0], fy, r[1]); op.root.rotation.y = yaw; g.add(op.root);
  const ph = Math.random() * 9;
  K.anim.push((dt, t) => op.update(dt, { sit: 1, drive: true, grounded: true, lookYaw: Math.sin(t * 0.3 + ph) * 0.5 }));
  return g;
}

function gantry(K) {
  const g = new THREE.Group(); K.add(g);
  const legMat = paint(0xe0b000, 0.45, 0.4);
  const mk = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  for (const lx of [-3, 3]) for (const lz of [-44, -7]) { mk(new THREE.BoxGeometry(0.7, 16, 0.7), legMat, lx, 8, lz); mk(new THREE.CylinderGeometry(0.5, 0.5, 0.5, 12), M.rubberBlack, lx, 0.5, lz).rotation.z = PI / 2; }
  for (const lz of [-44, -7]) mk(new THREE.BoxGeometry(6.8, 0.8, 0.8), legMat, 0, 16.2, lz);
  for (const lx of [-3, 3]) mk(new THREE.BoxGeometry(0.9, 1.2, 38), legMat, lx, 16.8, -25.5);
  const trolley = mk(new THREE.BoxGeometry(5, 1.5, 3), paint(0x333a42, 0.5, 0.5), 0, 18, -25);
  const cab = operatorCab(K, g, 2.2, 16, -25, 1.6, 1.7, 1.8, paint(0x333a42, 0.5, 0.5), -PI / 2);
  const rope = mk(new THREE.CylinderGeometry(0.04, 0.04, 1, 6), M.black, 0, 12, -25);
  const spreader = mk(new THREE.BoxGeometry(2.6, 0.4, 6.2), legMat, 0, 8, -25);
  const legs = [];
  for (const lx of [-3, 3]) for (const lz of [-44, -7]) { const c = colBox(lx, lz, 0.45, 0.45, 0, 16); c.ox = lx; c.dyn = true; legs.push(c); }
  let t = 0;
  K.anim.push((dt) => {
    t += dt;
    const gx = 35 + Math.sin(t * 0.05) * 17;
    g.position.x = gx;
    const tz = -25.5 + Math.sin(t * 0.21) * 13;
    trolley.position.z = tz; cab.position.z = tz; spreader.position.z = tz;
    const drop = 5 + Math.sin(t * 0.33) * 3;
    spreader.position.y = 17 - drop - 3; rope.position.set(0, 17.2 - (drop + 3) / 2, tz); rope.scale.y = drop + 3;
    for (const l of legs) l.x = gx + l.ox;
  });
}

function towerCrane(K, x, z) {
  const B = K.B, h = 34, y = paint(0xf2b705, 0.45, 0.35);
  for (let i = 0; i < 4; i++) { const a = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i]; pipe(B, y, x + a[0] * 0.9, 0, z + a[1] * 0.9, x + a[0] * 0.9, h, z + a[1] * 0.9, 0.1, 5); }
  for (let k = 0; k < h; k += 2.5) { pipe(B, y, x - 0.9, k, z - 0.9, x + 0.9, k + 2.5, z - 0.9, 0.04, 4); pipe(B, y, x + 0.9, k, z + 0.9, x - 0.9, k + 2.5, z + 0.9, 0.04, 4); pipe(B, y, x - 0.9, k, z + 0.9, x - 0.9, k + 2.5, z - 0.9, 0.04, 4); pipe(B, y, x + 0.9, k, z - 0.9, x + 0.9, k + 2.5, z + 0.9, 0.04, 4); }
  colBox(x, z, 1.1, 1.1, 0, h);
  const top = new THREE.Group(); top.position.set(x, h, z); K.add(top);
  const add = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; top.add(m); return m; };
  add(new THREE.BoxGeometry(1.4, 1.2, 40), y, 0, 0.6, 12);
  add(new THREE.BoxGeometry(2.5, 2, 3), M.concreteDark, 0, 0.2, -6.5);
  operatorCab(K, top, 1.4, -0.6, 1, 1.8, 1.8, 1.8, y, 0);
  add(new THREE.CylinderGeometry(0.15, 0.15, 6, 6), y, 0, 3.6, 0);
  const rope = add(new THREE.CylinderGeometry(0.03, 0.03, 14, 4), M.black, 0, -7, 22);
  add(new THREE.BoxGeometry(1.2, 1.2, 1.2), M.wood, 0, -14.6, 22);
  K.anim.push((dt, t) => { top.rotation.y = Math.sin(t * 0.04) * 1.6 + 2.2; });
}

// ===================================================== power plant
function power(K) {
  const B = K.B;
  baseZone(K, { title: 'نیروگاه برق صنعت‌شهر', sub: 'تولید و توزیع برق', ground: M.concrete, signBg: '#0c4a8a' });
  road(K, -HALF + 2, 10, HALF - 2, 10, 8);
  // cooling towers
  const towerMat = ownMat(new THREE.MeshStandardMaterial({ map: T.concrete, normalMap: T.concreteN, color: 0xd7d3cb, roughness: 0.92, side: THREE.DoubleSide }));
  T.concrete.repeat.set(1, 1);
  for (const [x, z, r] of [[-46, 42, 13], [-18, 46, 10]]) {
    const pts = []; const H = r * 3.1, rt = r * 0.55, kb = Math.sqrt((r / rt) ** 2 - 1);
    for (let i = 0; i <= 18; i++) { const y = (i / 18) * H; const k = ((y - H * 0.75) / (H * 0.75)) * kb; pts.push(new THREE.Vector2(rt * Math.sqrt(1 + k * k), y)); }
    const lathe = new THREE.LatheGeometry(pts, 48);
    K.mesh(lathe, towerMat, x, 0, z);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2; pipe(B, M.concreteDark, x + Math.cos(a) * r * 1.02, 0, z + Math.sin(a) * r * 1.02, x + Math.cos(a + 0.2) * r * 0.95, 4, z + Math.sin(a + 0.2) * r * 0.95, 0.35, 6); }
    colCyl(x, z, r * 1.0, 0, H);
    addEmitter((ex, ey, ez) => emit.steam(ex, ey, ez, r / 9), 7, x, H - 1, z);
  }
  // turbine hall
  box(B, M.sheetBlue, 40, 16, 20, 36, 0, 42, 0, { col: true });
  box(B, M.glass, 40.1, 2.4, 20.1, 36, 11, 42, 0, { cast: false });
  box(B, M.sheetGrey, 40.6, 0.5, 20.6, 36, 16, 42);
  box(B, M.sheetGrey, 12, 6, 8, 60, 0, 27, 0, { col: true });
  for (const x of [26, 34, 42]) { cyl(B, M.steel, 1.2, 14, x, 16, 48, 18, { col: true }); }
  for (let i = 0; i < 4; i++) box(B, M.sheetGrey, 4, 6, 0.15, 22 + i * 9, 0, 31.95);
  signBoard(K, ['سالن توربین'], 36, 31.8, 0, 6, 1.4, { bg: '#0c4a8a', y: 12.4 });
  // transformer yard
  pave(K, M.gravel, 10, -44, 66, -4, 0.02);
  fence(B, 10, -44, 66, -44); fence(B, 10, -4, 30, -4); fence(B, 38, -4, 66, -4); fence(B, 10, -44, 10, -4); fence(B, 66, -44, 66, -4);
  const trs = [[20, -16], [34, -16], [48, -16], [20, -32], [34, -32], [48, -32]];
  for (const [x, z] of trs) transformer(K, x, z);
  // gantries and busbars
  for (const z of [-24, -38]) {
    for (const x of [14, 28, 42, 56]) { pipe(B, M.steel, x, 0, z, x, 9, z, 0.18, 6); colCyl(x, z, 0.22, 0, 9); if (x < 56) pipe(B, M.steel, x, 9, z, x + 14, 9, z, 0.12, 5); }
    for (const dx of [-1, 0, 1]) cable(B, [14, 8.5, z + dx], [56, 8.5, z + dx], 0.6);
  }
  // breaker panels along a walkway
  for (let i = 0; i < 6; i++) {
    const x = 16 + i * 7.5, z = -8;
    box(B, paint(0xb9bec4, 0.4, 0.5), 1.6, 2.2, 0.7, x, 0, z, 0, { col: true });
    const light = K.mesh(new THREE.BoxGeometry(0.18, 0.18, 0.05), M.greenLight, x - 0.4, 1.8, z - 0.37);
    K.slot('breaker', x, z - 1.2, x, z, { anim: 'panel', dur: 2.6, label: 'ریست تابلو برق', on: () => (light.material = M.redLight), off: () => (light.material = M.greenLight) });
  }
  // solar field
  pave(K, M.gravel, -66, -44, -12, -4, 0.02);
  const panels = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) {
    const x = -60 + c * 8.4, z = -32 + r * 6.4;
    pipe(B, M.steel, x - 2, 0, z, x - 2, 1.2, z, 0.06, 6); pipe(B, M.steel, x + 2, 0, z, x + 2, 1.2, z, 0.06, 6);
    const m = K.mesh(new THREE.BoxGeometry(6.4, 0.06, 2.6), M.solar, x, 1.35, z, -0.5, 0, 0);
    panels.push(m);
    colBox(x, z, 3.2, 1.0, 0, 1.6);
    if ((r + c) % 3 === 0) K.slot('solar', x, z - 1.9, x, z, { anim: 'clean', dur: 2.8, label: 'شستشوی پنل', on: () => (m.material = M.solarDirty), off: () => (m.material = M.solar) });
  }
  // pylons leaving the plant
  const p1 = pylon(B, 60, 18, 26, 0), p2 = pylon(B, 110, 18, 28, 0), p3 = pylon(B, -60, 22, 26, 0), p4 = pylon(B, -110, 22, 28, 0);
  for (let i = 0; i < p1.length; i++) { cable(B, p1[i], p2[i], 2.5); cable(B, p3[i], p4[i], 2.5); }
  K.slot('tower', 55.8, 14.2, 60, 18, { kind: 'work', anim: 'inspect', dur: 2.4, label: 'بازرسی دکل' });
  K.slot('tower', -55.8, 18.2, -60, 22, { kind: 'work', anim: 'inspect', dur: 2.4, label: 'بازرسی دکل' });
  for (const [x, z] of [[14, -24], [56, -38], [42, -24]]) K.slot('tower', x + 1.3, z + 1.3, x, z, { anim: 'inspect', dur: 2.4, label: 'بازرسی پایه' });
  // wind turbines on the hills
  for (const [x, z] of [[-140, 150], [-90, 180], [60, 190], [130, 160]]) windTurbine(K, x, z);
  // insulator storage and drop
  box(B, M.wood, 6, 0.1, 2, 8, 1.2, 24); box(B, M.wood, 6, 0.1, 2, 8, 2.2, 24);
  for (let i = 0; i < 8; i++) cyl(B, M.glassDark, 0.12, 0.45, 5.6 + (i % 4) * 1.4, i < 4 ? 1.3 : 2.3, 24, 10);
  for (const dx of [-2.9, 2.9]) for (const dz of [-0.9, 0.9]) pipe(B, M.darkSteel, 8 + dx, 0, 24 + dz, 8 + dx, 2.4, 24 + dz, 0.04, 5);
  colBox(8, 24, 3, 1, 0, 2.4);
  K.slot('insSrc', 8, 22, 8, 24, { kind: 'pickup', item: 'insul', label: 'برداشتن مقره', radius: 2.5 });
  pallet(B, 32, -2.5); K.slot('insDst', 34, -1.5, 34, -3, { kind: 'drop', label: 'تحویل مقره', radius: 2.5 });
  // control room
  facadeBuilding(K, -26, -42, 14, 7, 6.8, 21, '#c9d3dc', { ac: 3, glass: '#1d3b5a' });
  signBoard(K, ['اتاق کنترل'], -26, -38.4, 0, 4, 1.0, { bg: '#0c4a8a', y: 3.2 });
  outerTrees(K, 40, tree);
  K.missions = [
    { title: 'تعمیر ترانسفورماتورها', desc: 'سه ترانسفورماتور پست برق جرقه می‌زنند. تعمیرشان کن تا برق قطع نشود.', kind: 'work', tag: 'transformer', count: 3, reward: 420 },
    { title: 'ریست تابلوهای برق', desc: 'تابلوهای قرمز شده را بازرسی و ریست کن.', kind: 'work', tag: 'breaker', count: 4, reward: 330 },
    { title: 'شستشوی پنل‌های خورشیدی', desc: 'گرد و خاک راندمان پنل‌ها را پایین آورده. تمیزشان کن.', kind: 'work', tag: 'solar', count: 5, reward: 360 },
    { title: 'حمل مقره‌های یدکی', desc: 'مقره‌ها را از قفسه کنار سالن توربین به پست برق ببر.', kind: 'carry', src: 'insSrc', dst: 'insDst', count: 5, reward: 380 },
    { title: 'بازرسی دکل‌های فشار قوی', desc: 'پایه دکل‌ها و گنتری‌ها را بازرسی کن.', kind: 'work', tag: 'tower', count: 4, reward: 340 },
  ];
  K.npcJobs = [
    { title: 'کنترل توربین', spots: [[26, 30.6, 'panel'], [44, 30.6, 'panel']] },
    { title: 'بازدید برج خنک‌کن', spots: [[-30, 30, 'inspect'], [-6, 34, 'inspect']] },
    { title: 'تست مقره‌ها', spots: [[22, -12.5, 'inspect'], [36, -28.5, 'inspect'], [50, -12.5, 'inspect']] },
    { title: 'سیم‌کشی تابلوها', spots: [[19, -10, 'wrench'], [35, -10, 'wrench']] },
    { title: 'نصب پنل جدید', spots: [[-50, -36, 'drill'], [-34, -21, 'drill']] },
    { title: 'نظافت اتاق کنترل', spots: [[-30, -37.5, 'clean'], [-22, -37.5, 'clean']] },
    { title: 'بررسی کابل‌ها', spots: [[14, -26, 'inspect'], [56, -36, 'inspect']] },
    { title: 'تعویض فیوز', spots: [[46, -10, 'panel'], [54, -10, 'panel']] },
  ];
}

function transformer(K, x, z) {
  const B = K.B, body = paint(0x6f7b82, 0.5, 0.5);
  box(B, M.concreteDark, 5, 0.4, 4, x, 0, z, 0, { cast: false });
  box(B, body, 3, 2.6, 2.2, x, 0.4, z, 0, { col: true });
  for (let i = 0; i < 7; i++) { box(B, body, 0.06, 2.0, 0.6, x - 1.2 + i * 0.4, 0.6, z + 1.45); box(B, body, 0.06, 2.0, 0.6, x - 1.2 + i * 0.4, 0.6, z - 1.45); }
  cyl(B, body, 0.45, 2.6, x, 0, z, 16); // placeholder overlapped
  B.add(GEO.cyl(16), body, x, 3.4, z - 0.6, 0, 0, PI / 2, 0.4, 2.4, 0.4);
  for (const dx of [-0.9, 0, 0.9]) { for (let k = 0; k < 6; k++) cyl(B, k % 2 ? M.glassDark : paint(0x8b5a3c, 0.3, 0.1), k % 2 ? 0.1 : 0.17, 0.16, x + dx, 3.0 + k * 0.16, z + 0.3, 10); pipe(B, M.chrome, x + dx, 3.96, z + 0.3, x + dx, 6.5, z + 0.3, 0.03, 4, { cast: false }); }
  box(B, M.hazard, 0.6, 0.4, 0.03, x, 1.8, z + 1.12, 0, { cast: false });
  colBox(x, z, 1.8, 1.8, 0, 2.6);
  K.slot('transformer', x, z + 2.6, x, z + 1.1, { anim: 'wrench', dur: 3.6, label: 'تعمیر ترانسفورماتور', on: (s) => sparkFx(s, x + rand(-0.8, 0.8), 3.8, z + 0.3), off: (s) => s.offFx && s.offFx() });
}

function windTurbine(K, x, z) {
  const B = K.B;
  cone(B, M.white, 2.2, 1.0, 60, x, 0, z, 16, { cast: false });
  const hub = new THREE.Group(); hub.position.set(x, 61, z + 1.5); K.add(hub);
  const nac = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 6), M.white); nac.position.set(x, 61, z - 0.8); K.add(nac);
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.4, 26, 0.3), M.white); b.position.y = 13; const arm = new THREE.Group(); arm.rotation.z = (i / 3) * PI * 2; arm.add(b); hub.add(arm); }
  const sp = rand(0.6, 1.0);
  K.anim.push((dt) => (hub.rotation.z += dt * sp));
}

// ===================================================== gas refinery
function gas(K) {
  const B = K.B;
  baseZone(K, { title: 'پالایشگاه گاز', sub: 'پالایش و انتقال گاز طبیعی', ground: M.concrete, signBg: '#0f6a3a' });
  // spheres
  for (const [x, z, r] of [[-50, 46, 7], [-30, 46, 7], [-50, 27, 6]]) {
    const sm = paint(0xeef0ee, 0.35, 0.4);
    sphere(B, sm, r, x, r + 2.5, z);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; const lx = x + Math.cos(a) * r * 0.92, lz = z + Math.sin(a) * r * 0.92; pipe(B, M.steel, lx, 0, lz, lx, r + 2.5, lz, 0.3, 8); if (i % 2 === 0) { const b = ((i + 2) / 8) * PI * 2; pipe(B, M.darkSteel, lx, 0.5, lz, x + Math.cos(b) * r * 0.92, r * 0.9, z + Math.sin(b) * r * 0.92, 0.06, 4); } }
    cyl(B, paint(0x1d9a4f, 0.4, 0.3), r * 1.002, r * 0.25, x, r + 2.5 - r * 0.12, z, 40);
    colCyl(x, z, r, 0, r * 2 + 2.5);
  }
  // pipe rack across the site
  const rackZ = 17, rackY = 5.5, pcols = [0xf2b705, 0xa1a8ae, 0xc8321e, 0x2f7fd0, 0xf2b705];
  for (let x = -64; x <= 64; x += 8) { if (Math.abs(x) < 6) continue; pipe(B, M.darkSteel, x, 0, rackZ - 2, x, rackY + 1.2, rackZ - 2, 0.15, 6); pipe(B, M.darkSteel, x, 0, rackZ + 2, x, rackY + 1.2, rackZ + 2, 0.15, 6); pipe(B, M.darkSteel, x, rackY, rackZ - 2, x, rackY, rackZ + 2, 0.12, 6); colBox(x, rackZ - 2, 0.25, 0.25, 0, rackY); colBox(x, rackZ + 2, 0.25, 0.25, 0, rackY); }
  pcols.forEach((c, i) => pipe(B, paint(c, 0.45, 0.4), -66, rackY + 0.35, rackZ - 1.6 + i * 0.8, 66, rackY + 0.35, rackZ - 1.6 + i * 0.8, 0.22, 10));
  // distillation columns with platforms
  const colsP = [[26, 44, 2.2, 34], [38, 48, 1.6, 28], [50, 42, 1.9, 30]];
  for (const [x, z, r, h] of colsP) {
    const m = paint(0xc8ccd0, 0.4, 0.6);
    cyl(B, M.concreteDark, r + 0.8, 0.6, x, 0, z, 20); cyl(B, m, r, h, x, 0.6, z, 24, { col: true }); sphere(B, m, r, x, h + 0.6, z);
    for (let y = 6; y < h; y += 7) { cyl(B, M.plate, r + 1.3, 0.1, x, y, z, 24); for (let a = 0; a < 16; a++) { const a0 = (a / 16) * PI * 2, a1 = ((a + 1) / 16) * PI * 2; pipe(B, M.steel, x + Math.cos(a0) * (r + 1.25), y + 1, z + Math.sin(a0) * (r + 1.25), x + Math.cos(a1) * (r + 1.25), y + 1, z + Math.sin(a1) * (r + 1.25), 0.025, 4, { cast: false }); } }
    for (const dx of [-0.25, 0.25]) pipe(B, M.steel, x + r + 0.4 + dx, 0.6, z, x + r + 0.4 + dx, h, z, 0.03, 4);
    for (let y = 1; y < h; y += 0.4) pipe(B, M.steel, x + r + 0.15, y, z, x + r + 0.65, y, z, 0.015, 3, { cast: false });
  }
  // stair tower to a gauge platform
  platform(B, 30, 34, 6, 4, 6, { gap: 's' });
  stairs(B, 28, 23.6, 0, 1.4, 6);
  K.slot('gauge', 31.5, 34.8, 31.5, 36, { y: 6, kind: 'work', anim: 'inspect', dur: 2.2, label: 'ثبت فشار' });
  // compressor station with valves
  box(B, M.sheetGreen, 20, 7, 10, 40, 0, -32, 0, { col: true }); box(B, M.sheetGrey, 20.6, 0.4, 10.6, 40, 7, -32);
  for (let i = 0; i < 3; i++) box(B, M.sheetGrey, 3, 4, 0.15, 33 + i * 7, 0, -26.95);
  const valveMat = paint(0xd21f1f, 0.4, 0.3);
  const vpos = [[16, -18], [22, -18], [28, -18], [34, -18], [40, -18], [46, -18], [52, -18], [58, -18]];
  pipe(B, paint(0xf2b705, 0.45, 0.4), 12, 1.1, -18.6, 62, 1.1, -18.6, 0.28, 12);
  colBox(37, -18.6, 25, 0.32, 0, 1.4);
  for (const [x, z] of vpos) {
    pipe(B, paint(0xf2b705, 0.45, 0.4), x, 1.1, z - 0.6, x, 1.1, z - 3.5, 0.2, 10);
    pipe(B, paint(0xf2b705, 0.45, 0.4), x, 1.1, z - 3.5, x, 0.1, z - 3.5, 0.2, 10);
    cyl(B, M.darkSteel, 0.3, 0.5, x, 0.85, z - 1.6, 10);
    const wheel = K.mesh(new THREE.TorusGeometry(0.32, 0.04, 6, 16), valveMat, x, 1.6, z - 1.6, PI / 2, 0, 0);
    pipe(B, M.darkSteel, x, 1.1, z - 1.6, x, 1.6, z - 1.6, 0.04, 6);
    colBox(x, z - 2, 0.4, 1.6, 0, 1.4);
    K.slot('valve', x + 1.0, z - 1.6, x, z - 1.6, { anim: 'valve', dur: 3.0, label: 'بستن شیر', on: (s) => { s.em = addEmitter(() => emit.gas(x, 1.2, z - 1.0, 0.3, 0.5, 1), 30, x, 1.2, z - 1); s.spin = (dt) => (wheel.rotation.z += dt * 3); }, off: (s) => { if (s.em) s.em.on = false; } });
    K.anim.push((dt) => { const s = K.slots.valve.find((q) => q.pos.x === x + 1.0); if (s && s.busyWork) wheel.rotation.z += dt * 2.5; });
  }
  signBoard(K, ['ایستگاه تقویت فشار'], 40, -26.8, 0, 6, 1.3, { bg: '#0f6a3a', y: 5.0 });
  // flare stack
  const fx = -44, fz = -24;
  cyl(B, M.concreteDark, 2.2, 1, fx, 0, fz, 16); cyl(B, paint(0xb3261e, 0.5, 0.4), 0.7, 40, fx, 1, fz, 14, { col: true });
  for (let s = 0; s < 8; s++) cyl(B, M.white, 0.72, 2.5, fx, 4 + s * 5, fz, 14);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * PI * 2 + 0.3; cable(B, [fx, 30, fz], [fx + Math.cos(a) * 18, 0, fz + Math.sin(a) * 18], 0.5, M.darkSteel, 0.03); }
  const fl = addEmitter((x, y, z) => emit.flare(x, y, z), 40, fx, 41.5, fz, { range: 400 });
  const flame = K.light; flame.position.set(fx, 44, fz); flame.distance = 90;
  K.anim.push((dt, t) => { flame.intensity = (60 + Math.sin(t * 17) * 15 + Math.sin(t * 7.3) * 20) * (0.3 + G.night * 1.4); });
  box(B, paint(0xb9bec4, 0.4, 0.5), 1.6, 2.2, 0.7, fx + 6, 0, fz - 6, 0, { col: true });
  K.slot('flare', fx + 6, fz - 7.2, fx + 6, fz - 6, { anim: 'panel', dur: 3.2, label: 'سرویس مشعل' });
  K.slot('flare', fx + 2.6, fz + 0.5, fx, fz, { anim: 'wrench', dur: 3.2, label: 'بازدید پای مشعل' });
  cyl(B, M.steel, 1.8, 6, fx + 10, 0, fz + 5, 18, { col: true });
  // cylinder depot -> truck
  for (let i = 0; i < 12; i++) cyl(B, paint(0x2f7fd0, 0.35, 0.3), 0.15, 1.4, -50.2 + (i % 6) * 0.45, 0, -40 + Math.floor(i / 6) * 0.45, 10);
  fence(B, -52, -41, -46, -41); fence(B, -52, -41, -52, -38); fence(B, -46, -41, -46, -38);
  colBox(-49, -39.6, 2.6, 1.2, 0, 1.6);
  K.slot('cylSrc', -49, -37.4, -49, -39.5, { kind: 'pickup', item: 'cyl', label: 'برداشتن کپسول', radius: 2.6 });
  truck(K, -56, -4, 0, 0x2f7fd0);
  K.slot('cylDst', -56, 2.0, -56, 0.8, { kind: 'drop', label: 'بارگیری کپسول', radius: 2.5 });
  // gauges around
  for (const [x, z, lx, lz] of [[-9, 19.5, -9, 17], [9, 14.5, 9, 17], [-40, 37, -40, 39], [-22, 18, -22, 17], [57.5, 14.0, 56, 17]]) K.slot('gauge', x, z, lx, lz, { kind: 'work', anim: 'inspect', dur: 2.2, label: 'ثبت فشار' });
  for (const [x, z] of [[-9, 17], [9, 17], [-22, 17], [56, 17], [-40, 39]]) { pipe(B, M.darkSteel, x, 0, z, x, 1.3, z, 0.05, 6); cyl(B, M.white, 0.18, 0.08, x, 1.3, z - 0.1, 14); }
  facadeBuilding(K, -26, -42, 14, 7, 6.8, 31, '#d8d1bd', { ac: 2 });
  outerTrees(K, 30, tree);
  K.missions = [
    { title: 'بستن شیرهای نشتی گاز', desc: 'از چند شیر خط لوله گاز نشت می‌کند. سریع شیرها را ببند!', kind: 'work', tag: 'valve', count: 4, reward: 420 },
    { title: 'ثبت فشار گیج‌ها', desc: 'فشار گیج‌ها را ثبت کن؛ یکی روی سکوی برج تقطیر است.', kind: 'work', tag: 'gauge', count: 5, reward: 350 },
    { title: 'جابجایی کپسول‌های گاز', desc: 'کپسول‌ها را از انبار به کامیون آبی برسان.', kind: 'carry', src: 'cylSrc', dst: 'cylDst', count: 5, reward: 390 },
    { title: 'سرویس مشعل پالایشگاه', desc: 'تابلو کنترل و پای دودکش مشعل را بازدید و سرویس کن.', kind: 'work', tag: 'flare', count: 2, reward: 300 },
  ];
  K.npcJobs = [
    { title: 'بازرسی مخازن کروی', spots: [[-41, 38, 'inspect'], [-38, 30, 'inspect'], [-58, 32, 'inspect']] },
    { title: 'تعمیر کمپرسور', spots: [[33, -26, 'wrench'], [47, -26, 'wrench']] },
    { title: 'کنترل برج تقطیر', spots: [[22, 40, 'panel'], [44, 42, 'inspect']] },
    { title: 'تست نشتی لوله‌ها', spots: [[-30, 19.6, 'inspect'], [18, 14.4, 'inspect'], [37, 19.8, 'inspect']] },
    { title: 'نظافت ایستگاه', spots: [[36, -24.5, 'clean'], [46, -24.5, 'clean']] },
    { title: 'رنگ‌آمیزی لوله', spots: [[14, -21, 'clean'], [26, -21, 'clean']] },
    { title: 'آماده‌سازی کپسول‌ها', spots: [[-52, -37.5, 'crouch'], [-46, -37.5, 'crouch']] },
    { title: 'کنترل شعله مشعل', spots: [[-36, -30, 'inspect'], [-50, -18, 'inspect']] },
  ];
}

// ===================================================== water treatment
function water(K) {
  const B = K.B;
  baseZone(K, { title: 'تصفیه‌خانه آب شهر', sub: 'آب سالم برای همه', ground: M.concrete, outer: M.grass, signBg: '#0b6a8a' });
  pave(K, M.grass, -66, 0, -6, 66, 0.02); pave(K, M.grass, 6, -44, 66, 0, 0.02);
  // circular clarifiers with rotating bridges
  for (const [x, z, r] of [[-44, 42, 12], [-20, 22, 9]]) {
    const wall = ownMat(new THREE.MeshStandardMaterial({ map: T.concrete, normalMap: T.concreteN, color: 0xcfcac0, roughness: 0.9, side: THREE.DoubleSide }));
    K.mesh(new THREE.CylinderGeometry(r, r, 1.6, 48, 1, true), wall, x, 0.8, z);
    K.mesh(new THREE.TorusGeometry(r, 0.15, 6, 48), M.concreteDark, x, 1.6, z, PI / 2, 0, 0);
    K.mesh(new THREE.CircleGeometry(r - 0.05, 48), M.water, x, 1.25, z, -PI / 2, 0, 0, false);
    cyl(B, M.concrete, 1.0, 2.2, x, 0, z, 16);
    colCyl(x, z, r + 0.15, 0, 3.2);
    const br = new THREE.Group(); br.position.set(x, 2.2, z); K.add(br);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(r, 0.15, 1.2), M.plate); deck.position.x = r / 2; deck.castShadow = true; br.add(deck);
    for (const dz of [-0.6, 0.6]) { const rl = new THREE.Mesh(new THREE.BoxGeometry(r, 0.05, 0.05), M.steel); rl.position.set(r / 2, 1, dz); br.add(rl); for (let k = 0; k <= 6; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1, 0.04), M.steel); p.position.set((k / 6) * r, 0.5, dz); br.add(p); } }
    const sc = new THREE.Mesh(new THREE.BoxGeometry(r, 0.6, 0.08), M.darkSteel); sc.position.set(r / 2, -0.7, 0); br.add(sc);
    const sp = rand(0.08, 0.12);
    K.anim.push((dt) => (br.rotation.y += dt * sp));
    for (let i = 0; i < 2; i++) { const a = i * 2.1 + 0.6; K.slot('sample', x + Math.cos(a) * (r + 1.0), z + Math.sin(a) * (r + 1.0), x + Math.cos(a) * r, z + Math.sin(a) * r, { anim: 'sample', dur: 2.8, label: 'نمونه‌برداری' }); }
  }
  // aeration basins
  for (let i = 0; i < 3; i++) {
    const z = 30 + i * 11;
    box(B, M.concrete, 46, 1.3, 0.5, 38, 0, z - 4, 0); box(B, M.concrete, 46, 1.3, 0.5, 38, 0, z + 4, 0);
    box(B, M.concrete, 0.5, 1.3, 8.5, 15, 0, z, 0); box(B, M.concrete, 0.5, 1.3, 8.5, 61, 0, z, 0);
    K.mesh(new THREE.PlaneGeometry(45.5, 7.5), M.waterDirty, 38, 0.95, z, -PI / 2, 0, 0, false);
    colBox(38, z, 23.2, 4.2, 0, 3.0);
    addEmitter((x, y, zz) => emit.bubbles(x + rand(-20, 20), y, zz, 3), 30, 38, 1.0, z);
    railing(B, 15, z - 4.25, 61, z - 4.25, 1.3);
    if (i < 2) K.slot('sample', 30 + i * 14, z + 5.0, 30 + i * 14, z + 4, { anim: 'sample', dur: 2.8, label: 'نمونه‌برداری' });
  }
  // filter beds + pump house
  box(B, M.wall, 30, 7, 12, 38, 0, -14, 0, { col: true }); box(B, M.concreteDark, 30.4, 0.4, 12.4, 38, 7, -14);
  for (let i = 0; i < 6; i++) box(B, M.glass, 3, 2, 0.05, 26 + i * 5, 3.5, -7.97, 0, { cast: false });
  signBoard(K, ['ساختمان فیلتراسیون'], 38, -7.8, 0, 6, 1.3, { bg: '#0b6a8a', y: 5.6 });
  for (let i = 0; i < 3; i++) {
    const x = 26 + i * 12;
    box(B, paint(0x2f7fd0, 0.4, 0.5), 2.2, 1.8, 1.4, x, 0, -5.5, 0, { col: true });
    K.slot('filter', x, -4.0, x, -5.5, { anim: 'clean', dur: 3.0, label: 'تمیز کردن فیلتر' });
  }
  const blue = paint(0x2f7fd0, 0.4, 0.5);
  pipeLine(B, blue, [[22, 1, -20.5], [10, 1, -20.5], [10, 3.6, -20.5], [10, 3.6, 26], [15, 3.6, 26]], 0.4, 12);
  pipeLine(B, blue, [[54, 1, -20.5], [64, 1, -20.5], [64, 3.6, -20.5], [64, 3.6, 26]], 0.4, 12);
  for (let z = -14; z < 26; z += 8) { for (const x of [10, 64]) { pipe(B, M.darkSteel, x, 0, z, x, 3.2, z, 0.12, 6); colCyl(x, z, 0.2, 0, 3.2); } }
  colCyl(10, -20.5, 0.5, 0, 3.6); colCyl(64, -20.5, 0.5, 0, 3.6);
  // channel with sluice gates
  box(B, M.concrete, 2.6, 0.6, 30, -30, 0, -26, 0); K.mesh(new THREE.PlaneGeometry(2.0, 30), M.water, -30, 0.55, -26, -PI / 2, 0, 0, false);
  colBox(-30, -26, 1.3, 15, 0, 0.7);
  for (let i = 0; i < 3; i++) {
    const z = -36 + i * 9;
    box(B, M.darkSteel, 3.2, 0.3, 0.3, -30, 2.2, z); pipe(B, M.darkSteel, -31.5, 0, z, -31.5, 2.4, z, 0.08, 6); pipe(B, M.darkSteel, -28.5, 0, z, -28.5, 2.4, z, 0.08, 6);
    const gate = K.mesh(new THREE.BoxGeometry(2.4, 1.0, 0.1), paint(0x2f7fd0, 0.4, 0.5), -30, 0.6, z);
    K.mesh(new THREE.TorusGeometry(0.25, 0.04, 6, 14), paint(0xd21f1f, 0.4, 0.3), -30, 2.65, z, PI / 2, 0, 0);
    K.slot('gate', -27.8, z, -30, z, { anim: 'valve', dur: 3.0, label: 'تنظیم دریچه', on: () => (gate.position.y = 1.6), off: () => (gate.position.y = 0.6) });
  }
  // water tower
  const tx = -50, tz = -24;
  for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; pipe(B, M.steel, tx + Math.cos(a) * 4, 0, tz + Math.sin(a) * 4, tx + Math.cos(a) * 3, 20, tz + Math.sin(a) * 3, 0.25, 8); colCyl(tx + Math.cos(a) * 4, tz + Math.sin(a) * 4, 0.3, 0, 20); }
  cyl(B, paint(0xe9edf0, 0.35, 0.4), 6, 7, tx, 20, tz, 32); cone(B, paint(0x2f7fd0, 0.4, 0.4), 6.2, 0.5, 2.2, tx, 27, tz, 32); sphere(B, paint(0xe9edf0, 0.35, 0.4), 0.5, tx, 29.3, tz);
  const wtl = tankLabel('آب شرب', '#1e6fb8', 'تصفیه‌خانه صنعت‌شهر');
  K.mesh(new THREE.CylinderGeometry(6.03, 6.03, 3, 40, 1, true), ownMat(new THREE.MeshStandardMaterial({ map: wtl, roughness: 0.5 }), true), tx, 23.5, tz);
  // burst pipe repair pit
  const bx = -20, bz = -14;
  box(B, M.dirt, 6, 0.4, 4, bx, 0, bz, 0); pipe(B, blue, bx - 5, 0.5, bz, bx + 5, 0.5, bz, 0.3, 12);
  for (const [dx, dz] of [[-3.2, -2.2], [3.2, -2.2], [-3.2, 2.2], [3.2, 2.2]]) { cone(B, paint(0xff6a00, 0.6, 0), 0.25, 0.04, 0.7, bx + dx, 0, bz + dz, 10); }
  colBox(bx, bz, 3, 0.4, 0, 0.9);
  for (const off of [-2.5, 2.5]) K.slot('pipe', bx + off, bz + 1.4, bx + off, bz, { anim: 'wrench', dur: 3.6, label: 'تعمیر لوله', on: (s) => { s.em = addEmitter((x, y, z) => emit.water(x, y, z, 0, 0, 1), 60, bx + off, 0.8, bz); }, off: (s) => { if (s.em) s.em.on = false; } });
  // chlorine jerrycans
  for (let i = 0; i < 8; i++) box(B, M.white, 0.3, 0.4, 0.18, -6 - 0.4 * (i % 4), 0, -40 + Math.floor(i / 4) * 0.3);
  colBox(-6.6, -39.8, 1, 0.5, 0, 0.5);
  K.slot('chemSrc', -7.4, -38.3, -7.4, -39.8, { kind: 'pickup', item: 'jerry', label: 'برداشتن گالن کلر', radius: 2.4 });
  for (let i = 0; i < 2; i++) { cyl(B, M.white, 1.6, 4, 50 + i * 4.2, 0, -34, 20, { col: true }); }
  K.slot('chemDst', 52, -30.8, 52, -32.4, { kind: 'drop', label: 'تحویل به مخزن کلر', radius: 2.5 });
  facadeBuilding(K, -26, -42, 12, 7, 6.4, 41, '#e3ddd0', { ac: 2, glass: '#284a66' });
  for (let i = 0; i < 14; i++) tree(B, rand(-64, -8), rand(56, 66), rand(0.8, 1.2));
  treeRow(K, tree, 10, -2, 64, -2, 8);
  outerTrees(K, 50, tree);
  K.missions = [
    { title: 'نمونه‌برداری از حوضچه‌ها', desc: 'برای آزمایشگاه از حوضچه‌های ته‌نشینی و هوادهی نمونه آب بگیر.', kind: 'work', tag: 'sample', count: 4, reward: 340 },
    { title: 'تمیز کردن فیلترها', desc: 'فیلترهای ساختمان فیلتراسیون گرفته‌اند. تمیزشان کن.', kind: 'work', tag: 'filter', count: 3, reward: 330 },
    { title: 'تنظیم دریچه‌های آب', desc: 'دریچه‌های کانال ورودی را تنظیم کن.', kind: 'work', tag: 'gate', count: 3, reward: 320 },
    { title: 'تعمیر لوله ترکیده', desc: 'لوله اصلی ترکیده و آب فواره می‌زند! هر دو سر شکستگی را ببند.', kind: 'work', tag: 'pipe', count: 2, reward: 400 },
    { title: 'حمل گالن‌های کلر', desc: 'گالن‌های کلر را از انبار به مخزن‌های سفید برسان.', kind: 'carry', src: 'chemSrc', dst: 'chemDst', count: 4, reward: 360 },
  ];
  K.npcJobs = [
    { title: 'کنترل پمپ‌ها', spots: [[24, -21.5, 'panel'], [52, -21.5, 'panel']] },
    { title: 'آزمایش کیفیت آب', spots: [[-30, 42, 'sample'], [-20, 12, 'sample']] },
    { title: 'نظافت کانال', spots: [[-31.8, -20, 'clean'], [-31.8, -34, 'clean']] },
    { title: 'بازدید برج آب', spots: [[-45, -24, 'inspect'], [-55, -20, 'inspect']] },
    { title: 'تعمیر هواده‌ها', spots: [[24, 25.4, 'wrench'], [48, 47.6, 'wrench']] },
    { title: 'باغبانی محوطه', spots: [[-40, 60, 'crouch'], [-20, 58, 'crouch'], [30, 2, 'crouch']] },
    { title: 'ثبت کنتور آب', spots: [[12, -18, 'inspect'], [62, 10, 'inspect']] },
  ];
}

// ===================================================== fuel depot
function fuel(K) {
  const B = K.B;
  baseZone(K, { title: 'انبار نفت صنعت‌شهر', sub: 'بنزین و گازوئیل', ground: M.concrete, signBg: '#8a6a00' });
  const bh = 0.9;
  const bund = (x0, z0, x1, z1) => { box(B, M.concrete, x1 - x0, bh, 0.4, (x0 + x1) / 2, 0, z0, 0, { col: true }); box(B, M.concrete, x1 - x0, bh, 0.4, (x0 + x1) / 2, 0, z1, 0, { col: true }); box(B, M.concrete, 0.4, bh, z1 - z0, x0, 0, (z0 + z1) / 2, 0, { col: true }); box(B, M.concrete, 0.4, bh, z1 - z0, x1, 0, (z0 + z1) / 2, 0, { col: true }); };
  const stepOver = (x, z, alongX) => { for (const k of [-1, 1]) { const ox = alongX ? 0 : k * 0.55, oz = alongX ? k * 0.55 : 0; box(B, M.concreteDark, alongX ? 1.6 : 0.6, 0.44, alongX ? 0.6 : 1.6, x + ox, 0, z + oz, 0, { col: true }); } box(B, M.hazard, alongX ? 1.6 : 0.42, 0.02, alongX ? 0.42 : 1.6, x, bh, z, 0, { cast: false }); };
  const gasT = [[-50, 50], [-26, 50], [-50, 28]], dslT = [[26, 50], [50, 50], [50, 28]];
  bund(-66, 14, -10, 66);
  gasT.forEach(([x, z], i) => labelledTank(K, x, z, 9, 13, 'بنزین', '#1f8a3a', 'مخزن ' + ['۱', '۲', '۳'][i]));
  bund(10, 14, 66, 66);
  dslT.forEach(([x, z], i) => labelledTank(K, x, z, 9, 13, 'گازوئیل', '#c27a00', 'مخزن ' + ['۴', '۵', '۶'][i]));
  for (const x of [-10, 10]) { stepOver(x, 30, false); stepOver(x, 56, false); }
  for (const x of [-30, 30]) stepOver(x, 14, true);
  K.slot('tankcheck', -39.5, 28, -41, 28, { anim: 'inspect', dur: 2.4, label: 'بازرسی سطح مخزن' });
  K.slot('tankcheck', -26, 39.5, -26, 41, { anim: 'inspect', dur: 2.4, label: 'بازرسی سطح مخزن' });
  K.slot('tankcheck', 39.5, 28, 41, 28, { anim: 'inspect', dur: 2.4, label: 'بازرسی سطح مخزن' });
  K.slot('tankcheck', 26, 39.5, 26, 41, { anim: 'inspect', dur: 2.4, label: 'بازرسی سطح مخزن' });
  // elevated pipelines from the tank farms to the loading gantry
  const grn = paint(0x1f8a3a, 0.45, 0.4), org = paint(0xc27a00, 0.45, 0.4);
  const py = 4.6;
  pipeLine(B, grn, [[-41, 1.2, 30], [-38, 1.2, 30], [-38, py, 30], [-14, py, 30], [-14, py, 2], [16, py, 2], [16, py, -13], [16, 7, -13]], 0.28, 10);
  pipeLine(B, org, [[41, 1.6, 30], [38, 1.6, 30], [38, py + 0.7, 30], [14, py + 0.7, 30], [14, py + 0.7, 4], [36, py + 0.7, 4], [36, py + 0.7, -13], [36, 7, -13]], 0.28, 10);
  for (const [x, z] of [[-14, 22], [-14, 10], [-6, 2], [6, 2], [14, 22], [14, 12], [24, 4], [36, -4]]) { pipe(B, M.darkSteel, x, 0, z, x, py + 0.8, z, 0.1, 6); colCyl(x, z, 0.18, 0, py); }
  // loading gantry with tankers
  const gx = 26, gz = -24;
  for (const x of [gx - 14, gx, gx + 14]) for (const z of [gz - 9, gz + 9]) box(B, paint(0xd0d4d8, 0.4, 0.5), 0.5, 7, 0.5, x, 0, z, 0, { col: true });
  box(B, paint(0xf2f2f0, 0.4, 0.3), 30, 0.6, 20, gx, 7, gz); box(B, paint(0x1f8a3a, 0.5, 0.2), 30.2, 0.4, 20.2, gx, 6.6, gz);
  platform(B, gx, gz, 28, 2.2, 3.4, { gap: 'w' });
  stairs(B, gx - 14 - 4.8, gz, PI / 2, 1.4, 3.4);
  for (let i = 0; i < 4; i++) {
    const side = i < 2 ? -1 : 1, x = gx - 7 + (i % 2) * 14, z = gz + side * 4.2;
    tanker(K, x, z, i < 2 ? 0x1f8a3a : 0xc27a00, i % 2 === 0);
    const arm = new THREE.Group(); arm.position.set(x - 1, 3.4, gz + side * 1.1); K.add(arm);
    const a1 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.2, 8), i < 2 ? grn : org); a1.position.set(0, 0.4, side * 1.0); a1.rotation.x = side * 1.1; a1.castShadow = true; arm.add(a1);
    const px = x + 2.6, pz = gz + side * 7.3;
    box(B, paint(0xb9bec4, 0.4, 0.5), 0.8, 1.6, 0.5, px, 0, pz, 0, { col: true });
    box(B, M.screen, 0.5, 0.35, 0.02, px, 1.05, pz - side * 0.26, 0, { cast: false });
    K.slot(i < 2 ? 'load' : 'diesel', px, gz + side * 6.3, px, pz, { anim: 'panel', dur: 3.4, label: i < 2 ? 'بارگیری بنزین' : 'بارگیری گازوئیل', on: () => (arm.rotation.x = 0), off: () => (arm.rotation.x = side * 0.45) });
  }
  signBoard(K, ['سکوی بارگیری تانکر', 'سیگار کشیدن ممنوع'], gx, gz - 10.5, 0, 8, 2.0, { bg: '#b3261e', y: 3.0 });
  // drum yard -> store
  for (let i = 0; i < 16; i++) barrel(B, -52 + (i % 4) * 0.7, 0, -26 + Math.floor(i / 4) * 0.7, paint([0x1f5fa8, 0xb3261e, 0x2c7a43][i % 3], 0.4, 0.4));
  colBox(-51, -25, 1.6, 1.6, 0, 0.9);
  K.slot('barSrc', -48.2, -25, -51, -25, { kind: 'pickup', item: 'barrel', label: 'برداشتن بشکه', radius: 2.4 });
  box(B, M.sheetGrey, 12, 6, 8, -24, 0, -20, 0, { col: true }); box(B, M.sheetGrey, 4, 4, 0.15, -24, 0, -15.95);
  signBoard(K, ['انبار روغن'], -24, -15.8, 0, 3.4, 0.9, { bg: '#2d3a48', y: 4.4 });
  K.slot('barDst', -24, -14.6, -24, -16, { kind: 'drop', label: 'تحویل بشکه به انبار', radius: 2.6 });
  // fire station
  box(B, M.brick, 14, 6, 10, 52, 0, -8, 0, { col: true }); box(B, paint(0xb3261e, 0.5, 0.2), 14.4, 0.6, 10.4, 52, 6, -8);
  for (const dx of [-3.5, 3.5]) box(B, paint(0xd21f1f, 0.4, 0.3), 5, 4.2, 0.12, 52 + dx, 0, -13.05);
  signBoard(K, ['آتش‌نشانی'], 52, -13.3, 0, 5, 1.2, { bg: '#b3261e', y: 4.4 });
  // small fires near pumps and drums; one shared light follows the active fire
  const fireLight = K.light;
  for (const [x, z] of [[-44, -32], [-6, -30], [8, 2], [-36, 6], [46, -40]]) {
    box(B, M.darkSteel, 1.4, 0.8, 1.0, x, 0, z, 0, { col: true });
    cyl(B, paint(0xb3261e, 0.4, 0.3), 0.3, 0.9, x + 0.9, 0, z + 0.7, 12);
    K.slot('fire', x + 2.2, z, x, z, { anim: 'spray', dur: 3.2, label: 'خاموش کردن آتش', on: (s) => { s.em = addEmitter((ex, ey, ez) => emit.fire(ex, ey, ez, 1.3), 34, x, 0.9, z); fireLight.position.set(x, 1.8, z); fireLight.userData.on = true; }, off: (s) => { if (s.em) s.em.on = false; const next = K.slots.fire.find((q) => q.active && q !== s); if (next) fireLight.position.set(next.look.x, 1.8, next.look.z); else fireLight.userData.on = false; } });
  }
  K.anim.push((dt, t) => { fireLight.intensity = fireLight.userData.on ? 30 + Math.sin(t * 19) * 8 + Math.sin(t * 7) * 6 : 0; });
  facadeBuilding(K, -26, -42, 14, 7, 6.6, 51, '#d8d0bc', { ac: 2 });
  flagPole(K, -10, -44, 0xf2b705);
  outerTrees(K, 30, tree);
  K.missions = [
    { title: 'بارگیری تانکرهای بنزین', desc: 'تانکرهای سبز کنار سکو منتظرند. بازوی بارگیری بنزین را از تابلو کنترل راه بینداز.', kind: 'work', tag: 'load', count: 2, reward: 360 },
    { title: 'پرکردن تانکرهای گازوئیل', desc: 'تانکرهای نارنجی را از تابلو کنترل با گازوئیل پر کن.', kind: 'work', tag: 'diesel', count: 2, reward: 360 },
    { title: 'اطفای حریق‌های کوچک', desc: 'چند آتش کوچک در انبار شعله‌ور شده! با کپسول آتش‌نشانی خاموششان کن.', kind: 'work', tag: 'fire', count: 3, reward: 450 },
    { title: 'انتقال بشکه‌های روغن', desc: 'بشکه‌ها را از محوطه به انبار روغن ببر.', kind: 'carry', src: 'barSrc', dst: 'barDst', count: 5, reward: 380 },
    { title: 'بازرسی سطح مخازن', desc: 'سطح سوخت مخازن بنزین و گازوئیل را بازرسی کن. از پله‌های دیوار حائل رد شو یا بپر.', kind: 'work', tag: 'tankcheck', count: 4, reward: 340 },
  ];
  K.npcJobs = [
    { title: 'راننده تانکر', spots: [[16, -31, 'inspect'], [30, -17, 'inspect']] },
    { title: 'کنترل پمپ سوخت', spots: [[-12, 4, 'panel'], [12, 6, 'panel']] },
    { title: 'گشت آتش‌نشانی', spots: [[52, -14.5, 'inspect'], [-40, -36, 'inspect'], [0, -20, 'inspect']] },
    { title: 'ضدزنگ لوله‌ها', spots: [[-20, 27, 'clean'], [20, 27, 'clean']] },
    { title: 'چیدن بشکه‌ها', spots: [[-54.5, -27.5, 'crouch'], [-48, -28, 'crouch']] },
    { title: 'بازدید شیرهای مخزن', spots: [[-50, 17.6, 'valve'], [50, 17.6, 'valve']] },
    { title: 'نظافت سکو', spots: [[20, -24.2, 'clean'], [32, -23.8, 'clean']] },
  ];
}

// tanker truck lying along +X (cab at +X)
function tanker(K, x, z, color, driver = true) {
  const B = K.B;
  parkedCab(K, x, z, PI / 2, 0xe8e8e8, 3.75, 6.25, driver);
  box(B, M.darkSteel, 11, 0.3, 1.8, x, 0.7, z);
  B.add(GEO.cyl(24), paint(0xdfe3e6, 0.25, 0.7), x - 1, 2.2, z, 0, 0, PI / 2, 1.25, 8, 1.25);
  B.add(GEO.cyl(24), paint(color, 0.4, 0.3), x - 1, 2.2, z, 0, 0, PI / 2, 1.27, 1.2, 1.27);
  for (const lx of [4.6, -2.5, -4.0]) for (const lz of [-1.05, 1.05]) { B.add(GEO.cyl(14), M.rubberBlack, x + lx, 0.5, z + lz, PI / 2, 0, 0, 0.5, 0.35, 0.5); B.add(GEO.cyl(12), M.chrome, x + lx, 0.5, z + lz, PI / 2, 0, 0, 0.3, 0.36, 0.3); }
  colBox(x + 0.5, z, 5.8, 1.3, 0, 3.4);
}

// ===================================================== city
function city(K) {
  const B = K.B;
  baseZone(K, { title: 'شهر صنعت‌شهر', sub: 'خدمات شهری', ground: M.concrete, backdrop: 'both', signBg: '#7a1f55', northGate: true });
  road(K, -HALF + 2, 8, HALF - 2, 8, 10); road(K, -HALF + 2, 40, HALF - 2, 40, 10);
  raceCar(K, { car: [-2.5, -40, 0], color: 0x1d6fd8, par: 34, gates: [[0, -24], [1, 6], [54, 6], [62, 20], [62, 32], [44, 43], [0, 43], [-44, 43], [-62, 32], [-62, 18], [-50, 6], [-6, 6]] });
  // crosswalks over the avenue and over both streets
  for (const z of [8, 40]) for (let k = -3; k <= 3; k++) { box(B, M.lineWhite, 0.5, 0.02, 3.2, k * 1.0, 0.04, z - 6.6, 0, { cast: false }); box(B, M.lineWhite, 0.5, 0.02, 3.2, k * 1.0, 0.04, z + 6.6, 0, { cast: false }); }
  for (const z of [8, 40]) for (const x of [-27.25, 27.25]) for (let k = -4; k <= 4; k++) box(B, M.lineWhite, 3.0, 0.02, 0.5, x, 0.04, z + k * 1.0, 0, { cast: false });
  // sidewalks in front of every row of buildings
  for (const [z0, z1] of [[0.4, 2.85], [13.15, 16.1], [45.15, 47.6]]) for (const [x0, x1] of [[-68, -4.2], [4.2, 68]]) box(B, M.concreteDark, x1 - x0, 0.1, z1 - z0, (x0 + x1) / 2, 0, (z0 + z1) / 2, 0, { cast: false });
  // ---- buildings you can walk into: 12 x 12 m, a door on the street side, stairs to every floor
  K.doors = []; K.buildings = []; K.uses = [];
  const walls = ['#d9cbb0', '#c7b49a', '#e1d8c8', '#b9a68e', '#cfc6b8', '#a7b3bd', '#d6c1a1', '#c9b8a4'];
  const SHOPS = {
    bakery: { name: 'نانوایی', keeper: 'نانوا', goods: 'bread', bg: '#a0522d', apron: '#f2f2ee', items: [{ name: 'نان سنگک', price: 4, food: 1 }, { name: 'نان بربری', price: 4, food: 1 }, { name: 'شیرینی', price: 9, food: 1 }, { name: 'نان تُست', price: 6, food: 1 }] },
    market: { name: 'سوپرمارکت', keeper: 'فروشنده', goods: 'mixed', bg: '#1f6fb3', apron: '#2f7fd0', items: [{ name: 'مواد غذایی', price: 14, food: 2 }, { name: 'شیر و ماست', price: 8, food: 1 }, { name: 'برنج و حبوبات', price: 12, food: 2 }, { name: 'آب‌میوه', price: 5, food: 1 }] },
    fruit: { name: 'میوه‌فروشی', keeper: 'میوه‌فروش', goods: 'fruit', bg: '#2c7a43', apron: '#3aa655', items: [{ name: 'سیب و پرتقال', price: 7, food: 1 }, { name: 'هندوانه', price: 12, food: 2 }, { name: 'سبزی تازه', price: 5, food: 1 }, { name: 'موز', price: 8, food: 1 }] },
    cafe: { name: 'کافه', keeper: 'کافه‌دار', bg: '#5a3a2a', apron: '#3b2a1f', cafe: true, order: 'یک چای و کیک لطفاً!', instant: { name: 'چای و کیک', price: 8, energy: 22 } },
    pharm: { name: 'داروخانه', keeper: 'دکتر داروساز', goods: 'med', bg: '#1d8a6a', apron: '#f2f2ee', order: 'ویتامین دارید؟', instant: { name: 'ویتامین و آب‌میوه', price: 12, energy: 30 } },
  };
  // [x, z(centre), door, floors, kind]
  const rows = [
    [-50.5, -5.5, 1, 4, 'bakery'], [-35, -5.5, 1, 5, 'home'], [-19.5, -5.5, 1, 4, 'cafe'],
    [19.5, -5.5, 1, 5, 'market'], [35, -5.5, 1, 6, 'home'], [50.5, -5.5, 1, 4, 'pharm'],
    [-19.5, 22, -1, 5, 'fruit'], [19.5, 22, -1, 4, 'home'], [35, 22, -1, 6, 'home'], [50.5, 22, -1, 3, 'home'],
    [-50.5, 53.5, -1, 5, 'home'], [-35, 53.5, -1, 4, 'home'], [-19.5, 53.5, -1, 3, 'work'],
    [19.5, 53.5, -1, 6, 'home'], [35, 53.5, -1, 4, 'home'], [50.5, 53.5, -1, 5, 'home'],
  ];
  rows.forEach(([x, z, door, floors, kind], i) => {
    const shop = SHOPS[kind];
    const bk = shop ? 'shop' : kind;
    const bl = cityBuilding(K, { x, z, door, floors, kind: bk, shop, seed: 60 + i, wall: walls[i % walls.length], style: i % 2, name: shop ? shop.name : null });
    if (shop) shopSign(K, bl, shop.name, shop.bg);
  });
  // your own flat: first floor of the building across the street from the supermarket
  const homeB = K.buildings[7];
  K.playerFlat = homeB.flats[1];
  shopSign(K, homeB, 'خانه شما', '#2c7a43');
  { const [x0, z0] = homeB.W(-6, -6), [x1, z1] = homeB.W(6, 6); K.mapPaint.push({ t: 'home', x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) }); }
  shopSign(K, K.buildings[12], 'کارگاه خدمات شهری', '#7a1f55');
  doorSystem(K);
  // ---- park with fountain (west of the fruit shop)
  pave(K, M.grass, -58, 17, -27.5, 31, 0.03);
  for (let i = 0; i < 10; i++) tree(B, rand(-57, -29), rand(18, 30), rand(0.8, 1.3));
  cyl(B, M.concrete, 3.2, 0.6, -41, 0, 24, 28, { col: true });
  K.mesh(new THREE.CircleGeometry(3.0, 28), M.water, -41, 0.58, 24, -PI / 2, 0, 0, false);
  cyl(B, M.concrete, 0.4, 1.8, -41, 0, 24, 12);
  addEmitter((x, y, z) => emit.water(x, y, z, 0, 0, 0.6), 40, -41, 1.8, 24);
  for (const [x, z] of [[-50, 19], [-32, 19], [-50, 29.5], [-32, 29.5]]) bench(K, x, z, z > 24 ? PI : 0);
  const park = [[-46, 21], [-36, 27], [-48, 26], [-33, 22], [-44, 29]];
  // ---- south: car park (west), basketball court and playground (east)
  pave(K, M.asphalt, -60, -42, -12, -16, 0.02);
  for (let i = 0; i < 9; i++) for (const z of [-38.6, -19.4]) box(B, M.lineWhite, 0.12, 0.02, 5, -56 + i * 5.2, 0.04, z, 0, { cast: false });
  const pcol = [0xd0d4d8, 0x203a5c, 0x9c1f1f, 0x2b2b2b, 0xe0c23a, 0x5a6b7c, 0x2f7f4f, 0xe8e8e8];
  for (let i = 0; i < 8; i++) parkedCar(B, -53.4 + i * 5.2, i < 4 ? -38.6 : -19.4, i < 4 ? 0 : PI, pcol[i]);
  pave(K, paint(0xb5553a, 0.9, 0), 16, -40, 40, -26, 0.025);
  for (const [w, d, x, z] of [[24, 0.12, 28, -40], [24, 0.12, 28, -26], [0.12, 14, 16, -33], [0.12, 14, 40, -33], [0.12, 14, 28, -33]]) box(B, M.lineWhite, w, 0.02, d, x, 0.04, z, 0, { cast: false });
  for (const x of [17.5, 38.5]) {
    const px = x + Math.sign(x - 28) * 0.6, k = -Math.sign(x - 28);
    pipe(B, M.darkSteel, px, 0, -33, px, 3.4, -33, 0.07, 8); pipe(B, M.darkSteel, px, 3.3, -33, x, 3.3, -33, 0.05, 8); colCyl(px, -33, 0.1, 0, 3.4);
    box(B, M.white, 0.06, 1.0, 1.6, x, 2.75, -33); box(B, paint(0xff6a00, 0.5, 0.3), 0.45, 0.03, 0.45, x + k * 0.28, 3.05, -33);
  }
  pave(K, M.dirt, 44, -40, 58, -18, 0.025);
  // swings and a slide
  for (const x of [46, 56]) { for (const dz of [-1.2, 1.2]) { pipe(B, M.steel, x, 0, -24 + dz, x, 2.6, -24, 0.06, 8); colCyl(x, -24 + dz, 0.1, 0, 2.4); } }
  pipe(B, paint(0x2f7fd0, 0.4, 0.4), 46, 2.6, -24, 56, 2.6, -24, 0.07, 10);
  for (const x of [48.5, 51, 53.5]) { for (const dx of [-0.24, 0.24]) pipe(B, M.chrome, x + dx, 2.6, -24, x + dx, 0.58, -24, 0.012, 4); box(B, M.rubberBlack, 0.56, 0.05, 0.26, x, 0.55, -24); }
  box(B, paint(0xd8262a, 0.5, 0.2), 1.2, 1.4, 1.2, 50, 0, -33, 0, { col: true }); boxR(B, paint(0x2f7fd0, 0.5, 0.2), 0.8, 0.06, 3.2, 50, 0.85, -35.2, -0.55, 0, 0);
  for (const [x, z] of [[18, -22], [26, -22], [34, -22], [42, -44], [-8, -30], [-8, -20], [12, -18], [60, -30]]) tree(B, x, z, rand(0.9, 1.3));
  for (const [x, z] of [[22, -24.5], [34, -24.5], [46, -16.5]]) bench(K, x, z, PI);
  park.push([28, -22], [50, -30], [-36, -14.5]);
  // traffic lights
  for (const z of [8, 40]) for (const [sx, sz] of [[-6, -6], [6, 6]]) {
    const x = sx, zz = z + sz;
    pipe(B, M.darkSteel, x, 0, zz, x, 4, zz, 0.08, 8); box(B, M.black, 0.4, 1.1, 0.35, x, 4, zz);
    colCyl(x, zz, 0.15, 0, 4);
    const ls = [M.redLight, M.amberLight, M.greenLight].map((m, k) => { const mm = ownMat(m.clone()); return K.mesh(new THREE.CircleGeometry(0.12, 12), mm, x, 4.85 - k * 0.33, zz - Math.sign(sz) * 0.18, 0, sz < 0 ? PI : 0, 0, false); });
    K.anim.push((dt, t) => { const ph = (t / 6) % 3; ls.forEach((l, k) => (l.material.emissiveIntensity = (k === 0 ? ph < 1.3 : k === 1 ? ph >= 1.3 && ph < 1.7 : ph >= 1.7) ? 2.2 : 0.05)); });
  }
  // moving traffic: two loops, one each way, on both streets
  pave(K, M.asphalt, 59.5, 13.2, 66.5, 34.8, 0.03); pave(K, M.asphalt, -66.5, 13.2, -59.5, 34.8, 0.03);
  const loop = new Route([[-61.4, 5.6], [61.4, 5.6], [61.4, 42.4], [-61.4, 42.4]], 6, true);
  const back = new Route([[64.6, 10.4], [-64.6, 10.4], [-64.6, 37.6], [64.6, 37.6]], 6, true);
  const colors = [0xb3261e, 0x1f5f9e, 0xe8e8e8, 0x2b2b2b, 0xe0c23a, 0x2f7f4f, 0x7a4a9e, 0xd0d4d8, 0x9c1f1f, 0x203a5c, 0xf2f2f2];
  const nL = G.quality === 'low' ? 4 : G.quality === 'ultra' ? 8 : 6, nB = G.quality === 'low' ? 3 : G.quality === 'ultra' ? 6 : 5;
  for (let i = 0; i < nL; i++) trafficCar(K, colors[i % colors.length], loop, (i / nL) * loop.len + 3, rand(7.5, 9.5));
  for (let i = 0; i < nB; i++) trafficCar(K, colors[(nL + i) % colors.length], back, (i / nB) * back.len + 9, rand(7, 9));
  // street lights between the buildings (some broken)
  const sl = [[-42.75, 2.4, 0], [42.75, 2.4, 0], [-42.75, 14.0, PI], [42.75, 14.0, PI], [-42.75, 46.4, PI], [42.75, 46.4, PI], [-42.75, 34.0, 0], [42.75, 34.0, 0]];
  for (const [x, z, ry] of sl) {
    const head = lampCity(K, x, z, ry);
    K.slot('streetlight', x + 1.0, z + (ry ? 0.9 : -0.9), x, z, { anim: 'panel', dur: 3.0, label: 'تعمیر چراغ', on: (s) => { s.flick = true; head.material = M.black; }, off: (s) => { s.flick = false; head.material = M.lamp; } });
  }
  // gas meters on the building fronts
  shuffleArr(K.buildings.slice()).slice(0, 7).forEach((b) => {
    const lx = b.shop ? 5.75 : 5.3, [mx, mz] = b.W(lx, 6.12), [sx, sz] = b.W(lx - 0.4, 7.3);
    box(B, paint(0xf2b705, 0.4, 0.3), 0.5, 0.6, 0.2, mx, 1.2, mz, b.ry);
    K.slot('gasmeter', sx, sz, mx, mz, { anim: 'inspect', dur: 2.2, label: 'خواندن کنتور گاز' });
  });
  // power distribution boxes on the sidewalks
  for (const [x, z] of [[-11.6, 1.1], [11.6, 14.7], [-11.6, 46.7], [58.2, 14.7]]) { box(B, paint(0x8a9298, 0.5, 0.4), 1.2, 1.6, 0.6, x, 0, z, 0, { col: true }); K.slot('powerbox', x, z + (z < 8 ? 1.2 : -1.3), x, z, { anim: 'panel', dur: 3.0, label: 'تعمیر جعبه برق', on: (s) => sparkFx(s, x, 1.5, z), off: (s) => s.offFx && s.offFx() }); }
  // burst pipe in the street
  const bx = 30, bz = 40;
  for (const [dx, dz] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) cone(B, paint(0xff6a00, 0.6, 0), 0.25, 0.04, 0.7, bx + dx, 0, bz + dz, 10);
  box(B, M.dirt, 4, 0.3, 2.6, bx, 0, bz);
  colBox(bx, bz, 2, 0.6, 0, 0.6);
  for (const off of [-1.4, 1.4]) K.slot('pipeburst', bx + off, bz - 1.8, bx + off, bz, { anim: 'wrench', dur: 3.4, label: 'تعمیر لوله آب', on: (s) => { s.em = addEmitter((x, y, z) => emit.water(x, y, z, 0, 0, 0.9), 60, bx + off, 0.4, bz); }, off: (s) => { if (s.em) s.em.on = false; } });
  // service van -> workshop
  parkedCar(B, 24, -42, 0, 0xf2f2f2, { van: true });
  const wk = K.buildings[12], [tdx, tdz] = wk.W(-1.5, 3.4), [tlx, tlz] = wk.W(-1.5, 2.2);
  K.slot('toolSrc', 26.2, -43, 25, -43, { kind: 'pickup', item: 'tools', label: 'برداشتن جعبه ابزار', radius: 2.4 });
  K.slot('toolDst', tdx, tdz, tlx, tlz, { kind: 'drop', label: 'تحویل به کارگاه', radius: 2.6 });
  K.freeWork = [
    { id: 'tools', title: 'جعبه ابزار از ون به کارگاه', desc: 'جعبه ابزارها را از ون سفید خدمات شهری (پارکینگ جنوب) بردار و به داخل کارگاه خدمات شهری (شمال غربی) ببر.', payText: '۳۴ سکه هر جعبه', item: 'tools',
      picks: [{ ...spotAt(26.2, -43, 0, 2.4), label: 'برداشتن جعبه ابزار از ون', take: (n) => n, giveBack: () => {} }],
      drops: [{ ...spotAt(tdx, tdz, 0, 2.6), label: 'تحویل جعبه ابزار به کارگاه', put: (k, n) => n, pay: () => 34 }] },
  ];
  // ---- people: citizens with homes and errands, shopkeepers, and what you can do yourself
  cityLife(K, { n: G.quality === 'low' ? 8 : G.quality === 'ultra' ? 20 : 14, park });
  playerCity(K);
  K.tick = (dt, p) => cityTick(K, dt, p);
  K.findUse = (p) => cityAction(K, p);
  outerTrees(K, 20, tree);
  K.missions = [
    { title: 'تعمیر چراغ‌های خیابان', desc: 'چند چراغ خیابان خاموش شده. تابلو پایه‌شان را تعمیر کن.', kind: 'work', tag: 'streetlight', count: 4, reward: 360 },
    { title: 'تعمیر لوله آب ترکیده', desc: 'وسط خیابان لوله آب ترکیده! تعمیرش کن.', kind: 'work', tag: 'pipeburst', count: 2, reward: 400 },
    { title: 'بازدید کنتورهای گاز', desc: 'کنتورهای گاز ساختمان‌ها را بخوان و ثبت کن.', kind: 'work', tag: 'gasmeter', count: 5, reward: 340 },
    { title: 'تعمیر جعبه تقسیم برق', desc: 'جعبه‌های برق محله جرقه می‌زنند. درستشان کن.', kind: 'work', tag: 'powerbox', count: 3, reward: 380 },
    { title: 'رساندن جعبه ابزار به کارگاه', desc: 'جعبه ابزارها را از ون خدمات به کارگاه شهری ببر.', kind: 'carry', src: 'toolSrc', dst: 'toolDst', count: 4, reward: 370 },
  ];
  K.npcJobs = [
    { title: 'رفتگر خیابان', spots: [[-27, 2.0, 'clean'], [27, 14.4, 'clean'], [-11, 46.2, 'clean'], [12, 1.6, 'clean']] },
    { title: 'باغبان پارک', spots: [[-50, 26, 'crouch'], [-34, 22, 'crouch'], [26, -21, 'crouch']] },
    { title: 'تعمیر تابلو راهنمایی', spots: [[-7.2, 2, 'wrench'], [7.2, 46, 'wrench']] },
    { title: 'نصب تابلو مغازه', spots: [[21.5, 1.4, 'drill'], [-18, 14.7, 'drill']] },
    { title: 'خط‌کشی خیابان', spots: [[-20, 12, 'crouch'], [20, 37, 'crouch']] },
    { title: 'کابل‌کشی مخابرات', spots: [[44, 14.4, 'panel'], [-44, 34.4, 'panel']] },
  ];
}

function bench(K, x, z, ry) {
  const B = K.B, c = Math.cos(ry), s = Math.sin(ry);
  box(B, M.wood, 2, 0.08, 0.5, x, 0.45, z, ry);
  box(B, M.wood, 2, 0.4, 0.06, x - s * 0.24, 0.6, z - c * 0.24, ry);
  for (const k of [-0.85, 0.85]) box(B, M.darkSteel, 0.08, 0.45, 0.45, x + c * k, 0, z - s * k, ry);
  colBox(x, z, ry ? 1 : 1, 0.3, 0, 0.5, ry);
}

function lampCity(K, x, z, ry) {
  const B = K.B, h = 6.5;
  cyl(B, M.darkSteel, 0.08, h, x, 0, z, 8); colCyl(x, z, 0.15, 0, h);
  const s = Math.sin(ry), c = Math.cos(ry);
  pipe(B, M.darkSteel, x, h, z, x + s * 1.2, h + 0.3, z + c * 1.2, 0.05, 6);
  const head = K.mesh(new THREE.SphereGeometry(0.32, 12, 8), M.lamp, x + s * 1.3, h + 0.1, z + c * 1.3);
  const gl = addGlow(K.group, x + s * 1.3, h - 0.1, z + c * 1.3, 3.2);
  K.anim.push((dt, t) => { const sl = K.slots.streetlight && K.slots.streetlight.find((q) => q.look.x === x && q.look.z === z); gl.visible = !(sl && sl.flick && Math.sin(t * 23) > -0.6); });
  return head;
}
