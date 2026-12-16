// World layout: terrain planning (flatten zones, harbour dredging, painted paths), landmark positions, and
// progressive per-island decoration (instanced vegetation / rocks / reef life with colliders & LOD,
// plus island landmarks: temple, caves, laughing skull, waterfall & rope, huts, igloos, wrecks, lava...).
import * as THREE from 'three';
import * as N from '../models/nature.js';
import * as B from '../models/buildings.js';
import * as P from '../models/props.js';
import { rng, clamp, lerp } from '../core/util.js';
import { lumpGeo } from '../models/buildings.js';
import { buildTowns, planTowns } from './town.js';
import { REGION_TYPES } from './regions/index.js';
import { batchStatic, animatedRefs, shadowProxy } from '../core/materials.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler(), _n = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- planning (before terrain precompute)
export function planWorld(terrain, islands) {
  const I = Object.fromEntries(islands.map((i) => [i.id, i]));
  for (const i of islands) { i.keep = i.keep || []; i.landmarks = i.landmarks || {}; }
  const H = (isl, x, z) => terrain.baseHeight(isl, x, z);
  const zone = (isl, x, z, r, y, fall = 12) => { isl.zones.push({ x, z, r, y, fall }); isl.keep.push({ x, z, r: r + 2 }); };
  const path = (isl, x1, z1, x2, z2, w = 2.2) => { isl.paths.push({ x1, z1, x2, z2, w }); isl.keep.push({ seg: [x1, z1, x2, z2], r: w + 0.8 }); };
  const dirTo = (isl, tx, tz) => { const dx = tx - isl.x, dz = tz - isl.z; const d = Math.hypot(dx, dz) || 1; return { x: dx / d, z: dz / d, yaw: Math.atan2(dx, dz) }; };
  const L = (isl, k, o) => { isl.landmarks[k] = o; return o; };
  planTowns(terrain, islands, { zone, path, H });

  // temple island: plateau with the sun temple facing west, path down to the west beach
  { const t = I.temple; const d = dirTo(t, 0, -300); const cx = t.x + d.x * 8, cz = t.z + d.z * 8; zone(t, cx, cz, 20, 12, 30);
    L(t, 'temple', { x: cx, z: cz, y: 12, yaw: d.yaw }); path(t, cx + d.x * 22, cz + d.z * 22, t.x + d.x * t.r * 0.95, t.z + d.z * t.r * 0.95, 2.6); }
  // skull island: laughing skull rock in a bowl, facing the port
  { const s = I.skull; const d = dirTo(s, 0, 420); zone(s, s.x, s.z, 22, 7, 26); L(s, 'skull', { x: s.x, z: s.z, y: 7, yaw: d.yaw }); path(s, s.x + d.x * 18, s.z + d.z * 18, s.x + d.x * s.r * 0.95, s.z + d.z * s.r * 0.95, 2.2); }
  // crystal island: cave mouth on the hillside facing the port
  { const c = I.crystal; const d = dirTo(c, 0, 420); const x = c.x + d.x * c.r * 0.46, z = c.z + d.z * c.r * 0.46; const y = Math.max(4, H(c, x, z) - 1); zone(c, x + d.x * 5, z + d.z * 5, 7, y, 12); L(c, 'cave', { x, z, y, yaw: d.yaw, style: 'crystal' }); path(c, x + d.x * 8, z + d.z * 8, c.x + d.x * c.r, c.z + d.z * c.r, 2); }
  // jungle: waterfall on the SE cliff, explorer camp on the plateau, waterfall cave at the base
  { const j = I.jungle; const mx = j.x - j.r * 0.18, mz = j.z - j.r * 0.12; const a = 0.85; const dx = Math.cos(a), dz = Math.sin(a);
    let lip = 88, base = 112; for (let d = 60; d < 160; d += 1) { if (H(j, mx + dx * d, mz + dz * d) < 46) { lip = d - 1; break; } } for (let d = lip; d < 200; d += 1) { if (H(j, mx + dx * d, mz + dz * d) < 14) { base = d; break; } }
    const top = { x: mx + dx * lip, z: mz + dz * lip }; const bot = { x: mx + dx * (base + 6), z: mz + dz * (base + 6) };
    const topY = H(j, top.x, top.z), botY = H(j, bot.x, bot.z);
    // carve a round gorge in front of the lip so the falls drop down a real cliff into the pool
    const gap = (base + 6) - lip; const rc = Math.max(10, gap - 4.5);
    j.zones.push({ x: bot.x, z: bot.z, r: rc, y: botY, fall: 3.2, carve: true }); j.keep.push({ x: bot.x, z: bot.z, r: rc + 4 });
    // the sheet hangs `shift` m in front of the lip (the terrain grid smears the cliff foot); the pool sits at its foot
    const shift = 3.2; const pc = { x: top.x + dx * (shift + 8.5), z: top.z + dz * (shift + 8.5) };
    zone(j, pc.x, pc.z, 6.5, botY - 1.4, 6); // plunge pool basin
    L(j, 'waterfall', { x: top.x, z: top.z, y: topY, yaw: Math.atan2(dx, dz), shift, height: topY - (botY - 1.2), pool: { x: pc.x, z: pc.z, y: botY - 0.35, r: 8.5 } });
    const camp = { x: mx + dx * (lip - 14) - dz * 7, z: mz + dz * (lip - 14) + dx * 7 }; zone(j, camp.x, camp.z, 6, H(j, camp.x, camp.z), 8); L(j, 'camp', { ...camp, y: H(j, camp.x, camp.z) });
    // rope beside the falls (left of the pool), cave behind the curtain
    // rope: hangs on the gorge wall 30° left of the falls; cave: in the wall 30° to the right
    const onWall = (ang, rr) => { const ux = -dx * Math.cos(ang) + -dz * Math.sin(ang) * -1, uz = -dz * Math.cos(ang) + dx * Math.sin(ang) * -1; return { x: bot.x + ux * rr, z: bot.z + uz * rr, ux, uz }; };
    const rw = onWall(0.5, rc - 0.8); L(j, 'rope', { x: rw.x, z: rw.z, face: Math.atan2(rw.ux, rw.uz), topX: bot.x + rw.ux * (rc + 5), topZ: bot.z + rw.uz * (rc + 5), y0: botY });
    const cw = onWall(-0.55, rc - 1.5); L(j, 'cave', { x: cw.x, z: cw.z, y: botY, yaw: Math.atan2(-cw.ux, -cw.uz), style: 'waterfall' });
    void topY;
  }
  // volcano: smugglers' rock cave at the west foot
  { const v = I.volcano; const d = dirTo(v, 0, 420); const x = v.x + d.x * v.r * 0.7, z = v.z + d.z * v.r * 0.7; const y = H(v, x, z); zone(v, x + d.x * 4, z + d.z * 4, 6, y, 10); L(v, 'cave', { x, z, y, yaw: d.yaw, style: 'rock' }); }
  // monkey island: the king's clearing
  { const m = I.monkey; const d = dirTo(m, 0, 420); const x = m.x + d.x * 20, z = m.z + d.z * 20; zone(m, x, z, 14, 9, 22); L(m, 'king', { x, z, y: 9, yaw: d.yaw }); path(m, x + d.x * 14, z + d.z * 14, m.x + d.x * m.r * 0.95, m.z + d.z * m.r * 0.95, 2); }
  // secret island: storm gate plateau
  { const s = I.secret; const d = dirTo(s, 0, 420); zone(s, s.x, s.z, 22, 18, 30); L(s, 'gate', { x: s.x, z: s.z, y: 18, yaw: d.yaw }); path(s, s.x + d.x * 16, s.z + d.z * 16, s.x + d.x * s.r * 0.95, s.z + d.z * s.r * 0.95, 2.4); }
  // ice: little igloo village by the shore facing the port
  { const c = I.ice; const d = dirTo(c, 0, 420); const x = c.x + d.x * c.r * 0.62, z = c.z + d.z * c.r * 0.62; const y = Math.max(2.2, H(c, x, z)); zone(c, x, z, 12, y, 12); L(c, 'village', { x, z, y, yaw: d.yaw }); }
  // flower island gazebo / meadow
  { const f = I.flower; zone(f, f.x, f.z, 9, Math.max(3, H(f, f.x, f.z) - 2), 14); L(f, 'meadow', { x: f.x, z: f.z, y: Math.max(3, H(f, f.x, f.z) - 2) }); }
  // add-on regions (src/world/regions/*)
  for (const isl of islands) {
    const R = REGION_TYPES[isl.type]; if (!R || !R.plan) continue;
    try {
      R.plan({ isl, islands, terrain, I, H: (x, z) => H(isl, x, z), zone: (x, z, r, y, fall) => zone(isl, x, z, r, y, fall), path: (x1, z1, x2, z2, w) => path(isl, x1, z1, x2, z2, w), L: (k, o) => L(isl, k, o), dirTo: (tx, tz) => dirTo(isl, tx, tz) });
    } catch (e) { console.error('region plan', isl.id, e); }
  }
}

