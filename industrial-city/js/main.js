import { THREE, G, PI, rand, randi, pick, clamp, damp, dampAngle, angDiff, shuffle, PERSIAN_NAMES, faNum } from './core.js';
import { makeTextures } from './textures.js';
import { M, initMaterials } from './materials.js';
import { Environment } from './env.js';
import { initFX, FX, fxScale, updateEmitters } from './particles.js';
import { Audio } from './audio.js';
import { ZONES, buildZone, zoneLink } from './zones.js';
import { TUNNEL_X, NORTH_TUNNEL_Z, ROAD_Z, LANE_Z } from './zonekit.js';
import { PlayerCar, PlayerForklift } from './drive.js';
import { PlayerHeli } from './heli.js';
import { NavGrid } from './nav.js';
import { Player } from './player.js';
import { Worker } from './npc.js';
import { civilianLook } from './cars.js';
import { Missions } from './missions.js';
import { UI, SKINS, HELMETS, VESTS } from './ui.js';
import { Trip } from './trip.js';
import { Highway, SeatSeq } from './vehicles.js';
import { rayCast, ceilingAbove } from './physics.js';
import { terrainAt, WORLD } from './terrain.js';
import { Fires, Weather } from './events.js';
import { Builder, BuildUI } from './builder.js';
import { initSurface } from './surface.js';
import { Grass } from './nature.js';
import { Steps } from './steps.js';
import { T } from './textures.js';
import { Gfx, QL, LEVELS, LEVEL_FA, detectLevel } from './gfx.js';
import { Achievements } from './achieve.js';
import { PhotoMode } from './photo.js';
import { Dog } from './dog.js';
import { Abilities, ABIL_TOOLS } from './abilities.js';
import { Progress } from './progress.js';
import { Sky } from './sky.js';
import { STATIONS } from './audio.js';
import { Tricks } from './tricks.js';
import { Props } from './props.js';
import { Garage, carParts, Skids } from './garage.js';
import { Wardrobe } from './style.js';
import { Drone } from './drone.js';
import { Wild } from './wild.js';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'sanatshahr.save.v1';
const coarse = matchMedia('(pointer: coarse)').matches;
const loadMsg = $('loadMsg');

// ------------------------------------------------------------------ save
function defaultSave() {
  return {
    v: 1, builds: {}, bAll: false, money: 0, tools: {}, look: { helmet: '#ffc21a', vest: '#ff7a00', skin: '#d9a77c' }, owned: [],
    zone: 0, visited: [0], nextDest: null, zp: null, hours: 8.3, energy: 100, home: { food: 1 },
    stats: { missions: 0, side: 0, flips: 0, backflips: 0, trips: 0, earned: 0, zonesDone: 0, fires: 0 },
    settings: { quality: 'auto', sound: true, daynight: true, fps: false, weather: true },
  };
}
function loadSave() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { s = null; }
  const d = defaultSave();
  if (!s || s.v !== 1) return { save: d, fresh: true };
  const m = Object.assign(d, s);
  m.tools = Object.assign({}, s.tools); m.look = Object.assign(d.look, s.look); m.stats = Object.assign(defaultSave().stats, s.stats); m.settings = Object.assign(defaultSave().settings, s.settings);
  if (!m.builds || typeof m.builds !== 'object') m.builds = {};
  if (!Array.isArray(m.owned)) m.owned = []; if (!Array.isArray(m.visited)) m.visited = [m.zone || 0];
  if (!(m.zone >= 0 && m.zone < ZONES.length)) m.zone = 0;
  return { save: m, fresh: false };
}
G.saveNow = () => { if (G.state !== 'play') return; try { G.save.hours = env.hours; localStorage.setItem(SAVE_KEY, JSON.stringify(G.save)); } catch (e) { /* storage blocked */ } };

const { save, fresh } = loadSave();
G.save = save;
G.npcNames = shuffle(PERSIAN_NAMES.slice());

// ------------------------------------------------------------------ renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false });
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.CustomToneMapping; // the film curve in surface.js renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('view').appendChild(renderer.domElement);
G.renderer = renderer; renderer.info.autoReset = false; // the composer renders several passes a frame
// graphics level: a fixed choice, or 'auto' (device guess, then the frame rate decides)
G.qAuto = save.settings.quality === 'auto' || !QL[save.settings.quality];
if (window.__forceQ) G.qAuto = false, save.settings.quality = window.__forceQ; // tests pin a level
G.quality = G.qAuto ? detectLevel(renderer) : save.settings.quality;
if (!QL[G.quality]) G.quality = 'high';
G.qBase = G.quality;
G.maxAniso = Math.min(QL[G.quality].aniso, renderer.capabilities.getMaxAnisotropy());
const scene = new THREE.Scene(); G.scene = scene;
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.15, 1600); G.camera = camera;
camera.position.set(9, 6, -54);

let env, highway, missions, trip, player, fires, weather, photo = null, dog = null, sky = null, abil = null;
const game = {
  cam: { yaw: PI, pitch: 0.3, dist: 6.2, travelMode: 0, target: new THREE.Vector3(), curDist: 6.2, lastDrag: -9 },
  npcId: 0,
  nextNpcId() { return this.npcId++; },
};
G.game = game;

// ultra renders above the screen's own density (supersampling) on top of multisampling
const prCap = (q) => (q === 'ultra' ? Math.min(2.5, (devicePixelRatio || 1) * 1.25) : Math.min(devicePixelRatio || 1, QL[q].pr));
let pixelRatio = prCap(G.quality);
const gfx = new Gfx(renderer, scene, camera); G.gfx = gfx;
function applyPR() { renderer.setPixelRatio(pixelRatio); gfx.resize(); if (FX.smoke) fxScale(innerHeight * pixelRatio, camera.fov); }
function applyLevel(q) {
  const was = G.quality; G.quality = q;
  env.setShadowQuality(q);
  gfx.build(QL[q].post);
  pixelRatio = prCap(q); applyPR();
  const an = Math.min(QL[q].aniso, renderer.capabilities.getMaxAnisotropy());
  if (an !== G.maxAniso) { G.maxAniso = an; scene.traverse((o) => { const m = o.material; if (o.isMesh && m && !Array.isArray(m)) for (const k of ['map', 'normalMap']) if (m[k] && m[k].anisotropy !== an) { m[k].anisotropy = an; m[k].needsUpdate = true; } }); }
  if ((was === 'low') !== (q === 'low')) scene.traverse((o) => { if (o.isMesh && o.material && o.material.isMeshStandardMaterial) o.material.needsUpdate = true; });
}
game.applyLevel = applyLevel;
game.setQuality = (q) => {
  G.save.settings.quality = q; G.qAuto = q === 'auto';
  const lv = G.qAuto ? detectLevel(renderer) : q;
  G.qBase = lv; game.qT = 0; game.qUpBlock = 0;
  applyLevel(lv);
  if (G.qAuto) UI.toast('کیفیت خودکار: ' + LEVEL_FA[lv] + ' — با سرعت دستگاهت تنظیم می‌شود.', 'info', null, 2800);
  G.saveNow();
};

