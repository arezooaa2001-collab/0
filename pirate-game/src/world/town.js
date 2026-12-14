// Port towns: «بندر مرجان» (main port: quay, three piers, bazaar, tavern, captain's house, museum, shipyard,
// lighthouse, houses, townsfolk) and «بندر نسیم» (small eastern port). Provides world.portInfo for mooring,
// pier boarding / disembarking and the town NPCs.
import * as THREE from 'three';
import * as B from '../models/buildings.js';
import * as P from '../models/props.js';
import { ShipModel } from '../models/ship.js';
import { SHIPS } from './data.js';
import { place, addDoor } from './decor.js';
import { rng } from '../core/util.js';
import { batchStatic, animatedRefs, shadowProxy } from '../core/materials.js';
import { cobbleDisc } from '../core/textures.js';

const _v = new THREE.Vector3();
const DECK = 2.0; const PIER_L = 44; const PIER_Z0 = 230; const PIERS_X = [-80, -40, 0];
const PIER2 = { x: 1250, z: -1490, L: 36 };
const BEAM = { rowboat: 2.1, sloop: 4.3, brigantine: 5.7, galleon: 7.6, warship: 7.8, golden: 7.6 };
const LEN = { rowboat: 6.5, sloop: 13, brigantine: 19, galleon: 26, warship: 28, golden: 28 };
const HOUSES = [[-132, 302], [-118, 320], [-92, 322], [-68, 314], [-4, 318], [16, 306], [62, 310], [80, 296], [-150, 288], [-62, 346], [-8, 346], [28, 334], [100, 286], [-128, 336]];

export function planTowns(terrain, islands, { zone, path, H }) {
  const port = islands.find((i) => i.id === 'port'); const p2 = islands.find((i) => i.id === 'port2');
  // harbour dredging first (deep water at the piers), then the quay & town terraces
  zone(port, -40, 160, 45, -7.5, 45); port.keep.pop();
  for (const [x, z, r] of [[-118, 250, 15], [-80, 247, 17], [-40, 247, 18], [0, 248, 17], [35, 252, 14]]) zone(port, x, z, r, DECK, 8);
  zone(port, -35, 284, 40, 2.6, 22); // plaza + bazaar
  zone(port, -100, 288, 22, 2.8, 16); // captain's house
  zone(port, 40, 286, 20, 3.0, 16); // tavern
  zone(port, 82, 272, 10, 2.2, 6); // shipyard
  zone(port, -150, 256, 9, 2.4, 8); // lighthouse
  zone(port, -35, 333, 13, 6.2, 14); // museum terrace
  for (const [x, z] of HOUSES) zone(port, x, z, 6, Math.max(2.8, H(port, x, z)), 7);
  path(port, -35, 300, -35, 322, 2.6); path(port, -15, 284, 30, 284, 2.4); path(port, -55, 284, -95, 284, 2.4); path(port, -95, 270, -145, 258, 2.0); path(port, 15, 262, 75, 268, 2.0); path(port, -40, 262, -40, 236, 2.6);
  // port2
  zone(p2, PIER2.x - 60, PIER2.z, 30, -6.5, 30); p2.keep.pop();
  zone(p2, PIER2.x + 10, PIER2.z, 13, DECK, 8); zone(p2, PIER2.x + 36, PIER2.z, 24, 2.4, 14);
  path(p2, PIER2.x + 14, PIER2.z, PIER2.x + 60, PIER2.z, 2.2);
}