// ---------------------------------------------------------------- setup (after terrain + world exist)
export async function setupWorld(game, step) {
  const W = game.world; W.objects = W.objects || {};
  const get = (id) => W.islandById(id);
  // landmark targets used by quests / compass (built lazily by decorate)
  const lm = (id, k) => get(id).landmarks[k];
  W.objects.templeDoor = (() => { const t = lm('temple', 'temple'); return { x: t.x + Math.sin(t.yaw) * 14, z: t.z + Math.cos(t.yaw) * 14 }; })();
  W.objects.crystalDoor = { x: lm('crystal', 'cave').x, z: lm('crystal', 'cave').z };
  W.objects.explorerCamp = { x: lm('jungle', 'camp').x, z: lm('jungle', 'camp').z };
  W.objects.stormGate = { x: lm('secret', 'gate').x, z: lm('secret', 'gate').z };
  const sb = game.sys?.treasure; void sb;
  // storm wall around the secret island
  const sec = get('secret'); const sw = P.stormWall({ radius: sec.r + 95, height: 170 }); sw.group.position.set(sec.x, 0, sec.z); game.scene.add(sw.group);
  W.stormWall = { x: sec.x, z: sec.z, r: sec.r + 95, active: true, prop: sw, open: 0 };
  // before the last chapter the storm wall shoves ships (and swimmers) back out to sea
  let wallToast = 0;
  W.onUpdate((dt) => {
    const s = W.stormWall; wallToast = Math.max(0, wallToast - dt); if (!s.active || game.inInterior || game.state.story.chapter >= 10) return;
    const obj = game.mode === 'ship' ? game.ship : game.mode === 'foot' ? game.player : null; if (!obj) return;
    const dx = obj.pos.x - s.x, dz = obj.pos.z - s.z; const d = Math.hypot(dx, dz) || 1; const lim = s.r + 30; if (d > lim) return;
    const push = Math.min(lim - d, 40 * dt + (lim - d) * 0.08); obj.pos.x += dx / d * push; obj.pos.z += dz / d * push;
    if (game.mode === 'ship') { game.ship.speed *= Math.exp(-dt * 2.5); if (Math.random() < dt * 3) game.cameraCtl.shake(0.25); }
    if (!wallToast) { wallToast = 5; game.toast('⛈️ دیوار طوفان تو رو عقب زد! هنوز وقتش نرسیده... (فصل ۱۰)', 'red'); game.audio.play('thunder', { vol: 0.6 }); game.vibrate?.(60); }
  });
  W.onUpdate((dt) => { const s = W.stormWall; const want = s.active ? 0 : 1; s.open += (want - s.open) * Math.min(1, dt * 0.4); sw.setOpen?.(s.open); sw.group.visible = s.open < 0.98 && Math.hypot(game.camera.position.x - s.x, game.camera.position.z - s.z) < 3200; if (sw.group.visible) { sw.update?.(dt); if (game.outdoorScene?.fog) sw.setHaze?.(game.outdoorScene.fog.color, 900, 3600); } });
  await step?.(0.6, 'ساختن بندر مرجان...');
  await buildTowns(game, step);
}