// ------------------------------------------------------------------ world loading
game.assignJob = (w) => {
  const jobs = G.zone.npcJobs;
  if (!jobs || !jobs.length) { w.setJob(null); return; }
  const count = new Map(jobs.map((j) => [j, 0]));
  for (const o of G.npcs) if (o !== w && o.job && count.has(o.job) && !o.vehicle) count.set(o.job, count.get(o.job) + 1);
  const sorted = shuffle(jobs.slice()).sort((a, b) => count.get(a) - count.get(b) + (a === w.job ? 0.5 : 0) - (b === w.job ? 0.5 : 0));
  w.setJob(sorted[0]); w.spotI = randi(0, 5); w.state = 'idle'; w.timer = rand(0.2, 1.4); w.path = null; w.target = null;
};
function removeWorker(w) { const i = G.npcs.indexOf(w); if (i >= 0) G.npcs.splice(i, 1); w.dispose(); }
function spawnWorkers(n) {
  const K = G.zone, jobs = shuffle(K.npcJobs.slice());
  for (let i = 0; i < n; i++) {
    const w = new Worker(game.nextNpcId(), null, ZONES[G.zoneIndex].color);
    G.npcs.push(w);
    const job = jobs[i % jobs.length];
    w.setJob(job);
    const s = job.spots[i % job.spots.length];
    w.place(s[0] + rand(-0.3, 0.3), s[1] + rand(-0.3, 0.3), rand(-PI, PI));
    w.then = 'work'; w.anim = s[2]; w.target = [s[0], s[1]]; w.arrive(); w.timer = rand(2, 12);
  }
}
game.leaveZone = () => {
  const K = G.zone;
  if (builder.active) builder.exit();
  if (player && player.perch) player.unperch();
  if (K) K.group.visible = false;
  G.emitters.length = 0;
  missions.clear();
  if (fires) fires.reset();
  for (const w of G.npcs.slice()) if (!w.vehicle) removeWorker(w);
  FX.smoke.clear(); FX.add.clear();
  UI.edge(null); UI.ring(null); UI.action(null);
};
const grass = new Grass(scene);
G.steps = new Steps(scene);
const feet = [];
const isGrass = (m) => m === M.grass || !!m.userData.grass;
game.enterZone = (index, opts = {}) => {
  if (player && player.drive) player.drive.finishExit(true);
  if (player && player.perch) player.unperch();
  if (game.drone) game.drone.reset();
  if (game.wild) game.wild.reset(player);
  if (game.tricks) game.tricks.reset();
  if (game.skids) game.skids.clear();
  if (fires) fires.reset();
  builder.unload();
  if (G.zone) { G.zone.dispose(); G.zone = null; }
  for (const w of G.npcs.slice()) if (!w.vehicle) removeWorker(w);
  FX.smoke.clear(); FX.add.clear();
  G.zoneIndex = index; G.save.zone = index;
  game.newZoneFlag = !G.save.visited.includes(index);
  if (!G.save.visited.includes(index)) G.save.visited.push(index);
  if (G.save.nextDest === index) G.save.nextDest = null;
  const K = buildZone(index); G.zone = K; scene.add(K.group);
  env.setZone(K, isGrass);
  { let lawn = null; K.group.traverse((o) => { if (o.isMesh && !lawn && isGrass(o.material) && !o.material.userData.mt) lawn = o.material; }); grass.setZone(K, lawn); }
  G.steps.clear();
  if (game.sky) game.sky.setZone(K);
  if (game.abil) game.abil.reset(player);
  if (G.state === 'play' && game.prog) { game.prog.bump('travel'); if (K.def.region && game.newZoneFlag) { game.prog.bump('newzone'); UI.big(K.def.name, 'منطقهٔ تازه کشف شد!', 4200); } }
  G.nav = new NavGrid(K.bounds);
  for (const r of K.navBlocks || []) G.nav.blockRect(r[0], r[1], r[2], r[3]);
  builder.load(K, index);
  UI.buildMap(K); UI.zone(ZONES[index].name);
  const aboard = G.npcs.filter((w) => w.fromZone != null).length;
  const stations = K.stations || [];
  const baseN = (K.workerN ? K.workerN[G.quality === 'low' ? 0 : 1] : (G.quality === 'low' ? 5 : 7)) + (G.quality === 'ultra' ? 2 : 0);
  spawnWorkers(Math.max(2, baseN - aboard - Math.ceil(stations.filter((s) => !s.civil && !s.extra).length / 2)));
  // people with a fixed place in the zone's work (machine operators, dock crew...) and, in the
  // city, citizens with their own routines and shopkeepers
  for (const st of stations) {
    let look;
    if (st.civil) { look = civilianLook(); if (st.apron) look.vest = st.apron; }
    const w = new Worker(game.nextNpcId(), null, st.color || ZONES[index].color, look);
    if (st.props) Object.assign(w, st.props);
    G.npcs.push(w); w.place(st.x, st.z, st.yaw, st.y || 0); w.setPlan(st.plan, st.title);
  }
  if (!opts.arriving) { player.place(K.spawn.x, 0, K.spawn.z, K.spawn.yaw); game.cam.yaw = K.spawn.yaw + PI; }
  if (G.state === 'play') { missions.start(K, opts.arriving ? 16 : 5); Audio.ambient(K.def.amb || K.def.id); }
  game.newJobT = rand(50, 90);
};

// the call button works on whatever you stand by: the train at the rail station, or the worker
// transport (bus or truck) at the stop by the road; anywhere else it says so
game.callNear = () => {
  if (G.state !== 'play' || G.paused) return;
  const K = G.zone, p = player, q = p.drive ? p.drive.g.position : p.pos;
  const T = K && K.train;
  if (T && T.near(q)) { T.recall(); return; }
  const st = (K && K.stop) || { x: 0, z: LANE_Z }, v = trip.veh;
  const nearStop = Math.hypot(q.x - st.x, q.z - st.z) < 42;
  const nearVeh = v && v.group && v.group.visible !== false && Math.hypot(q.x - v.group.position.x, q.z - v.group.position.z) < 30;
  if (nearStop || nearVeh || trip.playerAboard) { trip.recall(); return; }
  Audio.play('deny');
  UI.toast('این دکمه فقط کنار ایستگاه ماشین اعزام، اتوبوس یا قطار کار می‌کند.', 'warn', null, 3600);
};
// riding something out of the zone (the delivery truck): fade and arrive in another zone
game.rideTo = (index, text) => {
  if (game.riding) return;
  game.riding = true;
  game.fade(true, () => {
    if (trip.veh && !trip.withPlayer && !player.seated && !player.seq) trip.finish();
    player.carry.n = 0; player.hum.setCarry(null, 0); player.cancelWork();
    player.noBound = false; player.vel.set(0, 0, 0);
    game.leaveZone(); game.enterZone(index);
    G.save.stats.trips = (G.save.stats.trips || 0) + 1;
    game.riding = false;
    UI.toast(text, 'good', null, 6000); Audio.play('radio');
    game.fade(false);
  });
};
// there are no invisible walls: anyone may walk out over the grass and up the hills. Only someone
// who falls through the world or wanders off past the mountains is brought back to the station.
let outT = 0;
function keepInside(dt) {
  const K = G.zone, p = player;
  if (!K || !K.group.visible || game.riding || game.rescuing || p.noBound || p.seated || p.seq || trip.state === 'travel' || trip.state === 'travelFade') { outT = 0; return; }
  const q = p.drive ? p.drive.g.position : p.pos;
  const out = Math.abs(q.x) > WORLD || Math.abs(q.z) > WORLD || p.pos.y < -8;
  if (!out) { outT = 0; return; }
  if ((outT += dt) < 0.6) return;
  outT = 0; game.rescuing = true;
  game.fade(true, () => {
    game.rescuing = false;
    if (p.drive) p.drive.finishExit(true);
    p.place(K.spawn.x, 0, K.spawn.z, K.spawn.yaw); game.cam.yaw = K.spawn.yaw + PI;
    UI.toast(p.pos.y < -8 ? 'از زمین افتاده بودی؛ به ایستگاه برگشتی.' : 'خیلی دور شده بودی؛ به ایستگاه برگشتی.', '', null, 3500);
    game.fade(false);
  });
}