export async function buildTowns(game, step) {
  const W = game.world; const tr = game.terrain; const g = game; const r = rng(4242);
  const H = (x, z) => tr.heightAt(x, z);
  game.nightMats = game.nightMats || [];
  const npcs = () => game.sys.npcs;
  const spots = []; // townsfolk hang-out spots
  const deco = new THREE.Group(); deco.name = 'town'; game.scene.add(deco);
  const prop = (res, x, z, yaw = 0, y = null) => place(game, res, x, y ?? H(x, z), z, yaw, 'town', deco);
  const pierInfo = [];

  // ---------------- main port ----------------
  for (const px of PIERS_X) {
    const pr = prop(B.pier({ length: PIER_L, width: 4 }), px, PIER_Z0, Math.PI, DECK);
    pierInfo.push({ x: px, z: PIER_Z0 - PIER_L + 10, r: 26, step: { x: px, y: DECK, z: PIER_Z0 - PIER_L + 4, heading: 0 }, end: pr.spots.end });
    // boarding from the pier end (when the player's ship is moored alongside)
    W.addInteract({ id: 'board:' + px, x: px, y: DECK, z: PIER_Z0 - PIER_L + 3, r: 4.5, dy: 3, label: 'سوار شدن به کشتی', icon: '⛵', enabled: () => Math.hypot(g.ship.pos.x - px, g.ship.pos.z - (PIER_Z0 - PIER_L + 12)) < 26, use: () => g.boardShip(true) });
  }
  // decorative moored ships
  const moored = [];
  for (const [type, px, side, custom] of [['brigantine', 0, 1, { hull: 'blue', sail: 'white', flag: 'anchor' }], ['sloop', -80, -1, { hull: 'red', sail: 'striped', flag: 'star' }]]) {
    const m = new ShipModel(type, custom); const x = px + side * (2 + BEAM[type] / 2 + 0.8), z = PIER_Z0 - PIER_L + LEN[type] / 2 + 1;
    m.group.position.set(x, 0, z); m.group.rotation.y = Math.PI; deco.add(m.group); moored.push({ m, x, z, ph: r() * 6 });
    W.colliders.add({ type: 'box', x, y: 0.5, z, w: BEAM[type] * 0.9, h: 4, d: LEN[type] * 0.85, noWalk: false }, 'town');
  }
  W.onUpdate((dt, cam) => { if (Math.hypot(cam.x + 40, cam.z - 260) > 700) return; for (const s of moored) { const y = g.ocean.heightAt(s.x, s.z); s.m.group.position.y = y - 0.15; s.m.root.rotation.z = Math.sin(g.time * 0.7 + s.ph) * 0.03; s.m.update(dt, { sailLevel: 0, speed: 0, night: g.sky.night, anchored: true, windSide: 0.3, windPower: 0.4 }); } });

  // bazaar & plaza
  const mk = prop(B.market(), -35, 290, Math.PI, 2.6);
  npcs()?.place('rahim', { ...mk.spots.shopkeeper, y: mk.spots.shopkeeper.y });
  for (const k of ['counter', 'vendor1', 'vendor2', 'center']) if (mk.spots[k]) spots.push({ ...mk.spots[k], kind: k === 'center' ? 'look' : 'shop' });
  const ft = prop(B.fountain(), -35, 266, 0, 2.6); for (const k of Object.keys(ft.spots)) if (k.startsWith('edge')) spots.push({ ...ft.spots[k], kind: 'look' });
  if ((game.quality?.life ?? 1) > 0) { // cobbled square around the fountain (one mesh; skipped on the lowest quality)
    const pv = new THREE.Mesh(new THREE.CircleGeometry(12, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: cobbleDisc(12), alphaTest: 0.5, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    pv.position.set(-35, 2.6 + 0.015, 266); pv.receiveShadow = true; pv.name = 'plaza'; deco.add(pv);
  }
  // map-maker's stall
  const ms = prop(B.stall('fabric'), -2, 270, Math.PI, 2.6); npcs()?.place('taraneh', { ...ms.spots.vendor });
  // tavern, captain's house, museum
  const tv = prop(B.tavern(), 40, 286, Math.PI, 3.0); for (const d of tv.doors) addDoor(game, d, { label: 'ورود به کافه‌ی لنگر طلایی 🍹' });
  for (const k of ['table1', 'table2', 'table3', 'table4']) if (tv.spots[k]) spots.push({ ...tv.spots[k], kind: 'bench' });
  const ch = prop(B.captainHouse(), -100, 290, Math.PI, 2.8); const chDoor = ch.doors[0];
  for (const d of ch.doors) addDoor(game, d, { label: 'ورود به خانه‌ی ناخدا بهرام 🏠' });
  npcs()?.place('bahram', { where: 'captain', x: 0, y: 0, z: 0, pose: 'sit', door: { x: chDoor.x, z: chDoor.z } });
  const mu = prop(B.museum(), -35, 336, Math.PI, 6.2); for (const d of mu.doors) addDoor(game, d, { label: 'ورود به موزه‌ی گنج‌ها 🏛️' });
  npcs()?.place('goli', { where: 'tavern', x: 0, y: 0, z: 0, door: tv.doors[0] && { x: tv.doors[0].x, z: tv.doors[0].z } });
  npcs()?.place('niloofar', { where: 'museum', x: 0, y: 0, z: 0, door: mu.doors[0] && { x: mu.doors[0].x, z: mu.doors[0].z } });
  // shipyard
  const sy = prop(B.shipyard(), 82, 268, 0, 2.2); npcs()?.place('jahangir', { ...sy.spots.builder, tool: 'shovel' });
  // lighthouse (external spiral stairs, lamp beam at night)
  const lh = prop(B.lighthouse({ height: 22 }), -150, 256, Math.PI / 2, 2.4); npcs()?.place('yunes', { ...lh.spots.keeper });
  W.objects.lighthouse = { x: lh.spots.top.x, z: lh.spots.top.z };
  const beam = lh.group.userData.beam; const lamp = lh.group.userData.lamp;
  W.onUpdate((dt) => { const n = g.sky.night; const lit = n > 0.35 && (g.state.side.lighthouse?.lit || g.state.side.lighthouse?.state === 'done' || g.state.story.chapter > 1); if (beam) { beam.visible = lit; beam.rotation.y += dt * 0.6; } if (lamp) lamp.emissiveIntensity = lit ? 3 : 0.3; });
  W.addInteract({ id: 'lighthouseLamp', x: lh.spots.top.x, y: lh.spots.top.y, z: lh.spots.top.z, r: 3, dy: 2.5, label: 'روشن کردن چراغ بزرگ 🔥', icon: '🗼', use: () => {
    const s = g.state.side.lighthouse; g.stat('lighthouse'); g.sys.progress?.unlock?.('lighthouse');
    if (s?.state === 'active') { if (g.sky.night < 0.35) { g.toast('باید صبر کنی تا شب بشه 🌙'); return; } s.lit = true; g.audio.play('magic'); g.particles.sparkle(_v.set(lh.spots.top.x, lh.spots.top.y + 3, lh.spots.top.z), 40); g.say('فانوس روشن شد! حالا برگرد پیش پدربزرگ یونس 🗼', 4); }
    else { g.audio.play('wave'); g.say('وای چه منظره‌ای! همه‌ی بندر از این بالا پیداست! 🌅', 4); }
  } });
  await step?.(0.64, 'چیدن خانه‌ها...');
  // houses facing the plaza
  HOUSES.forEach(([x, z], i) => { const yaw = Math.atan2(-35 - x, 284 - z); const hs = prop(B.house({ seed: 10 + i, floors: i % 3 === 0 ? 2 : undefined }), x, z, yaw); if (hs.spots.front) spots.push({ ...hs.spots.front, kind: 'look' }); if (hs.spots.door) (W.homes = W.homes || []).push({ ...hs.spots.door, town: 'port' }); });
  // street furniture
  for (let x = -128; x <= 44; x += 20) { if (PIERS_X.some((p) => Math.abs(p - x) < 4)) continue; prop(B.lampPost(), x, 239.5, 0, DECK); }
  for (const [x, z] of [[-60, 268], [-10, 268], [-60, 300], [-10, 302], [-35, 316], [-80, 280], [10, 286]]) prop(B.lampPost(), x, z, 0, 2.6);
  for (const [x, z, yaw] of [[-48, 262, 0.4], [-22, 262, -0.4], [-35, 254, Math.PI], [-110, 248, Math.PI], [12, 250, Math.PI], [-70, 300, 1.2]]) { const b = prop(B.bench(), x, z, yaw); if (b.spots.seat) spots.push({ ...b.spots.seat, kind: 'bench' }); }
  for (const [x, z, s] of [[-92, 236, 1], [-52, 236, 2], [-14, 236, 3], [18, 240, 4], [55, 262, 5]]) prop(B.crateStack(s), x, z, r() * 6, DECK);
  for (const [x, z, s] of [[-66, 236, 1], [-26, 236, 2], [8, 236, 3], [-125, 246, 4]]) prop(B.barrelGroup(s), x, z, r() * 6, DECK);
  prop(B.well(), -122, 296, 0); prop(B.cart(), -64, 276, 0.6); prop(B.cart(), 22, 296, -2.2);
  prop(B.signpost(['بازار ⬅', 'کافه ➡', 'موزه ⬆', 'اسکله ⬇']), -18, 258, Math.PI);
  prop(B.signpost(['فانوس دریایی', 'خانه‌ی ناخدا']), -78, 262, Math.PI);
  for (const [x, z, c] of [[-60, 240, 0xd1442f], [-20, 240, 0x2f7fc1], [24, 242, 0xf2c230]]) prop(B.flagPole(c), x, z, 0, DECK);
  for (let i = 0; i < 6; i++) { const x = -140 + i * 7, z = 268 + (i % 2) * 3; prop(B.fence(6), x, z + 30, 0.1 * i); }
  for (const [x, z] of [[-115, 226], [60, 246], [-150, 238]]) { const b = P.rowboatSmall(); b.position.set(x, Math.max(0.1, H(x, z)) - 0.1, z); b.rotation.y = r() * 6; deco.add(b); }
  for (const [x, z, c] of [[-60, 200, 0xe8382c], [-20, 196, 0x34c06a], [20, 200, 0xe8382c]]) { const b = P.anchorBuoy(c); b.position.set(x, 0, z); deco.add(b); W.onUpdate((dt) => { b.position.y = g.ocean.heightAt(x, z); b.userData.update?.(dt); }); }
  // kian fishing at the east pier end
  const kEnd = pierInfo[2].end; npcs()?.place('kian', { x: kEnd.x + 1.2, y: DECK, z: kEnd.z + 1, rot: Math.PI, pose: 'fish', tool: 'rod' });

  // ---------------- port2 ----------------
  await step?.(0.68, 'ساختن بندر نسیم...');
  const p2 = prop(B.pier({ length: PIER2.L, width: 4 }), PIER2.x, PIER2.z, -Math.PI / 2, DECK);
  pierInfo.push({ x: PIER2.x - PIER2.L + 10, z: PIER2.z, r: 24, step: { x: PIER2.x - PIER2.L + 4, y: DECK, z: PIER2.z, heading: Math.PI / 2 }, end: p2.spots.end });
  W.addInteract({ id: 'board:p2', x: PIER2.x - PIER2.L + 3, y: DECK, z: PIER2.z, r: 4.5, dy: 3, label: 'سوار شدن به کشتی', icon: '⛵', enabled: () => Math.hypot(g.ship.pos.x - (PIER2.x - PIER2.L + 12), g.ship.pos.z - PIER2.z) < 26, use: () => g.boardShip(true) });
  const st2 = prop(B.stall('spice'), PIER2.x + 30, PIER2.z - 8, Math.PI / 2, 2.4); npcs()?.place('shirin', { ...st2.spots.vendor });
  prop(B.stall('fish'), PIER2.x + 30, PIER2.z + 8, Math.PI / 2, 2.4);
  const p2spots = [];
  [[PIER2.x + 48, PIER2.z - 22], [PIER2.x + 56, PIER2.z + 4], [PIER2.x + 46, PIER2.z + 24], [PIER2.x + 64, PIER2.z - 6]].forEach(([x, z], i) => { const hs = prop(B.house({ seed: 60 + i }), x, z, Math.atan2(PIER2.x + 20 - x, PIER2.z - z)); if (hs.spots.front) p2spots.push({ ...hs.spots.front, kind: 'look' }); if (hs.spots.door) (W.homes = W.homes || []).push({ ...hs.spots.door, town: 'port2' }); });
  for (const [x, z] of [[PIER2.x + 14, PIER2.z - 7], [PIER2.x + 14, PIER2.z + 7], [PIER2.x + 36, PIER2.z]]) prop(B.lampPost(), x, z, 0);
  prop(B.crateStack(9), PIER2.x + 8, PIER2.z + 6, 0.4, DECK); prop(B.barrelGroup(7), PIER2.x + 8, PIER2.z - 6, 1, DECK); prop(B.flagPole(0x1f8a70), PIER2.x + 20, PIER2.z + 12, 0);
  const b2 = prop(B.bench(), PIER2.x + 26, PIER2.z, Math.PI / 2); if (b2.spots.seat) p2spots.push({ ...b2.spots.seat, kind: 'bench' });

  // ---------------- port info ----------------
  const mainPier = PIERS_X[1];
  const mooringFor = (type) => ({ x: mainPier - (2 + BEAM[type] / 2 + 0.9), z: PIER_Z0 - PIER_L + LEN[type] / 2 + 1, heading: Math.PI });
  const chYard = ch.spots.yard || { x: -100, z: 276, y: 2.8 };
  W.portInfo = {
    mooring: mooringFor(game.state?.ship || 'sloop'), mooringFor,
    spawn: { x: chYard.x, y: H(chYard.x, chYard.z), z: chYard.z, heading: 0 },
    piers: pierInfo, ports: [{ id: 'port', x: -35, z: 262, r: 160 }, { id: 'port2', x: PIER2.x + 20, z: PIER2.z, r: 110 }],
  };
  Object.defineProperty(W.portInfo, 'mooring', { get: () => mooringFor(game.state?.ship || 'sloop') });

  // ---------------- static batching ----------------
  // ~860 separate meshes (each also drawn again for shadows) → a few merged meshes per material per 70 m cell.
  // Moving parts stay separate: ships, buoys, lighthouse beam, flags, crane, doors (all exposed via userData).
  let keepRefs = null;
  try { const keep = keepRefs = animatedRefs(deco); batchStatic(deco, { keep, cell: 70, dedup: true }); batchStatic(deco, { keep, skipBatched: true }); shadowProxy(deco, { keep, cell: 70 }); } catch (e) { console.warn('town batch', e); }
  townDetailCull(game, deco, keepRefs);

  // ---------------- townsfolk ----------------
  const pts = []; const C = W.colliders;
  for (let x = -135; x <= 70; x += 5) for (let z = 236; z <= 330; z += 5) { const h = H(x, z); if (h < 1.6 || h > 7.5) continue; if (C.query(x, z, 1.1).some((o) => o.y1 > h + 0.5)) continue; pts.push({ x, z }); }
  const dens = game.quality?.density ?? 1;
  npcs()?.addTownsfolk(Math.round(14 * Math.max(0.5, dens)), pts, spots, 7);
  const pts2 = []; for (let x = PIER2.x; x <= PIER2.x + 70; x += 5) for (let z = PIER2.z - 30; z <= PIER2.z + 30; z += 5) { const h = H(x, z); if (h < 1.6 || h > 6) continue; if (C.query(x, z, 1.1).some((o) => o.y1 > h + 0.5)) continue; pts2.push({ x, z }); }
  npcs()?.addTownsfolk(Math.round(5 * Math.max(0.6, dens)), pts2, p2spots, 21);
  void SHIPS;
}

// Small town props (lamps, crates, barrels, signs, buoys, the fittings of the moored ships…) cost a draw call each and
// are only a few pixels tall from across the bay. Below "high" quality they drop out past a distance scaled by their
// size (and by the camera zoom, so the spyglass still sees them). Hidden by camera layer, which leaves `visible` to the
// game's own toggles. Parts that move (moored ships bobbing, buoys) re-read their position at each check, which runs
// ~3×/s without allocating.
const CULL_LAYER = 3;
function townDetailCull(game, root, keep) {
  const moving = new Set(); if (keep) for (const o of keep) o.traverse?.((c) => moving.add(c));
  const list = []; const c = new THREE.Vector3(); root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.layers.mask !== 1 || !o.geometry) return;
    const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const bs = g.boundingSphere; if (!bs) return;
    const r = bs.radius * o.matrixWorld.getMaxScaleOnAxis(); if (!(r > 0 && r < 3)) return;
    c.copy(bs.center).applyMatrix4(o.matrixWorld);
    list.push({ o, x: c.x, y: c.y, z: c.z, r: Math.max(0.9, r), off: false, move: moving.has(o) ? bs.center : null });
  });
  if (!list.length) return;
  const tan30 = Math.tan(Math.PI / 6); let t = 0, active = false;
  game.townDetail = { count: list.length, hidden: () => list.reduce((n, e) => n + (e.off ? 1 : 0), 0) }; // for tests
  game.world.onUpdate((dt, cam) => {
    t -= dt; if (t > 0 || !cam) return; t = 0.3;
    const dens = game.quality?.density ?? 1;
    if (dens >= 1) { if (active) { active = false; for (const e of list) if (e.off) { e.off = false; e.o.layers.set(0); } } return; }
    active = true;
    const fov = game.camera?.fov || 60; const K = (40 + dens * 70) * tan30 / Math.tan(fov * Math.PI / 360); // veryLow 61, low 75, medium 92 m per metre of size
    for (let i = 0; i < list.length; i++) {
      const e = list[i]; if (e.move) { c.copy(e.move).applyMatrix4(e.o.matrixWorld); e.x = c.x; e.y = c.y; e.z = c.z; }
      const dx = e.x - cam.x, dy = e.y - cam.y, dz = e.z - cam.z; const d2 = dx * dx + dy * dy + dz * dz; const lim = e.r * K;
      if (e.off) { if (d2 < lim * lim * 0.81) { e.off = false; e.o.layers.set(0); } } else if (d2 > lim * lim) { e.off = true; e.o.layers.set(CULL_LAYER); }
    }
  });
}