// ---------------------------------------------------------------- vegetation scatter tables
// where: beach (sand strip) | land (grass) | high (upper slopes) | shallow (reef) | any
const T = {
  palm: [['palm', 46, 'beachland', [0.85, 1.25]], ['bush', 34, 'land'], ['grass', 90, 'land'], ['flowers', 24, 'land'], ['fern', 20, 'land'], ['driftwood', 6, 'beach'], ['shell', 30, 'beach'], ['starfish', 14, 'beach'], ['rock', 12, 'any', [0.7, 1.6]], ['coral', 50, 'shallow'], ['seaweed', 40, 'shallow']],
  stack: [['rock', 26, 'any', [1, 2.6]], ['boulder', 8, 'any'], ['grass', 30, 'high'], ['seaweed', 30, 'shallow'], ['pebbles', 20, 'beach']],
  monkey: [['bananaTree', 36, 'land', [0.9, 1.25]], ['palm', 40, 'beachland'], ['jungleTree', 16, 'high'], ['bush', 40, 'land'], ['fern', 50, 'land'], ['grass', 80, 'land'], ['flowers', 16, 'land'], ['rock', 10, 'any'], ['coral', 30, 'shallow'], ['shell', 16, 'beach']],
  skull: [['deadTree', 18, 'land'], ['rock', 30, 'any', [0.8, 2]], ['boulder', 10, 'land'], ['grass', 40, 'land'], ['mushroom', 14, 'land', [0.6, 1.1]], ['bush', 14, 'land'], ['pebbles', 20, 'beach'], ['seaweed', 30, 'shallow']],
  jungle: [['jungleTree', 110, 'land', [0.9, 1.35]], ['palm', 40, 'beach'], ['bamboo', 30, 'land'], ['bananaTree', 20, 'land'], ['fern', 120, 'land'], ['bush', 70, 'land'], ['grass', 100, 'land'], ['flowers', 30, 'land'], ['rock', 24, 'any', [0.8, 2]], ['boulder', 10, 'high'], ['reeds', 20, 'beach'], ['coral', 30, 'shallow']],
  volcano: [['lavaRock', 60, 'any', [0.8, 2.2]], ['deadTree', 22, 'land'], ['rock', 30, 'any'], ['boulder', 16, 'high', [1, 1.8]], ['grass', 40, 'beachland'], ['bush', 16, 'beachland'], ['palm', 10, 'beach'], ['pebbles', 20, 'beach']],
  ice: [['pine', 60, 'land', [0.8, 1.3], { snow: true }], ['iceCrystal', 30, 'any', [0.8, 1.8]], ['rock', 30, 'any', [0.8, 2], { snow: true }], ['boulder', 10, 'high', [1, 1.6], { snow: true }], ['pebbles', 16, 'beach']],
  crystal: [['crystal', 50, 'any', [0.8, 2.2]], ['pine', 26, 'land'], ['rock', 30, 'any'], ['mushroom', 20, 'land'], ['fern', 40, 'land'], ['grass', 60, 'land'], ['bush', 24, 'land'], ['coral', 30, 'shallow']],
  wreck: [['driftwood', 26, 'beach'], ['palm', 18, 'beachland'], ['rock', 20, 'any'], ['grass', 40, 'land'], ['shell', 30, 'beach'], ['seaweed', 60, 'shallow'], ['coral', 40, 'shallow'], ['starfish', 16, 'beach']],
  temple: [['jungleTree', 50, 'land'], ['palm', 30, 'beach'], ['fern', 60, 'land'], ['bush', 40, 'land'], ['grass', 80, 'land'], ['flowers', 20, 'land'], ['rock', 16, 'any'], ['coral', 24, 'shallow']],
  port2: [['palm', 22, 'beachland'], ['bush', 20, 'land'], ['grass', 50, 'land'], ['flowers', 30, 'land'], ['flowerTree', 8, 'land'], ['rock', 10, 'any'], ['coral', 20, 'shallow']],
  port: [['palm', 26, 'beachland'], ['bush', 30, 'land'], ['grass', 80, 'land'], ['flowers', 40, 'land'], ['flowerTree', 14, 'land'], ['pine', 10, 'high'], ['rock', 14, 'any'], ['coral', 20, 'shallow'], ['seaweed', 20, 'shallow']],
  secret: [['palm', 30, 'beach'], ['jungleTree', 24, 'land'], ['flowerTree', 10, 'land'], ['fern', 40, 'land'], ['grass', 70, 'land'], ['flowers', 40, 'land'], ['crystal', 10, 'high'], ['rock', 16, 'any'], ['coral', 30, 'shallow']],
  turtle: [['palm', 22, 'beachland'], ['bush', 12, 'land'], ['grass', 40, 'land'], ['shell', 30, 'beach'], ['starfish', 12, 'beach'], ['driftwood', 6, 'beach'], ['seaweed', 30, 'shallow'], ['coral', 30, 'shallow']],
  twins: [['palm', 30, 'beachland'], ['bush', 16, 'land'], ['grass', 40, 'land'], ['flowers', 16, 'land'], ['rock', 10, 'any'], ['coral', 30, 'shallow'], ['shell', 16, 'beach']],
  flower: [['flowerTree', 22, 'land'], ['sunflower', 30, 'land'], ['flowers', 140, 'land'], ['bush', 20, 'land'], ['grass', 60, 'land'], ['palm', 12, 'beach'], ['coral', 20, 'shallow']],
  crescent: [['palm', 40, 'beachland'], ['bush', 16, 'land'], ['grass', 40, 'land'], ['shell', 20, 'beach'], ['coral', 70, 'shallow'], ['seaweed', 30, 'shallow'], ['starfish', 10, 'beach']],
  cactus: [['cactus', 40, 'land', [0.8, 1.4]], ['deadTree', 10, 'land'], ['rock', 24, 'any', [0.8, 2]], ['boulder', 8, 'high'], ['grass', 40, 'land', null, { dry: true }], ['bush', 12, 'land', null, { dry: true }], ['pebbles', 16, 'beach']],
  mushroom: [['mushroom', 26, 'land', [2.2, 4.2]], ['mushroom', 40, 'land', [0.6, 1.3]], ['fern', 40, 'land'], ['grass', 60, 'land'], ['flowers', 30, 'land'], ['bush', 16, 'land'], ['rock', 10, 'any']],
  shell: [['shell', 70, 'beach', [1, 2.4]], ['starfish', 30, 'beach'], ['palm', 10, 'beachland'], ['pebbles', 20, 'beach'], ['coral', 40, 'shallow'], ['seaweed', 20, 'shallow']],
  lonely: [['shell', 10, 'beach'], ['starfish', 6, 'beach'], ['coral', 16, 'shallow']],
  whalerock: [['rock', 20, 'any', [1, 2.4]], ['grass', 20, 'high'], ['seaweed', 30, 'shallow'], ['pebbles', 10, 'beach']],
};
const COLLIDE = new Set(['palm', 'bananaTree', 'jungleTree', 'pine', 'cactus', 'boulder', 'rock', 'lavaRock', 'deadTree', 'iceCrystal', 'crystal', 'bamboo', 'flowerTree', 'mushroom']);
const SHADOW = new Set(['palm', 'bananaTree', 'jungleTree', 'pine', 'cactus', 'boulder', 'rock', 'lavaRock', 'deadTree', 'iceCrystal', 'crystal', 'flowerTree', 'mushroom', 'bamboo']);
const SMALL = new Set(['grass', 'flowers', 'fern', 'shell', 'starfish', 'pebbles', 'coral', 'seaweed', 'reeds']);
// plants recorded per island (isl.life: x, ground y, z, height, type) for the GPU ambient life (fx/ambient.js):
// 1-7 low plants (butterflies, fireflies), 10-14 trees that drop leaves or petals
const LIFE_TYPES = { flowers: 1, bush: 2, grass: 3, fern: 4, sunflower: 5, reeds: 6, mushroom: 7, palm: 10, bananaTree: 11, jungleTree: 12, flowerTree: 13, deadTree: 14 };