// walking or driving deep into a tunnel takes the player, and the car or forklift they drive, to
// the zone the tunnel leads to: they come out of the matching tunnel there, still moving
const ARRIVE = {
  w: { x: -TUNNEL_X - 3, z: LANE_Z, yaw: PI / 2 },
  e: { x: TUNNEL_X + 3, z: 2 * ROAD_Z - LANE_Z, yaw: -PI / 2 },
  n: { x: -2.2, z: NORTH_TUNNEL_Z + 3, yaw: PI },
};
const TUNNEL_IN = 9;
function tunnels() {
  const K = G.zone, p = player;
  if (!K || !K.links || !K.group.visible || G.state !== 'play' || game.riding || game.rescuing || p.seated || p.seq || trip.state === 'travel' || trip.state === 'travelFade') return;
  const q = p.drive ? p.drive.g.position : p.pos;
  if (p.drive && p.drive.air) { skyEdge(p.drive, q); return; }
  let dir = null;
  if (Math.abs(q.z - ROAD_Z) < 8) { if (q.x < -TUNNEL_X - TUNNEL_IN) dir = 'w'; else if (q.x > TUNNEL_X + TUNNEL_IN) dir = 'e'; }
  else if (K.northGate && Math.abs(q.x) < 8 && q.z > NORTH_TUNNEL_Z + TUNNEL_IN) dir = 'n';
  if (dir && K.links[dir]) game.throughTunnel(dir);
}
// flying out past the mountains: on to the next zone through the sky
const SKY_OUT = 380;
function skyEdge(V, q) {
  const K = G.zone, r = Math.max(Math.abs(q.x), Math.abs(q.z));
  if (r < SKY_OUT - 60) { if (game.skyHint) { game.skyHint = false; } return; }
  let dir;
  if (Math.abs(q.x) >= Math.abs(q.z)) dir = q.x > 0 ? 'e' : 'w';
  else dir = q.z > 0 && K.links.n ? 'n' : q.x >= 0 ? 'e' : 'w';
  const link = K.links[dir];
  if (!link) return;
  if (r < SKY_OUT) {
    if (!game.skyHint) { game.skyHint = true; UI.toast('همین مسیر را ادامه بده تا با هلیکوپتر به «' + link.name + '» بروی.', 'radio', 'برج مراقبت', 3500); }
    return;
  }
  game.flyAcross(dir);
}
const SKY_IN = { w: { x: -SKY_OUT + 70, z: ROAD_Z, yaw: PI / 2 }, e: { x: SKY_OUT - 70, z: ROAD_Z, yaw: -PI / 2 }, n: { x: 0, z: SKY_OUT - 70, yaw: PI } };
game.flyAcross = (dir) => {
  const link = zoneLink(G.zoneIndex, dir), V = player.drive;
  if (!link || game.riding || !V) return;
  game.riding = true; game.skyHint = false;
  const st = { y: Math.max(45, V.g.position.y), sp: clamp(V.speed, 0, 27), spin: V.spin, light: V.light };
  game.fade(true, () => {
    if (trip.veh && !trip.withPlayer && !player.seated && !player.seq) trip.finish();
    player.carry.n = 0; player.hum.setCarry(null, 0); player.cancelWork(); player.vel.set(0, 0, 0);
    game.leaveZone(); game.enterZone(link.zone);
    const a = SKY_IN[link.at] || SKY_IN.w;
    const K = G.zone;
    if (K.heli) K.heli.destroy();
    const H = new PlayerHeli(K, a.x, a.z, a.yaw, st.y);
    H.guest = true; H.spin = st.spin; H.light = st.light; K.heli = H;
    H.enter(player);
    H.vx = Math.sin(a.yaw) * st.sp; H.vz = Math.cos(a.yaw) * st.sp;
    game.cam.yaw = a.yaw + PI; game.cam.target.set(a.x, st.y + 2, a.z);
    G.save.stats.trips = (G.save.stats.trips || 0) + 1;
    game.riding = false;
    UI.toast('بر فراز «' + link.name + '» هستی! پد فرود با علامت H روی نقشه است.', 'good', null, 5000);
    Audio.play('radio');
    if (game.achieve) game.achieve('skytrip');
    G.saveNow();
    game.fade(false);
  });
};
game.throughTunnel = (dir) => {
  const link = zoneLink(G.zoneIndex, dir);
  if (!link || game.riding) return;
  game.riding = true;
  const d = player.drive;
  const veh = d ? { kind: d.kind, color: d.color, speed: clamp(d.speed, 0, 11) } : null;
  UI.toast('داری از تونل به «' + link.name + '» می‌روی...', 'radio', 'تونل', 2200);
  game.fade(true, () => {
    if (trip.veh && !trip.withPlayer && !player.seated && !player.seq) trip.finish();
    player.carry.n = 0; player.hum.setCarry(null, 0); player.cancelWork();
    player.noBound = false; player.vel.set(0, 0, 0);
    game.leaveZone(); game.enterZone(link.zone);
    const a = ARRIVE[link.at];
    if (veh) {
      const V = veh.kind === 'fork' ? new PlayerForklift(G.zone, a.x, a.z, a.yaw, veh.color) : new PlayerCar(G.zone, a.x, a.z, a.yaw, veh.color);
      V.guest = true; V.enter(player); V.speed = veh.speed;
    } else player.place(a.x, 0, a.z, a.yaw);
    game.cam.yaw = a.yaw + PI;
    G.save.stats.trips = (G.save.stats.trips || 0) + 1;
    game.riding = false;
    UI.toast('به «' + link.name + '» رسیدی! جاده را بگیر و برو داخل.', 'good', null, 5000);
    Audio.play('radio');
    G.saveNow();
    game.fade(false);
  });
};

// ------------------------------------------------------------------ fade
game.fade = (on, cb) => {
  const f = $('fade');
  f.classList.toggle('on', on);
  if (cb) setTimeout(cb, on ? 650 : 0);
};

// ------------------------------------------------------------------ look
function playerLook() { const l = G.save.look; return { helmet: l.helmet, vest: l.vest, skin: l.skin, shirt: '#2f4a6d', pants: '#2c3440', hair: '#2a1d14', glasses: false }; }
game.applyLook = () => player.setLook(playerLook());
// a fresh start without reloading the page (reload is not always allowed where the game is embedded)
game.resetSave = () => {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
  const keepSettings = G.save.settings;
  if (player.drive) player.drive.finishExit(true);
  G.save = defaultSave(); G.save.settings = keepSettings;
  if (trip.veh) { if (player.seated || player.seq) { player.seq = null; player.seated = null; player.seatSit = 0; scene.attach(player.root); } trip.finish(); }
  trip.state = 'none'; UI.travel(false); highway.show(false);
  player.carry.n = 0; player.hum.setCarry(null, 0); player.cancelWork();
  game.applyLook();
  if (game.wardrobe) game.wardrobe.dirty = true;
  game.enterZone(0);
  if (G.state === 'play') G.saveNow();
  UI.setMoney(0); UI.rank(); UI.zoneProgress(G.save.zp || { done: 0, need: 3 });
  for (const m of ['shop', 'zmap', 'settings', 'jobs', 'bcat', 'bshop', 'ach', 'daily']) UI.close(m);
  swatches('cHelmet', HELMETS, 'helmet'); swatches('cVest', VESTS, 'vest'); swatches('cSkin', SKINS, 'skin');
  UI.toast('همه چیز از اول شروع شد. موفق باشی!', 'good', null, 3500);
};
// two-tap confirmation inside the page (browser dialogs are blocked in embedded frames)
game.confirmTap = (btn, label, fn) => {
  if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.orig; fn(); return; }
  btn.dataset.orig = btn.textContent; btn.dataset.armed = '1'; btn.textContent = label;
  setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.orig; } }, 3500);
};

// ------------------------------------------------------------------ input
const keys = Object.create(null);
const input = { x: 0, y: 0 };
const joy = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
const camDrag = new Map();
let pinch = null;

