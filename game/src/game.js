// Game orchestration: creates the player, camera, traffic, people, wildlife, rides, sand, audio and missions,
// wires chunk spawns, settings, secret codes, teleport, respawn and the per-frame update.
import * as THREE from 'three';
import { G } from './ctx.js';
import { buildUI, input, setMode, pollInput, endFrame, toast, banner, updateHUD, loadingScreen } from './ui.js';
import { Player } from './player.js';
import { CameraRig } from './camera.js';
import { Traffic } from './traffic.js';
import { Vehicle, Skids } from './vehicles.js';
import { NPCs } from './npc.js';
import { Animals } from './animals.js';
import { Birds } from './birds.js';
import { Sand, Footprints } from './sand.js';
import { Audio } from './audio.js';
import { Missions } from './missions.js';
import { Rides } from './rides.js';
import { FEATURES } from './featurelist.js';
import { spawnPoint, sbType, SBS, ROAD_HALF, REGION_INFO } from './world.js';
import { heightAt } from './terrain.js';
import { groundAt } from './physics.js';

const DBG = {};
let loader = null; let loadT = 0; let loadStart = 0;

export function boot() {
  const P = new URLSearchParams(location.search);
  G.loading = true; loader = loadingScreen(); loadT = 0; loadStart = 0;
  buildUI();
  G.input = input; G.ui = { setMode, toast, banner }; G.toast = toast; G.banner = banner;
  G.featureList = FEATURES;
  if (!G.settings.codes) G.settings.codes = [];
  G.audio = new Audio();
  G.skids = new Skids(G.scene); G.footprints = new Footprints(G.scene);
  const sp = spawnPoint(); const sx = +(P.get('x') ?? sp.x), sz = +(P.get('z') ?? sp.z);
  if (P.get('t')) G.dayTime = +P.get('t');
  const player = G.player = new Player(G.scene, sx, sz); player.yaw = +(P.get('yaw') ?? Math.PI / 2);
  G.focus = player.pos;
  G.camRig = new CameraRig(G.camera); G.cameraMode = 'tp'; G.camRig.yaw = player.yaw;
  G.traffic = new Traffic(); G.npcs = new NPCs(); G.animals = new Animals(); G.birds = new Birds(G.scene);
  G.sand = new Sand(); G.rides = new Rides(); G.missions = new Missions();
  G.sky.setWeather(P.get('w') || G.settings.weather || 'auto');
  G.game = { respawn, redeem, teleportTo };

  // ---- chunk hooks ----
  G.onChunkReady = (ch) => {
    G.traffic.onChunkReady(ch); G.npcs.onChunkReady(ch); G.animals.onChunkReady(ch);
    for (const f of ch.spawns.fixed) {
      if (f.kind === 'sound') G.audio.addSource(f.sound, f.x, f.z, ch.key);
      else if (f.kind === 'ball') G.rides.addBall(f, ch.key);
      else if (f.kind === 'tour') G.rides.addStation(Object.assign({ chunk: ch.key }, f));
      else if (f.kind === 'boat') G.rides.addBoat(f, ch.key);
    }
  };
  G.onChunkUnload = (ch) => {
    G.traffic.onChunkUnload(ch); G.npcs.onChunkUnload(ch); G.animals.onChunkUnload(ch); G.audio.removeChunk(ch.key); G.rides.removeChunk(ch.key);
    G.waterVols = G.waterVols.filter((v) => v.chunk !== ch.key); G.summits = G.summits.filter((v) => v.chunk !== ch.key); G.lavaPools = G.lavaPools.filter((v) => v.chunk !== ch.key);
  };
  G.vehiclesPush = vehiclesPush;

  // taking a car from traffic: driver and passengers get out
  const enter = player.enterVehicle.bind(player), exit = player.exitVehicle.bind(player);
  player.enterVehicle = (v) => {
    if (v.driver && !v.occupiedByPlayer) { const d = v.driver; v.driver = null; G.npcs.adopt(d, v); toast('😅 راننده پیاده شد و ماشین را به تو داد'); }
    for (const h of v.passengers) G.npcs.adopt(h, v); v.passengers = [];
    const i = G.traffic.cars.indexOf(v); if (i >= 0) G.traffic.cars.splice(i, 1);
    if (G.lastVehicle && G.lastVehicle !== v) dropOrphan(G.lastVehicle);
    enter(v); G.lastVehicle = v;
  };
  player.exitVehicle = () => { const v = player.vehicle; exit(); if (!player.vehicle && v) { v._settled = false; G.lastVehicle = v; } };

  // ---- test / deep-link params ----
  if (P.get('q') !== null && P.get('q') !== undefined && P.get('q') !== '') { const q = +P.get('q'); if (q < 3 || G.settings.unlockedUltra) G.applyQuality(q); }
  if (P.get('cam') === 'fp') G.camRig.setMode('fp');
  if (P.get('oa') !== null) Object.assign(DBG, { orbit: true, oa: +P.get('oa'), od: +(P.get('od') ?? 6), oh: +(P.get('oh') ?? 1.5), ly: +(P.get('ly') ?? 0.8) });
  if (P.get('look')) G.debugLook = P.get('look').split(',').map(Number);
  const vt = P.get('veh');
  if (vt) G.afterLoad = () => { const v = new Vehicle(vt, { seed: 5 }); v.pos.set(player.pos.x, 0, player.pos.z); v.yaw = player.yaw; v.parked = true; v.ground(0.016); v.visuals(0.016); player.enterVehicle(v); if (P.get('gear')) setTimeout(() => v.requestGear(+P.get('gear')), 600); };
  if (P.get('reg') !== null && P.get('reg') !== '' && P.get('reg') !== undefined) teleportTo(+P.get('reg'), true);

  G.update = update;
  G.debugInfo = () => { const by = {}; G.scene.traverseVisible((o) => { if (!o.isMesh && !o.isPoints) return; const g = o.geometry; if (!g) return; let n = g.index ? g.index.count / 3 : g.attributes.position.count / 3; if (o.isInstancedMesh) n *= o.count; const k = (o.material.customProgramCacheKey ? String(o.material.customProgramCacheKey()).slice(0, 16) : o.material.type) + (o.isInstancedMesh ? '[I]' : o.isSkinnedMesh ? '[S]' : ''); by[k] = (by[k] || 0) + Math.round(n); }); return Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 10); };
  G.postUpdate = (dt) => { if (!G.loading) updateHUD(dt); endFrame(); };
}