function inKeep(isl, x, z, pad = 0) {
  for (const k of isl.keep) {
    if (k.seg) { const [x1, z1, x2, z2] = k.seg; const vx = x2 - x1, vz = z2 - z1, wx = x - x1, wz = z - z1; const t = clamp((wx * vx + wz * vz) / (vx * vx + vz * vz || 1), 0, 1); if (Math.hypot(wx - vx * t, wz - vz * t) < k.r + pad) return true; }
    else if (Math.hypot(x - k.x, z - k.z) < k.r + pad) return true;
  }
  return false;
}

// ---------------------------------------------------------------- decorate one island
export function decorate(game, isl) {
  const tr = game.terrain; const W = game.world; const q = game.quality || { density: 1, shadows: 1 }; const r = rng(isl.seed * 977 + 3);
  const hi = new THREE.Group(); hi.name = 'veg-hi'; const lo = new THREE.Group(); lo.name = 'veg-lo'; lo.visible = false;
  isl.meshes.deco.add(hi, lo);
  // treasure dig sites & interactables keep a little clearance
  const extraKeep = []; for (const s of game.sys?.treasure?.sites || []) if (Math.hypot(s.x - isl.x, s.z - isl.z) < isl.r * 1.5) extraKeep.push({ x: s.x, z: s.z, r: 2.2 });
  const keep = (x, z, pad) => inKeep(isl, x, z, pad) || extraKeep.some((k) => Math.hypot(x - k.x, z - k.z) < k.r);
  const area = clamp((isl.r / 125) ** 2, 0.25, 3.2); const dens = q.density ?? 1;
  const table = T[isl.type] || REGION_TYPES[isl.type]?.veg || T.palm; const nVar = dens < 0.6 ? 2 : 3; const vegSets = [];
  for (const [kind, n0, where, sc0, opts0] of table) {
    const sc = sc0 || [0.8, 1.2]; const opts = opts0 || {};
    const count = Math.round(n0 * area * (SMALL.has(kind) ? dens : Math.max(0.55, dens)));
    if (count <= 0) continue;
    const vars = []; for (let v = 0; v < nVar; v++) vars.push({ hi: N.makeVariant(kind, isl.seed * 31 + v * 7 + 1, opts || {}), lo: N.lowVariant(kind, isl.seed * 31 + v * 7 + 1, opts || {}), mats: [] });
    for (let i = 0, tries = 0; i < count && tries < count * 8; tries++) {
      const a = r() * Math.PI * 2; const rad = (where === 'shallow' ? 0.95 + r() * 0.45 : Math.sqrt(r()) * 1.08) * isl.r;
      const x = isl.x + Math.sin(a) * rad, z = isl.z + Math.cos(a) * rad; const h = tr.heightAt(x, z);
      if (!placeOk(where, h, isl)) continue; if (where !== 'shallow' && keep(x, z, SMALL.has(kind) ? 0 : 1.5)) continue;
      const nrm = tr.normalAt(x, z, _n); if (where !== 'shallow' && nrm.y < (SMALL.has(kind) ? 0.6 : 0.78)) continue;
      const s = sc[0] + r() * (sc[1] - sc[0]); const v = vars[i % nVar];
      // tilt small things to the ground normal, trees stay upright (lean slightly with the slope)
      const yaw = r() * Math.PI * 2; _q.setFromEuler(_e.set(0, yaw, 0));
      if (SMALL.has(kind) || kind === 'rock' || kind === 'boulder' || kind === 'lavaRock') { const t = new THREE.Quaternion().setFromUnitVectors(UP, nrm); _q.premultiply(t); }
      _m.compose(_p.set(x, h - (kind === 'rock' || kind === 'boulder' || kind === 'lavaRock' ? 0.3 * s : 0.05), z), _q, _s.set(s, s, s));
      v.mats.push(_m.clone()); i++;
      const lt = LIFE_TYPES[kind]; if (lt && (lt >= 10 || (i & 1))) (isl.life || (isl.life = [])).push(x, h, z, v.hi.height * s, lt);
      if (COLLIDE.has(kind) && v.hi.collider && !(kind === 'mushroom' && s < 1.5)) {
        const c = v.hi.collider; W.colliders.add({ type: 'cyl', x, y: h - 1, z, r: Math.max(0.25, c.r * s), h: c.h * s + 1, noShip: h > 0.3, climb: kind === 'palm' || kind === 'jungleTree' ? false : undefined }, 'veg:' + isl.id);
      }
    }
    for (const v of vars) {
      if (!v.mats.length) continue;
      const shadow = SHADOW.has(kind) && (q.shadows || 0) > 0;
      const gh = N.instanced(v.hi, v.mats, { castShadow: shadow, receiveShadow: true }); gh.name = kind; hi.add(gh);
      if (SMALL.has(kind)) gh.userData.small = true;
      let gl = null; if (v.lo) { gl = N.instanced(v.lo, v.mats, { castShadow: false, receiveShadow: false }); lo.add(gl); }
      const xz = new Float32Array(v.mats.length * 2); v.mats.forEach((m, i) => { xz[i * 2] = m.elements[12]; xz[i * 2 + 1] = m.elements[14]; });
      vegSets.push({ hi: gh, lo: gl, mats: v.mats, xz, small: SMALL.has(kind) });
    }
  }
  // distance LOD per plant (not per island): full detail near the camera, low-poly variants further out, small
  // things (grass, shells, flowers) only close by. Same draw calls; far fewer triangles on big islands.
  const R = Math.max(70, (q.viewDist || 1250) * 0.1), Rs = R * 0.6; let lastX = 1e9, lastZ = 1e9, mode = '';
  const pack = (group, mats, idx, n) => { for (const im of group.children) { const a = im.instanceMatrix.array; for (let j = 0; j < n; j++) mats[idx[j]].toArray(a, j * 16); im.count = n; im.instanceMatrix.needsUpdate = true; } };
  const all = (set) => { const n = set.mats.length; const idx = new Int32Array(n); for (let i = 0; i < n; i++) idx[i] = i; return idx; };
  isl.onLod = (d, cam) => {
    const far = d - isl.r > 240 || !cam;
    if (far) {
      if (mode !== 'far') { mode = 'far'; hi.visible = false; lo.visible = true; for (const s of vegSets) if (s.lo) { pack(s.lo, s.mats, all(s), s.mats.length); s.lo.visible = true; } }
      return;
    }
    // no plant within reach of the detail radius: pack once ('mid'), no per-move work
    const mid = d - isl.r * 1.12 > R;
    if (mid) { if (mode === 'mid') return; } else if (mode === 'near' && Math.hypot(cam.x - lastX, cam.z - lastZ) < Math.max(8, R * 0.1)) return;
    mode = mid ? 'mid' : 'near'; lastX = cam.x; lastZ = cam.z; hi.visible = true; lo.visible = true;
    for (const s of vegSets) {
      const n = s.mats.length; const nearI = s.nearI || (s.nearI = new Int32Array(n)), farI = s.farI || (s.farI = new Int32Array(n)); let a = 0, b = 0;
      const lim = s.small ? Rs : s.lo ? R : 1e9; const lim2 = lim * lim;
      for (let i = 0; i < n; i++) { const dx = s.xz[i * 2] - cam.x, dz = s.xz[i * 2 + 1] - cam.z; if (dx * dx + dz * dz < lim2) nearI[a++] = i; else farI[b++] = i; }
      pack(s.hi, s.mats, nearI, a); s.hi.visible = a > 0;
      if (s.lo) { pack(s.lo, s.mats, farI, b); s.lo.visible = b > 0; }
    }
  };
  // landmarks & island specials
  try { landmarks(game, isl, r); } catch (e) { console.error('landmarks', isl.id, e); }
  // merge the static landmark meshes (huts, ruins, wrecks, rocks...) by material; animated things stay separate.
  // Add-on regions opt in with `batch: true` in their module (their closures may move meshes we can't see).
  const RT = REGION_TYPES[isl.type];
  if (!RT || RT.batch) {
    try { const keep = animatedRefs(isl.meshes.deco, new Set(isl.animKeep || [])); keep.add(hi); keep.add(lo); batchStatic(isl.meshes.deco, { keep, cell: 80 }); batchStatic(isl.meshes.deco, { keep, skipBatched: true }); shadowProxy(isl.meshes.deco, { keep, cell: 80 }); } catch (e) { console.warn('batch', isl.id, e); }
  }
}
function placeOk(where, h, isl) {
  switch (where) {
    case 'beach': return h > 0.35 && h < 1.9;
    case 'beachland': return h > 0.5 && h < Math.min(9, isl.h * 0.5);
    case 'land': return h > 1.4 && h < isl.h * 0.92;
    case 'high': return h > Math.max(3, isl.h * 0.4);
    case 'shallow': return h < -1.3 && h > -7.5;
    default: return h > 0.4;
  }
}