function act() {
  if (G.state !== 'play' || G.paused) return;
  const a = currentAction();
  if (a) { Audio.play('click'); a.go(); }
}
function setRun(on) {
  player.running = on;
  const b = $('runBtn'); b.classList.toggle('on', on); b.classList.toggle('off', !on);
}
// put the carried load back where it came from
function putBack() {
  if (G.state !== 'play' || G.paused || !player.carry.n) return;
  if (!missions.putBack(player)) Audio.play('deny');
}
function doFlip(type) {
  if (G.state !== 'play' || G.paused) return;
  if (!player.grounded && !player.perch && abil) {
    // in the air: the back-flip button spins (press again for 720 and 1080), the flip button pounds
    if (type === 'back' && abil.spin(player)) return;
    if (abil.pound(player)) return;
  }
  if (player.carry.n > 0) { UI.toast('با بار در دست نمی‌شود ملق زد! بار را تحویل بده یا با دکمهٔ «پس گذاشتن» سر جایش بگذار.', '', null, 3000); Audio.play('deny'); return; }
  player.flip(type);
}
const SIZE_KEYS = { BracketLeft: [0, -1], BracketRight: [0, 1], Minus: [1, -1], Equal: [1, 1], Semicolon: [2, -1], Quote: [2, 1], Comma: [3, -1], Period: [3, 1] };
addEventListener('keydown', (e) => {
  if (builder.active && SIZE_KEYS[e.code] && G.state === 'play' && !UI.anyOpen()) { const [a, d] = SIZE_KEYS[e.code]; builder.bump(a, d); keys[e.code] = true; return; }
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true;
  if (G.state !== 'play') return;
  if (photo && photo.on) {
    if (e.code === 'Escape' || e.code === 'KeyP') photo.exit();
    else if (e.code === 'Enter' || e.code === 'KeyK') photo.shoot();
    if (e.code === 'Space') e.preventDefault();
    return;
  }
  if (e.code === 'Escape') { if (!UI.anyOpen() && builder.active) builder.exit(); for (const m of ['shop', 'zmap', 'settings', 'jobs', 'bcat', 'bshop', 'ach', 'daily']) UI.close(m); return; }
  if (UI.anyOpen()) return;
  if (builder.active) {
    const B = builder;
    switch (e.code) {
      case 'KeyR': B.rotate(); return;
      case 'KeyE': case 'Enter': B.placeAt(); return;
      case 'KeyQ': B.removeAt(); return;
      case 'KeyZ': B.undoLast(); return;
      case 'KeyX': B.exit(); return;
      case 'Tab': e.preventDefault(); bui.openCat(B.sel && B.sel.kind === 'obj' ? 'obj' : 'piece'); return;
      case 'Delete': case 'Backspace': B.del = !B.del; Audio.play('click'); bui.refresh(); return;
      case 'KeyG': B.setTool('move'); return;
      case 'KeyP': B.setTool('paint'); return;
      case 'KeyC': B.setTool('copy'); return;
      case 'KeyV': B.toggleFly(); return;
      case 'KeyL': B.toggleFree(); return;
      case 'KeyK': B.toggleLock(); return;
      case 'KeyF': case 'KeyB': return;
      case 'Space': if (B.fly) { e.preventDefault(); return; } break;
      case 'ShiftLeft': case 'ShiftRight': if (B.fly) return; break;
    }
    if (/^Digit[1-7]$/.test(e.code)) { const k = (G.save.brecent || [])[+e.code.slice(5) - 1]; if (k) { const [kind, id] = k.split(':'); B.select(kind, id); } return; }
  }
  if (game.drone && game.drone.on) {
    if (e.code === 'Space') e.preventDefault();
    if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'KeyJ') game.drone.recall();
    else if (e.code === 'KeyM') UI.open('zmap');
    else if (e.code === 'KeyU') radioNext();
    else if (e.code === 'KeyP') togglePhoto();
    return;
  }
  if (player.drive) {
    if (e.code === 'KeyE' || e.code === 'Enter') act();
    else if (e.code === 'KeyH') player.drive.horn();
    else if (e.code === 'KeyN' && player.drive.nitro) player.drive.nitro();
    else if (e.code === 'KeyU') radioNext();
    else if (e.code === 'KeyM') UI.open('zmap');
    else if (e.code === 'KeyT') UI.open('shop');
    else if (e.code === 'KeyP') togglePhoto();
    if (e.code === 'Space') e.preventDefault();
    return;
  }
  switch (e.code) {
    case 'Space': e.preventDefault(); player.jump(); break;
    case 'KeyF': doFlip('flip'); break;
    case 'KeyB': doFlip('back'); break;
    case 'KeyE': case 'Enter': act(); break;
    case 'ShiftLeft': case 'ShiftRight': setRun(!player.running); break;
    case 'KeyT': UI.open('shop'); break;
    case 'KeyM': UI.open('zmap'); break;
    case 'KeyG': putBack(); break;
    case 'KeyC': game.cam.travelMode = (game.cam.travelMode + 1) % 3; break;
    case 'KeyX': builder.toggle(); break;
    case 'Digit1': player.doEmote('wave'); break;
    case 'Digit2': player.doEmote('dance'); break;
    case 'Digit3': player.doEmote('cheer'); break;
    case 'Digit4': dogEmote('fetch'); break;
    case 'Digit5': dogEmote('dogcall'); break;
    case 'KeyP': togglePhoto(); break;
    case 'KeyU': radioNext(); break;
    default: abil.key(e.code);
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

// joystick: anywhere in the lower-left area. It wakes only once the finger really moves, so a tap
// there (building, aiming) never jerks the player; in build mode a tap there builds like a tap on
// the view, and the lock button switches the stick (and walking) off altogether
const joyEl = $('joy'), joyBase = $('joyBase'), joyKnob = $('joyKnob');
const JOY_WAKE = 12;
const joyShow = () => {
  const r = joyEl.getBoundingClientRect();
  joyBase.classList.remove('hidden');
  joyBase.style.left = (joy.x0 - r.left - 65) + 'px'; joyBase.style.top = (joy.y0 - r.top - 65) + 'px'; joyBase.style.bottom = 'auto';
  joyKnob.style.transform = 'translate(0,0)';
};
joyEl.addEventListener('pointerdown', (e) => {
  if (joy.id !== null) return;
  if (builder.active && builder.lockMove) return;
  joy.id = e.pointerId; joy.x0 = e.clientX; joy.y0 = e.clientY; joy.x = joy.y = 0; joy.t = performance.now(); joy.live = !builder.active;
  joyEl.setPointerCapture(e.pointerId);
  if (joy.live) joyShow();
  e.preventDefault();
});
joyEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joy.id) return;
  let dx = e.clientX - joy.x0, dy = e.clientY - joy.y0;
  const d = Math.hypot(dx, dy), m = 52, dead = builder.active ? 9 : 4;
  if (!joy.live) { if (d < JOY_WAKE) return; joy.live = true; joyShow(); }
  if (builder.active && builder.lockMove) { joy.x = joy.y = 0; return; }
  const k = d > dead ? Math.min(d - dead, m) / d : 0;
  joy.x = (dx * k) / m; joy.y = (-dy * k) / m;
  const v = d > m ? m / d : 1;
  joyKnob.style.transform = `translate(${dx * v}px,${dy * v}px)`;
});
const joyEnd = (e) => {
  if (e.pointerId !== joy.id) return;
  const tap = !joy.live && performance.now() - joy.t < 450;
  joy.id = null; joy.x = joy.y = 0; joy.live = false; joyBase.classList.add('hidden');
  if (tap && e.type === 'pointerup' && builder.active && !G.paused && G.state === 'play') { Audio.init(); builder.placeAt(e.clientX, e.clientY); }
};
joyEl.addEventListener('pointerup', joyEnd); joyEl.addEventListener('pointercancel', joyEnd);
$('lockTag').addEventListener('click', () => builder.toggleLock());

// camera drag on the 3D view
const cv = renderer.domElement;
cv.addEventListener('pointerdown', (e) => {
  camDrag.set(e.pointerId, { x: e.clientX, y: e.clientY });
  cv.setPointerCapture(e.pointerId);
  if (camDrag.size === 2) { const [a, b] = [...camDrag.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: game.cam.dist }; }
});
cv.addEventListener('pointermove', (e) => {
  const p = camDrag.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (camDrag.size >= 2 && pinch) { const [a, b] = [...camDrag.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); game.cam.dist = clamp(pinch.dist * pinch.d / Math.max(20, d), camMin(), camMax()); return; }
  const k = e.pointerType === 'touch' ? 0.0062 : 0.0046;
  game.cam.yaw -= dx * k; game.cam.pitch = clamp(game.cam.pitch + dy * k * 0.8, photo && photo.on ? -1.2 : -0.12, photo && photo.on ? 1.52 : builder.active ? 1.45 : 1.3);
  game.cam.lastDrag = G.t;
});
const camEnd = (e) => { camDrag.delete(e.pointerId); if (camDrag.size < 2) pinch = null; };
cv.addEventListener('pointerup', camEnd); cv.addEventListener('pointercancel', camEnd);
cv.addEventListener('wheel', (e) => { e.preventDefault(); game.cam.dist = clamp(game.cam.dist * (1 + e.deltaY * 0.0012), camMin(), camMax()); }, { passive: false });
function camMin() { return photo && photo.on ? 0.8 : 2.6; }
function camMax() { return photo && photo.on ? 40 : builder.active ? 30 : 13; }
// build mode: a click or a tap (no drag) builds there; right click takes away; middle click picks
const taps = new Map();
cv.addEventListener('pointerdown', (e) => { taps.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), b: e.button, moved: 0 }); });
cv.addEventListener('pointermove', (e) => {
  const q = taps.get(e.pointerId); if (q) q.moved = Math.max(q.moved, Math.hypot(e.clientX - q.x, e.clientY - q.y));
  if (e.pointerType === 'mouse' && builder.active) { builder.mouse = { x: e.clientX, y: e.clientY, on: true }; UI.el.hud.classList.add('mouse'); }
});
cv.addEventListener('pointerleave', () => { if (builder.mouse) builder.mouse.on = false; UI.el.hud.classList.remove('mouse'); });
cv.addEventListener('pointerup', (e) => {
  const q = taps.get(e.pointerId); taps.delete(e.pointerId);
  if (!q || !builder.active || G.paused || G.state !== 'play') return;
  if (q.moved > 9 || performance.now() - q.t > 450 || camDrag.size > 0) return;
  Audio.init();
  if (q.b === 2) builder.removeAt(e.clientX, e.clientY); else if (q.b === 1) builder.pickAt(e.clientX, e.clientY); else builder.placeAt(e.clientX, e.clientY);
});
cv.addEventListener('pointercancel', (e) => taps.delete(e.pointerId));
cv.addEventListener('contextmenu', (e) => e.preventDefault());