function dropOrphan(v) {
  if (v.occupiedByPlayer) return; for (const list of G.traffic.parked.values()) if (list.includes(v)) return;
  if (G.traffic.cars.includes(v)) return;
  if (v.pos.distanceTo(G.player.pos) > 30) v.dispose();
}

function update(dt) {
  pollInput();
  if (G.loading) {
    loadT += dt; const pend = G.chunks.pending(); if (!loadStart) loadStart = Math.max(pend, 1);
    loader.set(Math.min(0.98, Math.max(0.05, 1 - pend / loadStart) * 0.9 + Math.min(1, loadT / 6) * 0.1));
    const p = G.player; p.pos.y = groundAt(p.pos.x, p.pos.z, 400); p.human.group.position.copy(p.pos); p.human.update(dt, G.time);
    G.camRig.update(dt);
    if ((pend === 0 && G.chunks.genCount >= 9 && loadT > 0.6) || loadT > 30) {
      G.loading = false; loader.done(); loader = null; p.pos.y = groundAt(p.pos.x, p.pos.z, p.pos.y + 50) + 0.05; p.lastSafe.copy(p.pos);
      if (G.afterLoad) { const f = G.afterLoad; G.afterLoad = null; f(); }
      if (!G.welcomed) { G.welcomed = true; banner('🌆 به شهر بی‌پایان خوش آمدی!', 'دنیا بی‌نهایت است؛ از منو ☰ ماموریت‌ها و تنظیمات را ببین.', 4200); }
    }
    return;
  }
  const p = G.player;
  p.update(dt);
  G.traffic.update(dt); G.npcs.update(dt); G.animals.update(dt); G.birds.update(dt); G.rides.update(dt);
  if (p.mode !== 'sand') G.sand.update(dt);
  if (G.debugLook) { G.camRig.lookYaw = G.debugLook[0]; G.camRig.lookPitch = G.debugLook[1]; G.camRig.idleT = 0; }
  G.camRig.update(dt);
  if (DBG.orbit) { const v = p.vehicle; const c = v ? v.pos : p.pos; const a = DBG.oa + (v ? v.yaw : p.yaw); G.camera.position.set(c.x + Math.sin(a) * DBG.od, c.y + DBG.oh, c.z + Math.cos(a) * DBG.od); G.camera.lookAt(c.x, c.y + DBG.ly, c.z); }
  if (G.audio) G.audio.update(dt);
  G.missions.update(dt);
}

// keep the player out of cars (cars are dynamic, not in the static collision hash); moving cars shove you aside
function vehiclesPush(p, r) {
  for (const v of G.vehicles) {
    if (v.occupiedByPlayer || !v.group.visible) continue; const dx = p.x - v.pos.x, dz = p.z - v.pos.z; if (dx * dx + dz * dz > 64) continue;
    if (p.y > v.pos.y + v.H || p.y + 1.7 < v.pos.y) continue;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); const lz = dx * fx + dz * fz, lx = dx * fz - dz * fx;
    const hx = v.W / 2 + r, hz = v.L / 2 + r; if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue;
    const px = hx - Math.abs(lx), pz = hz - Math.abs(lz);
    if (px < pz) { const s = Math.sign(lx) || 1; p.x += fz * s * px; p.z += -fx * s * px; } else { const s = Math.sign(lz) || 1; p.x += fx * s * pz; p.z += fz * s * pz; }
    if (Math.abs(v.speed) > 4 && G.player && G.player.mode === 'walk') { G.player.vel.x += fx * v.speed * 0.4; G.player.vel.z += fz * v.speed * 0.4; G.player.vel.y = 3; G.player.grounded = false; if (G.camRig) G.camRig.shake = 0.5; if (G.settings.vibrate && navigator.vibrate) navigator.vibrate(60); }
  }
}