// place a builder result ({group, colliders, doors, spots, lights}) in the world
export function place(game, res, x, y, z, yaw = 0, tag = null, parent = null) {
  const W = game.world; res.group.position.set(x, y, z); res.group.rotation.y = yaw; (parent || game.scene).add(res.group);
  if (res.colliders?.length) W.colliders.addLocal(res.colliders, x, y, z, yaw, tag);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const tf = (p) => ({ x: x + p.x * c + p.z * s, y: y + (p.y || 0), z: z - p.x * s + p.z * c, rot: (p.rot || 0) + yaw });
  const spots = {}; for (const [k, p] of Object.entries(res.spots || {})) spots[k] = Array.isArray(p) ? p.map(tf) : tf(p);
  const doors = (res.doors || []).map((d) => ({ ...tf(d), target: d.target, label: d.label }));
  for (const m of res.group.userData.nightMats || []) game.nightMats.push(m);
  // lamp positions the builder marked (k.light): night halos & ground light pools (fx/nightglow.js)
  if (res.lights?.length) { const L = game.lightSpots || (game.lightSpots = []); for (const l of res.lights) L.push({ ...tf(l), base: y, col: l.color, k: l.intensity, g: res.group }); }
  return { ...res, spots, doors, x, y, z, yaw };
}
export function addDoor(game, d, opts = {}) {
  return game.world.addInteract({ id: 'door:' + d.target, x: d.x, y: d.y, z: d.z, r: opts.r || 2.2, dy: 3, label: opts.label || d.label || 'ورود', icon: '🚪', enabled: opts.enabled || null, use: () => (opts.use ? opts.use() : game.enterInterior(d.target, d)) });
}