// action buttons react on press, not on release
const press = (id, fn) => { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('down'); Audio.init(); fn(); }); const up = () => b.classList.remove('down'); b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up); b.addEventListener('pointercancel', up); };
press('jumpBtn', () => G.state === 'play' && !G.paused && player.jump());
press('flipBtn', () => doFlip('flip'));
press('backBtn', () => doFlip('back'));
press('runBtn', () => { setRun(!player.running); Audio.play('click'); });
press('actBtn', act);
press('putBtn', putBack);
const builder = new Builder(); G.builder = builder;
const bui = new BuildUI(builder);
$('buildBtn').addEventListener('click', () => { if (G.state === 'play' && !G.paused) builder.toggle(); });
press('bPlace', () => G.state === 'play' && !G.paused && builder.placeAt());
{ const b = $('bPlace'), off = () => { builder.holdBtn = false; }; b.addEventListener('pointerdown', () => { builder.holdBtn = true; }); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off); }
press('bRot', () => builder.rotate());
press('bDel', () => { builder.del = !builder.del; Audio.play('click'); bui.refresh(); });
press('bExit', () => builder.exit());
$('bUndoBtn').addEventListener('click', () => builder.undoLast());
const hold = { up: false, down: false, brake: false };
const holdBtn = (id, key) => {
  const b = $(id);
  const on = (e) => { e.preventDefault(); e.stopPropagation(); hold[key] = true; b.classList.add('down'); Audio.init(); };
  const off = () => { hold[key] = false; b.classList.remove('down'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
};
holdBtn('dUp', 'up'); holdBtn('dDown', 'down'); holdBtn('dBrake', 'brake'); holdBtn('bDown', 'fdown');
{ const b = $('jumpBtn'), off = () => { hold.fup = false; }; b.addEventListener('pointerdown', () => { hold.fup = true; }); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off); }
press('dHorn', () => player.drive && player.drive.horn());
press('dNitro', () => player.drive && player.drive.nitro && player.drive.nitro());
$('radioBtn').addEventListener('click', () => { Audio.init(); radioNext(); });
function radioNext() {
  const cur = G.save.settings.radio ?? -1, nx = cur + 1 >= STATIONS.length ? -1 : cur + 1;
  G.save.settings.radio = nx; Audio.radio(nx);
  $('radioBtn').classList.toggle('on', nx >= 0);
  UI.toast(nx >= 0 ? '📻 رادیو: ' + STATIONS[nx].name : '📻 رادیو خاموش شد', '', null, 2200);
  G.saveNow();
}
game.hold = hold;
press('emoteBtn', () => $('emotes').classList.toggle('hidden'));
document.querySelectorAll('#emotes button').forEach((b) => b.addEventListener('click', () => { const em = b.dataset.emote; if (em === 'fetch' || em === 'dogcall') dogEmote(em); else player.doEmote(em); $('emotes').classList.add('hidden'); }));
function dogEmote(em) {
  if (!dog || !dog.on) { UI.toast('اول از ابزارفروشی سگ همراه بخر.', '', null, 2400); return; }
  if (em === 'dogcall') { dog.call(); return; }
  if (!dog.throwBall(game.cam.yaw)) UI.toast('الان نمی‌شود توپ پرت کرد.', '', null, 2000);
}
function dogUi() { const own = (G.save.tools.dog || 0) > 0; document.querySelectorAll('.dogE').forEach((b) => b.classList.toggle('hidden', !own)); }
game.onTool = (id) => { if (id === 'dog') { dogUi(); if (dog && !dog.on) dog.spawn(); } if (ABIL_TOOLS.some((a) => a.id === id) && abil) { abil.renderBar(); UI.el.hud.classList.toggle('abil', !$('abBar').classList.contains('hidden')); } };
function togglePhoto() {
  if (!photo || G.state !== 'play' || G.paused) return;
  if (builder.active && !photo.on) { UI.toast('اول از حالت ساخت بیرون بیا.', '', null, 2000); return; }
  photo.toggle();
}
$('camBtn').addEventListener('click', () => { Audio.init(); togglePhoto(); });
game.achieve = (id) => game.ach && game.ach.give(id);
if (coarse) { $('keys').classList.add('hidden'); document.body.classList.add('coarse'); }

function readInput() {
  if (game.testInput) { input.x = game.testInput.x; input.y = game.testInput.y; return input; }
  let x = 0, y = 0;
  if (keys.KeyW || keys.ArrowUp) y += 1; if (keys.KeyS || keys.ArrowDown) y -= 1;
  if (keys.KeyD || keys.ArrowRight) x += 1; if (keys.KeyA || keys.ArrowLeft) x -= 1;
  if (joy.id !== null) { x = joy.x; y = joy.y; }
  if (builder.active && builder.lockMove) x = y = 0;   // building with the position locked
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  input.x = x; input.y = y;
  return input;
}

// ------------------------------------------------------------------ interaction resolution
function currentAction() {
  const p = player, v = G.vehicle;
  if (p.drive) return p.drive.action();
  if (game.drone && game.drone.on) return { label: 'برگشت پهپاد', go: () => game.drone.recall() };
  if (p.seq || trip.state === 'travel' || trip.state === 'travelFade') return null;
  if (p.seated) {
    if (v && v.parked && (trip.state === 'boarding' || trip.state === 'unload')) return { label: 'بلند شدن', go: standUp };
    return null;
  }
  if (p.work || p.action) return null;
  if (p.perch) { const P = p.perch; if (P.exitLabel && P.exit) return { label: P.exitLabel, go: () => P.exit(p) }; return P.lock ? null : { label: P.train ? 'پیاده شدن از قطار' : P.fun ? 'پیاده شدن' : 'بلند شدن', go: () => p.unperch() }; }
  if (builder.active) return null;
  if (v && v.parked && v.contains(p.pos, 0)) {
    const seat = v.nearestSeat(p.pos, 1.2);
    if (seat) return { label: 'نشستن', go: () => sitDown(seat) };
  }
  const fa = fires.findAction(p); if (fa) return fa;
  const ma = missions.findAction(p); if (ma) return ma;
  if (G.zone && G.zone.findUse) { const u = G.zone.findUse(p); if (u) return u; }
  { const u = game.props && game.props.findAction(p); if (u) return u; }
  { const u = builder.findAction(p); if (u) return u; }
  if (dog && p.carry.n === 0 && dog.canPet(p)) return { label: 'نوازش پاپی', go: () => dog.pet() };
  if (p.carry.n === 0 && G.zone) for (const d of G.zone.drivables || []) if (!d.player && d.near(p)) return { label: d.kind === 'fork' ? 'سوار شدن به لیفتراک' : d.kind === 'heli' ? 'سوار هلیکوپتر شدن' : d.kind === 'bike' ? 'سوار موتور شدن' : 'رانندگی با ماشین', go: () => { d.enter(p); if (d.kind === 'car' || d.kind === 'fork') game.achieve(d.kind); } };
  return null;
}
function sitDown(seat) {
  const p = player, v = G.vehicle;
  if (p.carry.n > 0) { UI.toast('با بار در دست نمی‌شود نشست. با دکمهٔ «پس گذاشتن» (کلید G) بار را سر جایش بگذار.', '', null, 3200); Audio.play('deny'); return; }
  p.cancelWork(); p.emote = null; p.vel.set(0, 0, 0);
  p.vehicle = v;
  p.seq = new SeatSeq(p, v, seat, 'sit');
}
function standUp() {
  const p = player, v = G.vehicle, seat = p.seated;
  p.seated = null;
  p.seq = new SeatSeq(p, v, seat, 'stand');
}

// ------------------------------------------------------------------ camera
const _t = new THREE.Vector3(), _d = new THREE.Vector3(), _l = new THREE.Vector3();
function updateCamera(dt) {
  const c = game.cam, v = G.vehicle;
  if (game.freeCam) { camera.position.copy(game.freeCam.pos); camera.lookAt(game.freeCam.look); return; }
  if (photo && photo.on) { photo.camera(); return; }
  if (G.state === 'menu') {
    const P = player.root.position, a = Math.sin(G.t * 0.12) * 0.75;
    _t.set(P.x + Math.sin(a) * 5.2 - 1.2, 2.5, P.z - Math.cos(a) * 5.2);
    if (camera.position.distanceTo(_t) > 20) camera.position.copy(_t); else camera.position.lerp(_t, 1 - Math.exp(-dt * 2));
    camera.lookAt(P.x, 0.35, P.z + 1.5);
    return;
  }
  const traveling = trip.state === 'travel' || (trip.state === 'travelFade' && trip.withPlayer) || (trip.state === 'arriving' && trip.mode === 'drop');
  UI.el.hud.classList.toggle('trav', traveling);
  if (traveling && v) {
    v.roof.visible = true;
    const m = trip.state === 'arriving' ? (c.travelMode === 2 ? 2 : 0) : c.travelMode;
    if (m === 2) {
      const hl = v.len / 2;
      if (v.type === 'bus') { v.toWorld(0.35, v.floor + 1.95, -hl + 1.3, _t); v.toWorld(-0.2, v.floor + 1.1, hl, _l); }
      else { v.toWorld(0, v.floor + 1.95, -4.9, _t); v.toWorld(0, v.floor + 0.7, 2.2, _l); }
      camera.position.copy(_t); camera.lookAt(_l);
    } else {
      const s = m === 0 ? 1 : 0;
      const a = G.t * 0.09;
      const lx = m === 0 ? -5.5 + Math.sin(a) * 3.5 : -10.5, ly = m === 0 ? 4.6 : 2.0, lz = m === 0 ? -12 + Math.cos(a * 0.7) * 2 : 1.5 + Math.sin(a) * 3;
      v.toWorld(lx, ly, lz, _t); v.toWorld(0, 1.4, 3 * s, _l);
      camera.position.lerp(_t, 1 - Math.exp(-dt * 3)); camera.lookAt(_l);
    }
    return;
  }
  const p = player;
  const Dr = game.drone;
  if (Dr && Dr.on) {
    _t.set(Dr.pos.x, Dr.pos.y + 0.5, Dr.pos.z);
    if (c.target.distanceToSquared(_t) > 64) c.target.copy(_t); else c.target.lerp(_t, 1 - Math.exp(-dt * 9));
    const pitch = clamp(c.pitch, -0.05, 1.2), want = clamp(c.dist * 0.8, 3, 9);
    _d.set(Math.sin(c.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(c.yaw) * Math.cos(pitch));
    let dist = want;
    const hit = rayCast(c.target.x, c.target.y, c.target.z, _d.x, _d.y, _d.z, want + 0.3, G.colliders);
    if (hit != null && hit < want + 0.3) dist = Math.max(0.8, hit - 0.3);
    c.curDist = dist < c.curDist ? damp(c.curDist, dist, 22, dt) : damp(c.curDist, dist, 3.5, dt);
    camera.position.set(c.target.x + _d.x * c.curDist, c.target.y + _d.y * c.curDist, c.target.z + _d.z * c.curDist);
    hillCam(c);
    camera.lookAt(c.target);
    speedFov(dt, Math.hypot(Dr.vel.x, Dr.vel.z), 12, 0);
    return;
  }
  if (p.drive) {
    const V = p.drive, g = V.g;
    _t.set(g.position.x, g.position.y + V.o.camH, g.position.z);
    if (c.target.distanceToSquared(_t) > 64) c.target.copy(_t); else c.target.lerp(_t, 1 - Math.exp(-dt * 10));
    if (G.t - c.lastDrag > 1.5) c.yaw += angDiff(c.yaw, g.rotation.y + PI) * (1 - Math.exp(-dt * (Math.abs(V.speed) > 0.5 ? 3 : 0.8)));
    const pitch = clamp(c.pitch, 0.1, 1.0), want = V.o.camDist * clamp(c.dist / 6.2, 0.6, 1.8);
    _d.set(Math.sin(c.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(c.yaw) * Math.cos(pitch));
    let dist = want;
    const hit = rayCast(c.target.x, c.target.y, c.target.z, _d.x, _d.y, _d.z, want + 0.3, G.colliders, V.o.tag || (V.kind === 'car' ? 'pcar' : 'fork'));
    if (hit < want + 0.3) dist = Math.max(1.6, hit - 0.3);
    c.curDist = dist < c.curDist ? damp(c.curDist, dist, 22, dt) : damp(c.curDist, dist, 3.5, dt);
    camera.position.set(c.target.x + _d.x * c.curDist, Math.max(0.4, c.target.y + _d.y * c.curDist), c.target.z + _d.z * c.curDist);
    hillCam(c);
    camera.lookAt(c.target);
    shakeCam(dt);
    speedFov(dt, Math.abs(V.speed), V.kind === 'heli' ? 40 : 16, V.nitroT > 0 ? 1 : 0);
    return;
  }
  p.root.getWorldPosition(_t);
  const zin = !!(G.zone && G.zone.camInside && G.zone.group.visible && G.zone.camInside(p));
  const inside = zin || !!(v && (p.seated || p.seq || v.contains(p.pos, 0.3)));
  if (v) v.roof.visible = !(v && (p.seated || p.seq || v.contains(p.pos, 0.3)));
  _t.y += inside ? 1.0 : 1.45;
  // building: over the shoulder, so the aim point in the middle of the screen is not the player
  if (builder.active) { _t.x += Math.cos(c.yaw) * 0.75; _t.z -= Math.sin(c.yaw) * 0.75; _t.y += 0.2; }
  if (c.target.distanceToSquared(_t) > 64) c.target.copy(_t); else c.target.lerp(_t, 1 - Math.exp(-dt * 14));
  // behind the player when moving, unless the user is steering the camera
  const mv = Math.hypot(p.vel.x, p.vel.z);
  if (G.t - c.lastDrag > 2.2 && mv > 1.5 && !p.action && !p.work && !builder.active) {
    const behind = p.facing + PI, diff = angDiff(c.yaw, behind);
    if (Math.abs(diff) < 2.2) c.yaw += diff * (1 - Math.exp(-dt * 0.9));
  }
  const pitch = inside ? Math.max(c.pitch, zin ? 1.3 : 1.12) : c.pitch;
  const want = inside ? clamp(c.dist, 3.6, 5.2) : c.dist;
  _d.set(Math.sin(c.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(c.yaw) * Math.cos(pitch));
  let dist = want;
  if (!inside) {
    const hit = rayCast(c.target.x, c.target.y, c.target.z, _d.x, _d.y, _d.z, want + 0.3, G.colliders);
    if (hit != null && hit < want + 0.3) dist = Math.max(0.9, hit - 0.3);
  }
  c.curDist = dist < c.curDist ? damp(c.curDist, dist, 22, dt) : damp(c.curDist, dist, 3.5, dt);
  camera.position.set(c.target.x + _d.x * c.curDist, Math.max(0.35, c.target.y + _d.y * c.curDist), c.target.z + _d.z * c.curDist);
  // indoors: keep the camera under the ceiling (and the slab or stairs above)
  if (!inside) {
    const top = Math.min(ceilingAbove(camera.position.x, c.target.y, camera.position.z), ceilingAbove(c.target.x, c.target.y, c.target.z));
    if (camera.position.y > top - 0.32) camera.position.y = Math.max(c.target.y - 0.3, top - 0.32);
    hillCam(c);
  }
  camera.lookAt(c.target);
  shakeCam(dt);
  const fall = !p.grounded && !p.glide && !p.perch ? Math.max(0, -p.vel.y - 14) : 0;
  speedFov(dt, Math.hypot(p.vel.x, p.vel.z) + fall * 0.5, 10.5, p.dash ? 1 : 0);
}
// speed you can feel: the view widens and lines streak past the edges of the screen
const speedEl = $('speedFx');
function speedFov(dt, sp, from, boost) {
  const k = clamp((sp - from) / 14, 0, 1);
  const kick = abil && abil.zoom ? 0 : k * 11 + boost * 5;
  const fw = (abil ? abil.fov(60) : 60) + kick;
  if (Math.abs(camera.fov - fw) > 0.05) { camera.fov = damp(camera.fov, fw, 5, dt); camera.updateProjectionMatrix(); }
  const o = clamp(k * 0.75 + boost * 0.3, 0, 0.85);
  game.spdO = damp(game.spdO || 0, o, 6, dt);
  const v = game.spdO < 0.03 ? '0' : game.spdO.toFixed(2);
  if (v !== game.spdV) { game.spdV = v; speedEl.style.opacity = v; }
}
// a short jolt (a hard landing, a crash, an explosion nearby)
game.shake = (k) => { game.shakeK = Math.max(game.shakeK || 0, k); };
function shakeCam(dt) {
  const k = game.shakeK || 0; if (k < 0.002) return;
  game.shakeK = k * Math.exp(-dt * 5.5);
  camera.rotation.x += (Math.random() - 0.5) * k * 0.05; camera.rotation.y += (Math.random() - 0.5) * k * 0.05;
  camera.position.y += (Math.random() - 0.5) * k * 0.15;
}
// the camera never dips into a hillside: it rides up over the slope behind you
function hillCam(c) {
  const t = terrainAt(camera.position.x, camera.position.z, Math.max(camera.position.y, c.target.y));
  if (t > -Infinity && camera.position.y < t + 0.6) camera.position.y = t + 0.6;
}

// ------------------------------------------------------------------ start screen
function swatches(id, list, key) {
  const box = $(id); box.textContent = '';
  for (const it of list) {
    const hex = Array.isArray(it) ? it[0] : it, price = Array.isArray(it) ? it[1] : 0;
    if (price > 0 && !G.save.owned.includes(key + hex)) continue;
    const b = document.createElement('button'); b.style.background = hex; b.setAttribute('aria-label', hex);
    b.classList.toggle('on', G.save.look[key] === hex);
    b.addEventListener('click', () => { G.save.look[key] = hex; game.applyLook(); swatches(id, list, key); Audio.init(); Audio.play('click'); });
    box.appendChild(b);
  }
}
function startGame() {
  Audio.init(); Audio.setEnabled(G.save.settings.sound);
  $('start').classList.add('hidden'); $('hud').classList.remove('hidden');
  G.state = 'play';
  game.cam.yaw = player.facing + PI; game.cam.target.set(player.pos.x, 1.45, player.pos.z);
  missions.start(G.zone, 4);
  Audio.ambient(G.zone.def.amb || G.zone.def.id);
  UI.setMoney(G.save.money);
  UI.toast('به ' + ZONES[G.zoneIndex].name + ' خوش آمدی! بی‌سیم را گوش کن، ماموریت اول در راه است.', 'radio', 'سرکارگر', 6000);
  if (!coarse) UI.toast('حرکت با WASD، چرخاندن دوربین با کشیدن موس. دکمه دویدن را بزن تا رنگین‌کمانی شود!', '', null, 8000);
  else UI.toast('با انگشت چپ راه برو، با کشیدن صفحه دوربین را بچرخان. دکمه دویدن را بزن تا رنگین‌کمانی شود!', '', null, 8000);
  UI.el.fps.classList.toggle('hidden', !G.save.settings.fps);
  abil.renderBar(); UI.el.hud.classList.toggle('abil', !$('abBar').classList.contains('hidden'));
  game.prog.start();
  if ((G.save.settings.radio ?? -1) >= 0) { Audio.radio(G.save.settings.radio); $('radioBtn').classList.add('on'); }
  G.saveNow();
}

// ------------------------------------------------------------------ boot
async function boot() {
  loadMsg.textContent = 'ساخت بافت‌ها و مواد...';
  try { await Promise.race([document.fonts.load('800 40px Vazirmatn'), new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* fallback font */ }
  await new Promise((r) => setTimeout(r, 0));
  makeTextures(); initMaterials(); initSurface(T.noise);
  env = new Environment(scene, renderer); G.env = env;
  env.setShadowQuality(G.quality);
  initFX(scene);
  gfx.build(QL[G.quality].post);
  applyPR();
  highway = new Highway(scene); game.highway = highway;
  const keepLight = new THREE.PointLight(0xffffff, 0, 1); keepLight.position.set(0, -50, 0); highway.group.add(keepLight); // keeps the light count constant
  UI.init(game);
  game.ach = new Achievements(UI);
  missions = new Missions(UI); game.missions = missions;
  trip = new Trip(game); G.trip = trip; game.trip = trip; game.zones = ZONES;
  player = new Player(playerLook()); G.player = player;
  G.ui = UI;
  fires = new Fires(); game.fires = fires;
  weather = new Weather(scene, env); game.weather = weather;
  scene.add(player.root);
  dog = new Dog(scene); game.dog = dog; dogUi();
  sky = new Sky(scene, env); game.sky = sky;
  abil = new Abilities(scene, game); game.abil = abil; player.ab = abil;
  game.prog = new Progress(UI, game);
  game.tricks = new Tricks(UI, game);
  game.props = new Props(game);
  game.garage = new Garage(UI); carParts(PlayerCar);
  game.skids = new Skids(scene);
  game.wardrobe = new Wardrobe(scene, UI);
  game.drone = new Drone(scene, game);
  game.wild = new Wild(scene, env, weather);
  photo = new PhotoMode({
    camera, renderer, gfx, env, cam: game.cam, achieve: (id) => game.achieve(id),
    // a sharper picture for the shutter: render once at a higher resolution, read it, go back
    hiRes(fn) {
      const px = innerWidth * innerHeight, want = Math.max(pixelRatio, Math.min(2, Math.max(devicePixelRatio || 1, 1.25), Math.sqrt(4.5e6 / px)));
      renderer.setPixelRatio(want); gfx.resize(); if (FX.smoke) fxScale(innerHeight * want, camera.fov);
      try { gfx.render(0, env.wet || 0); fn(); } finally { applyPR(); }
    },
  });
  game.photo = photo;
  loadMsg.textContent = 'ساخت ' + ZONES[G.save.zone].name + '...';
  await new Promise((r) => setTimeout(r, 0));
  game.enterZone(G.save.zone);
  env.setTime(G.save.settings.daynight ? G.save.hours : 10);
  UI.setMoney(G.save.money); UI.rank(); UI.syncSettings(); UI.energy(G.save.energy ?? 100);
  swatches('cHelmet', HELMETS, 'helmet'); swatches('cVest', VESTS, 'vest'); swatches('cSkin', SKINS, 'skin');
  // warm up shaders so the first frames are smooth
  loadMsg.textContent = 'آماده‌سازی سایه‌ها و نورها...';
  await new Promise((r) => setTimeout(r, 0));
  updateCamera(0.016);
  try { renderer.compile(scene, camera); } catch (e) { /* older drivers */ }
  const go = $('goBtn');
  go.disabled = false; go.textContent = fresh ? 'شروع کار' : 'ادامه کار';
  if (!fresh) { $('newBtn').classList.remove('hidden'); loadMsg.textContent = 'پول: ' + faNum(G.save.money) + ' سکه، ' + faNum(G.save.stats.missions || 0) + ' ماموریت انجام شده'; }
  else loadMsg.textContent = 'رنگ لباست را انتخاب کن و وارد صنعت‌شهر شو.';
  go.addEventListener('click', startGame);
  $('newBtn').addEventListener('click', (e) => game.confirmTap(e.currentTarget, 'مطمئنی؟ دوباره بزن', () => { game.resetSave(); $('newBtn').classList.add('hidden'); go.textContent = 'شروع کار'; loadMsg.textContent = 'رنگ لباست را انتخاب کن و وارد صنعت‌شهر شو.'; }));
  window.__ready = true;
  last = performance.now();
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ main loop
let last = 0, fpsAcc = 0, fpsN = 0, fpsShow = 0, slowAcc = 0, fastAcc = 0, timeAcc = 0, saveAcc = 0, mapAcc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; last = now;
  if (!(dt > 0)) dt = 0.016;
  const rawDt = dt;
  dt = Math.min(dt, 0.05);
  G.dt = dt; G.frame++;
  const frozen = !!(photo && photo.frozen());
  const ts = abil ? abil.timeScale : 1;
  if (!G.paused && !frozen) { G.t += dt * ts; simulate(dt * ts, dt); }
  if (photo && photo.on && !G.paused) {
    const up = ((keys.Space || keys.KeyE) ? 1 : 0) - ((keys.ShiftLeft || keys.ShiftRight || keys.KeyQ) ? 1 : 0);
    photo.update(dt, readInput(), up);
  }
  if (G.state === 'play' && !G.paused && game.ach) game.ach.update(dt);
  builder.thumbs.pump(G.paused ? 4 : 1);
  updateCamera(dt);
  if (!G.paused && !frozen) { weather.update(dt * ts, camera.position); sky.update(dt * ts, camera.position); }
  const tgt = photo && photo.on ? photo.target : trip.state === 'travel' && G.vehicle ? G.vehicle.group.position : player.drive || player.seated || player.seq ? player.pos : player.root.position;
  // indoors: a roof within a hall's height over the player's head
  if (!G.paused && (game.inT = (game.inT || 0) + dt) > 0.2) { game.inT = 0; const pp = player.pos; env.indoor = !p_trav() && (underRoof(pp.x, pp.y, pp.z) || ceilingAbove(pp.x, pp.y + 1.9, pp.z) < pp.y + 17); }
  env.update(frozen ? 0 : dt, tgt, camera.position);
  renderer.info.reset();
  // who stands in the grass: the player (or what they drive) and the nearest workers
  feet.length = 0;
  { const p = player.pos; feet.push([p.x, p.y, p.z, player.drive ? 1.7 : 0.62]); for (const w of G.npcs) { if (feet.length > 3) break; if (Math.abs(w.pos.x - p.x) < 12 && Math.abs(w.pos.z - p.z) < 12) feet.push([w.pos.x, w.pos.y, w.pos.z, 0.55]); } }
  G.steps.update(dt);
  grass.update(camera, feet);
  gfx.render(dt, env.wet || 0);
  // frame pacing: adapt resolution so motion stays smooth
  fpsAcc += rawDt; fpsN++;
  if (fpsAcc >= 1) {
    const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
    if (G.save.settings.fps) UI.el.fps.textContent = fps.toFixed(0) + ' fps · ' + pixelRatio.toFixed(2) + 'x · ' + renderer.info.render.calls + ' dc';
    const cap = prCap(G.quality), floor = G.qAuto ? Math.min(QL[G.quality].prMin, cap) : 0.7;
    if (fps < 48) { slowAcc++; fastAcc = 0; } else if (fps > 58) { fastAcc++; slowAcc = 0; } else { slowAcc = fastAcc = 0; }
    if (slowAcc >= 2 && pixelRatio > floor) { pixelRatio = Math.max(floor, pixelRatio - 0.15); applyPR(); slowAcc = 0; }
    if (fastAcc >= 4 && pixelRatio < cap) { pixelRatio = Math.min(cap, pixelRatio + 0.1); applyPR(); fastAcc = 0; }
    if (G.qAuto && !G.paused) autoLevel(fps, pixelRatio <= floor + 0.01, pixelRatio >= cap - 0.01);
  }
}
const p_trav = () => trip.state === 'travel';
function underRoof(x, y, z) {
  for (const r of G.roofs || []) {
    if (r.y < y + 1.6 || r.y > y + 17) continue;
    const dx = x - r.x, dz = z - r.z, lx = dx * r.c - dz * r.s, lz = dx * r.s + dz * r.c;
    if (Math.abs(lx) < r.hx - 0.4 && Math.abs(lz) < r.hz - 0.4) return true;
  }
  return false;
}
// auto quality: a level down when even the lowest resolution of this level is too slow,
// a level up (at most one above the device guess) after a long smooth run at full resolution
function autoLevel(fps, atFloor, atCap) {
  game.qT = (game.qT || 0) + 1; game.qUpBlock = Math.max(0, (game.qUpBlock || 0) - 1);
  const i = LEVELS.indexOf(G.quality);
  game.qSlow = fps < 36 && atFloor ? (game.qSlow || 0) + 1 : 0;
  game.qFast = fps > 57 && atCap ? (game.qFast || 0) + 1 : 0;
  let to = null;
  if (game.qSlow >= 3 && i > 0) { to = LEVELS[i - 1]; game.qUpBlock = 120; }
  else if (game.qFast >= 15 && !game.qUpBlock && i < Math.min(3, LEVELS.indexOf(G.qBase) + 1)) { to = LEVELS[i + 1]; game.qUpBlock = 45; }
  if (!to) return;
  game.qSlow = game.qFast = 0;
  applyLevel(to);
  UI.toast('کیفیت خودکار: ' + LEVEL_FA[to], 'info', null, 2200);
}
function simulate(dt, rdt = dt) {
  const p = player;
  // ---- player
  const inp = G.state === 'play' && !UI.anyOpen() && !(photo && photo.on) ? readInput() : { x: 0, y: 0 };
  // flying the drone: the stick moves the drone, the worker waits
  const Dr = game.drone, dOn = !!(Dr && Dr.on);
  const pin = dOn ? { x: 0, y: 0 } : inp;
  p.fly = builder.active && builder.fly && !p.drive ? (builder.lockMove ? 0 : ((keys.Space || hold.fup) ? 1 : 0) - ((keys.ShiftLeft || keys.ShiftRight || hold.fdown) ? 1 : 0)) : null;
  builder.holdKey = builder.active && !UI.anyOpen() && !!(keys.KeyE || keys.Enter);
  if (p.drive && p.drive.air) p.drive.ctl = { x: inp.x, y: inp.y, up: !!(keys.Space || keys.KeyR || hold.up), down: !!(keys.ShiftLeft || keys.ShiftRight || keys.KeyC || keys.KeyF || hold.down), brake: !!(keys.KeyQ || hold.brake) };
  else if (p.drive) p.drive.ctl = { x: inp.x, y: inp.y, up: !!(keys.KeyR || hold.up), down: !!(keys.KeyF || hold.down), brake: !!(keys.Space || hold.brake) };
  else { p.jetHold = !dOn && !!(keys.Space || hold.fup) && !(photo && photo.on) && !UI.anyOpen(); }
  if (!p.drive) p.update(dt, pin, game.cam.yaw, (t) => (t.onDone ? t.onDone(p) : missions.workDone(t, p)));
  if (p.seq || p.seated) p.root.getWorldPosition(p.pos);
  abil.update(dt, rdt, p, game.cam.yaw);
  if (Dr) {
    const open = G.state === 'play' && !UI.anyOpen() && !(photo && photo.on);
    const up = open ? ((keys.Space || hold.up || hold.fup) ? 1 : 0) - ((keys.ShiftLeft || keys.ShiftRight || hold.down || hold.fdown) ? 1 : 0) : 0;
    Dr.update(dt, inp, up, game.cam.yaw);
  }
  game.tricks.update(dt, p);
  game.wardrobe.update(dt, p);
  // the put-back button only while carrying on foot
  const carrying = p.carry.n > 0 && !p.drive && !p.seated && !p.seq;
  if (carrying !== game.carryUi) { game.carryUi = carrying; UI.el.hud.classList.toggle('carrying', carrying); }
  if (dog) dog.update(dt, p);
  // ---- coworkers
  for (let i = 0; i < G.npcs.length; i++) G.npcs[i].update(dt, p);
  if (G.state === 'play') {
    game.newJobT -= dt;
    if (game.newJobT <= 0) {
      game.newJobT = rand(50, 90);
      const free = G.npcs.filter((w) => !w.vehicle && !w.seq && !w.seated && w.job);
      if (free.length) { const w = pick(free); game.assignJob(w); w.say('ماموریت جدید: ' + w.job.title); }
    }
  }
  // ---- transport
  trip.update(dt);
  keepInside(dt);
  tunnels();
  // ---- zone animation and effects
  const K = G.zone;
  if (K && K.group.visible) { for (const f of K.anim) f(dt, G.t); if (K.tick && G.state === 'play') K.tick(dt, p); game.props.update(dt, p); }
  game.wild.update(dt, p);
  builder.update(dt, p);
  // ---- energy: work and running use it up; food, water and sleep in the city bring it back
  if (G.state === 'play' && !p.seated && !p.seq) {
    const e0 = G.save.energy ?? 100, busy = p.work || Math.hypot(p.vel.x, p.vel.z) > 4.5;
    const e = Math.max(0, e0 - dt * (0.022 + (busy ? 0.03 : 0)));
    G.save.energy = e;
    if (e0 >= 25 && e < 25) UI.toast('انرژی‌ات کم شده. در شهر از فروشگاه خوراکی بخر، در خانه‌ات غذا بپز یا بخواب.', 'warn', 'انرژی', 5200);
    if (e0 >= 10 && e < 10) UI.toast('خیلی خسته‌ای و آهسته راه می‌روی! برو شهر: غذا، آب یا خواب.', 'warn', 'انرژی', 5200);
    game.enAcc = (game.enAcc || 0) + dt; if (game.enAcc > 0.5) { game.enAcc = 0; UI.energy(e); }
  }
  updateEmitters(dt, p.pos.x, p.pos.z);
  FX.smoke.update(dt); FX.add.update(dt);
  // ---- day / night
  timeAcc += dt;
  if (timeAcc > 0.25) {
    if (G.save.settings.daynight) G.save.hours = (G.save.hours + timeAcc / 60) % 24; else G.save.hours = 10;
    env.setTime(G.save.hours); UI.clock(G.save.hours); timeAcc = 0;
  }
  if (G.state !== 'play') return;
  // ---- missions + HUD
  if (K && K.group.visible) missions.update(dt, p);
  fires.update(dt, p);
  const a = currentAction();
  UI.action(a ? a.label : null);
  UI.ring(p.work ? clamp(p.work.t / p.work.dur, 0, 1) : null);
  let tg = null;
  const v = G.vehicle;
  if (v && v.parked && trip.state === 'boarding' && !trip.declined && !trip.playerInside) { const e = v.entry[0]; v.toWorld(e[0], 1.2, e[2], _l); tg = { x: _l.x, y: 1.2, z: _l.z, d: Math.hypot(_l.x - p.pos.x, _l.z - p.pos.z) }; }
  else if (K && K.group.visible && !p.seated) tg = (p.drive && p.drive.target && p.drive.target()) || fires.target(p) || missions.targets(p)[0] || null;
  UI.edge(tg && tg.d > 2.5 ? tg : null, camera);
  mapAcc += dt;
  if (mapAcc > 1 / 30) { mapAcc = 0; if (K && K.group.visible) UI.drawMap(p, game.cam.yaw, missions, G.npcs, v); }
  if (p.drive && p.drive.air && (game.fhT = (game.fhT || 0) + dt) > 0.1) { game.fhT = 0; UI.flyHud(p.drive); }
  if ((game.jfT = (game.jfT || 0) + dt) > 0.08) {
    game.jfT = 0; const J = p.jet, show = !!(J && (G.save.tools.jetpack || 0) > 0 && !p.drive && !p.seated && (J.on > 0.05 || J.fuel < 0.995));
    if (show !== game.jfShow) { game.jfShow = show; jetEl.classList.toggle('hidden', !show); }
    if (show) { jfBar.style.width = (J.fuel * 100).toFixed(1) + '%'; jetEl.classList.toggle('low', J.fuel < 0.22); }
  }
  if ((game.abT = (game.abT || 0) + rdt) > 0.12) {
    game.abT = 0;
    const st = { glider: !!p.glide, hover: !!p.hover, binoc: abil.zoom, slowmo: abil.slowT > 0, dash: !!(p.dash || p.slide), drone: dOn }, cd = { grapple: abil.cd.grapple > 0, slowmo: abil.cd.slowmo > 0 && !(abil.slowT > 0), dash: abil.cd.dash > 0 };
    for (const k of ['glider', 'grapple', 'hover', 'slowmo', 'binoc', 'dash', 'drone']) { const b = document.getElementById('ab_' + k); if (b) { b.classList.toggle('on', !!st[k]); b.classList.toggle('cd', !!cd[k]); } }
    const D = p.drive; if (D && (D.kind === 'car' || D.kind === 'bike')) nitBtn.style.setProperty('--k', (D.nCharge ?? 1).toFixed(2));
  }
  saveAcc += dt; if (saveAcc > 15) { saveAcc = 0; G.saveNow(); }
}
const nitBtn = $('nitBar');

const jetEl = $('jetFuel'), jfBar = $('jfBar');
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  gfx.resize();
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  applyPR();
});
addEventListener('pagehide', () => G.saveNow());
document.addEventListener('visibilitychange', () => { if (document.hidden) G.saveNow(); last = performance.now(); });
game.step = (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) { G.t += dt; simulate(dt); sky.update(dt, camera.position); } updateCamera(dt); };
game.act = act; game.currentAction = () => currentAction();
// Android back button (the APK wrapper calls this): close a window, else ask for a second press to quit
let backT = -9;
window.__back = () => {
  if (photo && photo.on) { if (!$('phPrev').classList.contains('hidden')) $('phPrev').classList.add('hidden'); else photo.exit(); return 'handled'; }
  if (UI.anyOpen()) { for (const m of ['shop', 'zmap', 'settings', 'jobs', 'bcat', 'bshop', 'ach', 'daily']) UI.close(m); return 'handled'; }
  if (!$('emotes').classList.contains('hidden')) { $('emotes').classList.add('hidden'); return 'handled'; }
  if (game.drone && game.drone.on) { game.drone.recall(); return 'handled'; }
  const now = performance.now();
  if (now - backT < 2200) { G.saveNow(); return 'exit'; }
  backT = now; G.saveNow();
  UI.toast('برای خروج، دوباره دکمه برگشت را بزن.', '', null, 2200);
  return 'handled';
};
window.__game = { G, game, builder, get player() { return player; }, get trip() { return trip; }, get missions() { return missions; } };

boot().catch((e) => { console.error(e); loadMsg.textContent = 'خطا: ' + e.message; });