export function respawn() {
  const p = G.player; if (p.vehicle) { p.vehicle.speed = 0; p.exitVehicle(); } if (p.mode === 'ride') G.rides.exit(); if (p.mode === 'sand') G.sand.exit(); if (p.mode === 'seat') p.standUp();
  const sp = p.lastSafe && p.lastSafe.lengthSq() > 0 ? p.lastSafe : spawnPoint();
  p.pos.set(sp.x, groundAt(sp.x, sp.z, (sp.y || 0) + 60), sp.z); p.vel.set(0, 0, 0); toast('↩️ برگشتی به آخرین جای امن');
}

export function teleportTo(type, silent) {
  const p = G.player; if (p.mode !== 'walk' && p.mode !== 'vehicle') respawn();
  const I0 = Math.floor(p.pos.x / SBS), J0 = Math.floor(p.pos.z / SBS); let best = null;
  for (let r = 0; r < 14 && !best; r++) for (let I = I0 - r; I <= I0 + r; I++) for (let J = J0 - r; J <= J0 + r; J++) { if (Math.max(Math.abs(I - I0), Math.abs(J - J0)) !== r) continue; if (sbType(I, J) === type) { const d = Math.hypot(I - I0, J - J0); if (!best || d < best.d) best = { I, J, d }; } }
  if (!best) { toast('این منطقه نزدیک پیدا نشد'); return; }
  const x = best.I * SBS + ROAD_HALF + 2.5, z = best.J * SBS + SBS / 2;
  if (p.vehicle) { const v = p.vehicle; v.pos.set(x + 3, 0, z); v.speed = 0; v.vlat = 0; v.yaw = 0; v.ground(0.016); } else { p.pos.set(x, heightAt(x, z), z); p.vel.set(0, 0, 0); p.yaw = Math.PI / 2; }
  G.chunks.center = { ci: 1e9, cj: 1e9 }; G.loading = true; loadT = 0; loadStart = 0; if (!loader) loader = loadingScreen();
  if (!silent) toast(`🚀 سفر به ${REGION_INFO[type].icon} ${REGION_INFO[type].name}`);
}

// secret codes (accepts Persian / Arabic digits, spaces optional)
export function redeem(raw) {
  const s = G.settings; const norm = String(raw || '').trim().replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\s\-_.,،]/g, '').toLowerCase();
  if (!norm) return { ok: false, msg: 'یک کد وارد کن.' };
  const add = (c) => { if (!s.codes.includes(c)) s.codes.push(c); G.saveSettings(); };
  if (norm === '1718') {
    if (s.unlockedUltra) return { ok: true, msg: '✅ کیفیت «فوق‌العاده» از قبل باز است.' };
    s.unlockedUltra = true; add('۱۷ ۱۸'); if (G.audio) G.audio.ui('unlock'); banner('✨ کد مخفی پذیرفته شد!', 'کیفیت «فوق‌العاده» باز شد', 3500);
    return { ok: true, msg: '✨ کیفیت «فوق‌العاده» باز شد! حالا در تنظیمات انتخابش کن.' };
  }
  const p = G.player; const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  const spawn = (type) => { const v = new Vehicle(type, { seed: Date.now() % 9999 }); v.pos.set(p.pos.x + fx * 4 + fz * 2, 0, p.pos.z + fz * 4 - fx * 2); v.yaw = p.yaw; v.parked = true; v.ground(0.016); v.visuals(0.016); if (G.lastVehicle && !G.lastVehicle.occupiedByPlayer) dropOrphan(G.lastVehicle); G.lastVehicle = v; };
  const C = {
    'باران': () => G.sky.setWeather('rain'), rain: () => G.sky.setWeather('rain'), 'برف': () => G.sky.setWeather('snow'), snow: () => G.sky.setWeather('snow'),
    'طوفان': () => G.sky.setWeather('storm'), 'آفتاب': () => G.sky.setWeather('clear'), sun: () => G.sky.setWeather('clear'),
    'شب': () => (G.dayTime = 22), night: () => (G.dayTime = 22), 'روز': () => (G.dayTime = 10), day: () => (G.dayTime = 10), 'غروب': () => (G.dayTime = 18.6),
    'ماشین': () => spawn('sport'), car: () => spawn('sport'), 'موتور': () => spawn('bike'), bike: () => spawn('bike'), 'اتوبوس': () => spawn('bus'), 'جیپ': () => spawn('jeep'),
  };
  const f = C[norm] || C[String(raw).trim()];
  if (f) { f(); add(String(raw).trim()); if (G.audio) G.audio.ui('gear'); return { ok: true, msg: '✅ کد فعال شد!' }; }
  if (G.audio) G.audio.ui('error');
  return { ok: false, msg: '❌ کد اشتباه است.' };
}