// ---------------------------------------------------------------- island landmarks
function landmarks(game, isl, r) {
  const W = game.world; const tr = game.terrain; const L = isl.landmarks || {}; const S = () => game.state;
  const H = (x, z) => tr.heightAt(x, z);
  const upd = (o) => { if (o) (isl.animKeep || (isl.animKeep = new Set())).add(o.group || o); if (o?.update) W.onUpdate((dt, cam) => { if (isl.meshes.group.visible && Math.hypot(cam.x - isl.x, cam.z - isl.z) < isl.r + 400) o.update(dt); }); };
  switch (isl.type) {
    case 'temple': {
      const t = L.temple; const res = place(game, B.templeExterior(), t.x, t.y, t.z, t.yaw, 'temple');
      const door = res.doors[0] || { x: t.x + Math.sin(t.yaw) * 9.4, y: t.y + 3, z: t.z + Math.cos(t.yaw) * 9.4, target: 'temple' };
      const open = () => S().story.chapter > 6 || (S().story.chapter === 6) || !!S().story.flags.templeOpen;
      let o = open() ? 1 : 0; res.group.userData.setDoorOpen?.(o);
      W.onUpdate((dt) => { const want = open() ? 1 : 0; if (Math.abs(want - o) > 0.001) { o += Math.sign(want - o) * Math.min(Math.abs(want - o), dt * 0.4); res.group.userData.setDoorOpen?.(o); if (o > 0.9) W.colliders.setEnabled('templeDoor', false); } });
      addDoor(game, door, { label: 'ورود به معبد خورشید', use: () => { if (!open()) { game.toast('در سنگی بسته است... شاید نقشه‌ای در «جنگل زمردین» کمک کند 🗺️', 'red'); game.audio.play('error'); return; } game.enterInterior('temple', door); } });
      W.objects.templeDoor = { x: door.x, z: door.z };
      for (let i = 0; i < 6; i++) { const a = t.yaw + (i - 2.5) * 0.5; const d = 24 + r() * 8; const x = t.x + Math.sin(a) * d, z = t.z + Math.cos(a) * d; place(game, i % 2 ? B.ruinColumn(i) : B.totem(), x, H(x, z), z, r() * 6, 'temple'); }
      break;
    }
    case 'skull': { const s = L.skull; const res = place(game, B.skullRock(), s.x, s.y, s.z, s.yaw, 'skull'); for (const d of res.doors) addDoor(game, d, { label: 'ورود به جمجمه‌ی خندان 💀' }); break; }
    case 'crystal': { const c = L.cave; const res = place(game, B.caveEntrance({ style: 'crystal' }), c.x, c.y, c.z, c.yaw, 'crystal'); for (const d of res.doors) { addDoor(game, d, { label: 'ورود به غار بلورها 💎' }); W.objects.crystalDoor = { x: d.x, z: d.z }; } break; }
    case 'volcano': {
      const c = L.cave; const res = place(game, B.caveEntrance({ style: 'rock' }), c.x, c.y, c.z, c.yaw, 'volcano'); for (const d of res.doors) addDoor(game, d, { label: 'ورود به غار قاچاقچی‌ها 🕯️' });
      // lava ribbons flowing down from the crater rim (steepest descent)
      for (let k = 0; k < 4; k++) {
        const a = k * 1.7 + 0.6; let x = isl.x + Math.sin(a) * isl.r * 0.16, z = isl.z + Math.cos(a) * isl.r * 0.16; const pts = [];
        for (let i = 0; i < 26; i++) { const h = H(x, z); pts.push(new THREE.Vector3(x - isl.x, h + 0.25 - isl.h * 0, z - isl.z)); const e = 2; const gx = H(x + e, z) - H(x - e, z), gz = H(x, z + e) - H(x, z - e); const gl = Math.hypot(gx, gz) || 1; x -= (gx / gl) * 4.5 + Math.sin(a) * 0.6; z -= (gz / gl) * 4.5 + Math.cos(a) * 0.6; if (H(x, z) < 6) break; }
        if (pts.length > 3) { const lf = P.lavaFlow({ points: pts, width: 3.2 }); lf.group.position.set(isl.x, 0, isl.z); isl.meshes.deco.add(lf.group); upd(lf); }
      }
      break;
    }
    case 'jungle': {
      const wf = L.waterfall; const sh = wf.shift || 0.5; const f = P.waterfall({ height: wf.height, width: 9 }); f.group.position.set(wf.x + Math.sin(wf.yaw) * sh, wf.pool.y - 0.2, wf.z + Math.cos(wf.yaw) * sh);
      // rocky outcrop the water pours over, and boulders framing the falls down the cliff
      { const ox = Math.sin(wf.yaw), oz = Math.cos(wf.yaw), sx = Math.cos(wf.yaw), sz = -Math.sin(wf.yaw); const rr = rng(77); const rockMat = new THREE.MeshStandardMaterial({ color: 0x77716a, roughness: 0.95, flatShading: true });
        const put = (side, out, y, rad, sc) => { const m = new THREE.Mesh(lumpGeo(rad, Math.floor(rr() * 1000), 1, 0.3), rockMat); m.position.set(wf.x + sx * side + ox * out, y, wf.z + sz * side + oz * out); m.scale.set(sc[0], sc[1], sc[2]); m.rotation.y = rr() * 6; m.castShadow = true; m.receiveShadow = true; isl.meshes.deco.add(m); };
        for (let i = -3; i <= 3; i++) put(i * 2.0 + (rr() - 0.5) * 0.6, sh * 0.45 + rr() * 0.6, wf.y - 1.4 - rr() * 0.8 - Math.abs(i) * 0.2, 2.0 + rr() * 0.6, [1.1, 0.75, 1.2]);
        for (const side of [-1, 1]) for (let k = 0; k < 6; k++) { const t = k / 5; put(side * (5.6 + rr() * 1.2), sh * 0.6 + t * 3.2, lerp(wf.y - 2.5, wf.pool.y + 1.5, t), 2.2 + rr() * 0.9, [1, 1.2, 1]); } } f.group.rotation.y = wf.yaw; isl.meshes.deco.add(f.group); upd(f);
      // plunge pool water disc with foam
      const pool = new THREE.Mesh(new THREE.CircleGeometry(wf.pool.r, 40), new THREE.MeshStandardMaterial({ color: 0x2fb7c8, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.82 })); pool.rotation.x = -Math.PI / 2; pool.position.set(wf.pool.x, wf.pool.y, wf.pool.z); isl.meshes.deco.add(pool);
      W.onUpdate((dt, cam) => { if (Math.hypot(cam.x - wf.pool.x, cam.z - wf.pool.z) < 120 && Math.random() < dt * 10) game.particles.splash(_p.set(wf.pool.x + (Math.random() - 0.5) * 6, wf.pool.y + 0.2, wf.pool.z + (Math.random() - 0.5) * 3), 0.5); });
      W.extraWater = W.extraWater || []; W.extraWater.push({ x: wf.pool.x, z: wf.pool.z, r: wf.pool.r, y: wf.pool.y });
      // explorer camp (tent, campfire, journal)
      const cp = L.camp; const fire = P.campfire(); fire.position.set(cp.x, H(cp.x, cp.z), cp.z); isl.meshes.deco.add(fire); if (fire.userData?.update) upd({ update: fire.userData.update });
      const tent = makeTent(); tent.position.set(cp.x + 3, H(cp.x + 3, cp.z + 2), cp.z + 2); tent.rotation.y = r() * 6; isl.meshes.deco.add(tent); W.colliders.add({ type: 'box', x: tent.position.x, y: tent.position.y + 1, z: tent.position.z, w: 2.6, h: 2, d: 2.6, rot: tent.rotation.y }, 'jungle');
      W.addInteract({ id: 'explorerCamp', x: cp.x + 1.2, y: H(cp.x, cp.z), z: cp.z, r: 3.2, label: 'گشتن اردوگاه کاشف', icon: '🏕️', use: () => { const st = game.sys.quests?.step(); game.ui.dialog?.show?.((game.sys.quests ? (DIALOGS_EXPLORER) : []), { onDone: () => { game.state.story.flags.templeOpen = true; game.sys.quests?.onEvent?.('interact', 'explorerCamp'); } }); void st; } });
      W.objects.explorerCamp = { x: cp.x, z: cp.z };
      // climbing rope beside the falls
      const rp = L.rope; const y0 = H(rp.x, rp.z); const top = H(rp.topX, rp.topZ);
      const rope = makeRope(top - y0 + 1); const bx = rp.x - Math.sin(rp.face) * 0.2, bz = rp.z - Math.cos(rp.face) * 0.2; rope.position.set(bx, y0, bz); isl.meshes.deco.add(rope);
      const R = { x: bx, z: bz, y0, y1: top + 0.6, top: { x: rp.topX, z: rp.topZ, y: top }, face: rp.face };
      W.addInteract({ id: 'rope', x: bx, y: y0, z: bz, r: 2.6, dy: 4, label: 'بالا رفتن از طناب', icon: '🧗', use: (p) => (p || game.player).grabRope?.(R) });
      const cv = L.cave; const res = place(game, B.caveEntrance({ style: 'waterfall' }), cv.x, cv.y, cv.z, cv.yaw, 'jungle'); for (const d of res.doors) addDoor(game, d, { label: 'ورود به غار پشت آبشار 💧' });
      // (god rays removed: they read as glowing columns from the sea)
      break;
    }
    case 'monkey': {
      const k = L.king; game.sys.npcs?.place('monkeyKing', { x: k.x, y: k.y, z: k.z, rot: k.yaw });
      for (let i = 0; i < 3; i++) { const a = k.yaw + Math.PI + (i - 1) * 0.9; const x = k.x + Math.sin(a) * 9, z = k.z + Math.cos(a) * 9; place(game, B.hut(), x, H(x, z), z, a + Math.PI, 'monkey'); }
      place(game, B.totem(), k.x + Math.sin(k.yaw + 1.2) * 5, k.y, k.z + Math.cos(k.yaw + 1.2) * 5, k.yaw, 'monkey');
      // shake banana trees for bananas
      for (let i = 0; i < 5; i++) {
        const a = i * 1.26 + 0.3; const x = isl.x + Math.sin(a) * isl.r * 0.55, z = isl.z + Math.cos(a) * isl.r * 0.55; const h = H(x, z); if (h < 1) continue;
        const tree = N.variantMesh('bananaTree', 900 + i); tree.userData.noBatch = true; tree.position.set(x, h, z); tree.scale.setScalar(1.25); isl.meshes.deco.add(tree); W.colliders.add({ type: 'cyl', x, y: h - 1, z, r: 0.45, h: 6 }, 'monkey');
        let t = 0; W.addInteract({ id: 'banana' + i, x, y: h, z, r: 2.8, label: 'تکان دادن درخت موز 🍌', icon: '🍌', enabled: () => game.time - t > 40, use: () => { t = game.time; tree.rotation.z = 0.12; setTimeout(() => (tree.rotation.z = -0.08), 120); setTimeout(() => (tree.rotation.z = 0), 260); game.particles.leaves?.(_p.set(x, h + 5, z), 10); game.player.doAction?.('push', 0.6); game.addItem('banana', 1 + (Math.random() < 0.4 ? 1 : 0)); game.audio.play('monkey'); } });
      }
      break;
    }
    case 'ice': { const v = L.village; for (let i = 0; i < 3; i++) { const a = v.yaw + (i - 1) * 1.1; const x = v.x + Math.sin(a) * 7, z = v.z + Math.cos(a) * 7; place(game, B.igloo(), x, H(x, z), z, a + Math.PI, 'ice'); } break; }
    case 'wreck': {
      for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; const d = isl.r * (i % 2 ? 0.35 : 0.78); const x = isl.x + Math.sin(a) * d, z = isl.z + Math.cos(a) * d; const res = place(game, B.shipwreck({ seed: i + 3, size: i % 2 ? 1.2 : 0.9 }), x, Math.max(-3.5, H(x, z) - 0.4), z, r() * 6, 'wreck'); void res; }
      break;
    }
    case 'secret': {
      const gt = L.gate; const g = makeStormGate(); g.group.position.set(gt.x, gt.y, gt.z); g.group.rotation.y = gt.yaw; isl.meshes.deco.add(g.group);
      W.colliders.add({ type: 'box', x: gt.x - Math.cos(gt.yaw) * 3.2, y: gt.y + 3, z: gt.z + Math.sin(gt.yaw) * 3.2, w: 1.4, h: 6, d: 1.4 }, 'secret'); W.colliders.add({ type: 'box', x: gt.x + Math.cos(gt.yaw) * 3.2, y: gt.y + 3, z: gt.z - Math.sin(gt.yaw) * 3.2, w: 1.4, h: 6, d: 1.4 }, 'secret');
      const F = () => game.state.story.flags; g.setGems(F().gatePlaced ? 3 : 0);
      W.addInteract({ id: 'stormGate', x: gt.x + Math.sin(gt.yaw) * 2.5, y: gt.y, z: gt.z + Math.cos(gt.yaw) * 2.5, r: 3.4, label: 'دروازه‌ی طوفان', icon: '🌀', use: () => {
        const inv = game.state.inv; if (F().gatePlaced) { game.toast('دروازه باز است! حالا گنج را حفاری کن ⛏️'); return; }
        if (inv.redGem && inv.greenGem && inv.blueGem) { F().gatePlaced = true; F().gateOpen = true; for (const k of ['redGem', 'greenGem', 'blueGem']) game.removeItem(k, 1); g.setGems(3); game.audio.play('magic'); game.cameraCtl.shake(0.6); game.particles.fireworks?.(_p.set(gt.x, gt.y + 7, gt.z)); game.ui.dialog?.show?.([{ who: 'parrot', text: 'دروازه روشن شد! ضربدر طلایی پیدا شد! حفاری کن ناخدا! ⛏️👑' }]); game.sys.treasure?.refreshMarks?.(); game.sys.quests?.onEvent?.('interact', 'stormGate'); }
        else { const n = ['redGem', 'greenGem', 'blueGem'].filter((k) => inv[k]).length; game.ui.dialog?.show?.([{ who: 'parrot', text: `سه جای خالی برای گوهر هست... تو ${n === 0 ? 'هیچ گوهری' : n + ' گوهر'} داری! 💎` }]); }
      } });
      upd(g);
      break;
    }
    case 'flower': { const m = L.meadow; for (let i = 0; i < 2; i++) { const res = place(game, B.bench(), m.x + (i ? 3 : -3), m.y, m.z + 2, i ? -0.4 : 0.4, 'flower'); void res; } break; }
    case 'shell': { const sp = game.world.shorePoint(isl, isl.x - 200, isl.z); const u = P.beachUmbrella(); u.position.set(sp.x + sp.dx * 6, H(sp.x + sp.dx * 6, sp.z + sp.dz * 6), sp.z + sp.dz * 6); isl.meshes.deco.add(u); break; }
    case 'turtle': { for (let i = 0; i < 4; i++) { const sp = game.world.shorePoint(isl, isl.x + Math.sin(i * 1.6) * 300, isl.z + Math.cos(i * 1.6) * 300); const m = P.digMound?.(); if (m) { const g = m.group || m; g.position.set(sp.x + sp.dx * 5, H(sp.x + sp.dx * 5, sp.z + sp.dz * 5), sp.z + sp.dz * 5); isl.meshes.deco.add(g); } } break; }
    case 'lonely': { const t = N.variantMesh('palm', 77, { height: 9 }); t.position.set(isl.x, H(isl.x, isl.z), isl.z); isl.meshes.deco.add(t); game.world.colliders.add({ type: 'cyl', x: isl.x, y: H(isl.x, isl.z) - 1, z: isl.z, r: 0.4, h: 9 }); break; }
    default: {
      const R = REGION_TYPES[isl.type];
      if (R && R.decorate) R.decorate({ game, isl, r, H, place: (res, x, y, z, yaw = 0, tag = isl.id) => place(game, res, x, y, z, yaw, tag), addDoor: (d, opts) => addDoor(game, d, opts), animate: upd, L, B, P, N });
      break;
    }
  }
}
const DIALOGS_EXPLORER = [
  { who: 'parrot', text: 'یه چادر کهنه! و... دفترچه‌ی کاشف! قار قار!' },
  { who: 'player', text: 'نوشته: «در معبد، مجسمه‌های خورشید را رو به نقاشی بچرخان، سپس سنگ‌های نشانه را به ترتیب خورشید، ماه، ستاره و موج فشار بده.»' },
  { who: 'parrot', text: 'در سنگی معبد خورشید حالا باز می‌شه! بزن بریم!' },
];

// ---------------------------------------------------------------- small custom props
function makeTent() {
  const g = new THREE.Group(); const cloth = new THREE.MeshStandardMaterial({ color: 0xd9b26a, roughness: 0.9, side: THREE.DoubleSide, flatShading: true });
  const geo = new THREE.ConeGeometry(1.6, 2.2, 4, 1, true); const m = new THREE.Mesh(geo, cloth); m.position.y = 1.1; m.rotation.y = Math.PI / 4; m.castShadow = true; g.add(m);
  const flap = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.3), new THREE.MeshStandardMaterial({ color: 0x3a2614, side: THREE.DoubleSide })); flap.position.set(0, 0.62, 1.12); flap.rotation.x = -0.45; g.add(flap);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), new THREE.MeshStandardMaterial({ color: 0x6b4a2a })); pole.position.y = 1.3; g.add(pole);
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.36), new THREE.MeshStandardMaterial({ color: 0x8a2e1a })); book.position.set(-1.6, 0.25, 1.2); g.add(book);
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.6), new THREE.MeshStandardMaterial({ color: 0x9a6a3a })); crate.position.set(-1.6, 0.0, 1.2); g.add(crate);
  return g;
}
function makeRope(len) {
  const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 6), new THREE.MeshStandardMaterial({ color: 0xc8a26a, roughness: 0.9 })); m.position.y = len / 2; g.add(m);
  for (let y = 1; y < len; y += 1.4) { const k = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 4), m.material); k.position.y = y; g.add(k); }
  return g;
}
function makeStormGate() {
  const g = new THREE.Group(); const stone = new THREE.MeshStandardMaterial({ color: 0x8a8fa8, roughness: 0.85, flatShading: true });
  for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.4, 6, 1.4), stone); p.position.set(sd * 3.2, 3, 0); p.castShadow = true; g.add(p); }
  const top = new THREE.Mesh(new THREE.BoxGeometry(8.4, 1.2, 1.8), stone); top.position.y = 6.6; top.castShadow = true; g.add(top);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.28, 10, 40), new THREE.MeshStandardMaterial({ color: 0x6fd3ff, emissive: 0x2a8cff, emissiveIntensity: 0.2, roughness: 0.3 })); ring.position.y = 3.6; g.add(ring);
  const portal = new THREE.Mesh(new THREE.CircleGeometry(2.1, 40), new THREE.MeshBasicMaterial({ color: 0x9fe6ff, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })); portal.position.y = 3.6; g.add(portal);
  const cols = [0xff3b3b, 0x3bdc6a, 0x3b8cff]; const gems = cols.map((c, i) => { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), new THREE.MeshStandardMaterial({ color: 0x444455, emissive: c, emissiveIntensity: 0, roughness: 0.2 })); m.position.set((i - 1) * 1.6, 6.6, 0.95); g.add(m); return m; });
  let n = 0, t = 0;
  return { group: g, setGems: (k) => { n = k; gems.forEach((m, i) => { m.material.color.setHex(i < k ? cols[i] : 0x444455); m.material.emissiveIntensity = i < k ? 1.4 : 0; }); ring.material.emissiveIntensity = k >= 3 ? 1.6 : 0.2; }, update: (dt) => { t += dt; ring.rotation.z += dt * (n >= 3 ? 1.5 : 0.1); portal.material.opacity = n >= 3 ? 0.35 + Math.sin(t * 3) * 0.12 : 0; gems.forEach((m, i) => { m.rotation.y += dt * 1.5; m.position.y = 6.6 + Math.sin(t * 2 + i) * 0.05; }); } };
}
