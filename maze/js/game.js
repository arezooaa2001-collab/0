// game.js — renderer, input (mouse, keys, touch), camera, shooting, level flow, HUD, menus
'use strict';
{
const $ = id => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches;
const SAVE_KEY = 'darkMaze.save.v1';
let save = { max: 1, sound: true, sens: 1, quality: isTouch ? 'low' : 'high', best: {}, coins: 0, up: {}, outfit: 'teal', owned: ['teal'], stars: {}, vib: true, wpn: 0,
  supers: ['nova'], superSel: 'nova', stat: {}, ach: [], mis: {}, wheelDay: '', bonus: {}, arenaBest: 0,
  guns: [], wup: {}, skins: ['base'], wskin: {}, story: 1, sstars: {}, lb: {}, name: '', xp: 0, autoFire: isTouch, timedBest: 0,
  ammo: {}, ammoGiven: [], ammoInit: false, bombGift: false, team: { own: [], off: [], lv: {} } };
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && typeof s === 'object') save = Object.assign(save, s); } catch (e) { }
const store = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { } };
save.max = clamp(save.max | 0 || 1, 1, MAX_LEVEL); save.coins = Math.max(0, save.coins | 0);
for (const k of ['up', 'stars', 'best', 'stat', 'mis', 'bonus']) if (!save[k] || typeof save[k] !== 'object') save[k] = {};
if (!Array.isArray(save.owned)) save.owned = ['teal'];
if (!Array.isArray(save.ach)) save.ach = [];
if (!Array.isArray(save.supers) || !save.supers.includes('nova')) save.supers = ['nova'].concat(Array.isArray(save.supers) ? save.supers : []);
if (!SUPERS.some(x => x.id === save.superSel) || !save.supers.includes(save.superSel)) save.superSel = 'nova';
save.arenaBest = Math.max(0, save.arenaBest | 0);
// v6 save fields: bought guns, per-gun upgrades and skins, story progress, leaderboards, rank
for (const k of ['wup', 'wskin', 'sstars', 'lb']) if (!save[k] || typeof save[k] !== 'object' || Array.isArray(save[k])) save[k] = {};
if (!Array.isArray(save.guns)) save.guns = []; save.guns = save.guns.filter(id => WEAPONS.some(w => w.buy && w.id === id));
if (!Array.isArray(save.skins)) save.skins = ['base']; if (!save.skins.includes('base')) save.skins.unshift('base');
save.story = clamp(save.story | 0 || 1, 1, STORY_N + 1); save.xp = Math.max(0, +save.xp || 0); save.timedBest = Math.max(0, save.timedBest | 0);
for (const m of ['arena', 'timed']) if (!Array.isArray(save.lb[m])) save.lb[m] = [];
if (typeof save.name !== 'string') save.name = ''; if (save.stairs !== 'auto') save.stairs = 'walk'; save.autoFire = save.autoFire === undefined ? isTouch : !!save.autoFire;
if (!WEAPONS[save.wpn | 0]) save.wpn = 0;
// v7 new modes: how far you got in each, and the stars per stage
for (const k of ['mstage', 'mstars']) if (!save[k] || typeof save[k] !== 'object' || Array.isArray(save[k])) save[k] = {};
if (!REV_FORMS.some(f => f.id === save.revForm)) save.revForm = 'slime';
// v7: the one-time choice at the creature table (how many creatures, how strong) for a single level
if (!save.custom || typeof save.custom !== 'object' || !(save.custom.L > 0)) save.custom = null; save.customUsed = !!save.customUsed || !!save.custom;
if (isTouch) document.body.classList.add('touch');
const up = id => save.up[id] | 0;
const buzz = ms => { if (save.vib && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) { } };
const owns = w => w.gift ? (save.ammo.bomb | 0) > 0 : w.buy ? save.guns.includes(w.id) : w.unlock <= Math.max(G.L, save.max);
const weaponOpen = i => hero.hasGun && !!WEAPONS[i] && owns(WEAPONS[i]);
const wl = (w, k) => (save.wup[w.id] && save.wup[w.id][k]) | 0;   // per-gun workshop level
const magOf = w => Math.round(w.mag * (1 + 0.2 * up('mag')) * (1 + 0.2 * wl(w, 'm')));
// v7 ammo: every gun keeps a stock of rounds bought in the workshop (the loaded magazine is part of it)
if (!save.ammo || typeof save.ammo !== 'object' || Array.isArray(save.ammo)) save.ammo = {};
for (const w of WEAPONS) save.ammo[w.id] = Math.max(0, save.ammo[w.id] | 0);
if (!Array.isArray(save.ammoGiven)) save.ammoGiven = []; save.bombGift = !!save.bombGift;
if (!save.ammoInit) { // first start of this version: a starter stock for every gun you already have
  for (const w of WEAPONS) if (!w.gift && (w.buy ? save.guns.includes(w.id) : w.unlock <= save.max)) { save.ammo[w.id] += w.mag * (w.id === 'blaster' ? 25 : 6); save.ammoGiven.push(w.id); }
  save.ammoInit = true;
}
if (!save.team || typeof save.team !== 'object') save.team = { own: [], off: [], lv: {} };
for (const k of ['own', 'off']) if (!Array.isArray(save.team[k])) save.team[k] = []; if (!save.team.lv || typeof save.team.lv !== 'object') save.team.lv = {};
save.team.own = save.team.own.filter(id => TEAM.some(t => t.id === id));
const activeTeam = () => TEAM.filter(t => save.team.own.includes(t.id) && !save.team.off.includes(t.id)).map(t => ({ spec: t, lv: save.team.lv[t.id] | 0 }));
const ammoOf = w => save.ammo[w.id] | 0;
const magCost = w => Math.max(1, Math.round(AMMO_PRICE[w.id] * magOf(w)));
function spendAmmo(w, n) { save.ammo[w.id] = Math.max(0, ammoOf(w) - (n || 1)); G.ammoDirty = true; }
const skinOf = w => SKINS.find(k => k.id === save.wskin[w.id] && save.skins.includes(k.id)) || SKINS[0];
const dashCdOf = () => 1.7 * (1 - 0.14 * up('dash')) * (G.boots > 0 ? 0.5 : 1);

// ------------------------------------------------------------------ renderer
const canvas = $('c');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' }); }
catch (e) { $('loadTxt').textContent = 'مرورگر تو از WebGL پشتیبانی نمی‌کند؛ بازی اجرا نمی‌شود.'; throw e; }
renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;   // only the flashlight casts shadows, and only on the high setting
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 500);
let flameScale = 600, baseFov = 62, prScale = 1;
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.max(0.5, Math.min(devicePixelRatio || 1, save.quality === 'high' ? 1.75 : 1.25) * prScale)); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = baseFov = w < h ? 74 : 62; camera.updateProjectionMatrix();
  flameScale = h * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
  setPointScale(flameScale);
}
// glowing point sprites (flames, sparkles, weather) size themselves from the picture height
function setPointScale(v) { if (World.flamePts) World.flamePts.uni.scale.value = v; if (World.tableFlames) World.tableFlames.uni.scale.value = v; sparkles.uni.scale.value = v; weather.setScale(v); mist.u.scale.value = v; flashlight.du.scale.value = v; }

// ------------------------------------------------------------------ actors
const hero = new Hero(); scene.add(hero.root); const heroBlob = softShadow(); heroBlob.scale.setScalar(0.42); scene.add(heroBlob); hero.onStep = run => { Sound.step2(run, G.cfg ? G.cfg.theme.floorK : 'flag'); // v7: a little dust kicks up when you run
  if (run && G.cfg && hero.pos.y < 0.05 && !G.cfg.theme.sky && G.state === 'play') puffs.puff(new V3(hero.pos.x - hero.vel.x * 0.05, 0.06, hero.pos.z - hero.vel.z * 0.05), (G.cfg.theme.floor && G.cfg.theme.floor[0]) || '#a89a88', 0.28); };
const gunMesh = buildGun(); hero.gun = gunMesh;
const sparkles = new Sparkles(scene, 1400), zaps = new Zaps(scene);
const muzzle = new THREE.PointLight('#6ff6ff', 0, 9, 2); scene.add(muzzle);
const lantern = new THREE.PointLight('#ffd9a8', 0.9, 8, 2); scene.add(lantern);
const boltGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6); boltGeo.rotateX(Math.PI / 2);
const glowGeo = new THREE.CylinderGeometry(0.1, 0.1, 1.2, 6); glowGeo.rotateX(Math.PI / 2);
const boltMat = [new THREE.MeshBasicMaterial({ color: '#9ffcff', toneMapped: false }), new THREE.MeshBasicMaterial({ color: '#ffe68a', toneMapped: false })];
const glowMat = [new THREE.MeshBasicMaterial({ color: '#4ff0ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), new THREE.MeshBasicMaterial({ color: '#ffc04a', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })];
const koStars = new THREE.Group(); for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), new THREE.MeshBasicMaterial({ color: '#ffe36b', toneMapped: false })); koStars.add(s); } koStars.visible = false; scene.add(koStars);
const bolts = [], pickups = [], chests = [], booms = [];
const gunParts = buildWeaponParts(gunMesh);
const coins = new Coins(scene), nums = new FloatNums($('nums'), camera), weather = new Weather(scene);
const drone = buildDrone(); drone.g.visible = false; scene.add(drone.g);
const shieldFx = buildShieldBubble(); shieldFx.visible = false; scene.add(shieldFx);
// v6 effects
const flashlight = new Flashlight(scene), mist = new Mist(scene), drips = new Drips(scene), casings = new Casings(scene), confetti = new Confetti(scene, 700);
const puffs = new Puffs(scene), mflash = new MuzzleFlash(scene), tracers = new Tracers(scene);
const UP = new V3(0, 1, 0);
const cams = new CamSystem(renderer, scene, { scale: v => setPointScale(v), baseScale: () => flameScale, hero, chests, exitOpen: () => G.exitOpen });
// projectile looks per weapon (cached), gold while the double-power star is active
const LOOKS = {};
function boltLook(id, power) {
  const k = id + (power ? '*' : ''); if (LOOKS[k]) return LOOKS[k];
  const w = id === 'drone' ? DRONE_SHOT : id === 'meteor' ? METEOR : WEAPONS.find(x => x.id === id), col = power ? '#ffe68a' : w.col, gl = power ? '#ffc04a' : w.glow;
  const cyl = (r, l) => { const g = new THREE.CylinderGeometry(r, r, l, 6); g.rotateX(Math.PI / 2); return g; };
  const shapes = { blaster: [boltGeo, glowGeo], drone: [cyl(0.022, 0.5), cyl(0.065, 0.7)], laser: [cyl(0.016, 1.5), cyl(0.05, 1.7)],
    spread: [(() => { const g = new THREE.SphereGeometry(0.055, 8, 6); g.scale(1, 1, 2.4); return g; })(), new THREE.SphereGeometry(0.14, 8, 6)],
    bubble: [new THREE.SphereGeometry(0.17, 16, 12), new THREE.SphereGeometry(0.3, 12, 8)],
    disc: [new THREE.CylinderGeometry(0.17, 0.17, 0.035, 22), (() => { const g = new THREE.TorusGeometry(0.2, 0.06, 6, 24); g.rotateX(Math.PI / 2); return g; })()],
    meteor: [new THREE.IcosahedronGeometry(0.19, 1), new THREE.SphereGeometry(0.46, 12, 8)],
    water: [(() => { const g = new THREE.SphereGeometry(0.06, 8, 6); g.scale(1, 1, 2.2); return g; })(), new THREE.SphereGeometry(0.11, 8, 6)],
    bshot: [new THREE.SphereGeometry(0.1, 12, 10), new THREE.SphereGeometry(0.17, 10, 8)],
    confetti: [new THREE.IcosahedronGeometry(0.13, 0), new THREE.SphereGeometry(0.24, 10, 8)],
    icegun: [(() => { const g = new THREE.OctahedronGeometry(0.07); g.scale(1, 1, 2.6); return g; })(), (() => { const g = new THREE.SphereGeometry(0.12, 8, 6); g.scale(1, 1, 2.2); return g; })()],
    bomb: [new THREE.SphereGeometry(0.12, 12, 10), new THREE.SphereGeometry(0.26, 10, 8)] }[id] || [boltGeo, glowGeo];
  const core = id === 'bubble' || id === 'bshot' || id === 'water' ? new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, toneMapped: false }) : new THREE.MeshBasicMaterial({ color: col, toneMapped: false });
  return (LOOKS[k] = { geo: shapes[0], ggeo: shapes[1], mat: core, gmat: new THREE.MeshBasicMaterial({ color: gl, transparent: true, opacity: id === 'bubble' || id === 'bshot' ? 0.3 : id === 'meteor' ? 0.6 : 0.38, blending: THREE.AdditiveBlending, depthWrite: false }) });
}
const boomGeo = new THREE.RingGeometry(0.85, 1, 40); boomGeo.rotateX(-Math.PI / 2);

// ------------------------------------------------------------------ state
const G = { state: 'loading', L: 1, cfg: null, hp: 100, maxHp: 100, ammo: 16, mag: 16, reloadT: 0, fireCd: 0, power: 0, kills: 0, score: 0, time: 0, inv: 0,
  firing: false, aimHold: 0, explored: null, flow: null, flowT: 0, exitOpen: false, exitFlow: null, camYaw: 0, camPitch: -0.1, cine: null, cineW: 0, cineLast: null,
  auto: null, introT: 0, shake: 0, interact: null, camDist: 3.1, hintT: 0, run: false, readShown: false, mapT: 0, exitWarnT: 0,
  wi: 0, ammoW: [], coinsGot: 0, combo: 0, comboT: 0, dashT: 0, dashCd: 0, dashV: new V3(), shield: 0, boots: 0, triple: 0, slow: 0, hitStop: 0, fovKick: 0,
  dmgTaken: 0, droneCd: 1, droneT: null, droneScan: 0, wheelT: 0, newWeapon: null, flash: 0,
  floor: 0, floors: 1, par: 0, climb: null, arrive: null, padCd: 0, padLock: null, floorStart: null,
  super: 0, freezeT: 0, meteors: [], key: false, ms: newTally(), missions: [], misRun: new Set(), lastW: 'blaster', mode: 'level', wave: 0, waveT: 0, waveWait: false, kills0: 0,
  vy: 0, hj: false, hjCd: 0, airMax: 0, shockCd: 0, radar: 0, lamp: 0, skey: false, lockT: 0, timeLeft: 0, spawnT: 0, tk: 0, tcfg: null, goldenDone: false,
  zoom: 0, scopeHold: false, touchScope: false, fireOnce: false, autoT: 0, aimOn: false, aimDist: 20, sprintT: 0, breathT: 0, callT: 6, alertT: 0, clinkT: 0, dripRate: 0, beamAcc: 0, beamN: 0, skillKey: '' };
let time = 0, last = performance.now();
const keys = {};
const playing = () => G.state === 'play';

// ------------------------------------------------------------------ UI helpers
let toastTimer = 0;
function toast(msg, sec) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), (sec || 3.5) * 1000); }
function banner(a, b) { $('bannerT').textContent = a; $('bannerS').textContent = b; $('banner').classList.add('show'); setTimeout(() => $('banner').classList.remove('show'), 2600); }
let shoutTimer = 0, popTimer = 0;
function shout(msg) { const s = $('shout'); s.textContent = msg; s.classList.add('show'); clearTimeout(shoutTimer); shoutTimer = setTimeout(() => s.classList.remove('show'), 1300); }
function weaponPop(msg) { const s = $('wpnPop'); s.textContent = msg; s.classList.add('show'); clearTimeout(popTimer); popTimer = setTimeout(() => s.classList.remove('show'), 1100); }
const overlays = ['menu', 'levels', 'pause', 'paperView', 'beastView', 'done', 'ko', 'loading', 'shop', 'camView', 'achView', 'wheelView', 'storyView', 'lbView', 'ammoOut', 'modesView', 'mdone'];
function show(id) { for (const o of overlays) $(o).classList.toggle('hidden', o !== id); const inGame = !['menu', 'levels', 'loading', 'shop', 'camView', 'achView', 'wheelView', 'storyView', 'lbView', 'ammoOut', 'modesView', 'mdone'].includes(id || '') && G.state !== 'menu';
  $('hud').classList.toggle('hidden', !inGame); $('touch').classList.toggle('hidden', !(isTouch && inGame && !id)); }
function lock() { if (isTouch) return; try { const p = canvas.requestPointerLock && canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
function unlock() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { } }
const fade = v => { $('fade').style.transition = ''; $('fade').style.opacity = v; };
const setFade = v => { const e = $('fade'); e.style.transition = 'none'; e.style.opacity = v.toFixed(3); };
const floorLabel = () => G.cfg.story ? G.cfg.name : G.floors > 1 ? 'طبقهٔ ' + fa(G.floor + 1) + ' از ' + fa(G.floors) + ' — ' + G.cfg.name : G.cfg.name;
const floorSecrets = () => { const L = G.L, F = G.floors, f = G.floor, v = f === vaultFloor(L, F), g = f === goldenFloor(L, F);
  return v && g ? ' این طبقه یک کلید طلایی، یک صندوق افسانه‌ای و یک موجود طلایی دارد!' : v ? ' در این طبقه یک کلید طلایی و یک صندوق افسانه‌ای پنهان است!' : g ? ' یک موجود طلایی هم این‌جا قایم شده.' : ''; };
const fmtTime = s => fa(Math.floor(s / 60)) + ':' + fa(String(Math.floor(s % 60)).padStart(2, '0'));

// ------------------------------------------------------------------ level build
function paperHTML(cfg) {
  const nm = t => CREATURES[t].name;
  let lv = '';
  if (cfg.story) lv = `<div class="lv"><b>${cfg.name}</b><br>${storyWorld(cfg.story).intro}<br>${cfg.boss ? 'در این مرحله <b>غول بزرگ</b> کلید را دارد: شکستش بده تا کلید را بیندازد.' : 'کلید مرحله جایی در این هزارتو است. پیدایش کن تا قفل در خروج باز شود.'}<br>ساکنان: ${cfg.types.map(nm).join('، ')}</div>`;
  else if (cfg.timed) lv = `<div class="lv"><b>حالت زمان‌دار</b><br>سه دقیقه وقت داری تا هر چند موجود که می‌توانی شکست بدهی. موجودات پشت سر هم از راه می‌رسند. رکوردت در جدول رکوردها ثبت می‌شود.</div>`;
  else if (cfg.arena) lv = `<div class="lv"><b>میدان بقا</b><br>موج‌های بی‌پایان. هر چند موج که دوام بیاوری در جدول رکوردها ثبت می‌شود.</div>`;
  else if (cfg.L > 1) lv = `<div class="lv"><b>مرحلهٔ ${fa(cfg.L)}: ${cfg.name}</b><br>ساکنان این بخش: ${cfg.types.map(nm).join('، ')}${cfg.newest.length ? `<br>موجود تازه: <b>${cfg.newest.map(nm).join('، ')}</b>` : ''}${cfg.floors > 1 ? `<br>این مرحله <b>${fa(cfg.floors)} طبقه</b> دارد و هر طبقه دنیای خودش را دارد.` : ''}${cfg.bossLevel ? `<br>یک <b>رئیس تاج‌دار</b> هم ${cfg.floors > 1 ? 'در آخرین طبقه' : 'جایی در این هزارتو'} منتظر توست.` : ''}</div>`;
  const k = isTouch;
  return `<button class="x" id="closePaperX" aria-label="بستن">×</button><h2>به هزارتوی تاریک خوش آمدی</h2>${lv}
  <p>مسافر عزیز، تو در دل یک هزارتوی بزرگ و تاریک بیدار شده‌ای. مشعل‌های روی دیوارها راهت را روشن می‌کنند.</p>
  <ol>
    <li>${cfg.L === 1 ? 'تفنگ نوری روی جعبهٔ چوبی جلوی تو است. اول آن را بردار؛ بدون آن نمی‌توانی از خودت دفاع کنی.' : 'تفنگ نوری همراه توست و با هر مرحله کمی قوی‌تر می‌شود.'}</li>
    <li>در تونل‌ها موجودات کوچک و بازیگوشی زندگی می‌کنند. هر بار که به آن‌ها شلیک کنی، در پایان به جرقه‌های رنگی تبدیل می‌شوند.</li>
    <li>بعضی موجودات از دور گلوله‌های نرم پرتاب می‌کنند؛ جا خالی بده!</li>
    <li>وقتی همهٔ موجودات یک مرحله شکست بخورند، دروازهٔ خروج روشن می‌شود. خودت را به آن برسان.</li>
    <li>جایزه‌ها: <b>قلب</b> جانت را پر می‌کند، <b>ستاره</b> قدرت شلیک را دو برابر می‌کند، <b>سپر آبی</b> از تو محافظت می‌کند، <b>صاعقهٔ سبز</b> سریع‌ترت می‌کند و <b>سه گوی بنفش</b> هر شلیک را سه‌تایی می‌کند.</li>
    <li><b>پرش</b>: ${k ? 'دکمهٔ «پرش»' : 'کلید <kbd>Space</kbd>'} را بزن. اگر در هوا دوباره بزنی، <b>پرش بلند</b> می‌کنی و موقع فرود زمین را می‌لرزانی. با پرش می‌توانی از روی موج زمین‌لرزهٔ رئیس‌ها و خرس تپل رد شوی. <b>ضربهٔ انفجاری</b> (${k ? 'دکمهٔ «ضربه»' : 'کلید <kbd>C</kbd>'}) موجودات دور و برت را عقب می‌زند و گیج می‌کند.</li>
    <li>جایزه‌های تازه: <b>جعبهٔ سلامت</b> (بیشتر جان می‌دهد)، <b>کفش سرعت</b>، <b>رادار</b> (همهٔ موجودات را روی نقشه نشان می‌دهد) و <b>چراغ‌قوهٔ قوی</b>. چراغ‌قوه‌ات را به هر طرف بگیری سایه‌ها روی دیوار حرکت می‌کنند؛ <b>آفتاب‌پرست نامرئی</b> را فقط با سایه‌اش یا با نور چراغ‌قوه می‌بینی.</li>
    <li>در <b>کارگاه</b> می‌توانی با سکه سلاح‌های تازه بخری: آب‌پاش، تفنگ لیزری، شاتگان حباب، تفنگ دوربین‌دار، نارنجک کنفتی و تفنگ یخ‌زن. هر سلاح ارتقای خودش (آسیب، سرعت شلیک، خشاب، سرعت پر کردن) و رنگ‌های مخصوص دارد.</li>
    <li>با پیشرفت در مرحله‌ها سلاح‌های تازه باز می‌شوند: تفنگ پخشی (مرحلهٔ ${fa(3)})، لیزر رگباری (مرحلهٔ ${fa(6)})، حباب‌انداز با انفجار حبابی (مرحلهٔ ${fa(10)})، <b>صاعقهٔ زنجیره‌ای</b> که از یک موجود به موجودهای کناری می‌پرد (مرحلهٔ ${fa(15)}) و <b>دیسک بومرنگی</b> که از همه رد می‌شود و پیش تو برمی‌گردد (مرحلهٔ ${fa(22)}).</li>
    <li>با شکست دادن موجودات، نوار <b>قدرت ویژه</b> پر می‌شود. وقتی پر شد ${k ? 'دکمهٔ «ویژه»' : 'کلید <kbd>F</kbd>'} را بزن: <b>انفجار نور</b> همه را پرت می‌کند، <b>یخ زمان</b> موجودات را یخ می‌زند و <b>باران ستاره</b> از بالا روی آن‌ها ستاره می‌باراند. قدرتت را در کارگاه انتخاب کن.</li>
    <li>در هر مرحله یک <b>موجود طلایی</b> خجالتی قایم شده که حمله نمی‌کند و فقط فرار می‌کند. اگر قبل از فرارش بگیری، کلی سکه و قدرت ویژه می‌گیری. از مرحلهٔ ${fa(3)} هم در یکی از طبقه‌ها یک <b>کلید طلایی</b> و یک <b>صندوق افسانه‌ای</b> بنفش هست؛ کلید را پیدا کن تا گنج بزرگ را باز کنی.</li>
    <li><b>رئیس‌های تاج‌دار</b> حرکت‌های ویژه دارند: حلقه‌ای از گلوله‌های نرم پرتاب می‌کنند (از لای آن‌ها رد شو)، می‌پرند و زمین را می‌لرزانند (با جاخالی از روی موج رد شو) و دوستانشان را صدا می‌زنند.</li>
    <li>هر مرحله سه <b>مأموریت</b> دارد که سکهٔ اضافه می‌دهد؛ آن‌ها را در صفحهٔ توقف ببین. در منوی اصلی هم <b>حالت داستانی</b> (۲۰ مرحله در هزارتوهای سنگی، یخی، جنگلی، نئونی و آتشفشانی با یک غول بزرگ در هر پنج مرحله)، <b>میدان بقا</b>، حالت <b>زمان‌دار</b> سه‌دقیقه‌ای، <b>جدول رکوردها</b>، <b>دستاوردها</b> و <b>گردونهٔ شانس</b> منتظر توست.</li>
    <li>با هر موجود و هر مرحله تجربه می‌گیری و <b>درجه‌ات</b> بالا می‌رود: سرباز، گروهبان، کاپیتان، فرمانده و در آخر افسانه. هر ترفیع سکهٔ جایزه دارد.</li>
    <li>موجودات بعد از شکست سکه جا می‌گذارند. در بن‌بست‌ها هم <b>صندوق گنج</b> پیدا می‌شود. با سکه‌ها در <b>کارگاه</b> تفنگ و لباست را ارتقا بده یا یک <b>دستیار پرنده</b> بخر.</li>
    <li>با <b>جاخالی</b> یک لحظه سریع می‌پری و هیچ ضربه‌ای به تو نمی‌خورد. پشت سر هم شکست دادن موجودات <b>کمبو</b> می‌سازد و امتیاز بیشتری دارد.</li>
    <li>هر مرحله چند <b>طبقه</b> دارد: از ${fa(2)} طبقه در مرحله‌های اول تا ${fa(17)} طبقه در مرحله‌های آخر. همیشه از طبقهٔ اول شروع می‌کنی. جایی در هزارتو <b>پله‌هایی</b> هست که با تابلوی «پله به طبقهٔ بعد» و نشانهٔ پله روی نقشه پیدا می‌شوند. وقتی همهٔ موجودات آن طبقه شکست بخورند، پله‌ها باز می‌شوند و تو را به طبقهٔ بالا می‌برند. هر طبقه راه‌ها، محیط و موجودات خودش را دارد و در طبقه‌های بالا <b>سکوهای جادویی</b> هست که تو را به آن سر هزارتو می‌برند. دروازهٔ خروج فقط در آخرین طبقه است.</li>
    <li>کنار این میز دو <b>میز کامپیوتر</b> هست. کامپیوتر اول تصویر زندهٔ <b>دوربین‌های مخفی</b> و نقشهٔ زندهٔ کل هزارتو را نشان می‌دهد. با کامپیوتر دوم یک <b>دوربین پرندهٔ نامرئی</b> را با کشیدن روی صفحه هر جا که بخواهی می‌بری: بالا، پایین، چپ، راست، جلو و عقب.</li>
    <li><b>مهمات:</b> تیرها دیگر مجانی نیستند. در کارگاه، بخش «مهمات»، برای هر تفنگ هر چند خشاب که بخواهی می‌خری؛ هر چه بیشتر بخری گران‌تر می‌شود. بدون تیر نمی‌توانی وارد مرحله شوی. اگر وسط بازی تیرهایت تمام شود، بازی <b>فقط یک بار برای همیشه</b> ۲۰۰ تیر بمب هدیه می‌دهد.</li>
    <li><b>هم‌تیمی‌ها:</b> در کارگاه، بخش «هم‌تیمی‌ها»، تا سه آدم کمکی بخر که کنارت بیایند و به موجودات شلیک کنند. اگر جانشان تمام شود فقط گیج می‌نشینند و کمی بعد بلند می‌شوند.</li>
    <li><b>میز موجودات:</b> پشت سرت در تالار شروع، میزی با عکس و اسم همهٔ موجودات این طبقه هست. آن‌جا <b>فقط یک بار در کل بازی</b> و فقط برای یک مرحله می‌توانی تعداد و قدرت موجودات را انتخاب کنی.</li>
    <li><b>حالت‌های تازه</b> (منوی اصلی): <b>حالت برعکس</b> که خودت موجود می‌شوی و باید شکارچی‌های آدم را گیج کنی، و پنج حالت با موجودات مخصوص خودشان: شب بی‌ستاره، شکار کریستال، نبرد غول‌ها، نجات جوجه‌ها و فرار از گلوله‌برفی.</li>
    <li>در مرحله‌های ۱۸ تا ۲۲ موجودات چهل برابر می‌شوند و در مرحله‌های ۴۰، ۵۰، ۵۲ و ۵۳ دویست برابر و خیلی قوی. مرحله‌های ۲۳، ۲۴، ۵۴ و ۵۵ برای استراحت‌اند و هر طبقه فقط یک موجود ضعیف دارد. از پله‌ها خودت قدم‌به‌قدم بالا می‌روی؛ در تنظیمات می‌توانی حالت خودکار را انتخاب کنی.</li>
    <li>نقشهٔ کوچک گوشهٔ صفحه راه‌هایی را که رفته‌ای نشان می‌دهد. وقتی دروازه باز شود، مسیرش روی نقشه پیدا می‌شود. هر مرحله تا سه ستاره دارد: تمام کردن، آسیب کم و سرعت.</li>
  </ol>
  <table><tr><th>کار</th><th>${k ? 'گوشی و تبلت' : 'کیبورد و موس'}</th></tr>
  <tr><td>حرکت</td><td>${k ? 'جوی‌استیک سمت چپ صفحه' : '<kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> یا کلیدهای جهت'}</td></tr>
  <tr><td>نگاه کردن</td><td>${k ? 'کشیدن انگشت در سمت راست صفحه' : 'حرکت موس'}</td></tr>
  <tr><td>شلیک</td><td>${k ? 'دکمهٔ شلیک (می‌توانی همزمان بکشی و نشانه بگیری). شلیک خودکار را در تنظیمات روشن یا خاموش کن.' : 'کلیک چپ'}</td></tr>
  <tr><td>پرش و پرش بلند</td><td>${k ? 'دکمهٔ پرش (در هوا دوباره بزن)' : '<kbd>Space</kbd> (در هوا دوباره بزن)'}</td></tr>
  <tr><td>ضربهٔ انفجاری</td><td>${k ? 'دکمهٔ ضربه' : '<kbd>C</kbd>'}</td></tr>
  <tr><td>دوربین تفنگ دقیق</td><td>${k ? 'دکمهٔ شلیک را نگه دار، رها کن تا شلیک شود' : 'کلیک راست را نگه دار'}</td></tr>
  <tr><td>دویدن</td><td>${k ? 'دکمهٔ دویدن یا هل دادن کامل جوی‌استیک' : '<kbd>Shift</kbd>'}</td></tr>
  <tr><td>جاخالی</td><td>${k ? 'دکمهٔ جاخالی' : '<kbd>Q</kbd>'}</td></tr>
  <tr><td>عوض کردن سلاح</td><td>${k ? 'دکمهٔ سلاح' : 'کلیدهای عددی یا چرخ موس'}</td></tr>
  <tr><td>قدرت ویژه</td><td>${k ? 'دکمهٔ «ویژه» (وقتی پر شد)' : '<kbd>F</kbd> (وقتی پر شد)'}</td></tr>
  <tr><td>پر کردن خشاب</td><td>${k ? 'دکمهٔ خشاب' : '<kbd>R</kbd>'}</td></tr>
  <tr><td>برداشتن، خواندن، باز کردن صندوق، استفاده از کامپیوتر</td><td>${k ? 'دکمهٔ روشن پایین صفحه' : '<kbd>E</kbd>'}</td></tr>
  <tr><td>توقف</td><td>${k ? 'دکمهٔ توقف کنار نقشه' : '<kbd>Esc</kbd> یا <kbd>P</kbd>'}</td></tr></table>
  <p>${fa(MAX_LEVEL)} مرحله پیش رو داری. هر مرحله محیط و موجودات خودش را دارد و کمی سخت‌تر از قبلی است. موفق باشی!</p>
  <p class="sign">نگهبان پیر هزارتو</p>
  <button class="btn" id="closePaper">گذاشتن کاغذ روی میز</button>`;
}

function spawnPickups(cfg) {
  for (const p of pickups) scene.remove(p.m); pickups.length = 0;
  const rng = mulberry32(cfg.seed + 5), W = World.W, d = World.spawnDist, tiles = [];
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) if (d[j * W + i] >= 3) tiles.push([i, j]);
  R.shuffle(rng, tiles);
  const nStar = 1 + Math.floor(cfg.n / 5), nPow = 1 + Math.floor(cfg.n / 6), kinds = [];
  for (let k = 0; k < cfg.hearts; k++) kinds.push('heart');
  for (let k = 0; k < nStar; k++) kinds.push('star');
  for (let k = 0; k < nPow; k++) kinds.push(R.pick(rng, ['shield', 'boots', 'triple', 'radar', 'lamp']));
  kinds.push('medkit'); if (cfg.n >= 7) kinds.push(R.pick(rng, ['medkit', 'radar', 'lamp']));
  tiles.slice(0, kinds.length).forEach(([i, j], k) => addPickup(kinds[k], new V3(i * T + R.range(rng, -1, 1), 0, j * T + R.range(rng, -1, 1))));
}
// story mode: the stage key lies far from the start, never on the gate tile
function placeStoryKey(cfg) {
  const W = World.W, d = World.spawnDist, rng = mulberry32(cfg.seed + 91); let max = 0, cand = [];
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) if (!World.isWall(i, j)) max = Math.max(max, d[j * W + i]);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const v = d[j * W + i]; if (!World.isWall(i, j) && v >= max * 0.55 && !(i === World.exitTile[0] && j === World.exitTile[1]) && Math.abs(i - World.exitTile[0]) + Math.abs(j - World.exitTile[1]) >= 3) cand.push([i, j]); }
  if (!cand.length) for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) if (!World.isWall(i, j) && d[j * W + i] >= 3) cand.push([i, j]);
  const [i, j] = cand.length ? R.pick(rng, cand) : [2, 3]; addPickup('skey', new V3(i * T, 0, j * T));
}
function addPickup(kind, pos) {
  if ((G.mode === 'arena' || G.mode === 'timed') && pickups.length >= 24) { // long runs: the oldest drop fades away so the floor doesn't fill up
    const i = pickups.findIndex(p => p.kind !== 'key' && p.kind !== 'skey'); if (i >= 0) { scene.remove(pickups[i].m); pickups.splice(i, 1); } }
  const m = buildPowerup(kind); m.position.copy(pos); scene.add(m); pickups.push({ kind, m, pos: pos.clone(), ph: Math.random() * 6 }); }
const randomPower = () => R.pick(Math.random, ['shield', 'boots', 'triple', 'star', 'medkit', 'radar', 'lamp']);

function spawnChests(cfg) {
  chests.length = 0;
  const rng = mulberry32(cfg.seed + 23), W = World.W, d = World.spawnDist, cand = [];
  // dead ends first, then any far tile with a wall to lean against; the chest backs onto that wall
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    if (World.isWall(i, j) || (i <= 3 && j <= 4) || (i === World.exitTile[0] && j === World.exitTile[1]) || d[j * W + i] < 4) continue;
    if (World.pads.some(p => [p.a, p.b].some(q => Math.abs(q.x - i * T) < 1 && Math.abs(q.z - j * T) < 1))) continue;
    const walls = DIRS.filter(([a, b]) => World.isWall(i + a, j + b)); if (!walls.length) continue;
    const deadEnd = walls.length === 3, [a, b] = deadEnd ? DIRS.find(([x, y]) => !World.isWall(i + x, j + y)).map(v => -v) : R.pick(rng, walls);
    cand.push({ i, j, a, b, score: (deadEnd ? 100 : 0) + d[j * W + i] + rng() * 6 });
  }
  cand.sort((p, q) => q.score - p.score);
  const want = 1 + Math.floor(W / 9), placed = [];
  const put = ({ i, j, a, b }, vault) => {
    if (placed.some(([pi, pj]) => Math.abs(pi - i) + Math.abs(pj - j) < 3)) return null;
    const off = vault ? 1.4 : 1.55, x = i * T + a * off, z = j * T + b * off;
    if (World.colliders.some(c => Math.hypot(c.x - x, c.z - z) < (c.r || 0.8) + (vault ? 1.1 : 0.9))) return null;
    const c = buildChest(vault); c.g.position.set(x, 0, z); c.g.rotation.y = Math.atan2(-a, -b); World.group.add(c.g);
    World.colliders.push({ x, z, r: vault ? 0.65 : 0.5 }); placed.push([i, j]);
    const ch = Object.assign(c, { x, z, i, j, dir: [-a, -b], open: false, t: 0, spilled: false, ph: rng() * 6, vault: !!vault }); chests.push(ch); return ch;
  };
  // the legendary vault (one floor per level from level 3) takes the best spot; its golden key lies far across the maze
  const vaultHere = !cfg.arena && !cfg.story && !cfg.timed && cfg.floor === vaultFloor(cfg.L, cfg.floors);
  if (vaultHere) for (const c of cand) { const v = put(c, true); if (!v) continue;
    const kt = []; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) if (!World.isWall(i, j) && d[j * W + i] >= 3 && Math.abs(i - v.i) + Math.abs(j - v.j) >= W / 2 && !(i === World.exitTile[0] && j === World.exitTile[1]) && !(i <= 3 && j <= 4)) kt.push([i, j]);
    if (!kt.length) for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) if (!World.isWall(i, j) && d[j * W + i] >= 2 && Math.abs(i - v.i) + Math.abs(j - v.j) >= 3) kt.push([i, j]);
    const [ki, kj] = kt.length ? R.pick(rng, kt) : [2, 3]; addPickup('key', new V3(ki * T, 0, kj * T)); break; }
  for (const c of cand) { if (chests.length - (vaultHere ? 1 : 0) >= want) break; put(c, false); }
}
function openChest(ch) {
  if (ch.vault && !G.key) { if (G.hintT <= 0) { toast('این صندوق افسانه‌ای قفل است. کلید طلایی را جایی در همین طبقه پیدا کن.', 4); Sound.empty(); G.hintT = 2; } return; }
  ch.open = true; ch.t = 0; buzz(ch.vault ? 80 : 30); if (ch.vault) { G.key = false; Sound.vault(); } else Sound.chest();
  hero.yaw = Math.atan2(ch.x - hero.pos.x, ch.z - hero.pos.z);
  G.ms.chests++; if (ch.vault) { G.ms.vaults++; stat('vaults'); } else stat('chests'); checkMissions();
}
function updateChests(dt) {
  for (const ch of chests) {
    if (!ch.open) { ch.ring.material.opacity = 0.25 + 0.15 * Math.sin(time * 3 + ch.ph); if (Math.random() < dt * (ch.vault ? 6 : 1.5)) sparkles.emit(ch.x + (Math.random() - 0.5) * 0.9, ch.vault ? 0.4 + Math.random() * 0.8 : 0.7, ch.z + (Math.random() - 0.5) * 0.6, 0, 0.5, 0, ch.vault ? (Math.random() < 0.5 ? '#e0a8ff' : '#ffd36b') : '#ffd36b', 0.14, 0.9, 0); continue; }
    if (ch.t > 3) continue; ch.t += dt;
    const s = clamp(ch.t / 0.55, 0, 1), back = 1 + 2.2 * Math.pow(s - 1, 3) + 1.2 * Math.pow(s - 1, 2);
    ch.lid.rotation.x = -1.95 * back; ch.glow.material.opacity = 0.9 * clamp(ch.t / 0.3, 0, 1) * (1 - clamp((ch.t - 1.6) / 1.4, 0, 1)); ch.ring.material.opacity *= Math.exp(-3 * dt);
    if (!ch.spilled && ch.t > 0.3) {
      ch.spilled = true; const p = new V3(ch.x, 0.7, ch.z);
      if (ch.vault) { // the big one: a fountain of coins, two prizes and a full super
        coins.burst(p, 30 + Math.min(70, Math.floor(G.L * 0.5)), 1.5); sparkles.burst(p, '#e0a8ff', 70, 7, 0.36, 1.3); sparkles.burst(p, '#ffd36b', 60, 6, 0.3, 1.2);
        addPickup(randomPower(), new V3(ch.x + ch.dir[0] * 1.4 + ch.dir[1] * 0.8, 0, ch.z + ch.dir[1] * 1.4 + ch.dir[0] * 0.8));
        addPickup(randomPower(), new V3(ch.x + ch.dir[0] * 1.4 - ch.dir[1] * 0.8, 0, ch.z + ch.dir[1] * 1.4 - ch.dir[0] * 0.8));
        addSuper(100, true); shout('گنج افسانه‌ای!'); G.flash = 0.5; G.score += 400; continue;
      }
      coins.burst(p, 7 + Math.min(33, Math.floor(G.L * 0.25)) + Math.floor(Math.random() * 5), 1.1);
      sparkles.burst(p, '#ffd36b', 40, 5, 0.3, 1.0); sparkles.burst(p, '#ffffff', 12, 4, 0.2, 0.6);
      if (Math.random() < 0.65) addPickup(randomPower(), new V3(ch.x + ch.dir[0] * 1.3, 0, ch.z + ch.dir[1] * 1.3));
    }
  }
}

function buildLevel(L, forMenu, floor, carry, over) {
  const base = levelConfig(L), cfg0 = G.cfgBase = over || floorConfig(base, clamp(floor | 0, 0, base.floors - 1)), cu = !over && save.custom && save.custom.L === L ? save.custom : null;
  const cfg = G.cfg = cu ? customize(cfg0, cu) : cfg0; G.L = L; G.floor = cfg.floor; G.floors = cfg.floors;
  const special = !!(cfg.arena || cfg.story || cfg.timed || cfg.mode2);
  zaps.clear(); G.meteors = []; G.freezeT = 0; tracers.clear(); casings.clear(); confetti.clear(); puffs.clear(); drips.clear();
  if (gunMesh.parent) gunMesh.parent.remove(gunMesh);
  for (const b of bolts) scene.remove(b.m); bolts.length = 0; sparkles.clear();
  World.build(cfg, scene, save.quality); cams.build(save.quality);
  resize(); World.flamePts.uni.fogD.value = cfg.theme.fogD; if (World.tableFlames) World.tableFlames.uni.fogD.value = cfg.theme.fogD;
  hero.pos.copy(World.spawn); hero.pos.y = 0; hero.yaw = World.spawnYaw; hero.vel.set(0, 0, 0); hero.act = null; hero.flinch = 0; hero.aimPitch = 0; hero.aiming = 0; hero.root.visible = true;
  G.camYaw = World.spawnYaw; G.camPitch = -0.1; G.camDist = 3;
  if (L === 1 && G.floor === 0) { hero.hasGun = false; World.buildCrate(World.group, gunMesh); }
  else { hero.hasGun = true; World.crate = null; mountGun(); }
  if (cfg.reverse) { hero.hasGun = false; if (gunMesh.parent) gunMesh.parent.remove(gunMesh); }
  Herd.spawn(cfg, scene); spawnHorde(cfg, forMenu); spawnPickups(cfg); G.key = false; spawnChests(cfg);
  if (!special && cfg.floor === goldenFloor(L, cfg.floors)) Herd.addGolden(cfg);
  if (!forMenu && !cfg.reverse) buildBeastTable(); else World.beast = null;
  if (cfg.arena || cfg.timed || (cfg.mode2 && cfg.mode2 !== 'escape')) World.exit.grp.visible = false;
  if (cfg.story) { World.exit.lock.visible = true; if (!cfg.boss) placeStoryKey(cfg); }
  coins.clear(); nums.clear(); for (const b of booms) scene.remove(b.m); booms.length = 0; weather.build(cfg.theme, save.quality); weather.setScale(flameScale);
  // mist near the floor, water dripping from the ceiling in damp caves, the flashlight's shadows on the high setting
  const th = cfg.theme; mist.set(new THREE.Color(th.fog).lerp(new THREE.Color('#d6d0c4'), 0.72), th.sky ? 0.045 : 0.085, save.quality === 'high' ? 46 : 24);
  G.dripRate = th.sky || ['volcano', 'neon', 'sand', 'factory', 'cosmic'].includes(th.id) ? 0 : ['ice', 'coral', 'mine', 'shroom', 'jungle', 'stone'].includes(th.id) ? 1.7 : 0.8;
  flashlight.setShadows(save.quality === 'high');
  grantStarterAmmo(); G.ammoW = WEAPONS.map(w => Math.min(magOf(w), ammoOf(w))); G.wi = WEAPONS[save.wpn | 0] && weaponOpen(save.wpn | 0) ? save.wpn | 0 : 0;
  if (hero.hasGun && ammoOf(WEAPONS[G.wi]) <= 0) { const k = openList().find(i => ammoOf(WEAPONS[i]) > 0); if (k !== undefined) G.wi = k; } applyWeapon(); applyOutfit();
  G.newWeapon = !forMenu && !special && L > 1 && save.max <= L ? WEAPONS.find(w => !w.buy && w.unlock === L) || null : null;
  G.coinsGot = 0; G.combo = 0; G.comboT = 0; G.dashT = 0; G.dashCd = 0; G.shield = 0; G.boots = 0; G.triple = 0; G.slow = 0; G.hitStop = 0; G.fovKick = 0; G.dmgTaken = 0; G.droneT = null; G.droneCd = 1;
  drone.g.position.copy(hero.local(1.05, 2.2, 0.35)); buildSkills();
  G.hp = G.maxHp = cfg.playerHp + 15 * up('hp'); G.ammo = G.ammoW[G.wi]; G.reloadT = 0; G.power = 0; G.kills = 0; G.score = 0; G.time = 0; G.inv = 0; G.exitOpen = false; G.exitFlow = null;
  G.explored = new Uint8Array(World.W * World.W); G.flow = World.bfs(...World.tileOf(hero.pos.x, hero.pos.z)); G.firing = false;
  if (!forMenu && !cfg.reverse) Team.spawn(scene, activeTeam(), hero.pos, hero.yaw); else Team.clear(); renderTeamHud(); G.auto = null; G.cine = null; G.cineW = 0; G.readShown = false;
  World.exit.uni.open.value = 0; if (World.paper) { World.paper.position.copy(World.paperHome); World.paper.quaternion.copy(World.paperHomeQ); }
  G.par = parTime(); G.kills0 = null; G.climb = null; G.arrive = null; G.gy = 0; G.jumping = false; G.onStair = false; G.holeOK = false; G.leaving = false; G.stairFade = 0; G.stairTip = false; G.camY = 1.62; G.padCd = 0; G.padLock = null; G.floorStart = null;
  G.super = 0; G.ms = newTally(); G.misRun = new Set(); G.missions = special || forMenu ? [] : levelMissions(L, cfg.floors); G.wave = 0; G.waveWait = !!cfg.arena; G.waveT = 3.5;
  G.vy = 0; G.hj = false; G.hjCd = 0; G.airMax = 0; G.shockCd = 0; G.radar = 0; G.lamp = 0; G.skey = false; G.lockT = 0; G.zoom = 0; G.scopeHold = false; G.touchScope = false; G.fireOnce = false;
  G.timeLeft = cfg.timed ? TIMED_SEC : 0; G.spawnT = 1.5; G.tk = 0; G.tcfg = null; G.goldenDone = false; G.sprintT = 0; G.callT = 6; G.aimOn = false; G.beamAcc = 0; G.beamN = 0; G.storyAllT = 0;
  if (carry) { // walking up from the floor below keeps score, ammo, buffs and most of your health
    G.hp = carry.hp == null ? G.maxHp : Math.min(G.maxHp, carry.hp + G.maxHp * 0.25);
    if (Array.isArray(carry.ammoW) && carry.ammoW.length === WEAPONS.length) G.ammoW = carry.ammoW.map((a, i) => Math.min(a | 0, magOf(WEAPONS[i]), ammoOf(WEAPONS[i])));
    if (WEAPONS[carry.wi] && weaponOpen(carry.wi)) { G.wi = carry.wi; applyWeapon(); } G.ammo = G.ammoW[G.wi];
    for (const k of ['score', 'kills', 'time', 'dmgTaken', 'coinsGot', 'power', 'shield', 'boots', 'triple', 'super']) G[k] = +carry[k] || 0;
    if (carry.ms && typeof carry.ms === 'object') G.ms = Object.assign(newTally(), JSON.parse(JSON.stringify(carry.ms)));
    G.misRun = new Set(Array.isArray(carry.misRun) ? carry.misRun : []);
    G.par = (+carry.par || 0) + parTime(); G.floorStart = JSON.parse(JSON.stringify(carry));
  } else if (!forMenu) { // prizes from the lucky wheel wait for the start of your next level
    if (save.bonus.super) { G.super = 100; delete save.bonus.super; G.bonusMsg = 'جایزهٔ گردونه: قدرت ویژه از اول پر است!'; }
    if (save.bonus.shield) { G.shield = 25; delete save.bonus.shield; G.bonusMsg = (G.bonusMsg ? G.bonusMsg + ' ' : 'جایزهٔ گردونه: ') + 'سپر آغازین فعال شد!'; }
  }
  setupMode2(cfg, forMenu);
  koStars.visible = false; G.kills0 = G.kills;
  $('lvName').textContent = cfg.arena ? 'میدان بقا' : cfg.timed ? 'زمان‌دار' : cfg.story ? 'داستان — مرحلهٔ ' + fa(cfg.story) : cfg.mode2 ? modeDef(cfg.mode2).name : 'مرحله ' + fa(L); $('lvTheme').textContent = floorLabel(); $('boss').classList.add('hidden');
  $('timer').classList.toggle('hidden', !(cfg.timed || cfg.timeLimit)); $('timer').classList.remove('low');
  renderMisHud();
  if (World.paper) $('paperBody').innerHTML = paperHTML(cfg);
  hudCache = {};
  if (!forMenu) {
    G.state = 'intro'; G.introT = 0; G.cine = introCam; G.cineW = 1; show(null);
    if (cfg.arena) banner('میدان بقا', 'موج‌های بی‌پایان — بهترین رکورد: ' + fa(save.arenaBest) + ' موج');
    else if (cfg.timed) banner('زمان‌دار', 'سه دقیقه — هر چند موجود که می‌توانی! — رکورد: ' + fa(save.timedBest));
    else if (cfg.story) banner(storyWorld(cfg.story).name, 'مرحلهٔ ' + fa(cfg.story) + ' از ' + fa(STORY_N) + (cfg.boss ? ' — غول بزرگ!' : ' — کلید را پیدا کن'));
    else if (cfg.mode2) banner(modeDef(cfg.mode2).name, 'مرحلهٔ ' + fa(cfg.mstage) + ' از ' + fa(modeDef(cfg.mode2).n) + ' — ' + mode2Goal(cfg));
    else if (G.floor > 0) {
      banner('طبقهٔ ' + fa(G.floor + 1) + ' از ' + fa(G.floors), cfg.name + (cfg.boss ? ' — طبقهٔ رئیس' : ''));
      if (walkStairs()) { // you walk up out of the stairwell yourself while the screen slowly brightens
        const A = World.arrival, z = A.h.z0 + 1.45; hero.pos.set(World.spawn.x, A.tread(z + 0.12), z); hero.yaw = 0; hero.vel.set(0, 0, 0); G.camYaw = 0; G.camPitch = -0.14;
        G.arrive = { t: 0, walk: true }; G.holeOK = true; A.box.heroOff = true; G.introT = 2.6; G.cine = null; G.cineW = 0; setFade(1);
      } else { G.arrive = { t: 0 }; hero.pos.copy(World.arrival.from); }
      save.ckpt = { L, f: G.floor, c: G.floorStart }; store();
    } else banner('مرحله ' + fa(L), cfg.name + (G.floors > 1 ? ' — ' + fa(G.floors) + ' طبقه' : '') + (cfg.boss ? ' — مرحلهٔ رئیس' : '') + (cfg.horde ? ' — انبوه ×' + fa(cfg.horde) + (cfg.strong ? ' و خیلی قوی!' : '!') : cfg.rest ? ' — مرحلهٔ استراحت' : ''));
  }
}
function mountGun() { hero.gunMount.add(gunMesh); gunMesh.position.set(0, 0, 0); gunMesh.quaternion.identity(); hero.hasGun = true; buildSkills(); }
function applyWeapon() { const w = WEAPONS[G.wi]; setWeaponLook(gunMesh, gunParts, w, skinOf(w)); G.mag = magOf(w); hudCache.skills = null; if (!w.scope) G.scopeHold = false; }
function applyOutfit() { const o = OUTFITS.find(x => x.id === save.outfit) || OUTFITS[0]; hero.mat.jacket.color.set(o.jacket); hero.mat.jacketD.color.set(o.jacketD); hero.mat.pants.color.set(o.pants); }
// ---- v7 ammo: starter packs, the start-of-level check, running dry, and the one-time bomb gift
function grantStarterAmmo() { // three free magazines the first time a gun becomes yours
  for (const w of WEAPONS) if (!w.gift && owns(w) && !save.ammoGiven.includes(w.id)) { save.ammo[w.id] += magOf(w) * 3; save.ammoGiven.push(w.id); }
}
const hasAnyAmmo = () => WEAPONS.some(w => owns(w) && ammoOf(w) > 0);
function needAmmo(retry) { // to play a level you need rounds; with no rounds and no coins the workshop hands out a rescue ration
  grantStarterAmmo(); if (hasAnyAmmo()) return false;
  if (save.coins < magCost(WEAPONS[0])) { save.ammo.blaster += magOf(WEAPONS[0]) * 6; store(); toast('سکه نداشتی؛ کارگاه یک جیرهٔ نجات (' + fa(magOf(WEAPONS[0]) * 6) + ' تیر نوری) به تو داد.', 4); return false; }
  ammoDialog('need', retry); return true;
}
let ammoRetry = null;
function ammoDialog(kind, retry) {
  ammoRetry = retry || null; const gift = kind === 'gift', need = kind === 'need';
  $('ammoT').textContent = need ? 'تیر نداری!' : 'تیرهایت تمام شد!';
  $('ammoS').innerHTML = need ? 'برای رفتن به مرحله باید تیر داشته باشی. از بخش «مهمات» کارگاه برای هر تفنگ هر چند خشاب که می‌خواهی بخر.'
    : gift ? 'بازی <b>فقط همین یک بار، برای همیشه</b>، ۲۰۰ تیر بمب به تو هدیه می‌دهد. گلوله‌های بمب منفجر می‌شوند و دور و برشان را هم می‌زنند. بعد از این دیگر هدیه‌ای نیست و باید از کارگاه تیر بخری.'
    : 'هدیهٔ یک‌بارهٔ تیر بمب را قبلاً گرفته‌ای. می‌توانی با جاخالی، موج ضربه و قدرت ویژه ادامه بدهی، یا به کارگاه بروی و تیر بخری.';
  $('ammoGiftBtn').classList.toggle('hidden', !gift); $('ammoGoOn').classList.toggle('hidden', gift || need); $('ammoNeedBack').classList.toggle('hidden', !need);
  if (!need) { G.state = 'pause'; G.firing = false; G.scopeHold = false; unlock(); }
  show('ammoOut'); Sound.empty(); buzz(40);
}
function outOfAmmo() {
  if (!playing() || G.noAmmoT > 0 || !hero.hasGun) return;
  const old = WEAPONS[G.wi], L = openList().filter(i => ammoOf(WEAPONS[i]) > 0).sort((a, b) => (WEAPONS[a].gift ? 1 : 0) - (WEAPONS[b].gift ? 1 : 0));
  if (L.length) { switchWeapon(L[0]); toast('تیرهای ' + old.short + ' تمام شد؛ ' + WEAPONS[L[0]].short + ' را دست گرفتی.', 2.5); return; }
  G.noAmmoT = 2; ammoDialog(save.bombGift ? 'dry' : 'gift');
}
$('ammoGiftBtn').onclick = () => {
  if (save.bombGift) return; save.bombGift = true; save.ammo.bomb = (save.ammo.bomb | 0) + 200; stat('bombGift'); store();
  const bi = WEAPONS.findIndex(w => w.id === 'bomb'); G.ammoW[bi] = magOf(WEAPONS[bi]); hudCache.skills = null; buildSkills();
  resume(); if (G.wi !== bi) switchWeapon(bi); else { G.ammo = G.mag; applyWeapon(); } shout('۲۰۰ تیر بمب!'); Sound.buy();
};
$('ammoGoOn').onclick = () => { resume(); toast('بدون تیر: جاخالی (Q)، موج ضربه (C) و قدرت ویژه (F) هنوز کار می‌کنند.', 4); };
$('ammoShop').onclick = () => { const inLevel = G.state === 'pause'; store(); shopTab = 'ammo'; if (inLevel) { toMenuThen(() => openShop('menu')); } else openShop('menu'); };
$('ammoNeedBack').onclick = () => { refreshMenu(); show('menu'); };
function switchWeapon(i) {
  if (!playing() || i === G.wi || !WEAPONS[i] || !weaponOpen(i)) return;
  G.ammoW[G.wi] = G.ammo; G.wi = save.wpn = i; G.ammo = Math.min(G.ammoW[i] | 0, ammoOf(WEAPONS[i])); G.reloadT = 0; G.fireCd = 0.22; applyWeapon(); hero.recoil = 0.6;
  Sound.swap(); weaponPop(WEAPONS[i].name + (WEAPONS[i].scope ? (isTouch ? ' — دکمهٔ شلیک را نگه دار تا نشانه بگیری' : ' — کلیک راست: دوربین') : '')); buzz(10);
}
function cycleWeapon(d) { for (let k = 1; k < WEAPONS.length; k++) { const i = (G.wi + d * k + WEAPONS.length * 4) % WEAPONS.length; if (weaponOpen(i)) { switchWeapon(i); return; } } }
// the skill bar shows only the guns you have; number keys follow that order
const openList = () => WEAPONS.map((w, i) => i).filter(weaponOpen);
function buildSkills() {
  if (G.mode === 'reverse' && G.cfg && G.cfg.reverse) { // a creature has no guns: bite, dash, jump, roar and hide
    $('skills').innerHTML = '<div class="slot atk" style="--c:#ff9a5a"><kbd>' + (isTouch ? '' : 'کلیک') + '</kbd><i></i>' + (Rev.form && Rev.form.spit ? 'هاگ' : 'حمله') + '</div><div class="slot dash"><kbd>Q</kbd><i></i>جاخالی<b class="cd"></b></div><div class="slot jmp"><kbd>Space</kbd><i></i>پرش<b class="cd"></b></div><div class="slot shk"><kbd>C</kbd><i></i>غرش<b class="cd"></b></div><div class="slot sup"><kbd>F</kbd><i></i>استتار<b class="fill"></b></div>';
    hudCache.skills = null; hudCache.cd = hudCache.hj = hudCache.sk = null; G.skillKey = 'rev'; return; }
  const el = $('skills'), L = openList();
  el.innerHTML = L.map((i, n) => { const w = WEAPONS[i]; return `<button class="slot" data-w="${i}" style="--c:${w.glow}" aria-label="${w.name}"><kbd>${n < 9 ? fa(n + 1) : n === 9 ? fa(0) : ''}</kbd><i></i>${w.short}</button>`; }).join('') +
    '<div class="slot dash"><kbd>Q</kbd><i></i>جاخالی<b class="cd"></b></div><div class="slot jmp"><kbd>Space</kbd><i></i>پرش<b class="cd"></b></div><div class="slot shk"><kbd>C</kbd><i></i>ضربه<b class="cd"></b></div><div class="slot sup"><kbd>F</kbd><i></i>ویژه<b class="fill"></b></div>';
  hudCache.skills = null; hudCache.cd = hudCache.hj = hudCache.sk = null; G.skillKey = L.join(',');
}
$('skills').addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) switchWeapon(+b.dataset.w); });
function startLevel(L, floor, carry, internal) {
  if (!internal && needAmmo(() => startLevel(L, floor, carry))) return;
  G.mode = 'level'; Sound.init(); G.state = 'loading'; if (internal && walkStairs()) { show(null); setFade(1); } else show('loading'); lock();
  $('loadTxt').textContent = floor ? 'در حال بالا رفتن به طبقهٔ ' + fa(floor + 1) + ' از ' + fa(floorCount(L)) + '…' : 'در حال ساختن مرحلهٔ ' + fa(L) + '…';
  setTimeout(() => { buildLevel(L, false, floor, carry); if (!(G.arrive && G.arrive.walk)) fade(0); }, 40);
}
// continue a many-floored level from the last floor you reached
// v6 modes: story stages and the three-minute timed run
function startStory(s) {
  s = clamp(s | 0, 1, STORY_N); if (needAmmo(() => startStory(s))) return; G.mode = 'story'; Sound.init(); G.state = 'loading'; show('loading'); lock();
  $('loadTxt').textContent = 'در حال ساختن ' + storyWorld(s).name + '، مرحلهٔ ' + fa(s) + '…';
  setTimeout(() => { const c = storyConfig(s); buildLevel(c.L, false, 0, null, c); fade(0); }, 40);
}
function startTimed() {
  if (needAmmo(startTimed)) return; G.mode = 'timed'; Sound.init(); G.state = 'loading'; show('loading'); lock(); $('loadTxt').textContent = 'در حال آماده کردن حالت زمان‌دار…';
  setTimeout(() => { const Lb = clamp(save.max, 4, MAX_LEVEL); buildLevel(Lb, false, 0, null, timedConfig(Lb)); fade(0); }, 40);
}
function resumeOrStart(L) { const c = save.ckpt; if (c && c.L === L && c.f > 0 && c.c) startLevel(L, c.f, c.c); else startLevel(L); }
function retryFloor() { if (G.cfg && G.cfg.mode2) { startMode(G.cfg.mode2, G.cfg.mstage); return; } if (G.mode === 'arena') { startArena(); return; } if (G.mode === 'timed') { startTimed(); return; } if (G.mode === 'story') { startStory(G.cfg.story); return; } if (G.floor > 0 && G.floorStart) startLevel(G.L, G.floor, Object.assign({}, G.floorStart, { hp: null })); else startLevel(G.L); }
function climbStairs() { // the short automatic climb (chosen in settings)
  const ex = World.exit; G.state = 'climb'; G.firing = false; G.climb = { t: 0 }; G.cine = climbCam; Sound.stairs(); buzz(30);
  hero.yaw = Math.atan2(ex.side[0], ex.side[1]); toast('به طبقهٔ ' + fa(G.floor + 2) + ' می‌روی…', 2);
}
function updateClimb(dt) {
  const ex = World.exit, c = G.climb; c.t += dt;
  const z = ex.z0 - 0.6 + c.t * 2.6, p = ex.local(z);
  hero.pos.set(p.x, ex.climb(z), p.z); hero.vel.set(ex.side[0] * 2.9, 0, ex.side[1] * 2.9); hero.yaw = dampAngle(hero.yaw, Math.atan2(ex.side[0], ex.side[1]), 10, dt);
  const k = clamp((z - 2.2) / (ex.zEnd - 0.55 - 2.2), 0, 1); setFade(smooth(k));
  if (k >= 1 && !c.gone) { c.gone = true; nextFloor(); }
}
// ------------------------------------------------------------------ v7: stairs you walk up yourself
const walkStairs = () => save.stairs !== 'auto';
function groundY() { // the height of whatever is under your feet
  G.onStair = false; const ex = World.exit, A = World.arrival;
  if (ex && ex.stairs && G.exitOpen && walkStairs()) { const g = ex.ground(hero.pos); if (g) { G.onStair = true; G.stairL = g.l; return g.y; } }
  if (G.holeOK && A) { const h = A.h; if (hero.pos.z < h.z1) return A.tread(hero.pos.z + 0.12); }
  return 0;
}
function stairFence() { // keeps you inside the stairwells while you're in them
  const A = World.arrival;
  if (G.holeOK && A) { const h = A.h, p = hero.pos; if (p.z < h.z1 + 0.36) { p.x = clamp(p.x, h.x0 + 0.36, h.x1 - 0.36); p.z = Math.max(p.z, h.z0 + 0.36); } else G.holeOK = false; A.box.heroOff = G.holeOK; }
  const ex = World.exit;
  if (ex && ex.stairs && World.stairCut) { const l = ex.toLocal(hero.pos); if (l.z > T / 2 - 0.4 && l.z < T * 1.5 && Math.abs(l.x) < 1.45) { const x = clamp(l.x, -0.93, 0.93), z = Math.min(l.z, ex.zEnd - 0.36); if (x !== l.x || z !== l.z) { const q = ex.local(z, x); hero.pos.x = q.x; hero.pos.z = q.z; } } }
}
function stairWalk(dt) { // the higher you climb into the stairwell, the darker it gets; at the top you're on the next floor
  const ex = World.exit; if (!ex || !ex.stairs) return;
  ex.block.heroOff = walkStairs() && G.exitOpen; ex.sign.visible = !(G.onStair || G.state === 'climb');
  if (G.state === 'climb' || G.leaving) return;
  if (!G.onStair || !walkStairs()) { if (G.stairFade > 0) { G.stairFade = Math.max(0, G.stairFade - dt * 2); setFade(G.stairFade); } return; }
  if (!G.stairTip) { G.stairTip = true; toast('از پله‌ها بالا برو تا به طبقهٔ ' + fa(G.floor + 2) + ' برسی.', 2.5); Sound.stairs(); }
  const k = clamp((G.stairL.z - 2.2) / (ex.zEnd - 0.55 - 2.2), 0, 1); G.stairFade = smooth(k); setFade(G.stairFade);
  if (k >= 1) { G.leaving = true; G.firing = false; nextFloor(); }
}
function nextFloor() {
  const left = coins.take(); save.coins += left; G.coinsGot += left; G.ammoW[G.wi] = G.ammo;
  const carry = { hp: G.hp, ammoW: G.ammoW.slice(), wi: G.wi, score: G.score, kills: G.kills, time: G.time, dmgTaken: G.dmgTaken, coinsGot: G.coinsGot, par: G.par, power: G.power, shield: G.shield, boots: G.boots, triple: G.triple,
    super: G.super, ms: G.ms, misRun: [...G.misRun] };
  store(); startLevel(G.L, G.floor + 1, carry, true);
}
function updateArrive(dt) { // climbing out of the stairwell onto a new floor
  const a = G.arrive, A = World.arrival; a.t += dt;
  if (a.walk) { setFade(1 - smooth(Math.min(1, a.t / 2))); if (a.t >= 2) { G.arrive = null; fade(0); } return; } const k = smooth(Math.min(1, a.t / 1.6)), z = A.from.z + (World.spawn.z - A.from.z) * k;
  hero.pos.set(World.spawn.x, A.y(z), z); hero.vel.set(0, 0, k < 1 ? 2.2 : 0); hero.yaw = 0;
  if (a.t >= 1.6) { hero.pos.copy(World.spawn); hero.vel.set(0, 0, 0); G.arrive = null; }
}
function useComputer(d) {
  G.state = 'auto'; G.firing = false;
  G.auto = { to: new V3(d.x, 0, d.z + 1.25), yaw: Math.PI, t: 0, then() { G.state = 'cam'; G.cine = null; unlock(); show('camView'); cams.enter(d.id); Sound.pc(); buzz(15); } };
}
cams.onExit = () => { if (G.state !== 'cam') return; G.state = 'play'; show(null); lock(); hudCache = {}; Sound.camSw(); };
function teleport(to, col) {
  const from = new V3(hero.pos.x, 1, hero.pos.z);
  sparkles.burst(from, col, 30, 5, 0.25, 0.7); hero.pos.set(to.x, 0, to.z); hero.vel.set(0, 0, 0);
  sparkles.burst(new V3(to.x, 1, to.z), col, 40, 5, 0.3, 0.9); sparkles.burst(new V3(to.x, 0.3, to.z), '#ffffff', 14, 3, 0.2, 0.5);
  G.flash = 0.45; G.fovKick = 1; Sound.tele(); buzz(40); G.flowT = 0; shout('پرش جادویی!');
}
function updatePads(dt) {
  G.padCd -= dt;
  for (const p of World.pads) for (const [a, b] of [[p.a, p.b], [p.b, p.a]]) {
    const d = Math.hypot(a.x - hero.pos.x, a.z - hero.pos.z);
    if (d < 25 && Math.random() < dt * 7) sparkles.emit(a.x + (Math.random() - 0.5) * 1.2, 0.1, a.z + (Math.random() - 0.5) * 1.2, 0, 1.4 + Math.random(), 0, p.col, 0.16, 0.9, 0);
    if (playing() && d < 0.8 && G.padCd <= 0 && G.padLock !== a) { teleport(b, p.col); G.padLock = b; G.padCd = 0.8; return; }
  }
  if (G.padLock && Math.hypot(G.padLock.x - hero.pos.x, G.padLock.z - hero.pos.z) > 1.4) G.padLock = null;
}

// ------------------------------------------------------------------ cinematic cameras
const introCam = () => { const a = Math.PI * smooth(G.introT / 2.6), r = 2.9; return { pos: hero.local(Math.sin(a) * r, 1.5 + 0.5 * Math.sin(a), Math.cos(a) * r), look: hero.local(0, 1.1, 0) }; };
const readCam = () => {
  const A = hero.act; let k = 1; if (A) { if (A.name === 'read') k = smooth((A.t - 1.1) / 0.8); else if (A.name === 'unread') k = 1 - smooth((A.t - 0.1) / 0.7); }
  const sp = hero.local(-1.3, 1.45, 0.3), sl = hero.local(0, 1.05, 0.42), op = hero.local(-0.75, 1.95, -0.35), ol = hero.local(0, 1.28, 0.34);
  return { pos: sp.lerp(op, k), look: sl.lerp(ol, k) };
};
const gunCam = () => ({ pos: hero.local(1.45, 1.35, 1.25), look: hero.local(0, 0.85, 0.4) });
const koCam = () => ({ pos: hero.local(0.4, 2.3, 2.3), look: hero.local(0, 0.7, 0) });
const climbCam = () => ({ pos: hero.local(0.8, 2.1, -2.6), look: hero.local(0, 1.3, 1.6) });
const winCam = () => ({ pos: hero.local(0.5, 1.6, 2.6), look: hero.local(0, 1.2, 0) });
function blocked(p, r) { return World.solidAt(p.x + r, p.z + r) || World.solidAt(p.x - r, p.z + r) || World.solidAt(p.x + r, p.z - r) || World.solidAt(p.x - r, p.z - r); }
function safeCam(from, to) { const d = to.clone().sub(from), L = d.length(); d.normalize(); let t = 0.2; for (; t < L; t += 0.08) if (blocked(from.clone().addScaledVector(d, t), 0.22)) { t -= 0.12; break; } return from.clone().addScaledVector(d, Math.min(t, L)); }

const _pos = new V3(), _look = new V3();
function updateCamera(dt) {
  const cy = G.camYaw, cp = G.camPitch;
  const dir = new V3(Math.sin(cy) * Math.cos(cp), Math.sin(cp), Math.cos(cy) * Math.cos(cp)), right = new V3(-Math.cos(cy), 0, Math.sin(cy));
  const ex = World.exit, hy = G.state === 'climb' ? hero.pos.y : G.onStair && !G.jumping ? ex.climb(G.stairL.z + 0.12) : G.onStair ? hero.pos.y : hero.pos.y < 0 ? hero.pos.y * 0.3 : hero.pos.y * 0.85;
  G.camY = damp(G.camY == null ? hy : G.camY, hy, 14, dt);
  const z = G.zoom, pivot = new V3(hero.pos.x, (G.mode === 'reverse' && Rev.me ? Rev.pivot() : 1.62) - 0.07 * z + G.camY, hero.pos.z);
  let sh = 0.5 - 0.3 * z; for (let t = 0.1; t <= 0.5; t += 0.05) if (blocked(pivot.clone().addScaledVector(right, t), 0.2)) { sh = Math.max(0, t - 0.15); break; }
  const shoulder = pivot.clone().addScaledVector(right, sh);
  const want = lerp(isTouch ? 3.4 : 3.1, 0.12, z) * (G.mode === 'reverse' ? (Rev.form && Rev.form.id === 'chub' ? 1.35 : 1.2) : 1); let d = want;
  for (let t = 0.2; t <= want; t += 0.08) { const p = shoulder.clone().addScaledVector(dir, -t); if (blocked(p, 0.24) || (!G.cfg.theme.sky && p.y > (World.inShaft(p, 0.2) ? ex.roofY - 0.4 : WALL_H - 0.25)) || p.y < 0.25) { d = Math.max(0.3, t - 0.12); break; } }
  G.camDist = d < G.camDist || z > 0.05 ? (z > 0.05 ? damp(G.camDist, d, 14, dt) : d) : damp(G.camDist, d, 5, dt);
  _pos.copy(shoulder).addScaledVector(dir, -G.camDist); _look.copy(_pos).add(dir);
  G.cineW = damp(G.cineW, G.cine ? 1 : 0, G.cine ? 3.2 : 2.6, dt);
  if (G.cine) G.cineLast = G.cine();
  if (G.cineW > 0.002 && G.cineLast) {
    const head = hero.local(0, 1.5, 0), cpos = safeCam(head, G.cineLast.pos), w = smooth(G.cineW);
    _pos.lerp(cpos, w); _look.lerp(G.cineLast.look, w);
  }
  if (G.shake > 0) { G.shake = Math.max(0, G.shake - dt); const s = G.shake * 0.25; _pos.x += (Math.random() - 0.5) * s; _pos.y += (Math.random() - 0.5) * s; }
  // v7: a living camera: a gentle bob with your steps, a slight roll into turns and strafes, a dip when you land
  const sp = Math.hypot(hero.vel.x, hero.vel.z), k = (1 - z) * (1 - G.cineW) * (G.state === 'play' ? 1 : 0), amp = hero.pos.y < 0.05 && !G.onStair ? clamp(sp / 6.8, 0, 1) * 0.035 : 0;
  G.bobPh = (G.bobPh || 0) + dt * sp * 1.75; G.bobA = damp(G.bobA || 0, amp, 6, dt);
  _pos.y += Math.sin(G.bobPh * 2) * G.bobA * k; _pos.addScaledVector(right, Math.sin(G.bobPh) * G.bobA * 0.45 * k);
  const side = hero.vel.x * right.x + hero.vel.z * right.z, turn = G.lastCamYaw == null ? 0 : angDiff(G.camYaw, G.lastCamYaw) / Math.max(dt, 1e-3); G.lastCamYaw = G.camYaw;
  G.camRoll = damp(G.camRoll || 0, clamp(side * 0.005 + turn * 0.006, -0.045, 0.045) * k, 5, dt);
  G.landDip = damp(G.landDip || 0, 0, 6, dt); _pos.y -= G.landDip * k; _look.y -= G.landDip * 0.7 * k;
  camera.position.copy(_pos); camera.lookAt(_look); if (Math.abs(G.camRoll) > 1e-4) camera.rotateZ(G.camRoll);
}
function menuCamera() {
  const a = time * 0.08, c = new V3(2 * T, 0, 2 * T - 1.5);
  camera.position.set(c.x + Math.sin(a) * 5.2, 2.6 + Math.sin(time * 0.2) * 0.3, c.z + Math.cos(a) * 5.2 + 1.5); camera.lookAt(c.x, 1.1, c.z - 0.5);
}

// ------------------------------------------------------------------ input
function look(dx, dy, k) { const s = 0.0024 * save.sens * (k || 1) * (1 - 0.68 * G.zoom); G.camYaw -= dx * s; G.camPitch = clamp(G.camPitch - dy * s, -0.95, 0.7); }
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (G.state === 'cam') { if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); cams.key(e, true); return; }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (G.state === 'read' && ['KeyE', 'Escape', 'Enter', 'Space'].includes(e.code)) { closeRead(); return; }
  if (G.state === 'beast' && ['KeyE', 'Escape'].includes(e.code)) { closeBeast(); return; }
  if (e.code === 'KeyE') interact();
  if (e.code === 'KeyF') useSuper();
  if (e.code === 'KeyR') startReload();
  if (e.code === 'KeyQ') dash();
  if (e.code === 'KeyC') shockwave();
  if (e.code === 'Space' && !e.repeat) jump();
  const dg = /^(Digit|Numpad)([0-9])$/.exec(e.code); if (dg) { const n = dg[2] === '0' ? 9 : +dg[2] - 1, L = openList(); if (L[n] !== undefined) switchWeapon(L[n]); }
  if ((e.code === 'Escape' || e.code === 'KeyP') && playing()) pause();
  else if (e.code === 'KeyP' && G.state === 'pause') resume();
});
addEventListener('keyup', e => { keys[e.code] = false; cams.key(e, false); });
let wasLocked = false, dragBtn = -1;
canvas.addEventListener('mousedown', e => {
  Sound.init(); if (!playing() || isTouch) return;
  if (!document.pointerLockElement) lock();
  dragBtn = e.button; if (e.button === 0) G.firing = true;
  if (e.button === 2 && WEAPONS[G.wi].scope && hero.hasGun) { G.scopeHold = true; Sound.scope(true); }
});
addEventListener('mouseup', e => { if (e.button === 0) G.firing = false; if (e.button === 2 && G.scopeHold) { G.scopeHold = false; Sound.scope(false); } dragBtn = -1; });
addEventListener('mousemove', e => { if (!playing() && G.state !== 'intro') return; if (document.pointerLockElement === canvas) look(e.movementX, e.movementY); else if (dragBtn >= 0) look(e.movementX, e.movementY, 1.2); });
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (G.state === 'cam') { cams.wheel(e); return; } if (!playing() || performance.now() < G.wheelT) return; G.wheelT = performance.now() + 140; cycleWeapon(e.deltaY > 0 ? 1 : -1); }, { passive: true });
document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === canvas; if (wasLocked && !l && playing()) pause(); wasLocked = l; });
let lockWarned = false;
document.addEventListener('pointerlockerror', () => { if (!lockWarned && playing()) { lockWarned = true; toast('برای چرخاندن دوربین، موس را با دکمهٔ راست نگه دار و بکش.', 5); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && playing()) pause(); });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; G.firing = false; G.scopeHold = false; });

// touch: left = joystick, right = look, buttons
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, looks = new Map();
const joyEl = $('joy'), knob = joyEl.firstElementChild;
canvas.addEventListener('touchstart', e => {
  Sound.init(); if (!['play', 'intro'].includes(G.state)) return; e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.clientX < innerWidth * 0.42 && joy.id === null) { joy.id = t.identifier; joy.ox = t.clientX; joy.oy = t.clientY; joy.x = joy.y = 0; joyEl.style.display = 'block'; joyEl.style.left = t.clientX + 'px'; joyEl.style.top = t.clientY + 'px'; knob.style.transform = ''; $('joyHint').style.opacity = 0; }
    else looks.set(t.identifier, { x: t.clientX, y: t.clientY });
  }
}, { passive: false });
addEventListener('touchmove', e => {
  if (!['play', 'intro'].includes(G.state)) return;
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) { let dx = t.clientX - joy.ox, dy = t.clientY - joy.oy; const L = Math.hypot(dx, dy), m = 52; if (L > m) { dx *= m / L; dy *= m / L; } joy.x = dx / m; joy.y = dy / m; knob.style.transform = `translate(${dx}px,${dy}px)`; }
    const l = looks.get(t.identifier); if (l) { look((t.clientX - l.x) * 1.7, (t.clientY - l.y) * 1.7); l.x = t.clientX; l.y = t.clientY; }
  }
  if (e.cancelable) e.preventDefault();
}, { passive: false });
const endTouch = e => { for (const t of e.changedTouches) { if (t.identifier === joy.id) { joy.id = null; joy.x = joy.y = 0; joyEl.style.display = 'none'; $('joyHint').style.opacity = 1; } if (looks.has(t.identifier)) { looks.delete(t.identifier); if (t.identifier === fireTouch) { fireTouch = null; G.firing = false; $('fireBtn').classList.remove('on');
  if (G.touchScope) { G.touchScope = false; G.scopeHold = false; G.fireOnce = true; Sound.scope(false); } } } } };
addEventListener('touchend', endTouch); addEventListener('touchcancel', endTouch);
let fireTouch = null;
$('fireBtn').addEventListener('touchstart', e => { e.preventDefault(); Sound.init(); const t = e.changedTouches[0]; fireTouch = t.identifier; looks.set(t.identifier, { x: t.clientX, y: t.clientY }); $('fireBtn').classList.add('on');
  // the scoped rifle: hold the button to look through the scope (and aim by dragging), let go to fire
  if (hero.hasGun && WEAPONS[G.wi].scope && playing()) { G.touchScope = true; G.scopeHold = true; Sound.scope(true); } else G.firing = true; }, { passive: false });
$('jumpBtn').addEventListener('touchstart', e => { e.preventDefault(); Sound.init(); jump(); }, { passive: false });
$('shockBtn').addEventListener('touchstart', e => { e.preventDefault(); Sound.init(); shockwave(); }, { passive: false });
$('reloadBtn').addEventListener('touchstart', e => { e.preventDefault(); startReload(); }, { passive: false });
$('runBtn').addEventListener('touchstart', e => { e.preventDefault(); G.run = !G.run; $('runBtn').classList.toggle('on', G.run); }, { passive: false });
$('dashBtn').addEventListener('touchstart', e => { e.preventDefault(); dash(); }, { passive: false });
$('wpnBtn').addEventListener('touchstart', e => { e.preventDefault(); cycleWeapon(1); }, { passive: false });
$('superBtn').addEventListener('touchstart', e => { e.preventDefault(); Sound.init(); useSuper(); }, { passive: false });
$('prompt').addEventListener('click', () => interact());
$('pauseBtn').addEventListener('click', () => { if (playing()) pause(); });

// ------------------------------------------------------------------ interactions
function nearestInteract() {
  if (!playing()) return null;
  const list = [];
  if (World.paper) list.push({ id: 'paper', p: World.table.position, r: 1.75, label: 'خواندن کاغذ' });
  if (!hero.hasGun && World.crate) list.push({ id: 'gun', p: World.crate.crate.position, r: 2.0, label: 'برداشتن تفنگ' });
  for (const ch of chests) if (!ch.open) list.push({ id: 'chest', p: ch, r: ch.vault ? 2.3 : 1.9, label: ch.vault ? (G.key ? 'باز کردن صندوق افسانه‌ای' : 'صندوق افسانه‌ای — کلید طلایی لازم است') : 'باز کردن صندوق گنج', chest: ch });
  for (const d of cams.desks) list.push({ id: 'pc', p: d, r: 1.9, label: d.use, desk: d });
  if (G.m2 && G.m2.cages) for (const c of G.m2.cages) if (!c.freed) list.push({ id: 'cage', p: c.p, r: 1.9, label: 'باز کردن قفس جوجه', cage: c });
  if (World.beast) list.push({ id: 'beast', p: World.beast.p, r: 1.8, label: 'دیدن موجودات این مرحله' });
  let best = null, bd = 1e9; for (const it of list) { const d = Math.hypot(it.p.x - hero.pos.x, it.p.z - hero.pos.z); if (d < it.r && d < bd) { bd = d; best = it; } }
  return best;
}
function interact() {
  const it = G.interact; if (!it || !playing()) return; Sound.init(); G.firing = false; $('toast').classList.remove('show');
  if (it.id === 'chest') { openChest(it.chest); return; }
  if (it.id === 'pc') { useComputer(it.desk); return; }
  if (it.id === 'beast') { openBeast(); return; }
  if (it.id === 'cage') { freeCage(it.cage); return; }
  if (it.id === 'paper') {
    G.state = 'auto'; G.auto = { to: World.readSpot, yaw: World.readYaw, t: 0, then() { G.state = 'cine'; G.cine = readCam; hero.startAction('read', { paperHome: World.paperHome }); setTimeout(() => Sound.paper(), 750); } };
  } else if (it.id === 'gun') {
    const c = World.crate, yaw = Math.atan2(c.crate.position.x - c.spot.x, c.crate.position.z - c.spot.z);
    G.state = 'auto'; G.auto = { to: c.spot, yaw, t: 0, then() { G.state = 'cine'; G.cine = gunCam; const home = gunMesh.getWorldPosition(new V3()); G.gunHomeQ = gunMesh.getWorldQuaternion(new THREE.Quaternion());
      hero.startAction('gun', { gunHome: home, done() { mountGun(); G.state = 'play'; G.cine = null; World.crate.ring.visible = false; Sound.pickup(); toast('تفنگ نوری آماده است! این مرحله ' + fa(G.floors) + ' طبقه دارد. پله‌های طبقهٔ بالا روی نقشه با نشانهٔ بنفش پیدا است؛ همهٔ موجودات را پیدا کن تا باز شود.', 6); lock(); } }); } };
  }
}
// ------------------------------------------------------------------ v7: the creature table behind where you start
// Every kind of creature on this floor gets a little picture card (rendered from its real 3D model) with its name.
// Once in the whole game you may choose how many creatures a level has and how strong they are.
const CUST_CNT = [0.25, 0.5, 0.75, 1, 1.5, 2, 3], CUST_STR = [0.4, 0.6, 0.8, 1, 1.3, 1.7, 2.2];
const CUST_CNT_N = ['خیلی کم', 'کم', 'کمی کمتر', 'عادی', 'بیشتر', 'دو برابر', 'سه برابر'], CUST_STR_N = ['خیلی ضعیف', 'ضعیف', 'کمی ضعیف‌تر', 'عادی', 'قوی‌تر', 'خیلی قوی', 'فوق‌العاده قوی'];
function customize(c, cu) {
  const st = clamp(+cu.str || 1, 0.3, 3), cn = clamp(+cu.cnt || 1, 0.2, 3);
  return Object.assign({}, c, { count: Math.max(1, Math.round(c.count * cn)), hpMul: c.hpMul * st, dmgMul: c.dmgMul * Math.sqrt(st), spdMul: c.spdMul * (st >= 1 ? 1 + (st - 1) * 0.08 : 1 - (1 - st) * 0.2), custom: cu });
}
const PORT = 192, portCache = {}; let portRig = null;
function portraitOf(type, boss) {
  const key = type + (boss ? '+' : ''); if (portCache[key]) return portCache[key];
  const S = PORT * 2;
  if (!portRig) {
    // the picture keeps the creature's own colours: soft key light, a cool rim, no tone mapping
    const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight('#fff8f0', '#3a3048', 0.55));
    const d = new THREE.DirectionalLight('#fff4e6', 0.85); d.position.set(2.5, 4, 5); const r = new THREE.DirectionalLight('#a8c8ff', 0.5); r.position.set(-4, 2.5, -3); sc.add(d, r);
    portRig = { sc, cam: new THREE.PerspectiveCamera(26, 1, 0.05, 80), rt: new THREE.WebGLRenderTarget(S, S), buf: new Uint8Array(S * S * 4), big: canv(S) };
  }
  const { sc, cam, rt, buf, big } = portRig; let obj, mini = null;
  if (type === 'mini') { mini = Swarm.makeMesh(1); mini.count = 1; mini.setMatrixAt(0, new THREE.Matrix4()); mini.setColorAt(0, new THREE.Color('#8fd0ff')); obj = mini; }
  else { const c = new Creature(type, new V3(), { theme: { id: '' }, hpMul: 1, dmgMul: 1, spdMul: 1 }, mulberry32(11 + type.length * 7), !!boss, false); c.bar.visible = false; if (c.shadow) c.root.remove(c.shadow); obj = c.root; obj.rotation.y = 0.32; }
  sc.add(obj); obj.updateMatrixWorld(true);
  const bb = mini ? new THREE.Box3(new V3(-1, -1, -1), new V3(1, 1, 1)) : new THREE.Box3().setFromObject(obj), ctr = bb.getCenter(new V3()), sz = bb.getSize(new V3());
  const R0 = Math.max(sz.y * 0.56, sz.x * 0.5, sz.z * 0.42) * 1.12, dist = R0 / Math.tan(cam.fov * Math.PI / 360);
  cam.position.copy(ctr).add(new V3(0.18, 0.3, 1).normalize().multiplyScalar(dist)); cam.lookAt(ctr); cam.updateMatrixWorld();
  const prev = renderer.getRenderTarget(), pc = renderer.getClearColor(new THREE.Color()), pa = renderer.getClearAlpha();
  try { renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, cam); renderer.readRenderTargetPixels(rt, 0, 0, S, S, buf); }
  finally { renderer.setRenderTarget(prev); renderer.setClearColor(pc, pa); sc.remove(obj); if (mini) { mini.geometry.dispose(); mini.material.dispose(); } }
  const g = big.getContext('2d'), img = g.createImageData(S, S), D = img.data;
  for (let y = 0; y < S; y++) { const src = (S - 1 - y) * S * 4, dst = y * S * 4;   // flip, and undo the blend onto the clear background
    for (let x = 0; x < S * 4; x += 4) { const a = buf[src + x + 3], k = a ? 255 / a : 0; D[dst + x] = Math.min(255, buf[src + x] * k); D[dst + x + 1] = Math.min(255, buf[src + x + 1] * k); D[dst + x + 2] = Math.min(255, buf[src + x + 2] * k); D[dst + x + 3] = a; } }
  g.putImageData(img, 0, 0); const out = canv(PORT); out.getContext('2d').drawImage(big, 0, 0, PORT, PORT);
  return portCache[key] = out;
}
// what this floor really holds: the creatures already waiting in the maze, the boss, and the horde of minis
function beastList() {
  const by = new Map(), out = [];
  for (const c of Herd.list) if (!c.golden && !c.boss && c.hp > 0) by.set(c.type, (by.get(c.type) || 0) + 1);
  if (!by.size && !Herd.boss) for (const t of G.cfg.types) by.set(t, 0);   // arena and timed runs: they arrive later, in waves
  for (const [t, n] of by) out.push({ type: t, n });
  if (Herd.boss) out.push({ type: Herd.boss.type, boss: true, n: 1 });
  if (Swarm.n > 0) out.push({ type: 'mini', mini: true, n: Swarm.n });
  return out;
}
const beastName = e => e.mini ? 'ریزه‌های گرد' : (e.boss ? 'غول ' : '') + CREATURES[e.type].name;
function beastCard(e) {
  const a = canv(256, 342), c = a.getContext('2d'), base = e.mini ? '#8fd0ff' : e.boss ? '#ffd34a' : CREATURES[e.type].cols[0];
  const dk = new THREE.Color(base).lerp(new THREE.Color('#140e18'), 0.55).getStyle(), lt = new THREE.Color(base).lerp(new THREE.Color('#ffffff'), 0.25).getStyle();
  c.beginPath(); c.roundRect ? c.roundRect(6, 6, 244, 330, 22) : c.rect(6, 6, 244, 330); const g = c.createLinearGradient(0, 0, 0, 342); g.addColorStop(0, dk); g.addColorStop(1, '#120c16'); c.fillStyle = g; c.fill();
  const rg = c.createRadialGradient(128, 118, 10, 128, 118, 120); rg.addColorStop(0, lt); rg.addColorStop(1, 'rgba(0,0,0,0)'); c.globalAlpha = 0.55; c.fillStyle = rg; c.fillRect(8, 8, 240, 230); c.globalAlpha = 1;
  c.drawImage(portraitOf(e.type, e.boss), 20, 14, 216, 216);
  c.lineWidth = 6; c.strokeStyle = e.boss ? '#ffd34a' : '#d8a848'; c.stroke();
  c.direction = 'rtl'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff4e0'; const nm = beastName(e);
  c.font = '800 ' + (nm.length > 13 ? 24 : 29) + 'px Vazirmatn, sans-serif'; c.fillText(nm, 128, 262);
  c.font = '700 22px Vazirmatn, sans-serif'; c.fillStyle = e.boss ? '#ffd34a' : '#ffcf8a'; c.fillText(e.boss ? 'رئیس این مرحله' : e.n ? fa(e.n) + ' تا' : 'در موج‌ها می‌آید', 128, 304);
  return a;
}
function buildBeastTable() {
  const list = beastList(); if (!list.length) { World.beast = null; return; }
  World.buildBestiary(list.map(beastCard), 'موجودات این ' + (G.floors > 1 ? 'طبقه' : 'مرحله'));
}
function strengthOf(e) { // 1–5 stars, against the plain slime of level one
  if (e.mini) return clamp(Math.round(G.cfg.hpMul * (G.cfg.strong ? 1.6 : 1)), 1, 5);
  const d = CREATURES[e.type], v = d.hp * G.cfg.hpMul * (e.boss ? 9 : 1) * (0.6 + d.dmg / 20);
  return clamp(Math.round(Math.log2(v / 14) + 0.5), 1, 5);
}
function openBeast() {
  if (!World.beast) return; G.state = 'beast'; G.firing = false; unlock(); Sound.paper();
  const list = beastList(), total = list.reduce((s, e) => s + (e.n | 0), 0), sp = LEVEL_SPECIAL[G.L];
  $('beastSub').textContent = (G.mode === 'level' ? 'مرحلهٔ ' + fa(G.L) + (G.floors > 1 ? '، طبقهٔ ' + fa(G.floor + 1) + ' از ' + fa(G.floors) : '') : 'این بازی') + (total ? ' — ' + fa(total) + ' موجود منتظرت هستند' : '') + (sp && G.mode === 'level' ? ' — ' + sp.label : '');
  $('beastGrid').innerHTML = list.map(e => { const d = e.mini ? null : CREATURES[e.type], st = strengthOf(e), tags = [];
    if (d) { if (d.ranged) tags.push('پرتاب می‌کند'); if (d.fly) tags.push('پرواز'); if (d.tiny) tags.push('ریز و تند'); if (d.heavy) tags.push('سنگین'); if (d.invis) tags.push('نامرئی'); if (d.split) tags.push('دو تا می‌شود'); if (d.move === 'charge') tags.push('یورش'); if (d.dive) tags.push('شیرجه'); }
    else tags.push('گروهی می‌آیند');
    return '<div class="bst' + (e.boss ? ' boss' : '') + '"><img alt="" src="' + portraitOf(e.type, e.boss).toDataURL() + '"><b>' + beastName(e) + '</b><small>' + (e.boss ? 'رئیس' : e.n ? fa(e.n) + ' تا' : 'در موج‌ها') + '</small><span class="stars">' + '★'.repeat(st) + '<span class="off">' + '★'.repeat(5 - st) + '</span></span><em>' + tags.join(' — ') + '</em></div>'; }).join('');
  refreshCustom(); show('beastView');
}
function closeBeast() { if (G.state !== 'beast') return; show(null); G.state = 'play'; last = performance.now(); lock(); }
let custPick = { c: 3, s: 3 };
function refreshCustom() {
  const box = $('beastCustom'), lv = G.mode === 'level', cu = save.custom, mine = cu && cu.L === G.L;
  const fresh = G.kills === G.kills0 && !G.exitOpen;
  box.classList.toggle('used', !!save.customUsed);
  $('bcCnt').value = custPick.c; $('bcStr').value = custPick.s; $('bcCntV').textContent = CUST_CNT_N[custPick.c]; $('bcStrV').textContent = CUST_STR_N[custPick.s];
  let note, can = false;
  if (!lv) note = 'در این حالت بازی فقط می‌توانی موجودات را ببینی. انتخاب تعداد و قدرت مخصوص مرحله‌های اصلی است.';
  else if (mine) note = 'انتخاب یک‌باره‌ات را برای همین مرحله استفاده کرده‌ای: تعداد «' + CUST_CNT_N[CUST_CNT.indexOf(cu.cnt)] + '» و قدرت «' + CUST_STR_N[CUST_STR.indexOf(cu.str)] + '».';
  else if (save.customUsed) note = 'انتخاب یک‌باره را قبلاً' + (cu ? ' برای مرحلهٔ ' + fa(cu.L) : '') + ' استفاده کرده‌ای؛ فقط یک بار در کل بازی ممکن است.';
  else if (!fresh) note = 'این انتخاب فقط قبل از اولین شکار در این طبقه ممکن است. در طبقهٔ بعد یا مرحلهٔ بعد دوباره سر بزن.';
  else { note = 'فقط یک بار در کل بازی می‌توانی برای یک مرحله انتخاب کنی چند موجود بیاید و چقدر قوی یا ضعیف باشند. روی همهٔ طبقه‌های همین مرحله اثر دارد.'; can = true; }
  $('bcNote').textContent = note; for (const id of ['bcCnt', 'bcStr', 'bcApply']) $(id).disabled = !can; $('bcRows').classList.toggle('hidden', !can);
}
$('bcCnt').oninput = () => { custPick.c = +$('bcCnt').value; refreshCustom(); };
$('bcStr').oninput = () => { custPick.s = +$('bcStr').value; refreshCustom(); };
$('bcApply').onclick = () => {
  if (G.state !== 'beast' || G.mode !== 'level' || save.customUsed) return;
  const cu = { L: G.L, cnt: CUST_CNT[custPick.c], str: CUST_STR[custPick.s] };
  save.custom = cu; save.customUsed = true; store();
  // bring the floor's creatures back the new way: same places, new numbers and strength
  const cfg = G.cfg = customize(G.cfgBase, cu); Herd.spawn(cfg, scene); spawnHorde(cfg, false);
  if (cfg.floor === goldenFloor(G.L, cfg.floors) && !G.goldenDone) Herd.addGolden(cfg);
  buildBeastTable(); Sound.pickup(); openBeast(); toast('انتخاب یک‌باره ثبت شد: ' + CUST_CNT_N[custPick.c] + ' — ' + CUST_STR_N[custPick.s], 4);
};
$('beastBack').onclick = closeBeast;
$('beastView').addEventListener('click', e => { if (e.target.id === 'beastView') closeBeast(); });
// ------------------------------------------------------------------ v7: the reverse mode and five new modes
// (data, the hunters' minds and your creature live in newmodes.js; this part ties them to the game)
const purlCache = {}; const purl = (t, b) => purlCache[t + (b ? '+' : '')] || (purlCache[t + (b ? '+' : '')] = portraitOf(t, b).toDataURL());
function startMode(id, s, form) {
  if (id !== 'reverse' && needAmmo(() => startMode(id, s, form))) return;
  if (form) { save.revForm = form; store(); }
  G.mode = id; Sound.init(); G.state = 'loading'; show('loading'); lock();
  $('loadTxt').textContent = 'در حال ساختن ' + modeDef(id).name + '، مرحلهٔ ' + fa(s) + '…';
  setTimeout(() => { const c = mode2Config(id, s); buildLevel(c.L, false, 0, null, c); fade(0); }, 40);
}
const mode2Goal = c => ({ reverse: fa(c.hunters) + ' شکارچی را گیج کن', dark: 'در تاریکی همه را پیدا کن', crystal: fa(c.crystals) + ' کریستال در ' + fmtTime(c.timeLimit), giants: GIANT_NAMES[c.bossType] + '!', rescue: fa(c.cages) + ' جوجه را نجات بده', escape: 'به دروازه برس!' })[c.mode2];
function mode2Tip() {
  const c = G.cfg, k = isTouch;
  switch (c.mode2) {
    case 'reverse': return 'تو ' + Rev.form.name + ' هستی! ' + (k ? 'دکمهٔ شلیک' : 'کلیک') + ' = ' + (Rev.form.spit ? 'پرتاب هاگ' : 'حمله') + '، ' + (k ? 'دکمهٔ ضربه' : 'C') + ' = غرش، ' + (k ? 'دکمهٔ ویژه' : 'F') + ' = استتار. حمله از پشت سر دوبرابر اثر دارد؛ «!» یعنی تو را دیده‌اند و «؟» یعنی دنبالت می‌گردند.';
    case 'dark': return 'مشعل‌ها خاموش‌اند. چراغ‌قوه‌ات را به سمت صداها بگیر؛ فانوس‌ماهی‌ها از دور می‌درخشند و پشمک‌های سایه‌ای خیلی تندند.';
    case 'crystal': return fa(c.crystals) + ' کریستال روی نقشه با الماس آبی پیدا است. پیش از تمام شدن وقت همه را جمع کن! موجودات تازه هم از راه می‌رسند.';
    case 'giants': return GIANT_NAMES[c.bossType] + ' منتظر توست! شکستش بده تا مرحله تمام شود. از ضربهٔ زمین‌کوبش بپر.';
    case 'rescue': return fa(c.cages) + ' جوجه در قفس‌های چوبی گیر افتاده‌اند. نزدیک هر قفس برو و ' + (k ? 'دکمهٔ کنش' : 'کلید E') + ' را بزن.';
    case 'escape': return 'گلولهٔ برفی تا ۵ ثانیهٔ دیگر راه می‌افتد! راه دروازه روی نقشه پیدا است. بدو و از موجودات سر راه جاخالی بده.';
  }
  return '';
}
// spread k spots over the maze, each as far as possible from the others and from where you start
function spreadSpots(k, minStart, seed) {
  const W = World.W, d = World.spawnDist, rng = mulberry32(seed), tiles = [], out = [];
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const v = d[j * W + i]; if (v >= minStart && !World.isWall(i, j) && !(i === World.exitTile[0] && j === World.exitTile[1])) tiles.push([i, j]); }
  for (let n = 0; n < k && tiles.length; n++) { let best = null, bd = -1; for (let t = 0; t < 50; t++) { const c = tiles[(rng() * tiles.length) | 0]; let md = 99; for (const o of out) md = Math.min(md, Math.abs(o[0] - c[0]) + Math.abs(o[1] - c[1])); if (md > bd) { bd = md; best = c; } } out.push(best); }
  return out.map(([i, j]) => new V3(i * T + (rng() - 0.5) * 1.2, 0, j * T + (rng() - 0.5) * 1.2));
}
function makeCrystal(p) {
  const g = new THREE.Group(); g.position.copy(p);
  const gem = new THREE.Mesh(geo('m2gem', () => new THREE.OctahedronGeometry(0.32, 0)), mat('#7ae8ff', { roughness: 0.08, metalness: 0.3, emissiveIntensity: 0.9, transparent: true, opacity: 0.92 })); gem.scale.set(0.8, 1.35, 0.8); gem.position.y = 1.0; g.add(gem);
  for (let k = 0; k < 3; k++) { const s2 = new THREE.Mesh(geo('m2gem', () => new THREE.OctahedronGeometry(0.32, 0)), mat('#b48aff', { roughness: 0.1, emissiveIntensity: 0.8 })); const a = k * 2.1; s2.scale.set(0.35, 0.6, 0.35); s2.position.set(Math.cos(a) * 0.35, 0.18, Math.sin(a) * 0.35); s2.rotation.z = Math.cos(a) * 0.4; g.add(s2); }
  glowSpr(g, '#7ae8ff', 2.2, 0, 1.0, 0); scene.add(g); return { g, gem, p: p.clone(), got: false };
}
function makeCage(p) {
  const g = new THREE.Group(); g.position.copy(p); const wood = mat('#8a5a32', { roughness: 0.85, emissiveIntensity: 0.05 }), dark = mat('#5a3a1e', { roughness: 0.9, emissiveIntensity: 0.03 });
  const base = new THREE.Mesh(geo('cgBase', () => new THREE.CylinderGeometry(0.72, 0.78, 0.14, 12)), wood); base.position.y = 0.07; g.add(base);
  const bars = new THREE.Group(); g.add(bars);
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, b = new THREE.Mesh(geo('cgBar', () => new THREE.CylinderGeometry(0.03, 0.03, 1.15, 6)), dark); b.position.set(Math.cos(a) * 0.62, 0.72, Math.sin(a) * 0.62); bars.add(b); }
  const ring = new THREE.Mesh(geo('cgRing', () => new THREE.TorusGeometry(0.62, 0.04, 6, 24)), wood); ring.rotation.x = Math.PI / 2; ring.position.y = 1.3; bars.add(ring);
  const roof = new THREE.Mesh(geo('cgRoof', () => new THREE.ConeGeometry(0.85, 0.55, 12)), mat('#c8483a', { roughness: 0.7, emissiveIntensity: 0.05 })); roof.position.y = 1.6; bars.add(roof);
  const chick = new THREE.Group(); chick.position.y = 0.14; g.add(chick); const yel = mat('#ffe066', { roughness: 0.8, emissiveIntensity: 0.25 });
  mesh(chick, SPH(0.22, 16, 12), yel, 0, 0.22, 0, 1, 0.95, 1); const head = new THREE.Group(); head.position.set(0, 0.5, 0.06); chick.add(head); mesh(head, SPH(0.15, 14, 10), yel, 0, 0, 0);
  cuteEyes(head, 0.03, 0.12, 0.045, 0.06); mesh(head, geo('cBeak', () => new THREE.ConeGeometry(0.035, 0.08, 6)), mat('#ff9a3a'), 0, -0.03, 0.16).rotation.x = Math.PI / 2; blush(head, -0.02, 0.12, 0.09, 0.025);
  for (const sd of [-1, 1]) mesh(chick, SPH(0.08, 8, 6), yel, sd * 0.21, 0.24, -0.02, 0.5, 0.9, 1);
  const hint = glowSpr(g, '#ffe066', 1.4, 0, 2.15, 0); scene.add(g);
  return { g, bars, chick, hint, p: p.clone(), freed: false, t: 0 };
}
function makeSnowball() {
  const r = 1.25, gm = new THREE.SphereGeometry(r, 36, 24), P = gm.attributes.position, v = new V3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); const k = 1 + 0.045 * Math.sin(v.x * 9 + v.y * 4) * Math.cos(v.z * 7 - v.y * 3) + 0.03 * Math.sin(v.y * 13 + v.z * 5); v.multiplyScalar(r * k); P.setXYZ(i, v.x, v.y, v.z); }
  gm.computeVertexNormals();
  const g = new THREE.Group(), body = new THREE.Mesh(gm, new THREE.MeshStandardMaterial({ color: '#f2f8ff', roughness: 0.92, emissive: '#bcd8ff', emissiveIntensity: 0.12 })); body.castShadow = true; body.position.y = r; g.add(body);
  const face = new THREE.Group(); face.position.set(0, r * 1.05, r * 0.92); g.add(face);
  cuteEyes(face, 0.18, 0.02, 0.16, 0.3); smile(face, -0.22, 0.06, 0.22); blush(face, -0.1, 0.03, 0.45, 0.1);
  mesh(face, geo('carrot', () => new THREE.ConeGeometry(0.1, 0.45, 10)), mat('#ff8a2a'), 0, -0.02, 0.22).rotation.x = Math.PI / 2;
  for (const sd of [-1, 1]) { const arm = mesh(g, geo('stick', () => new THREE.CylinderGeometry(0.035, 0.05, 1.0, 6)), mat('#6a4428', { roughness: 0.9, emissiveIntensity: 0.02 }), sd * r * 1.15, r * 1.15, 0); arm.rotation.z = -sd * 1.0; }
  g.visible = false; scene.add(g); return { g, body, face, r, p: new V3(), pause: 0, t: 0, rollT: 0, on: false };
}
function clearMode2() {
  const m = G.m2; if (m) { for (const c of m.crystals || []) scene.remove(c.g); for (const c of m.cages || []) scene.remove(c.g); if (m.ball) { scene.remove(m.ball.g); m.ball.body.geometry.dispose(); m.ball.body.material.dispose(); } }
  G.m2 = null; Hunt.clear(); Rev.clear();
}
function setupMode2(cfg, forMenu) {
  clearMode2(); if (!cfg.mode2 || forMenu) return;
  const m = G.m2 = { won: false, t: 0, need: 0, got: 0 }, id = cfg.mode2;
  if (id === 'reverse') {
    Hunt.spawn(scene, cfg); Rev.setup(scene, save.revForm); hero.root.visible = false;
    G.hp = G.maxHp = Rev.form.hp + 12 * up('hp'); m.need = Hunt.list.length; buildSkills();
  } else if (id === 'crystal') { m.crystals = spreadSpots(cfg.crystals, 3, cfg.seed + 71).map(makeCrystal); m.need = m.crystals.length; m.timeLeft = cfg.timeLimit; m.spawnT = 16; }
  else if (id === 'rescue') { m.cages = spreadSpots(cfg.cages, 3, cfg.seed + 83).map(makeCage); m.need = m.cages.length;
    for (const c of m.cages) { const a = Math.random() * 6.28, p = new V3(c.p.x + Math.cos(a) * 1.8, 0, c.p.z + Math.sin(a) * 1.8); World.collide(p, 0.5); Herd.add(new Creature(R.pick(Math.random, cfg.types), p, cfg, Math.random)); } }
  else if (id === 'escape') { m.ball = makeSnowball(); m.ballT = 5; G.exitOpen = true; const [i, j] = World.exitTile; G.exitFlow = World.bfs(i, j); m.need = 1; }
  else if (id === 'giants') m.boss = Herd.boss;
}
function updateMode2(dt, st) {
  const m = G.m2, c = G.cfg; if (!m) return; m.t += dt; const live = st === 'play' || st === 'cam';
  if (c.reverse) {
    if (live || st === 'ko' || st === 'done') {
      Hunt.update(dt, time, revEnv());
      Rev.update(dt, time, hero, { ko: st === 'ko', sparkles, hunt: huntEnv, stomped(h) { onRevHits(h, true); } });
      if (st === 'done' && Math.random() < dt * 2.5 && Rev.me) Rev.me.pop = 0.35;
    }
    if (live) {
      G.super = Math.min(100, G.super + dt * 2.2); if (Rev.calmT > 5 && G.hp < G.maxHp) G.hp = Math.min(G.maxHp, G.hp + dt * 3);
      if (!m.won && Hunt.standing() === 0) { m.won = true; G.slow = 0.8; shout('همه گیج شدند!'); setTimeout(modeWin, 900); }
    }
    return;
  }
  if (c.mode2 === 'crystal') {
    for (const k of m.crystals) { if (k.got) continue; k.gem.rotation.y += dt * 1.6; k.gem.position.y = 1.0 + Math.sin(time * 2 + k.p.x) * 0.12;
      if (live && Math.hypot(hero.pos.x - k.p.x, hero.pos.z - k.p.z) < 1.4) { k.got = true; m.got++; scene.remove(k.g); Sound.key(); buzz(25); sparkles.burst(k.p.clone().setY(1.0), '#7ae8ff', 50, 5, 0.3, 0.9); G.score += 150; G.super = Math.min(100, G.super + 12);
        shout(fa(m.got) + ' از ' + fa(m.need)); if (m.got >= m.need && !m.won) { m.won = true; setTimeout(modeWin, 700); } } }
    if (live && !m.won) { m.timeLeft -= dt; const p1 = Math.ceil(m.timeLeft); if (p1 !== m.lastSec && p1 <= 10 && p1 > 0) Sound.timer(p1 <= 3); m.lastSec = p1;
      if (m.timeLeft <= 0) { m.timeLeft = 0; m.won = true; modeLose('وقت تمام شد!', 'هنوز ' + fa(m.need - m.got) + ' کریستال مانده بود. این بار از راه کوتاه‌تر برو.'); }
      m.spawnT -= dt; if (m.spawnT <= 0) { m.spawnT = Math.max(9, 18 - c.mstage); Herd.prune(); if (Herd.alive() < c.count + 4) spawnSome(1 + (c.mstage > 3 ? 1 : 0), c, 4); } }
  } else if (c.mode2 === 'rescue') {
    for (const k of m.cages) { if (!k.freed) { k.hint.scale.setScalar(1.2 + Math.sin(time * 3 + k.p.z) * 0.25); k.chick.rotation.y = Math.sin(time * 1.3 + k.p.x) * 0.6; k.chick.position.y = 0.14 + Math.abs(Math.sin(time * 4 + k.p.x)) * 0.05; continue; }
      if (k.t < 2.2) { k.t += dt; k.bars.position.y = Math.min(2.2, k.t * 3); k.bars.rotation.y += dt * 4; k.chick.position.y = 0.14 + Math.abs(Math.sin(k.t * 9)) * 0.45; k.chick.rotation.y += dt * 8;
        if (k.t > 1.4) k.chick.scale.setScalar(Math.max(0.01, 1 - (k.t - 1.4) / 0.6)); if (Math.random() < dt * 20) sparkles.emit(k.p.x, 0.6 + Math.random(), k.p.z, (Math.random() - 0.5), 1, (Math.random() - 0.5), '#ffe066', 0.16, 0.6, 0);
        if (k.t >= 2.2) { k.chick.visible = false; sparkles.burst(k.p.clone().setY(0.8), '#ffe066', 30, 4, 0.25, 0.7); } } }
  } else if (c.mode2 === 'escape') {
    const b = m.ball;
    if (live && m.ballT > 0) { const p0 = Math.ceil(m.ballT); m.ballT -= dt; const p1 = Math.ceil(m.ballT); if (p1 !== p0 && p1 > 0) { shout(fa(p1)); Sound.timer(p1 <= 2); }
      if (m.ballT <= 0) { b.on = true; b.g.visible = true; b.p.copy(World.spawn); sparkles.burst(b.p.clone().setY(1.2), '#ffffff', 60, 6, 0.35, 0.9); Sound.slam(); G.shake = 0.4; toast('گلولهٔ برفی راه افتاد! بدو!', 3); } }
    if (b.on && (live || st === 'ko')) {
      b.pause -= dt; const P = hero.pos, dx = P.x - b.p.x, dz = P.z - b.p.z, d = Math.hypot(dx, dz);
      let gx = 0, gz = 0; const [ti, tj] = World.tileOf(b.p.x, b.p.z), [pi, pj] = World.tileOf(P.x, P.z);
      if ((ti === pi && tj === pj) || d < 3) { gx = dx / (d || 1); gz = dz / (d || 1); }
      else { const W = World.W, F = G.flow, here = F[tj * W + ti]; let best = here, bi = ti, bj = tj; for (const [a, e] of DIRS) { if (World.isWall(ti + a, tj + e)) continue; const v = F[(tj + e) * W + ti + a]; if (v >= 0 && (best < 0 || v < best)) { best = v; bi = ti + a; bj = tj + e; } }
        const tx = bi * T - b.p.x, tz = bj * T - b.p.z, L = Math.hypot(tx, tz) || 1; gx = tx / L; gz = tz / L; }
      const sp = b.pause > 0 ? 0 : c.chase * (G.freezeT > 0 ? 0.3 : 1) * (d > 25 ? 1.25 : 1); b.vx = damp(b.vx || 0, gx * sp, 3, dt); b.vz = damp(b.vz || 0, gz * sp, 3, dt);
      b.p.x += b.vx * dt; b.p.z += b.vz * dt; World.collide(b.p, b.r * 0.85);
      const v = Math.hypot(b.vx, b.vz); b.g.position.copy(b.p); if (v > 0.1) { const yaw = Math.atan2(b.vx, b.vz); b.g.rotation.y = dampAngle(b.g.rotation.y, yaw, 6, dt); b.rollT += v * dt / b.r; }
      b.body.rotation.x = b.rollT; b.face.position.y = b.r * 1.05 + Math.sin(time * 7) * 0.03 * (v > 0.5 ? 1 : 0);
      if (v > 0.5 && Math.random() < dt * 30) sparkles.emit(b.p.x + (Math.random() - 0.5) * 1.6, 0.1, b.p.z + (Math.random() - 0.5) * 1.6, -b.vx * 0.2, 0.8, -b.vz * 0.2, '#ffffff', 0.22, 0.6, -2);
      b.t -= dt; if (b.t <= 0 && d < 16) { b.t = 0.7; const q = panOf(b.p); Sound.at(q.pan, clamp(1 - d / 16, 0.1, 0.8), () => Sound.roll()); }
      if (live && d < b.r + 0.45 && P.y < 1.8 && b.pause <= 0) { ctx.hurt(22 + c.mstage * 2.5, b.p); b.pause = 1.3; G.shake = 0.5; sparkles.burst(P.clone().setY(1), '#ffffff', 40, 5, 0.3, 0.6); }
    }
  } else if (c.mode2 === 'giants') { if (live && !m.won && m.boss && m.boss.hp <= 0) { m.won = true; setTimeout(modeWin, 1600); } }
  else if (c.mode2 === 'dark') { if (live && !m.won && m.t > 2 && aliveAll() === 0) { m.won = true; shout('همه پیدا شدند!'); setTimeout(modeWin, 900); } }
}
function freeCage(k) {
  if (!G.m2 || k.freed) return; k.freed = true; G.m2.got++; Sound.key(); Sound.chest(); buzz(30); G.score += 200; G.super = Math.min(100, G.super + 15);
  toast('جوجه آزاد شد و به خانه پرید! ' + fa(G.m2.got) + ' از ' + fa(G.m2.need), 2.5); scene.remove(k.hint); coins.burst(k.p.clone().setY(0.8), 6, 1);
  if (G.m2.got >= G.m2.need && !G.m2.won) { G.m2.won = true; setTimeout(modeWin, 2300); }
}
// the reverse mode: what the hunters can sense and what happens when they land a hit on you
const huntEnv = { down(m) { G.kills++; G.score += 120; nums.add(new V3(m.pos.x, 2.2, m.pos.z), 'گیج شد!', 'crit'); Sound.dizzy(); toast(m.spec.name + ' گیج شد و نشست! ' + fa(Hunt.standing()) + ' شکارچی مانده.', 2.2); coins.burst(new V3(m.pos.x, 1, m.pos.z), 4, 1); } };
function revEnv() {
  return { player: Rev.me ? Rev.chest(hero) : hero.pos, alive: G.state === 'play' || G.state === 'cam', vis: Rev.visibility(), flow: G.flow, r: Rev.me ? Math.max(0.45, Rev.me.r * 0.9) : 0.5, aim: G.cfg.hunterAim, sparkles,
    hurt(d, from) { if (G.inv > 0) return; ctx.hurt(d, from); Rev.calmT = 0; }, spotted(m) { const q = panOf(m.pos); Sound.at(q.pan, clamp(0.7 - q.d / 30, 0.15, 0.6), () => Sound.camSw()); nums.add(new V3(m.pos.x, 2.4, m.pos.z), 'دیدمت!', 'block'); },
    shotSound(from, w) { const q = panOf(from); if (q.d < 26) Sound.at(q.pan, clamp(0.55 - q.d / 50, 0.08, 0.4), () => Sound[w.snd] ? Sound[w.snd]() : Sound.shoot()); },
    landed(m, p, sneak) { onRevHits([{ m, sneak }]); }, hunt: huntEnv,
    step(p) { const q = panOf(p); if (q.d < 20) Sound.at(q.pan, clamp(0.45 - q.d / 44, 0.04, 0.35), () => Sound.step2(false, G.cfg.theme.floorK)); } };
}
function onRevHits(hits, stomp) {
  if (!hits.length) return; G.super = Math.min(100, G.super + 6 * hits.length); G.hitStop = 0.05; Sound.hit(); buzz(20); flashCross && flashCross();
  for (const h of hits) { const p = new V3(h.m.pos.x, 1.3, h.m.pos.z); sparkles.burst(p, h.sneak ? '#ffe36b' : '#ffb0d0', h.sneak ? 16 : 9, 3, 0.18, 0.4); if (h.sneak || stomp) nums.add(p.clone().setY(2.1), stomp ? 'پرش روی سر!' : 'غافلگیر!', 'crit'); }
  Hunt.noise(hero.pos, 9);
}
function revAttack() {
  if (!playing() || !Rev.me) return; const aim = aimInfo();
  if (Rev.attack(G.camYaw, aim.point, hero, { hunt: huntEnv, lunge(yaw, v) { G.dashV.set(Math.sin(yaw) * v, 0, Math.cos(yaw) * v); G.dashT = 0.13; }, bit(h) { if (h.length) onRevHits(h); else Sound.dash(); }, spit(from) { Sound.splat(); sparkles.burst(from, '#a8ff7a', 6, 2, 0.14, 0.25); Hunt.noise(hero.pos, 7); } })) G.fireCd = Rev.atkCd;
}
function revRoar() {
  if (!playing() || !Rev.me) return;
  if (G.shockCd > 0) { if (G.hintT <= 0) { weaponPop('غرش تا ' + fa(Math.ceil(G.shockCd)) + ' ثانیهٔ دیگر آماده است'); G.hintT = 1; } return; }
  G.shockCd = shockCdOf(); const r = Rev.roar(hero, { hunt: huntEnv }); Sound.shock(); G.shake = Rev.form.slam ? 0.5 : 0.3; buzz(60); Rev.me.pop = 0.4;
  for (let k = 0; k < 40; k++) { const a = k / 40 * 6.283; sparkles.emit(hero.pos.x + Math.cos(a) * 0.6, 0.3, hero.pos.z + Math.sin(a) * 0.6, Math.cos(a) * r.R * 1.6, 0.4, Math.sin(a) * r.R * 1.6, Rev.form.slam ? '#ffcf8a' : '#c8f0ff', 0.25, 0.45, 0); }
  if (r.n) nums.add(new V3(hero.pos.x, 2.2, hero.pos.z), fa(r.n) + ' گیج', 'crit');
}
function revHide() {
  if (!playing() || !Rev.me) return;
  if (G.super < 100) { if (G.hintT <= 0) { weaponPop('استتار هنوز پر نشده: ' + fa(Math.floor(G.super)) + '٪'); G.hintT = 1.2; } return; }
  G.super = 0; Rev.hide(); Sound.freeze ? Sound.freeze() : Sound.superReady(); toast('استتار! تا ۶ ثانیه شکارچی‌ها تقریباً نمی‌بینندت.', 2.5); sparkles.burst(hero.pos.clone().setY(0.8), '#c8f0ff', 40, 4, 0.25, 0.7);
}
function modeHud() {
  const m = G.m2, c = G.cfg; if (!m) return false;
  if (c.reverse) { setText('leftL', 'شکارچی‌ها'); setText('left', fa(Hunt.standing()) + ' از ' + fa(Hunt.list.length)); setText('wName', 'شکل'); setText('ammo', Rev.form ? Rev.form.name : '—'); return true; }
  if (c.mode2 === 'crystal') { setText('leftL', 'کریستال'); setText('left', fa(m.got) + ' از ' + fa(m.need)); const tl = Math.ceil(m.timeLeft), ts = fmtTime(tl); if (hudCache.timer !== ts) { hudCache.timer = ts; $('timer').textContent = ts; $('timer').classList.toggle('low', tl <= 15); } return true; }
  if (c.mode2 === 'rescue') { setText('leftL', 'جوجه‌ها'); setText('left', fa(m.got) + ' از ' + fa(m.need)); return true; }
  if (c.mode2 === 'escape') { const ex = World.exit.pos, [i, j] = World.tileOf(hero.pos.x, hero.pos.z), f = G.exitFlow ? G.exitFlow[j * World.W + i] : -1; setText('leftL', 'تا دروازه'); setText('left', f >= 0 ? fa(Math.max(1, Math.round(f * T))) + ' متر' : '—'); return true; }
  return false;
}
function drawMode2Map(c, W, s) {
  const m = G.m2, X = x => (W - 1) * s - x / T * s + s / 2;
  for (const k of m.crystals || []) { if (k.got) continue; const x0 = X(k.p.x), y0 = X(k.p.z); c.fillStyle = '#7ae8ff'; c.beginPath(); c.moveTo(x0, y0 - 6); c.lineTo(x0 + 4.5, y0); c.lineTo(x0, y0 + 6); c.lineTo(x0 - 4.5, y0); c.closePath(); c.fill(); }
  for (const k of m.cages || []) { if (k.freed) continue; c.fillStyle = '#ffe066'; c.beginPath(); c.arc(X(k.p.x), X(k.p.z), 4.5, 0, 7); c.fill(); c.strokeStyle = '#5a3a1e'; c.lineWidth = 1.5; c.stroke(); }
  if (m.ball && m.ball.on) { c.fillStyle = '#ffffff'; c.strokeStyle = '#7ab8ff'; c.lineWidth = 2; c.beginPath(); c.arc(X(m.ball.p.x), X(m.ball.p.z), 7, 0, 7); c.fill(); c.stroke(); }
  for (const h of Hunt.list) { const d = Math.hypot(h.pos.x - hero.pos.x, h.pos.z - hero.pos.z); if (h.dizzy <= 0 && d > 16 && h.state !== 'hunt' && G.radar <= 0) continue;
    const x0 = X(h.pos.x), y0 = X(h.pos.z), a = Math.atan2(-Math.cos(h.h.yaw), -Math.sin(h.h.yaw)); c.save(); c.translate(x0, y0); c.rotate(a); c.fillStyle = h.dizzy > 0 ? '#8a8a8a' : h.state === 'hunt' ? '#ff5a4a' : '#ffae4a';
    c.beginPath(); c.moveTo(7, 0); c.lineTo(-5, 5); c.lineTo(-5, -5); c.closePath(); c.fill(); c.restore(); }
}
function modeWin() {
  const c = G.cfg; if (!c.mode2 || G.state === 'done' || G.state === 'ko') return;
  const id = c.mode2, s = c.mstage, d = modeDef(id);
  G.state = 'done'; G.firing = false; G.scopeHold = false; unlock(); hero.startAction('cheer'); G.cine = winCam; Sound.win(); confetti.burst(new V3(hero.pos.x, 2.4, hero.pos.z), 140, 6);
  const f = G.hp / G.maxHp, stars = f > 0.6 ? 3 : f > 0.3 ? 2 : 1, left = coins.take(), prize = Math.round(mode2Reward(id, s) * (0.6 + 0.2 * stars));
  save.coins += left + prize; G.coinsGot += left + prize;
  save.mstage[id] = Math.max(save.mstage[id] | 0, Math.min(d.n + 1, s + 1)); save.mstars[id] = save.mstars[id] || {}; save.mstars[id][s] = Math.max(save.mstars[id][s] | 0, stars);
  addXP(50 + s * 15); store(); setTimeout(() => { if (G.state === 'done') showMdone(true, stars, left + prize); }, 2000);
}
function modeLose(title, sub) {
  G.state = 'done'; G.firing = false; G.scopeHold = false; unlock(); Sound.lose(); store();
  setTimeout(() => { if (G.state === 'done') showMdone(false, 0, 0, title, sub); }, 1400);
}
const MODE_WIN_TXT = { reverse: 'همهٔ شکارچی‌ها گیج نشستند و ستاره دیدند!', dark: 'همهٔ موجودات شب را در تاریکی پیدا کردی!', crystal: 'همهٔ کریستال‌ها را به‌موقع جمع کردی!', giants: 'غول را شکست دادی!', rescue: 'همهٔ جوجه‌ها آزاد شدند و به خانه برگشتند!', escape: 'از دست گلولهٔ برفی فرار کردی!' };
function showMdone(win, stars, prize, title, sub) {
  const c = G.cfg, id = c.mode2, s = c.mstage, d = modeDef(id), last = s >= d.n; G.mdone = { id, s };
  $('mdT').textContent = win ? (last ? 'همهٔ مرحله‌های «' + d.name + '» تمام شد!' : 'مرحلهٔ ' + fa(s) + ' تمام شد!') : title;
  $('mdS').textContent = win ? MODE_WIN_TXT[id] : sub || '';
  $('mdStars').innerHTML = win ? [1, 2, 3].map(k => '<b class="' + (k <= stars ? 'on' : '') + '">★</b>').join('') : '';
  const stats = [[fmtTime(Math.round(G.time)), 'زمان'], [fa(Math.max(0, Math.round(G.hp / G.maxHp * 100))) + '٪', 'جان'], [fa(prize), 'سکه']];
  if (id === 'reverse') stats.unshift([fa(Hunt.list.length - Hunt.standing()) + ' از ' + fa(Hunt.list.length), 'شکارچی']);
  else if (id === 'crystal' || id === 'rescue') stats.unshift([fa(G.m2.got) + ' از ' + fa(G.m2.need), id === 'crystal' ? 'کریستال' : 'جوجه']); else stats.unshift([fa(G.kills), 'موجود']);
  $('mdStats').innerHTML = stats.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
  $('mdNext').classList.toggle('hidden', !win || last); show('mdone');
}
$('mdNext').onclick = () => { const m = G.mdone; if (m) startMode(m.id, m.s + 1); };
$('mdAgain').onclick = () => { const m = G.mdone; if (m) startMode(m.id, m.s); };
$('mdModes').onclick = () => { const m = G.mdone; toMenuThen(() => openModes(m && m.id)); };
$('mdMenu').onclick = () => toMenu();
// the hub: six cards, a stage picker, and in the reverse mode the creature you want to be
let mvSel = null, mvStage = 1, mvForm = null;
function openModes(sel) { Sound.init(); mvSel = sel || mvSel; renderModes(); show('modesView'); }
function renderModes() {
  $('mvGrid').innerHTML = MODES2.map(d => { const un = Math.min(d.n, save.mstage[d.id] || 1), done = (save.mstage[d.id] | 0) > d.n, st = Object.values(save.mstars[d.id] || {}).reduce((a, b) => a + (b | 0), 0);
    return `<button class="mv${mvSel === d.id ? ' on' : ''}" data-m="${d.id}" style="--c:${d.col}"><span class="pics">${d.types.slice(0, 3).map(t => `<img alt="" src="${purl(t)}">`).join('')}</span><b>${d.name}</b><small>${done ? 'تمام شد!' : 'مرحلهٔ ' + fa(un) + ' از ' + fa(d.n)} — ★ ${fa(st)}</small></button>`; }).join('');
  const d = modeDef(mvSel); $('mvPanel').classList.toggle('hidden', !d); if (!d) return;
  const un = Math.min(d.n, save.mstage[d.id] || 1); if (mvStage > un || mvStage < 1 || $('mvPanel').dataset.m !== d.id) mvStage = un; $('mvPanel').dataset.m = d.id; $('mvPanel').style.setProperty('--c', d.col);
  $('mvName').textContent = d.name; $('mvDesc').textContent = d.desc;
  if (d.id === 'reverse') { mvForm = mvForm || save.revForm;
    $('mvForms').innerHTML = '<h4>کدام موجود باشی؟</h4>' + REV_FORMS.map(f => `<button class="fm${f.id === mvForm ? ' on' : ''}" data-f="${f.id}"><img alt="" src="${purl(f.id)}"><b>${f.name}</b><small>جان ${fa(f.hp)} — سرعت ${fa(Math.round(f.speed * 100))}٪</small><em>${f.desc}</em></button>`).join(''); }
  else $('mvForms').innerHTML = '<h4>موجودات این حالت</h4><div class="mvtypes">' + d.types.map(t => `<span><img alt="" src="${purl(t)}"><b>${CREATURES[t].name}</b></span>`).join('') + '</div>';
  const ss = save.mstars[d.id] || {};
  $('mvStages').innerHTML = Array.from({ length: d.n }, (_, k) => k + 1).map(k => `<button data-s="${k}" class="${k === mvStage ? 'on' : ''}" ${k > un ? 'disabled' : ''}>${fa(k)}<i>${ss[k] ? '★'.repeat(ss[k]) : k > un ? '🔒' : ''}</i></button>`).join('');
  $('mvGo').textContent = 'شروع ' + d.name + ' — مرحلهٔ ' + fa(mvStage);
}
$('mvGrid').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; mvSel = b.dataset.m; Sound.swap && Sound.swap(); renderModes(); });
$('mvForms').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; mvForm = b.dataset.f; renderModes(); });
$('mvStages').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b || b.disabled) return; mvStage = +b.dataset.s; renderModes(); });
$('mvGo').onclick = () => { if (mvSel) startMode(mvSel, mvStage, mvSel === 'reverse' ? mvForm : null); };
$('mvBack').onclick = () => { refreshMenu(); show('menu'); };
$('modesBtn').onclick = () => openModes(mvSel || 'dark');
$('revBtn').onclick = () => openModes('reverse');
function autopilot(dt) {
  const a = G.auto; a.t += dt; const dx = a.to.x - hero.pos.x, dz = a.to.z - hero.pos.z, d = Math.hypot(dx, dz);
  if (d > 0.03 && a.t < 5) { const sp = Math.min(2.6, d * 4 + 0.3); hero.vel.set(dx / d * sp, 0, dz / d * sp); hero.pos.addScaledVector(hero.vel, dt); if (Math.hypot(a.to.x - hero.pos.x, a.to.z - hero.pos.z) > d) hero.pos.set(a.to.x, 0, a.to.z); hero.yaw = dampAngle(hero.yaw, Math.atan2(dx, dz), 10, dt); }
  else { hero.vel.set(0, 0, 0); hero.pos.set(a.to.x, 0, a.to.z); hero.yaw = dampAngle(hero.yaw, a.yaw, 9, dt); if (Math.abs(angDiff(hero.yaw, a.yaw)) < 0.03) { hero.yaw = a.yaw; G.auto = null; a.then(); } }
  G.camYaw = dampAngle(G.camYaw, hero.yaw, 3, dt);
}
const _rq = new THREE.Quaternion(), _readLocal = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5, Math.PI, 0, 'YXZ'));
function placePropsInHands() {
  const A = hero.act; if (!A) return;
  if ((A.name === 'read' || A.name === 'unread') && A.paperT !== undefined) {
    const P = World.paper; hero.root.getWorldQuaternion(_rq); const readQ = _rq.clone().multiply(_readLocal);
    if (A.paperT === 0) { P.position.copy(World.paperHome); P.quaternion.copy(World.paperHomeQ); }
    else if (A.paperT === 2) { P.position.copy(hero.local(0, 1.3 + Math.sin(time * 1.7) * 0.004, 0.34)); P.quaternion.copy(readQ); if (!G.readShown) openRead(); }
    else { const s = A.paperS, off = new V3(0, -0.06, 0.04).lerp(new V3(0.1, 0.03, 0), s), rl = A.paperRL; P.position.copy(hero.local(rl.x + off.x, rl.y + off.y, rl.z + off.z)); P.quaternion.copy(World.paperHomeQ).slerp(readQ, s); }
  }
  if (A.name === 'gun' && A.gunT === 1) {
    if (gunMesh.parent !== scene) scene.attach(gunMesh);
    const s = A.gunS, off = new V3(0, -0.07, 0.05).lerp(new V3(0, -0.02, 0.06), s), rl = A.gunRL;
    gunMesh.position.copy(hero.local(rl.x + off.x, rl.y + off.y, rl.z + off.z));
    const mq = hero.gunMount.getWorldQuaternion(new THREE.Quaternion());
    gunMesh.quaternion.copy(G.gunHomeQ).slerp(mq, s).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), A.roll));
  }
}
function openRead() { G.readShown = true; G.state = 'read'; unlock(); show('paperView'); const b = $('closePaper'); $('closePaperX').onclick = closeRead; $('paperBody').scrollTop = 0; if (b) { b.onclick = closeRead; } }
function closeRead() {
  if (G.state !== 'read') return; show(null); G.state = 'cine'; Sound.paper(); lock();
  hero.act.closing = true; hero.act.done = () => { G.state = 'play'; G.cine = null; G.readShown = false; if (!hero.hasGun) toast('حالا تفنگ نوری را از روی جعبهٔ چوبی بردار.', 5); };
}

// ------------------------------------------------------------------ combat
function startReload() { if (!hero.hasGun || G.reloadT > 0 || G.ammo >= Math.min(G.mag, ammoOf(WEAPONS[G.wi])) || !playing()) return; const w = WEAPONS[G.wi]; G.reloadT = w.reload * (1 - 0.08 * up('mag')) * (1 - 0.1 * wl(w, 'l')); Sound.reload(); }
const _dir = new V3();
function aimInfo() {
  const o = camera.position, dir = camera.getWorldDirection(_dir).clone();
  const t0 = Math.max(0.5, dir.dot(new V3(hero.pos.x, 1.2 + hero.pos.y, hero.pos.z).sub(o)));
  let tHit = 90; for (let t = t0; t < 90; t += 0.2) { const p = o.clone().addScaledVector(dir, t); if (p.y < 0 || (!G.cfg.theme.sky && p.y > WALL_H) || World.wallAt(p.x, p.z)) { tHit = t; break; } }
  let best = null, bt = tHit, assist = null, ba = isTouch ? 0.12 : 0.06;
  for (const c of Herd.list) {
    if (c.hp <= 0 || !c.root.visible) continue; const ctr = new V3(c.pos.x, c.y + c.h * 0.5, c.pos.z), rad = Math.max(c.r, c.h * 0.5);
    const oc = ctr.clone().sub(o), tc = oc.dot(dir); if (tc < t0 || tc > tHit + rad) continue; const d2 = oc.lengthSq() - tc * tc;
    if (d2 < rad * rad) { const th = tc - Math.sqrt(rad * rad - d2); if (th < bt) { bt = th; best = c; } }
    else { const ang = Math.atan2(Math.sqrt(d2) - rad, tc); if (ang < ba && World.los(ctr, hero.pos)) { ba = ang; assist = { c, ctr }; } }
  }
  G.aimDist = tHit;
  if (best) return { point: o.clone().addScaledVector(dir, bt), target: best, t0, tHit, dir, o };
  if (assist) return { point: assist.ctr, target: assist.c, assisted: true, t0, tHit, dir, o };
  return { point: o.clone().addScaledVector(dir, tHit), target: null, t0, tHit, dir, o };
}
function fire() {
  if (G.mode === 'reverse') { revAttack(); return; }
  if (!hero.hasGun) { if (G.hintT <= 0) { toast(World.crate ? 'اول تفنگ را از روی جعبهٔ چوبی بردار.' : 'تفنگی در دست نداری.'); G.hintT = 3; } return; }
  if (G.reloadT > 0 || G.fireCd > 0) return;
  const w = WEAPONS[G.wi];
  if (G.ammo <= 0 || ammoOf(w) <= 0) { G.ammo = Math.min(G.ammo, ammoOf(w)); Sound.empty(); if (ammoOf(w) <= 0) outOfAmmo(); else startReload(); return; }
  G.fireCd = w.cd / (1 + 0.1 * up('rate')) / (1 + 0.1 * wl(w, 'r')); G.ammo--; spendAmmo(w); hero.recoil = w.recoil; G.aimHold = 0.8;
  const m = gunMesh.localToWorld(gunMesh.userData.muzzle.clone()), aim = aimInfo(), d0 = aim.point.clone().sub(m), dist = d0.length(); d0.normalize();
  const pw = G.power > 0, dmg = w.dmg * G.cfg.gunMul * (1 + 0.12 * up('dmg')) * (1 + 0.15 * wl(w, 'd')) * (pw ? 2 : 1);
  let pellets = w.pellets, fan = [0];
  if (G.triple > 0) { if (w.id === 'spread' || w.id === 'bshot') pellets += w.id === 'bshot' ? 3 : 5; else if (!w.hitscan) fan = [0, -0.075, 0.075]; }
  if (w.hitscan) { if (w.beam) beamShot(w, m, aim, dmg, pw); else if (w.pierce) snipe(w, m, aim, dmg, pw); else chainZap(w, m, aim, dmg, pw); pellets = 0; }
  for (const a of fan) for (let k = 0; k < pellets; k++) {
    const d = d0.clone(); if (a) d.applyAxisAngle(UP, a);
    if (w.spread && G.zoom < 0.5) d.add(new V3(Math.random() * 2 - 1, (Math.random() * 2 - 1) * 0.6, Math.random() * 2 - 1).multiplyScalar(w.spread)).normalize();
    spawnBolt(w, m, d, a ? dmg * 0.6 : dmg, pw, dist);
  }
  muzzle.position.copy(m); muzzle.intensity = w.id === 'laser' || w.beam || w.id === 'water' ? 1.6 : 3; muzzle.color.set(pw ? '#ffc04a' : w.glow);
  if (!w.beam) mflash.show(m, pw ? '#ffd36b' : w.glow, w.id === 'sniper' ? 0.95 : w.id === 'water' ? 0.22 : w.id === 'laser' ? 0.3 : 0.5);
  sparkles.emit(m.x, m.y, m.z, d0.x * 2, d0.y * 2 + 0.5, d0.z * 2, pw ? '#ffd36b' : w.col, w.id === 'spread' || w.id === 'bshot' ? 0.6 : 0.35, 0.12, 0);
  if (w.casing || w.id === 'blaster' || w.id === 'spread' || w.id === 'laser') { // little brass shells hop out of the side of the gun
    const cy = G.camYaw, rx = -Math.cos(cy), rz = Math.sin(cy), p = gunMesh.localToWorld(new V3(0, 0.12, 0.05));
    casings.eject(p, new V3(rx * (1.6 + Math.random()) - Math.sin(cy) * 0.6, 2.2 + Math.random() * 1.2, rz * (1.6 + Math.random()) - Math.cos(cy) * 0.6), w.id === 'laser' ? '#9fe86a' : '#e8c060');
  }
  if (!w.beam || ++G.beamN % 3 === 0) Sound[w.snd](); G.camPitch = Math.min(0.7, G.camPitch + w.kick * (1 - 0.6 * G.zoom));
  if (w.id === 'spread' || w.id === 'bshot') { G.shake = Math.max(G.shake, 0.06); buzz(12); } else if (w.id === 'sniper') { G.shake = Math.max(G.shake, 0.12); buzz(25); G.fovKick = Math.max(G.fovKick, 0.25); }
  if (G.ammo === 0) setTimeout(() => { if (ammoOf(WEAPONS[G.wi]) > 0) startReload(); else outOfAmmo(); }, 220);
}
function spawnBolt(w, from, d, dmg, pw, dist, drone) {
  const L = boltLook(w.id, pw), b = new THREE.Mesh(L.geo, L.mat); b.add(new THREE.Mesh(L.ggeo, L.gmat));
  b.position.copy(from); if (w.boomer) d.y *= 0.3; b.lookAt(from.clone().add(d)); scene.add(b);
  const vel = d.clone().multiplyScalar(w.speed); if (w.grav) vel.y += 0.5 * w.grav * Math.min(dist, 30) / w.speed;
  bolts.push({ m: b, vel, life: w.life, dmg, grav: w.grav || 0, splash: w.splash || 0, knock: w.knock, col: pw ? '#ffd36b' : w.col, drone: !!drone, wid: w.id,
    boomer: !!w.boomer, out: w.boomer ? w.range / w.speed : 0, age: 0, ret: false, hits: w.boomer ? new Set() : null, speed: w.speed, meteor: w.id === 'meteor',
    wet: !!w.wet, chill: w.chill || 0, lob: !!w.lob, bounces: w.lob ? 2 : 0, confetti: !!w.confetti, mini: !!w.bubbles });
}
// the laser gun: a steady beam for as long as you hold the trigger
function beamShot(w, m, aim, dmg, pw) {
  const col = pw ? '#ffc04a' : w.glow; tracers.ray(m, aim.point, col);
  if (aim.target && aim.target.hp > 0) { _bd.copy(aim.point).sub(m).normalize(); hitCreature(aim.target, aim.point.clone(), { dmg, col: w.col, knock: w.knock, wid: w.id, quiet: true }); }
  else if (Swarm.n) { const h = Swarm.ray(aim.o, aim.dir, Math.min(aim.tHit, 40), 1)[0]; if (h) { _bd.copy(aim.dir); hitMini(h.k, aim.o.clone().addScaledVector(aim.dir, h.t), { dmg, col: w.col, knock: w.knock, wid: w.id, quiet: true }); } }
  if (Math.random() < 0.5) sparkles.emit(aim.point.x, aim.point.y, aim.point.z, (Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2, w.col, 0.18, 0.25, -3);
}
// the scoped rifle: an instant shot that passes through several creatures in a row
function snipe(w, m, aim, dmg, pw) {
  const o = aim.o, dir = aim.dir, hits = [], scoped = G.zoom > 0.6;
  for (const c of Herd.list) {
    if (c.hp <= 0 || !c.root.visible) continue; const ctr = new V3(c.pos.x, c.y + c.h * 0.5, c.pos.z), rad = Math.max(c.r, c.h * 0.5) * 1.05;
    const oc = ctr.clone().sub(o), tc = oc.dot(dir); if (tc < aim.t0 || tc > aim.tHit + rad) continue; const d2 = oc.lengthSq() - tc * tc;
    if (d2 < rad * rad) hits.push({ c, t: tc - Math.sqrt(rad * rad - d2) });
  }
  if (!hits.length && aim.assisted && aim.target) hits.push({ c: aim.target, t: aim.point.distanceTo(o) });
  hits.sort((a, b) => a.t - b.t);
  let d = dmg * (scoped ? 1.25 : 1), n = 0, end = aim.tHit;
  for (const h of hits) { if (n >= w.pierce) break; const p = o.clone().addScaledVector(dir, h.t); _bd.copy(dir); hitCreature(h.c, p, { dmg: d, col: w.col, knock: w.knock, wid: w.id, crit: scoped ? 0.25 : 0 }); d *= 0.8; n++; if (n >= w.pierce) end = h.t; }
  if (Swarm.n && n < w.pierce) { const mh = Swarm.ray(o, dir, aim.tHit, w.pierce - n); _bd.copy(dir); Swarm.hitMany(mh.map(h => ({ k: h.k, kx: dir.x, kz: dir.z, t: h.t })), () => d, swarmEnv); for (const h of mh) sparkles.burst(o.clone().addScaledVector(dir, h.t), w.col, 6, 3, 0.14, 0.25); }
  const endP = hits.length && aim.assisted && !hits[0].t ? aim.point : o.clone().addScaledVector(dir, end);
  tracers.line(m, endP, pw ? '#ffc04a' : w.glow, 0.05, 0.35); sparkles.burst(endP, w.col, 10, 3, 0.18, 0.3);
}
// chain lightning: an instant bolt to the creature you aim at, then on to its nearest neighbours
function chainZap(w, m, aim, dmg, pw) {
  const col = pw ? '#ffc04a' : w.glow; let tgt = aim.target && aim.target.hp > 0 && aim.point.distanceTo(m) < 40 ? aim.target : null;
  if (!tgt && Swarm.n) { const h = Swarm.ray(aim.o, aim.dir, Math.min(aim.tHit, 40), 1)[0]; if (h) { // lightning hops through the horde
      let k = h.k, from = m.clone(), d = dmg, list = []; const seen = new Set();
      for (let n = 0; n <= w.chain + 3 && k >= 0; n++) { const to = new V3(Swarm.x[k], Swarm.r[k], Swarm.z[k]); zaps.bolt(from, to, col); list.push({ k, d }); seen.add(k); from = to; d *= 0.85;
        let nb = -1, bd = w.chainR; Swarm.near(to.x, to.z, w.chainR, (q, dd) => { if (!seen.has(q) && dd < bd) { bd = dd; nb = q; } }); k = nb; }
      Swarm.hitMany(list, x => x.d, swarmEnv); return; } }
  if (!tgt) { zaps.bolt(m, aim.point, col); sparkles.burst(aim.point, w.col, 10, 3, 0.18, 0.3); return; }
  const hit = new Set(); let from = m, d = dmg, n = w.chain + (G.triple > 0 ? 2 : 0);
  while (tgt) {
    hit.add(tgt); const ctr = new V3(tgt.pos.x, tgt.y + tgt.h * 0.5, tgt.pos.z); zaps.bolt(from, ctr, col);
    _bd.copy(ctr).sub(from).normalize(); hitCreature(tgt, ctr, { dmg: d, col: w.col, knock: w.knock, wid: w.id }); sparkles.burst(ctr, '#e6eeff', 8, 3, 0.16, 0.3);
    if (n-- <= 0) break;
    let best = null, bd = w.chainR; for (const c of Herd.list) { if (c.hp <= 0 || hit.has(c) || !c.root.visible) continue; const dd = Math.hypot(c.pos.x - tgt.pos.x, c.pos.z - tgt.pos.z); if (dd < bd && World.los(tgt.pos, c.pos)) { bd = dd; best = c; } }
    from = ctr; tgt = best; d *= 0.78;
  }
}
// the boomerang disc: out to its range (or the first wall), then home to your hand, cutting through creatures both ways
function updateDisc(b, dt) {
  b.age += dt; b.life -= dt;
  if (!b.ret && b.age >= b.out) { b.ret = true; b.hits.clear(); }
  if (b.ret) {
    const to = _q.set(hero.pos.x, 1.15, hero.pos.z), d = to.clone().sub(b.m.position), L = d.length();
    if (L < 0.75 || b.life <= 0) { scene.remove(b.m); if (L < 0.75) { Sound.catchDisc(); if (G.ammo < G.mag && WEAPONS[G.wi].id === 'disc' && G.reloadT <= 0) G.ammo++; save.ammo.disc = (save.ammo.disc | 0) + 1; } return false; }
    b.vel.copy(d.divideScalar(L).multiplyScalar(b.speed * 1.25));
  }
  const sp = b.vel.length(), step = sp * dt; _from.copy(b.m.position); _bd.copy(b.vel).divideScalar(sp || 1); _to.copy(_from).addScaledVector(_bd, step);
  for (const c of Herd.list) {
    if (c.hp <= 0 || b.hits.has(c)) continue; _ctr.set(c.pos.x, c.y + c.h * 0.5, c.pos.z); const rad = Math.max(c.r, c.h * 0.5) + 0.2;
    const t = clamp(_q.copy(_ctr).sub(_from).dot(_bd), 0, step); _q.copy(_from).addScaledVector(_bd, t);
    if (_q.distanceToSquared(_ctr) < rad * rad) { b.hits.add(c); hitCreature(c, _q.clone(), b); }
  }
  if (Swarm.n) { const sh = Swarm.segHit(_from, _bd, step, 0.2); if (sh && Swarm.hurt[sh.k] <= 0) hitMini(sh.k, _from.clone().addScaledVector(_bd, sh.t), b); }
  if (!b.ret) for (let t = 0; t <= step; t += 0.2) { _q.copy(_from).addScaledVector(_bd, t); if (World.wallAt(_q.x, _q.z)) { b.ret = true; b.hits.clear(); sparkles.burst(_q, b.col, 8, 3, 0.16, 0.3); Sound.catchDisc(); _to.copy(_from); break; } }
  b.m.position.copy(_to); b.m.rotateY(dt * 26);
  if (Math.random() < 0.7) sparkles.emit(_to.x, _to.y, _to.z, 0, 0.2, 0, b.col, 0.16, 0.25, 0);
  return true;
}
const _from = new V3(), _to = new V3(), _bd = new V3(), _ctr = new V3(), _q = new V3();
function updateBolts(dt) {
  let k = 0;
  for (const b of bolts) {
    if (b.boomer) { if (updateDisc(b, dt)) bolts[k++] = b; continue; }
    b.life -= dt; if (b.grav) b.vel.y -= b.grav * dt;
    if (b.meteor) { sparkles.emit(b.m.position.x, b.m.position.y + 0.2, b.m.position.z, (Math.random() - 0.5) * 0.6, 0.8, (Math.random() - 0.5) * 0.6, Math.random() < 0.5 ? '#ffd0f4' : '#ffffff', 0.3, 0.4, 0); }
    const sp = b.vel.length(), step = sp * dt; _from.copy(b.m.position); _bd.copy(b.vel).divideScalar(sp || 1); _to.copy(_from).addScaledVector(_bd, step);
    let hit = null, hp = null;
    for (const c of Herd.list) {
      if (c.hp <= 0) continue; _ctr.set(c.pos.x, c.y + c.h * 0.5, c.pos.z); const rad = Math.max(c.r, c.h * 0.5) * (b.splash ? 1.15 : 1.05);
      const t = clamp(_q.copy(_ctr).sub(_from).dot(_bd), 0, step); _q.copy(_from).addScaledVector(_bd, t);
      if (_q.distanceToSquared(_ctr) < rad * rad) { hit = c; hp = _q.clone(); break; }
    }
    let mini = null; if (!hit && Swarm.n) { mini = Swarm.segHit(_from, _bd, step, b.splash ? 0.12 : 0.04); if (mini) hp = _from.clone().addScaledVector(_bd, mini.t); }
    let wall = null; if (!hit && !mini) for (let t = 0; t <= step; t += 0.25) { _q.copy(_from).addScaledVector(_bd, t); if (_q.y < 0 || (!G.cfg.theme.sky && _q.y > WALL_H) || World.wallAt(_q.x, _q.z)) { wall = _q.clone(); break; } }
    if (!hit && wall && b.lob && b.bounces > 0 && b.life > 0) { // the confetti grenade hops off floors and walls before it pops
      b.bounces--; if (wall.y < 0.05) { b.vel.y = Math.abs(b.vel.y) * 0.45; b.vel.x *= 0.72; b.vel.z *= 0.72; b.m.position.set(wall.x, 0.08, wall.z); }
      else { const wx = World.wallAt(wall.x, _from.z), wz = World.wallAt(_from.x, wall.z); if (wx || !wz) b.vel.x *= -0.6; if (wz) b.vel.z *= -0.6; b.m.position.copy(_from); }
      Sound.land(0.3); sparkles.burst(b.m.position, '#ffffff', 5, 2, 0.12, 0.25); bolts[k++] = b; continue;
    }
    if (b.lob) b.m.rotation.x += dt * 9;
    if (hit) { if (b.splash) explode(hp, b); else hitCreature(hit, hp, b); }
    else if (mini) { if (b.splash) explode(hp, b); else hitMini(mini.k, hp, b); }
    else if (wall) { if (b.splash) explode(wall.addScaledVector(_bd, -0.3), b); else sparkles.burst(wall, b.col, 6, 2.5, 0.16, 0.3); }
    else if (b.life <= 0 && b.splash) explode(_from.clone(), b);
    if (hit || mini || wall || b.life <= 0) scene.remove(b.m);
    else { b.m.position.copy(_to); if (b.grav && !b.lob) b.m.lookAt(_to.clone().add(_bd)); bolts[k++] = b; }
  }
  bolts.length = k;
}
// ------------------------------------------------------------------ v7 the horde (×40 / ×200 levels) and quiet rest levels
const aliveAll = () => Herd.alive() + Swarm.n;
function spawnHorde(cfg, forMenu) {
  const cap = save.quality === 'high' ? 2600 : 1300, n = !forMenu && cfg.horde ? Math.min(cap, Math.round(cfg.count * (cfg.horde - 1))) : 0;
  if (n > 0) Swarm.spawn(scene, cfg, n, World.spawnDist); else Swarm.clear();
}
function hitMini(k, p, b) {
  const crit = Math.random() < 0.1 + 0.05 * up('crit'), dmg = b.dmg * (crit ? 2 : 1);
  if (G.popFx < 10 && (!b.quiet || Math.random() < 0.3)) sparkles.burst(p, crit ? '#ffe36b' : b.col, crit ? 10 : 5, 3, 0.16, 0.3);
  G.lastW = b.drone ? 'drone' : b.wid || 'blaster'; if (b.wet || b.chill) Swarm.sp[k] *= 0.85;
  Swarm.hit(k, dmg, _bd.x * (b.knock || 1), _bd.z * (b.knock || 1), swarmEnv);
  if (!b.quiet || Math.random() < 0.2) { if (G.clinkT <= 0) { Sound.hit(); G.clinkT = 0.04; } } flashCross();
}
const swarmEnv = { flow: null, player: hero.pos, alive: false, frozen: 0,
  bump(x, z, dmg) { ctx.hurt(dmg, new V3(x, 0.4, z)); },
  popped(x, r, z, col) {
    const at = new V3(x, r, z), c = '#' + col.toString(16).padStart(6, '0');
    if (G.popFx++ < 14) { sparkles.burst(at, c, 8, 3.5, 0.2, 0.45); if (G.popFx < 4) puffs.puff(at, c, 0.5); }
    if (G.clinkT <= 0) { Sound.pop(); G.clinkT = 0.05; }
    G.combo = G.comboT > 0 ? G.combo + 1 : 1; G.comboT = 3.2; G.kills++; G.score += Math.round((4 + G.L / 12) * (G.cfg.strong ? 2 : 1) * (1 + Math.min(1, (G.combo - 1) * 0.05)));
    if (Math.random() < 0.22) coins.burst(at, 1, 0.8);
    if (Math.random() < 0.006) addPickup(Math.random() < 0.6 ? 'heart' : randomPower(), new V3(x, 0, z));
    addSuper(1.2); G.ms.wk[G.lastW] = (G.ms.wk[G.lastW] | 0) + 1; G.ms.combo = Math.max(G.ms.combo, G.combo); stat('kills');
    if ((G.kills & 15) === 0) { addXP(2); checkMissions(); }
    if (aliveAll() === 0 && G.mode === 'level') openExit();
  }
};
function flashCross() { $('cross').classList.add('hit'); setTimeout(() => $('cross').classList.remove('hit'), 120); }
function hitCreature(c, p, b) {
  const crit = !b.drone && Math.random() < 0.1 + 0.05 * up('crit') + (b.crit || 0), dmg = b.dmg * (crit ? 2 : 1);
  if (!b.quiet || Math.random() < 0.3) sparkles.burst(p, crit ? '#ffe36b' : b.col, crit ? 18 : b.quiet ? 4 : 9, crit ? 5 : 4, 0.2, 0.35);
  G.lastW = b.drone ? 'drone' : b.wid || 'blaster'; if (crit) { G.ms.crits++; checkMissions(); }
  if (b.wet) c.wet = 3.5;   // soaked creatures slow down
  const maxHp = c.maxHp, done = Herd.damage(c, dmg, ctx, _bd.clone().multiplyScalar(b.knock || 1)) || dmg;
  if (b.chill && c.hp > 0 && Herd.chillHit(c, b.chill)) { Sound.freezeHit(); nums.add(new V3(c.pos.x, c.y + c.h + 0.3, c.pos.z), 'یخ زد!', 'block'); sparkles.burst(p, '#bfefff', 22, 4, 0.22, 0.6); }
  if (!b.drone) addSuper(Math.min(6, 14 * done / maxHp) + (c.boss ? 0.35 : 0));
  if (b.quiet && !crit) { G.beamAcc += done; if (++G.beamN % 5 === 0 || c.hp <= 0) { nums.add(p, fa(Math.max(1, Math.round(G.beamAcc))), ''); G.beamAcc = 0; Sound.hit(); } }
  else { nums.add(p, fa(Math.max(1, Math.round(done))) + (crit ? '!' : ''), crit ? 'crit' : b.drone ? 'drone' : c.frozen > 0 ? 'block' : ''); if (crit) { Sound.crit(); G.shake = Math.max(G.shake, 0.05); } else if (b.wet) Sound.splat(); else Sound.hit(); }
  flashCross();
}
function explode(p, b) {
  const R0 = b.splash, mini = b.mini; let any = false;
  if (mini) { sparkles.burst(p, b.col, 10, 3, 0.22, 0.4); sparkles.burst(p, '#ffffff', 5, 2, 0.16, 0.3); }
  else { sparkles.burst(p, b.col, 46, 7, 0.36, 0.85); sparkles.burst(p, '#ffffff', 16, 5, 0.25, 0.5); }
  if (b.confetti) { confetti.burst(p, save.quality === 'high' ? 140 : 80, 7); puffs.puff(p, '#ffffff', 1.4); }
  const ring = new THREE.Mesh(boomGeo, new THREE.MeshBasicMaterial({ color: b.confetti ? '#ff7ad8' : b.col, transparent: true, opacity: mini ? 0.5 : 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  ring.position.set(p.x, Math.max(0.05, p.y * 0.3), p.z); scene.add(ring); booms.push({ m: ring, t: 0, r: R0, dur: mini ? 0.3 : 0.45 });
  G.lastW = b.wid || 'bubble';
  for (const c of Herd.list.slice()) {
    if (c.hp <= 0) continue; const ctr = new V3(c.pos.x, c.y + c.h * 0.5, c.pos.z), d = ctr.distanceTo(p); if (d > R0 + c.r) continue;
    const dmg = b.dmg * (1 - 0.6 * clamp(d / R0, 0, 1)), push = ctr.clone().sub(p).setY(0); push.normalize().multiplyScalar(b.knock);
    const maxHp = c.maxHp, done = Herd.damage(c, dmg, ctx, push) || dmg; nums.add(ctr, fa(Math.round(done)), 'splash'); any = true;
    if (!b.meteor) addSuper(Math.min(6, 14 * done / maxHp));
  }
  if (Swarm.n) { const r = Swarm.blast(p, R0, b.dmg, b.knock, swarmEnv); if (r.n) any = true; }
  if (any) flashCross();
  if (mini) { if (G.clinkT <= 0) { Sound.pop(); G.clinkT = 0.05; } return; }
  muzzle.position.copy(p); muzzle.intensity = 6; muzzle.color.set(b.col);
  if (b.confetti) Sound.confetti(); else Sound.boom(); G.shake = Math.max(G.shake, 0.3 * clamp(1 - hero.pos.distanceTo(p) / 14, 0, 1)); buzz(45);
}
function updateBooms(dt) {
  let k = 0;
  for (const b of booms) { b.t += dt; const f = b.t / (b.dur || 0.45); if (f >= 1) { scene.remove(b.m); b.m.material.dispose(); continue; } b.m.scale.setScalar(0.3 + f * b.r); b.m.material.opacity = 0.8 * (1 - f); booms[k++] = b; }
  booms.length = k;
}
const ctx = {
  player: hero.pos, flow: null, cfg: null, camera, sparkles, playerAlive: true, playerY: 0,
  // a creature noticed you: a little "!" and a call from where it is; ambushers that pounce say it louder
  alert(c, pounce) {
    if (pounce) nums.add(new V3(c.pos.x, c.y + c.h + 0.35, c.pos.z), '!', 'crit');
    if (G.alertT > 0 && !pounce) return; G.alertT = 1.2; const q = panOf(c.pos); Sound.at(q.pan, clamp(1.1 - q.d / 30, 0.15, pounce ? 1 : 0.7), () => Sound.call(c.type));
  },
  // the invisible chameleon shows up in the flashlight: near by default, anywhere in the beam with the strong flashlight
  lit(c) { const d = Math.hypot(c.pos.x - hero.pos.x, c.pos.z - hero.pos.z); return (G.lamp > 0 || d < 7.5 + 2 * up('lamp')) && flashlight.lights(_lp.set(c.pos.x, c.y + c.h * 0.5, c.pos.z)); },
  puff(p, col, size) { puffs.puff(p, col, size); },
  hurt(dmg, from) {
    if (G.inv > 0 || !['play', 'auto', 'cam'].includes(G.state)) return;
    if (G.state === 'cam') { cams.exit(); toast('یک موجود به تو رسید و از پشت کامپیوتر بلند شدی!', 3); }
    if (G.shield > 0) { G.inv = 0.4; Sound.block(); sparkles.burst(new V3(hero.pos.x, 1.0, hero.pos.z), '#8fd8ff', 16, 4, 0.22, 0.5); nums.add(new V3(hero.pos.x, 1.9, hero.pos.z), 'سپر', 'block'); return; }
    G.hp -= dmg; G.dmgTaken += dmg; G.inv = 0.55; hero.flinch = 1; G.shake = 0.22; Sound.hurt(); buzz(45); const h = $('hurt'); h.style.opacity = 1; setTimeout(() => h.style.opacity = 0, 180);
    G.combo = 0; G.comboT = 0; if (G.scopeHold && !G.touchScope) { G.scopeHold = false; }
    const dx = hero.pos.x - from.x, dz = hero.pos.z - from.z, L = Math.hypot(dx, dz) || 1; hero.pos.x += dx / L * 0.35; hero.pos.z += dz / L * 0.35; World.collide(hero.pos, 0.35, true); stairFence();
    if (G.hp <= 0) knockOut();
  },
  killed(c) {
    if (c.golden) { goldenCaught(c); return; }
    G.combo = G.comboT > 0 ? G.combo + 1 : 1; G.comboT = 3.2;
    const mult = 1 + Math.min(1, (G.combo - 1) * 0.1);
    G.kills++; G.score += Math.round(c.def.score * (c.boss ? 12 : 1) * (1 + G.L / 40) * mult); Sound.poof(); buzz(15);
    if (G.combo >= 2) { Sound.combo(G.combo); const cb = $('combo'); $('comboN').textContent = '×' + fa(G.combo); cb.classList.remove('pop'); void cb.offsetWidth; cb.classList.add('show', 'pop'); }
    const shouts = { 5: 'عالی!', 10: 'فوق‌العاده!', 15: 'بی‌نظیر!', 20: 'افسانه‌ای!' }; if (shouts[G.combo]) shout(shouts[G.combo]);
    const at = new V3(c.pos.x, c.y + c.h * 0.5, c.pos.z);
    coins.burst(at, c.boss ? 25 + Math.floor(G.L / 4) : 1 + Math.floor(c.def.score / 7) + (G.combo >= 5 ? 1 : 0) + (Math.random() < G.L / 400 ? 1 : 0), c.boss ? 1.6 : 1);
    if (!c.boss) { const r = Math.random(); if (r < 0.1) addPickup('heart', new V3(c.pos.x, 0, c.pos.z)); else if (r < 0.16) addPickup(randomPower(), new V3(c.pos.x, 0, c.pos.z)); else G.hitStop = 0.045; }
    if (c.boss) {
      $('boss').classList.add('hidden'); G.slow = 1.5; G.flash = 1; Sound.slowmo(); buzz(220); shout(c.giant ? 'غول بزرگ شکست خورد!' : 'رئیس شکست خورد!');
      addPickup(randomPower(), new V3(c.pos.x + 1, 0, c.pos.z)); sparkles.burst(at, '#ffd36b', 60, 8, 0.4, 1.4); confetti.burst(at, 120, 6); stat('bosses');
      if (G.mode === 'story' && !G.skey) { addPickup('skey', new V3(c.pos.x, 0, c.pos.z - 0.01)); toast('غول بزرگ کلید مرحله را انداخت! برش دار و به در خروج برو.', 4.5); }
    }
    addXP(c.boss ? 60 : Math.max(2, Math.round(c.def.score / 4)));
    G.ms.combo = Math.max(G.ms.combo, G.combo); G.ms.wk[G.lastW] = (G.ms.wk[G.lastW] | 0) + 1;
    if (G.lastW !== 'super' && G.lastW !== 'meteor') addSuper(c.boss ? 35 : 8 + Math.min(6, G.combo)); statMax('combo', G.combo); stat('kills'); checkMissions();
    if (aliveAll() === 0) { if (G.mode === 'arena') waveCleared(); else if (G.mode === 'level') openExit(); else if (G.mode === 'story' && !G.skey && !G.storyAllT) { G.storyAllT = 1; toast('همهٔ موجودات را شکست دادی! حالا کلید مرحله را پیدا کن.', 3.5); } }
  },
  bossIntro(c) { shout(c.giant ? 'غول بزرگ!' : 'رئیس تاج‌دار!'); Sound.bossIntro(); G.shake = Math.max(G.shake, c.giant ? 0.5 : 0.3); buzz(120);
    toast(c.giant ? 'غول بزرگ قل می‌خورد، می‌پرد و حلقهٔ گلوله پرتاب می‌کند. وقتی به دیوار بخورد گیج می‌شود: آن وقت حسابی بزنش! موج زمین‌لرزه را با پرش رد کن.' : 'از لای حلقهٔ گلوله‌هایش رد شو و موج زمین‌لرزه‌اش را با پرش یا جاخالی رد کن!', 5); },
  bossPhase() { shout('رئیس پرانرژی شد!'); Sound.slowmo(); },
  summoned(n) { toast('رئیس ' + fa(n) + ' دوستش را صدا زد!', 2.5); },
  quake(c) { const d = Math.hypot(c.pos.x - hero.pos.x, c.pos.z - hero.pos.z); G.shake = Math.max(G.shake, 0.4 * clamp(1 - d / 18, 0, 1)); buzz(60); },
  goldenSeen() { toast('یک موجود طلایی! قبل از اینکه فرار کند بگیرش.', 3.5); Sound.golden(); shout('موجود طلایی!'); },
  goldenEscaped() { toast('موجود طلایی فرار کرد! دفعهٔ بعد سریع‌تر باش.', 3.5); }
};
function goldenCaught(c) {
  const at = new V3(c.pos.x, c.y + c.h * 0.5, c.pos.z);
  coins.burst(at, 25 + Math.min(60, Math.floor(G.L / 3)), 1.6); sparkles.burst(at, '#ffd34a', 90, 8, 0.42, 1.4); sparkles.burst(at, '#ffffff', 30, 6, 0.3, 0.8);
  addPickup(randomPower(), new V3(c.pos.x, 0, c.pos.z)); addSuper(45, true); G.score += 500; G.flash = 0.4; G.slow = Math.max(G.slow, 0.5);
  shout('طلایی گرفتی!'); Sound.golden(); Sound.win(); buzz(150); G.ms.golden++; stat('golden'); checkMissions();
}

// ------------------------------------------------------------------ super powers
const superOf = () => SUPERS.find(x => x.id === save.superSel) || SUPERS[0];
function addSuper(v, free) {
  if (!hero.hasGun || G.state === 'menu') return;
  const was = G.super >= 100; G.super = Math.min(100, G.super + v * (free ? 1 : 1 + 0.15 * up('superc')));
  if (!was && G.super >= 100) { Sound.superReady(); weaponPop(superOf().name + ' آماده است!'); if (!(save.stat.supers | 0) && !G.superHint) { G.superHint = true; toast('قدرت ویژه پر شد! ' + (isTouch ? 'دکمهٔ «ویژه» را بزن.' : 'کلید F را بزن.'), 4.5); } }
}
function addRing(p, r, dur, col, y) {
  const ring = new THREE.Mesh(boomGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  ring.position.set(p.x, y == null ? 0.12 : y, p.z); scene.add(ring); booms.push({ m: ring, t: 0, r, dur });
}
function useSuper() {
  if (G.mode === 'reverse') { revHide(); return; }
  if (!playing() || !hero.hasGun) return;
  if (G.super < 100) { if (G.hintT <= 0) { weaponPop('قدرت ویژه هنوز پر نشده: ' + fa(Math.floor(G.super)) + '٪'); G.hintT = 1.2; } return; }
  const s = superOf(); G.super = 0; G.ms.supers++; stat('supers'); checkMissions();
  hero.recoil = 1.6; G.fovKick = 1; buzz(140); shout(s.name + '!');
  if (s.id === 'freeze') freezeAll(); else if (s.id === 'meteor') meteors(); else nova();
}
function nova() {
  const p = new V3(hero.pos.x, 1, hero.pos.z), R0 = 15, dmg = 80 * G.cfg.gunMul * (1 + 0.12 * up('dmg')); G.lastW = 'super';
  for (const c of Herd.list.slice()) {
    if (c.hp <= 0) continue; const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z); if (d > R0) continue;
    const push = new V3(c.pos.x - p.x, 0, c.pos.z - p.z).normalize().multiplyScalar(5 * (1 - d / R0) + 1);
    const done = Herd.damage(c, dmg * (1 - 0.45 * d / R0) * (c.boss ? 0.6 : 1), ctx, push); nums.add(new V3(c.pos.x, c.y + c.h, c.pos.z), fa(Math.round(done)), 'crit');
  }
  Herd.clearShots(p, R0); if (Swarm.n) Swarm.blast(p, R0, dmg, 5, swarmEnv);
  addRing(p, R0, 0.7, '#ffe68a'); addRing(p, R0 * 0.65, 0.5, '#ffffff', 0.6); addRing(p, R0 * 0.85, 0.85, '#ffb04a', 1.4);
  sparkles.burst(p, '#ffe68a', 140, 13, 0.42, 1.1); sparkles.burst(p, '#ffffff', 50, 8, 0.3, 0.7);
  muzzle.position.copy(p); muzzle.intensity = 12; muzzle.color.set('#ffe68a'); G.flash = 0.7; G.slow = 0.55; G.shake = 0.5; Sound.nova();
}
function freezeAll() {
  const p = new V3(hero.pos.x, 1, hero.pos.z);
  for (const c of Herd.list) if (c.hp > 0 && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < 32) { Herd.freeze(c, c.boss ? 3.5 : 6.5); sparkles.burst(new V3(c.pos.x, c.y + c.h * 0.5, c.pos.z), '#bfefff', 20, 4, 0.22, 0.6); }
  Herd.clearShots(p, 32); G.freezeT = 6.5;
  addRing(p, 18, 0.9, '#9fe8ff'); addRing(p, 10, 0.6, '#ffffff', 0.8); sparkles.burst(p, '#bfefff', 90, 10, 0.3, 1.0);
  G.flash = 0.35; G.shake = 0.2; Sound.freeze();
}
function meteors() {
  const p = hero.pos, list = Herd.list.filter(c => c.hp > 0 && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < 26).sort((a, b) => Math.hypot(a.pos.x - p.x, a.pos.z - p.z) - Math.hypot(b.pos.x - p.x, b.pos.z - p.z)).slice(0, 12);
  const q = list.map(c => ({ c })); for (const c of list) if (c.boss) q.push({ c }, { c });
  if (Swarm.n) for (let k = 0; q.length < 12 && k < 12; k++) { const i = Swarm.nearest(p.x + (Math.random() - 0.5) * 16, p.z + (Math.random() - 0.5) * 16, 14); if (i >= 0) q.push({ p: new V3(Swarm.x[i], 0, Swarm.z[i]) }); }
  for (let k = 0; q.length < 6 && k < 40; k++) { const a = Math.random() * 6.283, r = 2 + Math.random() * 5, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (!World.wallAt(x, z)) q.push({ p: new V3(x, 0, z) }); }
  q.forEach((m, i) => { m.t = 0.12 + i * 0.13; }); G.meteors = q; Sound.meteor(); G.flash = 0.25;
}
function dropMeteor(m) {
  const c = m.c && m.c.hp > 0 ? m.c : null, x = c ? c.pos.x : m.p ? m.p.x : hero.pos.x, z = c ? c.pos.z : m.p ? m.p.z : hero.pos.z;
  const from = new V3(x + (Math.random() - 0.5) * 0.8, G.cfg.theme.sky ? 11 : WALL_H - 0.3, z + (Math.random() - 0.5) * 0.8), to = new V3(x, c ? c.y + c.h * 0.4 : 0.1, z);
  spawnBolt(METEOR, from, to.sub(from).normalize(), 62 * G.cfg.gunMul * (1 + 0.12 * up('dmg')), false, 0);
  addRing(new V3(x, 0, z), 1.6, 0.5, '#ff9ae8'); Sound.meteor();
}

// ------------------------------------------------------------------ v6 abilities: jump / high jump, shockwave
const GRAV = 19, _lp = new V3();
const hjCdOf = () => 6 * (1 - 0.15 * up('jump')), shockCdOf = () => 9 * (1 - 0.12 * up('shock'));
function jump() {
  if (!playing() || G.arrive) return;
  if (hero.pos.y <= G.gy + 0.04 && G.vy <= 0) { G.vy = 6.4; G.airMax = 0; G.jumping = true; Sound.jump(); buzz(10); sparkles.burst(new V3(hero.pos.x, 0.08, hero.pos.z), '#d8c8a8', 6, 1.6, 0.16, 0.3); return; }
  if (!G.hj && G.hjCd <= 0) { // a second press in the air: the springy high jump
    G.vy = 9.6 + 0.9 * up('jump'); G.hj = true; G.jumping = true; G.hjCd = hjCdOf(); Sound.hiJump(); buzz(30); G.fovKick = Math.max(G.fovKick, 0.5);
    addRing(new V3(hero.pos.x, 0, hero.pos.z), 1.8, 0.35, '#c8ff5a', hero.pos.y + 0.05); sparkles.burst(new V3(hero.pos.x, hero.pos.y + 0.2, hero.pos.z), '#c8ff5a', 24, 4, 0.22, 0.5); return;
  }
  if (G.hjCd > 0 && G.hintT <= 0) { weaponPop('پرش بلند تا ' + fa(Math.ceil(G.hjCd)) + ' ثانیهٔ دیگر آماده است'); G.hintT = 1; }
}
function updateAir(dt) {
  if (G.state === 'climb' || (G.arrive && !G.arrive.walk)) { G.vy = 0; G.hj = false; G.gy = 0; return; }
  const gy = G.gy = groundY();
  // walking on steps: feet follow the treads (up quickly, down a touch softer) instead of falling off each one
  if (!G.jumping && G.vy <= 0 && hero.pos.y < gy + 0.5) {
    hero.pos.y = hero.pos.y < gy ? Math.min(gy, damp(hero.pos.y, gy, 20, dt) + 0.02) : Math.max(gy, damp(hero.pos.y, gy, 16, dt) - 0.02); G.vy = 0; return;
  }
  G.vy -= GRAV * dt; hero.pos.y += G.vy * dt;
  const top = G.cfg.theme.sky || G.onStair ? gy + 6 : WALL_H - 1.95; if (hero.pos.y > top) { hero.pos.y = top; if (G.vy > 0) G.vy = 0; }
  G.airMax = Math.max(G.airMax, hero.pos.y - gy);
  if (hero.pos.y <= gy) {
    hero.pos.y = gy; G.vy = 0; G.jumping = false; const h = G.airMax; Sound.land(Math.min(1, h / 2)); G.landDip = Math.min(0.2, 0.05 + h * 0.06);
    if (h > 0.5) sparkles.burst(new V3(hero.pos.x, gy + 0.08, hero.pos.z), '#d8c8a8', 8 + Math.round(h * 6), 2.5, 0.2, 0.4);
    if (G.hj && h > 1.4 && playing()) landStomp(h); G.hj = false; G.airMax = 0;
  }
}
// landing from a high jump shakes the floor a little around you
function landStomp(h) {
  const p = new V3(hero.pos.x, 0.5, hero.pos.z), R0 = 2.6 + h * 0.4, dmg = 9 * G.cfg.gunMul * (1 + 0.12 * up('dmg')); G.lastW = 'shock';
  for (const c of Herd.list.slice()) { if (c.hp <= 0 || c.golden) continue; const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z); if (d > R0 + c.r || c.y > 1.5) continue;
    const push = new V3(c.pos.x - p.x, 0, c.pos.z - p.z).normalize().multiplyScalar(3.5); const done = Herd.damage(c, dmg, ctx, push); if (c.hp > 0) Herd.stun(c, 0.6); nums.add(new V3(c.pos.x, c.y + c.h, c.pos.z), fa(Math.round(done)), 'splash'); }
  if (Swarm.n) Swarm.blast(p, R0, dmg, 3.5, swarmEnv);
  addRing(p, R0, 0.4, '#c8ff5a'); G.shake = Math.max(G.shake, 0.22); buzz(40); Sound.land(1);
}
// the shockwave: everything close gets pushed away, dizzy for a moment, and their soft shots vanish
function shockwave() {
  if (G.mode === 'reverse') { revRoar(); return; }
  if (!playing() || !hero.hasGun) return;
  if (G.shockCd > 0) { if (G.hintT <= 0) { weaponPop('ضربهٔ انفجاری تا ' + fa(Math.ceil(G.shockCd)) + ' ثانیهٔ دیگر آماده است'); G.hintT = 1; } return; }
  G.shockCd = shockCdOf(); const p = new V3(hero.pos.x, 0.9 + hero.pos.y, hero.pos.z), R0 = 6 + 0.6 * up('shock'), dmg = 20 * G.cfg.gunMul * (1 + 0.25 * up('shock')) * (1 + 0.12 * up('dmg')); G.lastW = 'shock';
  for (const c of Herd.list.slice()) {
    if (c.hp <= 0) continue; const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z); if (d > R0 + c.r) continue;
    const push = new V3(c.pos.x - p.x, 0, c.pos.z - p.z).normalize().multiplyScalar(7 * (1 - d / (R0 + 1)) + 2);
    const done = Herd.damage(c, dmg * (1 - 0.4 * d / R0) * (c.boss ? 0.6 : 1), ctx, push); if (c.hp > 0) Herd.stun(c, 1.4); nums.add(new V3(c.pos.x, c.y + c.h, c.pos.z), fa(Math.round(done)), 'splash');
  }
  Herd.clearShots(p, R0 + 1); if (Swarm.n) Swarm.blast(p, R0, dmg, 7, swarmEnv);
  addRing(new V3(p.x, 0, p.z), R0, 0.45, '#8ffcff'); addRing(new V3(p.x, 0, p.z), R0 * 0.6, 0.35, '#ffffff', 0.6 + hero.pos.y); addRing(new V3(p.x, 0, p.z), R0 * 0.85, 0.55, '#4ff0ff', 1.3 + hero.pos.y);
  sparkles.burst(p, '#8ffcff', 70, 9, 0.3, 0.6); sparkles.burst(p, '#ffffff', 24, 6, 0.22, 0.4); puffs.puff(new V3(p.x, 0.3, p.z), '#cfefff', 2.2);
  muzzle.position.copy(p); muzzle.intensity = 8; muzzle.color.set('#8ffcff');
  G.shake = Math.max(G.shake, 0.3); G.fovKick = Math.max(G.fovKick, 0.7); Sound.shock(); buzz(70); hero.recoil = 1;
}

// ------------------------------------------------------------------ v6 ranks: soldier, sergeant, captain, commander, legend
function addXP(n) {
  const r0 = rankOf(save.xp); save.xp += n; const r1 = rankOf(save.xp); hudCache.rank = null;
  if (r1 > r0) { const R1 = RANKS[r1], prize = 100 * r1; save.coins += prize; achQ.push({ name: 'درجهٔ ' + R1.name, coins: prize, rank: true }); if (!achBusy) nextAch();
    shout(R1.name + '!'); G.flash = Math.max(G.flash, 0.35); if (G.state !== 'menu') confetti.burst(new V3(hero.pos.x, 2.2, hero.pos.z), 90, 5); store(); }
}
function rankHTML(big) { const i = rankOf(save.xp), nx = RANKS[i + 1]; return rankBadge(i, big) + `<span class="rprog"><i style="width:${Math.round(rankProgress(save.xp) * 100)}%"></i></span>` + (big ? `<small>${nx ? fa(Math.floor(save.xp)) + ' از ' + fa(nx.xp) + ' امتیاز تجربه تا ' + nx.name : 'بالاترین درجه! ' + fa(Math.floor(save.xp)) + ' امتیاز تجربه'}</small>` : ''); }

// ------------------------------------------------------------------ missions and achievements
const totalStars = () => Object.values(save.stars).reduce((a, b) => a + (b | 0), 0);
function stat(k, v) { save.stat[k] = (save.stat[k] | 0) + (v == null ? 1 : v); checkAch(); }
function statMax(k, v) { if (v > (save.stat[k] | 0)) { save.stat[k] = v; checkAch(); } }
const achValue = a => a.stat === 'level' ? save.max : a.stat === 'stars' ? totalStars() : save.stat[a.stat] | 0;
function checkAch() {
  let any = false;
  for (const a of ACHIEVEMENTS) if (!save.ach.includes(a.id) && achValue(a) >= a.n) { save.ach.push(a.id); save.coins += a.coins; achQ.push(a); any = true; }
  if (any) { store(); if (!achBusy) nextAch(); }
}
const achQ = []; let achBusy = false;
function nextAch() {
  const a = achQ.shift(); if (!a) { achBusy = false; return; } achBusy = true;
  $('achName').textContent = a.name; $('achCoins').textContent = '+' + fa(a.coins) + ' سکه'; $('achKind').textContent = a.rank ? 'ترفیع درجه!' : 'دستاورد تازه!';
  const el = $('achPop'); el.classList.toggle('rank', !!a.rank); el.classList.add('show'); if (a.rank) Sound.rank(); else Sound.ach(); buzz(40);
  setTimeout(() => { el.classList.remove('show'); setTimeout(nextAch, 450); }, 2900);
}
const misClaimed = m => ((save.mis[G.L] | 0) >> m.i) & 1;
function checkMissions() {
  if (!G.missions.length) return; G.ms.coins = G.coinsGot; let changed = false;
  for (const m of G.missions) {
    if (G.misRun.has(m.i) || missionValue(m, G.ms) < m.n) continue;
    G.misRun.add(m.i); changed = true; const txt = MISSION_TEXT[m.id](m);
    addXP(25);
    if (!misClaimed(m)) { save.mis[G.L] = (save.mis[G.L] | 0) | (1 << m.i); save.coins += m.reward; stat('missions'); toast('✓ مأموریت انجام شد: ' + txt + ' — ' + fa(m.reward) + '+ سکه', 3.5); }
    else toast('✓ مأموریت: ' + txt, 2.5);
    Sound.mission(); buzz(30); store();
  }
  if (changed || G.missions.length) renderMisHud();
}
function misHTML() {
  return G.missions.map(m => { const v = Math.min(m.n, missionValue(m, G.ms)), ok = G.misRun.has(m.i), cl = misClaimed(m);
    return `<div class="${ok ? 'ok' : ''}"><b>${ok ? '✓' : fa(v) + '/' + fa(m.n)}</b><span>${MISSION_TEXT[m.id](m)}</span><em>${cl ? (ok ? 'گرفتی' : 'قبلاً گرفتی') : '<i class="coin"></i>' + fa(m.reward)}</em></div>`; }).join('');
}
let misKey = '';
function renderMisHud() {
  const el = $('misHud'); if (!G.missions.length) { el.classList.add('hidden'); misKey = ''; return; }
  const h = '<h3>مأموریت‌ها</h3>' + misHTML(); if (h !== misKey) { misKey = h; el.innerHTML = h; } el.classList.remove('hidden');
}

// ------------------------------------------------------------------ survival arena
function startArena() {
  if (needAmmo(startArena)) return; G.mode = 'arena'; Sound.init(); G.state = 'loading'; show('loading'); lock(); $('loadTxt').textContent = 'در حال ساختن میدان بقا…';
  setTimeout(() => { const Lb = clamp(save.max, 3, MAX_LEVEL); buildLevel(Lb, false, 0, null, arenaConfig(Lb)); fade(0); }, 40);
}
function nextWave() {
  G.wave++; G.waveWait = false; const k = G.wave, cfg = G.cfg, Lw = Math.min(MAX_LEVEL, cfg.L + k * 3);
  const wc = Object.assign({}, cfg, { hpMul: cfg.hpMul * (1 + 0.1 * (k - 1)), dmgMul: cfg.dmgMul * (1 + 0.04 * (k - 1)), spdMul: Math.min(1.7, cfg.spdMul * (1 + 0.02 * (k - 1))), rangedMul: cfg.rangedMul * (1 + 0.03 * k) });
  wc.types = pickTypes(Math.random, Lw, cfg.theme.fav || [], Math.min(5, 1 + Math.ceil(k / 2)), null); Herd.cfg = wc; Herd.prune();
  const n = Math.min(26, 3 + Math.floor(k * 1.7)), boss = k % 5 === 0, tiles = spawnSome(n, wc, 4);
  if (boss) { const t = tiles.reduce((a, b) => b[2] > a[2] ? b : a, tiles[0]); Herd.addAt(bossType(Math.random, wc.types), new V3(t[0] * T, 0, t[1] * T), wc, true); }
  if (k % 4 === 3) Herd.addGolden(wc, G.flow);
  banner('موج ' + fa(k), fa(n + (boss ? 1 : 0)) + ' موجود' + (boss ? ' — رئیس تاج‌دار!' : '')); Sound.wave(); buzz(60);
}
// new creatures appear on tiles at least minD steps from you (they come round the corners towards you)
function spawnSome(n, wc, minD) {
  const W = World.W, fl = G.flow, far = [], near = [];
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const v = fl[j * W + i]; if (v >= minD) far.push([i, j, v]); else if (v >= 2) near.push([i, j, v]); }
  const tiles = far.length ? far : near.length ? near : [[2, 2, 0]];
  for (let q = 0; q < n; q++) { const [i, j] = R.pick(Math.random, tiles), pos = new V3(i * T + (Math.random() - 0.5) * 2, 0, j * T + (Math.random() - 0.5) * 2); World.collide(pos, 0.6); Herd.addAt(R.pick(Math.random, wc.types), pos, wc, false).pop = 0.5; sparkles.burst(new V3(pos.x, 0.6, pos.z), '#ffffff', 10, 3, 0.2, 0.5); }
  return tiles;
}
// timed mode: keep the maze busy; it gets a little tougher every 30 seconds
function timedSpawn() {
  const el = TIMED_SEC - G.timeLeft, k = 1 + Math.floor(el / 30), cfg = G.cfg;
  if (G.tk !== k) { G.tk = k; const Lw = Math.min(MAX_LEVEL, cfg.L + k * 4);
    G.tcfg = Object.assign({}, cfg, { hpMul: cfg.hpMul * (1 + 0.12 * (k - 1)), dmgMul: cfg.dmgMul * (1 + 0.05 * (k - 1)), spdMul: Math.min(1.6, cfg.spdMul * (1 + 0.03 * (k - 1))) });
    G.tcfg.types = pickTypes(Math.random, Lw, cfg.theme.fav || [], Math.min(5, 2 + Math.floor(k / 2)), null); Herd.cfg = G.tcfg; if (k > 1) { shout('سخت‌تر شد!'); Sound.wave(); } }
  Herd.prune(); const want = Math.min(18, 7 + Math.floor(el / 14)), alive = Herd.alive();
  if (alive < want) spawnSome(Math.min(alive < 3 ? 5 : 3, want - alive), G.tcfg, 4);
  if (!G.goldenDone && el > 70) { G.goldenDone = true; Herd.addGolden(G.tcfg, G.flow); }
}
function timedEnd(ko) {
  if (!ko) { G.state = 'done'; G.firing = false; G.scopeHold = false; hero.startAction('cheer'); G.cine = winCam; Sound.win(); unlock(); confetti.burst(new V3(hero.pos.x, 2.4, hero.pos.z), 140, 6); }
  const left = coins.take(); save.coins += left; G.coinsGot += left;
  const rec = G.kills > save.timedBest && G.kills > 0; save.timedBest = Math.max(save.timedBest, G.kills); addXP(30 + G.kills);
  const e = G.kills > 0 ? lbAdd(save, 'timed', { n: save.name || 'کاوشگر', v: G.kills, s: G.score, r: rankOf(save.xp), d: faDate() }) : null; store();
  setTimeout(() => { if (G.state !== 'done' && G.state !== 'ko') return;
    showResults('timed', e, ko ? 'از هوش رفتی!' : 'وقت تمام شد!', fa(G.kills) + ' موجود را در ' + fmtTime(TIMED_SEC - G.timeLeft) + ' شکست دادی' + (rec ? ' و رکورد تازه زدی!' : '. بهترین رکوردت ' + fa(save.timedBest) + ' موجود است.'), rec,
      [[fa(G.kills), 'موجود'], [fa(G.score), 'امتیاز'], [fa(G.ms.combo || 0), 'بیشترین کمبو'], [fa(G.coinsGot), 'سکه']]); }, ko ? 2200 : 1600);
}
function waveCleared() {
  const k = G.wave; G.waveWait = true; G.waveT = 5.5; G.slow = Math.max(G.slow, 0.6); shout('موج ' + fa(k) + ' پاک شد!');
  for (const c of coins.list) c.mag = true; // leftover coins fly to you, so they don't pile up across waves
  G.hp = Math.min(G.maxHp, G.hp + G.maxHp * 0.25); coins.burst(new V3(hero.pos.x, 2.2, hero.pos.z), 4 + k, 0.8);
  const W = World.W, tiles = []; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const v = G.flow[j * W + i]; if (v >= 2 && v <= 6) tiles.push([i, j]); }
  for (let q = 0; q < (k % 2 ? 1 : 2) && tiles.length; q++) { const [i, j] = R.pick(Math.random, tiles); addPickup(q ? 'heart' : randomPower(), new V3(i * T, 0, j * T)); }
  save.arenaBest = Math.max(save.arenaBest, k); statMax('wave', k); addXP(10 + 2 * k); store();
}
function knockOut() {
  G.hp = 0; G.state = 'ko'; G.firing = false; G.auto = null; hero.startAction('ko'); G.cine = koCam; Sound.lose(); unlock(); koStars.visible = true; store(); buzz(300);
  G.scopeHold = false; G.touchScope = false;
  if (G.mode === 'timed') { timedEnd(true); return; }
  const ar = G.mode === 'arena', done = ar ? Math.max(0, G.wave - (G.waveWait ? 0 : 1)) : 0;
  if (ar) { // the arena run ends: your waves go on the leaderboard
    const left = coins.take(); save.coins += left; G.coinsGot += left; const rec = done > 0 && done >= save.arenaBest;
    const e = G.kills > 0 ? lbAdd(save, 'arena', { n: save.name || 'کاوشگر', v: done, s: G.score, r: rankOf(save.xp), d: faDate() }) : null; store();
    setTimeout(() => { if (G.state === 'ko') showResults('arena', e, 'میدان بقا تمام شد!', fa(done) + ' موج را پاک کردی' + (rec ? ' و رکورد تازه زدی!' : '. بهترین رکوردت ' + fa(save.arenaBest) + ' موج است.'), rec,
      [[fa(done), 'موج'], [fa(G.kills), 'موجود'], [fa(G.score), 'امتیاز'], [fa(G.coinsGot), 'سکه']]); }, 2200);
    return;
  }
  $('koT').textContent = ar ? 'میدان بقا تمام شد!' : 'از هوش رفتی!';
  $('koS').textContent = ar ? fa(done) + ' موج را پاک کردی' + (done && done >= save.arenaBest ? ' و رکورد تازه زدی!' : '. بهترین رکوردت ' + fa(save.arenaBest) + ' موج است.') + ' ' + fa(G.kills) + ' موجود و ' + fa(G.coinsGot) + ' سکه.'
    : G.mode === 'reverse' ? 'شکارچی‌ها این بار با تور نوری گرفتنت! آرام‌تر نزدیک شو و از پشت سر حمله کن.' : G.cfg.mode2 === 'escape' ? 'گلولهٔ برفی بهت رسید! این بار زودتر بدو و از راه نقشه برو.' : 'موجودات بازیگوش این بار برنده شدند. نفس عمیقی بکش و دوباره امتحان کن.';
  $('retryBtn').textContent = G.mode === 'story' || G.cfg.mode2 ? 'دوباره همین مرحله' : 'دوباره امتحان کن';
  setTimeout(() => { if (G.state === 'ko') show('ko'); }, 2200);
}
function openExit() {
  if (G.exitOpen) return; G.exitOpen = true; Sound.door(); if (!Herd.boss) { G.slow = Math.max(G.slow, 0.8); shout('همه پاک شد!'); } toast(World.exit.stairs ? 'همهٔ موجودات این طبقه شکست خوردند! پله‌های طبقهٔ ' + fa(G.floor + 2) + ' باز شد. مسیرش روی نقشه است.' : 'همهٔ موجودات شکست خوردند! دروازهٔ خروج باز شد. مسیرش روی نقشه است.', 5);
  const [i, j] = World.exitTile; G.exitFlow = World.bfs(i, j); World.exit.light.color.set('#ffd98a');
}
// story mode: the stage key opens the padlock on the gate
function openStoryGate() {
  G.exitOpen = true; Sound.door(); G.lockT = 0.001; shout('کلید مرحله!'); buzz(60);
  toast('کلید را برداشتی! قفل در خروج باز شد؛ مسیرش روی نقشه است.', 4.5);
  const [i, j] = World.exitTile; G.exitFlow = World.bfs(i, j); World.exit.light.color.set('#ffd98a');
}
function levelComplete() {
  G.state = 'done'; G.firing = false; G.scopeHold = false; hero.startAction('cheer'); G.cine = winCam; Sound.win(); unlock();
  confetti.burst(new V3(hero.pos.x, 2.3, hero.pos.z), save.quality === 'high' ? 120 : 70, 5);
  if (G.mode === 'story') { storyComplete(); return; }
  const L = G.L; save.max = Math.max(save.max, Math.min(MAX_LEVEL, L + 1)); save.best[L] = Math.max(save.best[L] || 0, G.score);
  const left = coins.take(); save.coins += left; G.coinsGot += left; if (save.ckpt && save.ckpt.L === L) delete save.ckpt;
  const par = G.par, safe = G.dmgTaken <= G.maxHp * (0.4 + 0.25 * (G.floors - 1)), fast = G.time <= par, stars = 1 + (safe ? 1 : 0) + (fast ? 1 : 0);
  save.stars[L] = Math.max(save.stars[L] | 0, stars); addXP(40 + 15 * stars); store(); checkAch();
  sparkles.burst(new V3(hero.pos.x, 1.8, hero.pos.z), '#ffd98a', 60, 6, 0.3, 1.4);
  setTimeout(() => {
    const final = L >= MAX_LEVEL;
    $('doneT').textContent = final ? 'تو قهرمان هزارتو شدی!' : 'مرحلهٔ ' + fa(L) + ' کامل شد!';
    $('doneS').textContent = final ? 'هر ' + fa(MAX_LEVEL) + ' مرحله را پشت سر گذاشتی. آفرین!' : 'مرحلهٔ بعد: ' + levelConfig(L + 1).name;
    $('dTime').textContent = fmtTime(G.time); $('dKills').textContent = fa(G.kills); $('dScore').textContent = fa(G.score); $('dCoins').textContent = fa(G.coinsGot);
    $('dStarNote').textContent = '★ تمام کردن مرحله  ' + (safe ? '★' : '☆') + ' آسیب کم  ' + (fast ? '★' : '☆') + ' زیر ' + fmtTime(par);
    $('nextBtn').textContent = final ? 'شروع دوباره از مرحلهٔ ۱' : 'مرحلهٔ بعد';
    $('dMis').innerHTML = G.missions.length ? '<h3>مأموریت‌ها</h3>' + misHTML() : '';
    const si = $('dStars').children; for (const s of si) s.classList.remove('on');
    show('done');
    for (let i = 0; i < stars; i++) setTimeout(() => { if (G.state !== 'done') return; si[i].classList.add('on'); Sound.star(i); buzz(20); }, 350 + i * 380);
  }, 1500);
}
function storyComplete() {
  const s = G.cfg.story, left = coins.take(); save.coins += left; G.coinsGot += left;
  const par = G.par, safe = G.dmgTaken <= G.maxHp * 0.5, fast = G.time <= par, stars = 1 + (safe ? 1 : 0) + (fast ? 1 : 0), first = save.story <= s;
  save.story = Math.max(save.story, Math.min(STORY_N + 1, s + 1)); save.sstars[s] = Math.max(save.sstars[s] | 0, stars);
  if (first) { save.coins += 40 + s * 10; } addXP(80 + 20 * stars + (G.cfg.boss ? 100 : 0)); store(); checkAch();
  sparkles.burst(new V3(hero.pos.x, 1.8, hero.pos.z), '#ffd98a', 60, 6, 0.3, 1.4);
  setTimeout(() => {
    const final = s >= STORY_N;
    $('doneT').textContent = final ? 'داستان تمام شد! تو قهرمان هزارتوها شدی!' : 'مرحلهٔ ' + fa(s) + ' داستان کامل شد!';
    $('doneS').textContent = (first ? 'جایزهٔ اولین بار: ' + fa(40 + s * 10) + ' سکه. ' : '') + (final ? 'هر ' + fa(STORY_N) + ' مرحله را تمام کردی. آفرین!' : 'بعدی: ' + storyConfig(s + 1).name);
    $('dTime').textContent = fmtTime(G.time); $('dKills').textContent = fa(G.kills); $('dScore').textContent = fa(G.score); $('dCoins').textContent = fa(G.coinsGot);
    $('dStarNote').textContent = '★ تمام کردن  ' + (safe ? '★' : '☆') + ' آسیب کم  ' + (fast ? '★' : '☆') + ' زیر ' + fmtTime(par);
    $('nextBtn').textContent = final ? 'نقشهٔ داستان' : 'مرحلهٔ بعد داستان'; $('dMis').innerHTML = '';
    const si = $('dStars').children; for (const x of si) x.classList.remove('on'); show('done');
    for (let i = 0; i < stars; i++) setTimeout(() => { if (G.state !== 'done') return; si[i].classList.add('on'); Sound.star(i); buzz(20); }, 350 + i * 380);
  }, 1500);
}
const parTime = () => Math.round(45 + G.cfg.count * 8 + World.W * 3);

// ------------------------------------------------------------------ per-frame play logic
function moveInput() {
  let ix = 0, iz = 0;
  if (keys.KeyW || keys.ArrowUp) iz += 1; if (keys.KeyS || keys.ArrowDown) iz -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1; if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  ix += joy.x; iz -= joy.y; const mag = Math.min(1, Math.hypot(ix, iz)); if (mag > 1e-3) { const L = Math.hypot(ix, iz); ix = ix / L * mag; iz = iz / L * mag; }
  return [ix, iz];
}
function dash() {
  if (!playing() || G.dashCd > 0 || G.dashT > 0) return;
  let [ix, iz] = moveInput(); if (Math.hypot(ix, iz) < 0.2) { ix = 0; iz = 1; }
  const cy = G.camYaw, dx = Math.sin(cy) * iz - Math.cos(cy) * ix, dz = Math.cos(cy) * iz + Math.sin(cy) * ix, L = Math.hypot(dx, dz) || 1;
  G.dashV.set(dx / L * 17, 0, dz / L * 17); G.dashT = 0.2; G.inv = Math.max(G.inv, 0.38); G.dashCd = dashCdOf(); G.fovKick = 1;
  Sound.dash(); buzz(20); sparkles.burst(new V3(hero.pos.x, 0.3 + hero.pos.y, hero.pos.z), '#ffd9a0', 14, 3, 0.2, 0.4); G.dashFrom = hero.pos.clone(); $('speed').classList.add('on'); setTimeout(() => $('speed').classList.remove('on'), 260);
}
function control(dt) {
  const [ix, iz] = moveInput();
  const sprint = (keys.ShiftLeft || keys.ShiftRight || G.run || Math.hypot(joy.x, joy.y) > 0.95) && iz > 0.2;
  const cy = G.camYaw, fx = Math.sin(cy), fz = Math.cos(cy), rx = -Math.cos(cy), rz = Math.sin(cy);
  const sp = (sprint ? 6.8 : (G.aimHold > 0 ? 3.8 : 4.4)) * (1 + 0.06 * up('speed')) * (G.boots > 0 ? 1.35 : 1) * (G.onStair || G.holeOK ? 0.72 : 1) * (G.mode === 'reverse' && Rev.form ? Rev.form.speed : 1); // steps slow you down a little
  const tx = (fx * iz + rx * ix) * sp, tz = (fz * iz + rz * ix) * sp;
  if (G.dashT > 0) {
    G.dashT -= dt; hero.vel.copy(G.dashV);
    for (let k = 0; k < 2; k++) sparkles.emit(hero.pos.x + (Math.random() - 0.5) * 0.4, 0.4 + Math.random() * 1.2 + hero.pos.y, hero.pos.z + (Math.random() - 0.5) * 0.4, 0, 0.2, 0, G.boots > 0 ? '#c8ff5a' : '#8ffcff', 0.3, 0.35, 0);
    // streaks of light trail behind the dash
    for (const y of [0.55, 1.05, 1.5]) tracers.line(new V3(hero.pos.x, y + hero.pos.y, hero.pos.z), new V3(hero.pos.x - G.dashV.x * 0.05, y + hero.pos.y, hero.pos.z - G.dashV.z * 0.05), G.boots > 0 ? '#c8ff5a' : '#8ffcff', 0.03, 0.25);
  } else { hero.vel.x = damp(hero.vel.x, tx, 11, dt); hero.vel.z = damp(hero.vel.z, tz, 11, dt); }
  if (G.boots > 0 && Math.hypot(hero.vel.x, hero.vel.z) > 3 && Math.random() < dt * 20) sparkles.emit(hero.pos.x, 0.08, hero.pos.z, 0, 0.4, 0, '#c8ff5a', 0.22, 0.4, 0);
  hero.pos.addScaledVector(hero.vel, dt); stairFence(); World.collide(hero.pos, 0.35, true); World.collideProps(hero.pos, 0.35, true);
  for (const c of Herd.list) { if (c.hp <= 0 || c.y > 1.2 || hero.pos.y > c.y + c.h * 0.75) continue; const dx = hero.pos.x - c.pos.x, dz = hero.pos.z - c.pos.z, d = Math.hypot(dx, dz), rr = c.r + 0.3; if (d < rr && d > 1e-4) { hero.pos.x += dx / d * (rr - d) * 0.5; hero.pos.z += dz / d * (rr - d) * 0.5; } }
  if (Hunt.list.length) for (const m of Hunt.list) { const dx = hero.pos.x - m.pos.x, dz = hero.pos.z - m.pos.z, d = Math.hypot(dx, dz), rr = 0.8; if (d < rr && d > 1e-4) { hero.pos.x += dx / d * (rr - d); hero.pos.z += dz / d * (rr - d); } }
  World.collide(hero.pos, 0.35, true); stairFence();
  hero.sprint = sprint || G.dashT > 0; const moving = Math.hypot(hero.vel.x, hero.vel.z) > 0.3;
  if (hero.hasGun && !((sprint || G.dashT > 0) && moving)) hero.yaw = dampAngle(hero.yaw, G.camYaw, 14, dt);
  else if (moving) hero.yaw = dampAngle(hero.yaw, Math.atan2(hero.vel.x, hero.vel.z), 10, dt);
  hero.aimPitch = G.camPitch + 0.08; hero.aiming = damp(hero.aiming, G.aimHold > 0 || G.zoom > 0.1 ? 1 : 0, 10, dt);
  // aim check a dozen times a second: colours the crosshair and drives auto-fire
  G.autoT -= dt;
  if (G.autoT <= 0 && hero.hasGun) { G.autoT = 0.08; const a = aimInfo(), t = a.target; G.aimOn = !!(t && t.hp > 0 && !t.golden && a.point.distanceTo(camera.position) < 36 && (!t.def.invis || t.vis > 0.4)); if (!G.aimOn && Swarm.n) G.aimOn = Swarm.ray(a.o, a.dir, Math.min(a.tHit, 30), 1).length > 0; }
  if (G.fireOnce) { G.fireOnce = false; fire(); }
  if (G.firing) fire();
  else if (save.autoFire && G.aimOn && !G.scopeHold && hero.hasGun && G.reloadT <= 0) fire();
  // out of breath after a long sprint, or when badly hurt
  if (sprint && moving) G.sprintT = Math.min(9, G.sprintT + dt); else G.sprintT = Math.max(0, G.sprintT - dt * 0.7);
  G.breathT -= dt; const tired = G.sprintT > 4 ? clamp((G.sprintT - 4) / 3, 0.35, 1) : 0, weak = G.hp < G.maxHp * 0.3 ? 0.8 : 0;
  if (G.breathT <= 0 && (tired || weak)) { G.breathT = 1.45; Sound.breath(Math.max(tired, weak)); }
}
function updatePickups(dt) {
  let k = 0;
  for (const p of pickups) {
    p.m.position.set(p.pos.x, 1.0 + Math.sin(time * 2 + p.ph) * 0.12, p.pos.z); p.m.rotation.y = time * 1.8 + p.ph;
    const d = Math.hypot(p.pos.x - hero.pos.x, p.pos.z - hero.pos.z);
    if (playing() && d < 1.0 && Math.abs(hero.pos.y) < 1.6 && ((p.kind !== 'heart' && p.kind !== 'medkit') || G.hp < G.maxHp)) {
      const P = POWERS[p.kind], at = new V3(hero.pos.x, 1.9, hero.pos.z);
      if (p.kind === 'key') { G.key = true; toast('کلید طلایی را برداشتی! حالا صندوق افسانه‌ای بنفش را پیدا کن.', 4.5); Sound.key(); buzz(40); shout('کلید طلایی!'); sparkles.burst(p.m.position, '#ffd34a', 40, 5, 0.3, 0.9); scene.remove(p.m); continue; }
      if (p.kind === 'skey') { G.skey = true; Sound.key(); sparkles.burst(p.m.position, '#7ae8ff', 50, 5, 0.3, 1.0); scene.remove(p.m); openStoryGate(); continue; }
      if (p.kind === 'heart' || p.kind === 'medkit') { const h = Math.min(G.maxHp - G.hp, G.maxHp * (p.kind === 'medkit' ? 0.6 : 0.35)); G.hp += h; nums.add(at, '+' + fa(Math.round(h)), 'heal'); if (p.kind === 'medkit') puffs.puff(new V3(hero.pos.x, 1, hero.pos.z), '#ffd0dc', 1.2); }
      else if (p.kind === 'radar') { G.radar = P.dur; Sound.scope(true); }
      else if (p.kind === 'lamp') { G.lamp = P.dur; }
      else if (p.kind === 'star') G.power = P.dur;
      else if (p.kind === 'shield') { G.shield = P.dur; Sound.shield(); }
      else if (p.kind === 'boots') { G.boots = P.dur; G.dashCd = Math.min(G.dashCd, 0.3); }
      else if (p.kind === 'triple') G.triple = P.dur;
      toast(p.kind === 'heart' || p.kind === 'medkit' ? (p.kind === 'medkit' ? 'جعبهٔ سلامت: جان حسابی پر شد!' : 'جان پر شد!') : P.name + ' برای ' + fa(P.dur) + ' ثانیه!' + (p.kind === 'radar' ? ' همهٔ موجودات روی نقشه پیدا هستند.' : p.kind === 'lamp' ? ' آفتاب‌پرست‌ها هم پیدا می‌شوند.' : ''), 2.2); buzz(25);
      sparkles.burst(p.m.position, P.col || '#ff7a8a', 24, 4, 0.25, 0.8); Sound.pickup(); scene.remove(p.m); continue;
    }
    pickups[k++] = p;
  }
  pickups.length = k;
}
function exploreAround() {
  const W = World.W, [ti, tj] = World.tileOf(hero.pos.x, hero.pos.z), E = G.explored;
  for (let j = tj - 1; j <= tj + 1; j++) for (let i = ti - 1; i <= ti + 1; i++) if (i >= 0 && j >= 0 && i < W && j < W) E[j * W + i] = 1;
  for (const [dx, dz] of DIRS) for (let s = 1; s <= 5; s++) { const i = ti + dx * s, j = tj + dz * s; if (i < 0 || j < 0 || i >= W || j >= W) break; E[j * W + i] = 1; if (World.isWall(i, j)) break; for (const [a, b] of DIRS) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < W && y < W) E[y * W + x] = 1; } }
}
const mapCtx = $('map').getContext('2d');
function drawMap() {
  const W = World.W, S = 264, s = S / W, E = G.explored, c = mapCtx; c.clearRect(0, 0, S, S);
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, 0, S, S);
  const X = i => (W - 1 - i) * s, Y = j => (W - 1 - j) * s;
  c.fillStyle = 'rgba(232,212,170,0.55)';
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) if (E[j * W + i] && !World.isWall(i, j)) c.fillRect(X(i), Y(j), s + 0.5, s + 0.5);
  const [ei, ej] = World.exitTile;
  if (G.exitOpen && G.exitFlow) { // route to the gate
    let [i, j] = World.tileOf(hero.pos.x, hero.pos.z); c.strokeStyle = '#4ff0e0'; c.lineWidth = 3; c.setLineDash([5, 5]); c.beginPath(); c.moveTo(X(i) + s / 2, Y(j) + s / 2);
    for (let n = 0; n < 400; n++) { const d = G.exitFlow[j * W + i]; if (d <= 0) break; let nx = i, nz = j; for (const [a, b] of DIRS) { const v = G.exitFlow[(j + b) * W + i + a]; if (!World.isWall(i + a, j + b) && v >= 0 && v < d) { nx = i + a; nz = j + b; break; } } if (nx === i && nz === j) break; i = nx; j = nz; c.lineTo(X(i) + s / 2, Y(j) + s / 2); }
    c.stroke(); c.setLineDash([]);
  }
  if (G.mode !== 'arena' && G.mode !== 'timed' && (G.exitOpen || E[ej * W + ei] || World.exit.stairs || G.mode === 'story')) { c.fillStyle = G.exitOpen ? '#ffd98a' : G.mode === 'story' ? '#7ae8ff' : '#b58cff'; c.beginPath(); c.arc(X(ei) + s / 2, Y(ej) + s / 2, (s * 0.45 + 2) * (World.exit.stairs && !G.exitOpen ? 1.1 + 0.15 * Math.sin(time * 4) : 1), 0, 7); c.fill();
    if (World.exit.stairs) { c.fillStyle = '#2a1406'; const x0 = X(ei) + s / 2, y0 = Y(ej) + s / 2, u = Math.max(2, s * 0.14); for (let k = 0; k < 3; k++) c.fillRect(x0 - u * 2 + k * u, y0 + u * 1.5 - (k + 1) * u, u * (4 - k), u * 0.7); } }
  for (const p of World.pads) for (const q of [p.a, p.b]) { const [i, j] = World.tileOf(q.x, q.z); if (!E[j * W + i]) continue; c.strokeStyle = p.col; c.lineWidth = 2.5; c.beginPath(); c.arc(X(i) + s / 2, Y(j) + s / 2, s * 0.3 + 1.5, 0, 7); c.stroke(); }
  for (const ch of chests) { if (ch.open) continue; const [i, j] = World.tileOf(ch.x, ch.z); if (!E[j * W + i]) continue;
    if (ch.vault) { c.fillStyle = '#ffd34a'; c.fillRect(X(i) + s / 2 - 6, Y(j) + s / 2 - 5, 12, 10); c.fillStyle = '#a05aff'; c.fillRect(X(i) + s / 2 - 4, Y(j) + s / 2 - 3, 8, 6); }
    else { c.fillStyle = '#ffcf4a'; c.fillRect(X(i) + s / 2 - 4, Y(j) + s / 2 - 3, 8, 6); } }
  for (const p of pickups) { const [i, j] = World.tileOf(p.pos.x, p.pos.z); if (!E[j * W + i] && !(p.kind === 'skey' && G.radar > 0)) continue;
    if (p.kind === 'key' || p.kind === 'skey') { const x0 = X(i) + s / 2, y0 = Y(j) + s / 2; c.fillStyle = p.kind === 'skey' ? '#7ae8ff' : '#ffd34a'; c.beginPath(); c.moveTo(x0, y0 - 6); c.lineTo(x0 + 5, y0); c.lineTo(x0, y0 + 6); c.lineTo(x0 - 5, y0); c.closePath(); c.fill(); }
    else { c.fillStyle = '#ff7a8a'; c.fillRect(X(i) + s / 2 - 2, Y(j) + s / 2 - 2, 4, 4); } }
  const alive = aliveAll(); const pulse = 0.6 + 0.4 * Math.sin(time * 6);
  if (Swarm.n) { c.fillStyle = 'rgba(255,120,150,0.85)'; const R2 = G.radar > 0 ? 1e9 : 22 * 22; for (let k = 0; k < Swarm.n; k++) { const dx = Swarm.x[k] - hero.pos.x, dz = Swarm.z[k] - hero.pos.z; if (dx * dx + dz * dz > R2 && alive > 12) continue; c.fillRect((W - 1) * s - Swarm.x[k] / T * s + s / 2 - 1, (W - 1) * s - Swarm.z[k] / T * s + s / 2 - 1, 2, 2); } }
  for (const cr of Herd.list) { if (cr.hp <= 0) continue; const d = Math.hypot(cr.pos.x - hero.pos.x, cr.pos.z - hero.pos.z); const cx = (W - 1) * s - cr.pos.x / T * s + s / 2, cy = (W - 1) * s - cr.pos.z / T * s + s / 2;
    if (cr.golden) { if (!cr.spooked && d > 20) continue; c.fillStyle = '#ffe24a'; c.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 2.6 : 6.5, a = k / 10 * 6.283 - Math.PI / 2 + time * 2; c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } c.closePath(); c.fill(); continue; }
    const rad = G.radar > 0; if (cr.def.invis && cr.vis < 0.45 && !rad) continue;   // the chameleon only shows on radar or when seen
    if (d > 15 && alive > 3 && G.mode !== 'arena' && !rad) continue;
    c.fillStyle = cr.frozen > 0 ? '#9fe8ff' : cr.boss ? '#ffd34a' : cr.def.invis ? '#7affc0' : `rgba(255,110,90,${alive <= 3 ? pulse : 1})`; c.beginPath(); c.arc(cx, cy, cr.boss ? 5 : cr.def.tiny ? 2.4 : cr.def.heavy ? 4.2 : 3.2, 0, 7); c.fill(); }
  if (G.m2) drawMode2Map(c, W, s);
  if (G.radar > 0) { // radar sweep around you
    const px = (W - 1) * s - hero.pos.x / T * s + s / 2, py = (W - 1) * s - hero.pos.z / T * s + s / 2, a = time * 3.2, R1 = S * 0.75;
    c.strokeStyle = 'rgba(90,255,154,0.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(a) * R1, py + Math.sin(a) * R1); c.stroke();
    c.fillStyle = 'rgba(90,255,154,0.12)'; c.beginPath(); c.moveTo(px, py); c.arc(px, py, R1, a - 0.6, a); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(90,255,154,0.25)'; c.lineWidth = 1; for (const r of [S * 0.15, S * 0.3]) { c.beginPath(); c.arc(px, py, r, 0, 7); c.stroke(); } }
  const px = (W - 1) * s - hero.pos.x / T * s + s / 2, py = (W - 1) * s - hero.pos.z / T * s + s / 2, a = Math.atan2(-Math.cos(G.camYaw), -Math.sin(G.camYaw));
  c.save(); c.translate(px, py); c.rotate(a); c.fillStyle = '#4ff0e0'; c.strokeStyle = '#06302b'; c.lineWidth = 2; c.beginPath(); c.moveTo(9, 0); c.lineTo(-6, 6); c.lineTo(-3, 0); c.lineTo(-6, -6); c.closePath(); c.stroke(); c.fill(); c.restore();
}
let hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function updateHud() {
  const f = clamp(G.hp / G.maxHp, 0, 1); const w = Math.round(f * 100) + '%'; if (hudCache.hpw !== w) { hudCache.hpw = w; $('hpBar').style.width = w; }
  setText('hpTxt', fa(Math.max(0, Math.ceil(G.hp)))); if (!G.cfg.reverse) setText('ammo', hero.hasGun ? fa(G.ammo) + ' / ' + fa(Math.max(0, ammoOf(WEAPONS[G.wi]) - G.ammo)) : '—'); $('ammo').classList.toggle('low', hero.hasGun && ammoOf(WEAPONS[G.wi]) <= G.mag); if (!G.cfg.reverse) setText('wName', hero.hasGun ? WEAPONS[G.wi].short : 'خشاب');
  if (G.mode === 'timed') { setText('leftL', 'موجودات'); setText('left', fa(G.kills) + ' شکست'); setText('lvTheme', 'زمان‌دار — رکورد ' + fa(save.timedBest));
    const tl = Math.ceil(G.timeLeft), ts = fmtTime(tl); if (hudCache.timer !== ts) { hudCache.timer = ts; $('timer').textContent = ts; $('timer').classList.toggle('low', tl <= 10); } }
  else if (!(G.cfg.mode2 && modeHud())) { setText('leftL', 'موجودات'); setText('left', fa(aliveAll()) + ' از ' + fa(Herd.total() + (Swarm.total || 0))); }
  if (G.mode === 'arena') setText('lvTheme', (G.waveWait ? (G.wave ? 'موج ' + fa(G.wave + 1) + ' تا ' + fa(Math.ceil(G.waveT)) + ' ثانیهٔ دیگر' : 'آماده باش…') : 'موج ' + fa(G.wave)) + ' — بهترین ' + fa(save.arenaBest));
  const sp = Math.floor(G.super);
  if (hudCache.sup !== sp) { hudCache.sup = sp; const full = sp >= 100, S = G.mode === 'reverse' ? { name: 'استتار' } : superOf(); $('supBar').style.width = sp + '%'; $('supWrap').classList.toggle('full', full); $('superBtn').style.setProperty('--s', sp / 100); $('superBtn').classList.toggle('ready', full);
    const sl = $('skills').querySelector('.sup'); if (sl) { sl.style.setProperty('--s', sp / 100); sl.classList.toggle('ready', full); }
    $('supLbl').textContent = full ? S.name + ' آماده است' + (isTouch ? '!' : ' — F') : S.name + ' ' + fa(sp) + '٪'; }
  const cs = fa(save.coins); if (hudCache.coinTxt !== cs) { const el = $('coinTxt'); if (hudCache.coinTxt !== undefined) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); } setText('coinTxt', cs); }
  const bf = [['power', 'star'], ['shield', 'shield'], ['boots', 'boots'], ['triple', 'triple'], ['radar', 'radar'], ['lamp', 'lamp']].filter(([k]) => G[k] > 0).map(([k, p]) => `<span style="--c:${POWERS[p].col}">${POWERS[p].name} ${fa(Math.ceil(G[k]))}</span>`).join('')
    + (G.key ? '<span style="--c:#ffd34a">کلید طلایی</span>' : '') + (G.skey ? '<span style="--c:#7ae8ff">کلید مرحله</span>' : '') + (G.freezeT > 0 ? `<span style="--c:#9fe8ff">یخ زمان ${fa(Math.ceil(G.freezeT))}</span>` : '');
  if (hudCache.buffs !== bf) { hudCache.buffs = bf; $('buffs').innerHTML = bf; }
  if (G.combo < 2 || G.comboT <= 0 || !playing()) $('combo').classList.remove('show');
  const OL = openList(), sk = hero.hasGun + '|' + G.wi + '|' + OL.join(',');
  const ak = OL.map(i => ammoOf(WEAPONS[i])).join(',');
  if (hudCache.ammoK !== ak) { hudCache.ammoK = ak; [...$('skills').querySelectorAll('[data-w]')].forEach(b => { const n = ammoOf(WEAPONS[+b.dataset.w]); let e = b.querySelector('em'); if (!e) { e = document.createElement('em'); b.appendChild(e); } e.textContent = fa(n); b.classList.toggle('dry', n <= 0); }); }
  if (hudCache.skills !== sk) { if (G.skillKey !== (G.mode === 'reverse' && G.cfg.reverse ? 'rev' : OL.join(','))) buildSkills(); hudCache.skills = sk; [...$('skills').querySelectorAll('[data-w]')].forEach(b => { const i = +b.dataset.w; b.classList.toggle('on', i === G.wi && hero.hasGun); });
    const w = WEAPONS[G.wi]; $('wpnBtn').innerHTML = hero.hasGun ? w.short + '<br>' + fa(Math.max(1, OL.indexOf(G.wi) + 1)) + '/' + fa(OL.length) : 'سلاح'; $('wpnBtn').style.setProperty('--wc', w.glow + '99'); }
  const hj = G.hjCd > 0 ? (G.hjCd / hjCdOf()).toFixed(2) : '0', shk = G.shockCd > 0 ? (G.shockCd / shockCdOf()).toFixed(2) : '0';
  if (hudCache.hj !== hj) { hudCache.hj = hj; const d = $('skills').querySelector('.jmp .cd'); if (d) d.style.setProperty('--cd', Math.min(1, +hj)); $('jumpBtn').style.setProperty('--r', 1 - Math.min(1, +hj)); }
  if (hudCache.sk !== shk) { hudCache.sk = shk; const d = $('skills').querySelector('.shk .cd'); if (d) d.style.setProperty('--cd', Math.min(1, +shk)); $('shockBtn').style.setProperty('--r', 1 - Math.min(1, +shk)); $('shockBtn').classList.toggle('ready', +shk === 0); }
  if (hudCache.aim !== G.aimOn) { hudCache.aim = G.aimOn; $('cross').classList.toggle('on', G.aimOn); }
  if (hudCache.rank == null) { hudCache.rank = 1; $('rankTag').innerHTML = rankHTML(false); }
  const cdr = G.dashCd > 0 ? (G.dashCd / dashCdOf()).toFixed(2) : '0';
  if (hudCache.cd !== cdr) { hudCache.cd = cdr; const d = $('skills').querySelector('.dash .cd'); if (d) d.style.setProperty('--cd', Math.min(1, +cdr)); $('dashBtn').style.setProperty('--r', 1 - Math.min(1, +cdr)); }
  setText('reload', G.reloadT > 0 ? 'در حال پر کردن خشاب…' : '');
  const B = Herd.boss; const showBoss = B && B.hp > 0 && B.aggro; $('boss').classList.toggle('hidden', !showBoss);
  if (showBoss) { setText('bossName', B.giant ? 'غول بزرگ: ' + ((G.cfg.mode2 === 'giants' ? GIANT_NAMES[B.type] : STORY_BOSS_NAMES[G.cfg.story]) || B.def.name) : 'رئیس تاج‌دار: ' + B.def.name); const bw = Math.round(B.hp / B.maxHp * 100) + '%'; if (hudCache.bw !== bw) { hudCache.bw = bw; $('bossBar').style.width = bw; } }
  const it = G.interact, pr = $('prompt'), lab = it ? it.label + (isTouch ? '' : '<kbd>E</kbd>') : '';
  if (hudCache.prompt !== lab) { hudCache.prompt = lab; pr.innerHTML = lab; pr.classList.toggle('hidden', !it); }
}

function update(dt) {
  const st = G.state;
  if (st === 'intro') { G.introT += dt; if (G.introT > 2.6) { G.state = 'play'; G.cine = null; const L0 = G.L, F0 = G.floor; setTimeout(() => { if (G.L !== L0 || G.floor !== F0 || G.state !== 'play') return; if (L0 === 1) toast('پشت سرت یک میز هست. برگرد، نزدیکش برو و کاغذ روی آن را بخوان.', 6);
    else if (G.cfg.mode2) toast(mode2Tip(), 8);
    else if (G.mode === 'arena') toast('موج‌ها یکی‌یکی از راه می‌رسند. تا جایی که می‌توانی دوام بیاور! بین موج‌ها جانت کمی پر می‌شود.', 5);
    else if (G.mode === 'timed') toast('سه دقیقه وقت داری! هر چند موجود که می‌توانی شکست بده. هر نیم دقیقه کمی سخت‌تر می‌شود.', 5);
    else if (G.mode === 'story') { const s0 = G.cfg.story; toast(((s0 - 1) % 4 === 0 ? storyWorld(s0).intro + ' ' : '') + (G.cfg.boss ? 'غول بزرگ کلید این مرحله را دارد. شکستش بده!' : 'کلید آبی مرحله را پیدا کن تا قفل در خروج باز شود. لازم نیست همهٔ موجودات را شکست بدهی.'), (s0 - 1) % 4 === 0 ? 8 : 5); }
    else if (F0 > 0) toast((World.lastFloor ? 'آخرین طبقه! همهٔ موجودات را پیدا کن تا دروازهٔ خروج باز شود.' : 'طبقهٔ تازه با راه‌ها و موجودات تازه! پله‌های طبقهٔ بعد روی نقشه پیدا است؛ همه را پیدا کن تا باز شود.' + (World.pads.length ? ' سکوهای جادویی تو را به آن سر هزارتو می‌برند.' : '')) + floorSecrets(), 6);
    else if (G.newWeapon) { toast('سلاح تازه باز شد: ' + G.newWeapon.name + '! ' + (isTouch ? 'با دکمهٔ سلاح' : 'با کلید ' + fa(WEAPONS.indexOf(G.newWeapon) + 1)) + ' انتخابش کن.', 5.5); shout(G.newWeapon.name); } else toast((G.floors > 1 ? 'این مرحله ' + fa(G.floors) + ' طبقه دارد. پله‌های طبقهٔ بالا روی نقشه با نشانهٔ بنفش پیدا است؛ همهٔ موجودات این طبقه را پیدا کن تا باز شود.' : 'همهٔ موجودات این مرحله را پیدا کن تا دروازهٔ خروج باز شود.') + floorSecrets(), 5.5);
    if (!save.beastTip && World.beast && L0 > 1) { save.beastTip = true; store(); setTimeout(() => { if (G.state === 'play') toast('پشت سرت، کنار دیوار، میز موجودات است: عکس و اسم موجودهای این مرحله را آنجا ببین.', 5.5); }, 6200); }
    if (G.bonusMsg) { const m = G.bonusMsg; G.bonusMsg = null; setTimeout(() => toast(m, 4), 6500); } }, 1100); } }
  if (st === 'play' && G.mode === 'arena' && G.waveWait) { G.waveT -= dt; if (G.waveT <= 0) nextWave(); }
  if (st === 'play' && G.mode === 'timed') {
    const p0 = Math.ceil(G.timeLeft); G.timeLeft = Math.max(0, G.timeLeft - dt); const p1 = Math.ceil(G.timeLeft);
    if (p1 !== p0 && p1 <= 10 && p1 > 0) Sound.timer(p1 <= 3);
    G.spawnT -= dt; if (G.spawnT <= 0) { G.spawnT = 1.1; timedSpawn(); }
    if (G.timeLeft <= 0) timedEnd(false);
  }
  if (G.meteors.length) { for (const m of G.meteors) m.t -= dt; while (G.meteors.length && G.meteors[0].t <= 0) dropMeteor(G.meteors.shift()); }
  G.freezeT = Math.max(0, G.freezeT - dt); $('frost').style.opacity = G.freezeT > 0 ? Math.min(1, G.freezeT / 1.2).toFixed(2) : 0;
  if (st === 'play' || st === 'cam') G.time += dt;
  if (st === 'play') control(dt); else if (st !== 'auto') { hero.vel.multiplyScalar(Math.exp(-12 * dt)); }
  if (G.auto) autopilot(dt);
  if (st === 'climb') updateClimb(dt); else if (G.arrive) updateArrive(dt);
  if (st !== 'loading') updateAir(dt); hero.onStairs = st === 'climb' || (!!G.arrive && !G.arrive.walk) || ((G.onStair || G.holeOK) && !G.jumping); ctx.playerY = hero.pos.y;
  if (st === 'play' || st === 'climb') stairWalk(dt);
  G.fireCd -= dt; G.inv -= dt; G.hintT -= dt; G.aimHold -= dt; G.power = Math.max(0, G.power - dt);
  G.shield = Math.max(0, G.shield - dt); G.boots = Math.max(0, G.boots - dt); G.triple = Math.max(0, G.triple - dt); G.comboT -= dt; G.dashCd = Math.max(0, G.dashCd - dt);
  G.hjCd = Math.max(0, G.hjCd - dt); G.shockCd = Math.max(0, G.shockCd - dt); G.radar = Math.max(0, G.radar - dt); G.lamp = Math.max(0, G.lamp - dt); G.alertT -= dt; G.clinkT -= dt;
  // the scoped rifle: zoom in while held (not while reloading)
  G.zoom = damp(G.zoom, G.scopeHold && st === 'play' && hero.hasGun && WEAPONS[G.wi].scope && G.reloadT <= 0 ? 1 : 0, 9, dt); if (G.zoom < 0.002) G.zoom = 0;
  hero.root.visible = G.zoom < 0.55 && !(G.cfg && G.cfg.reverse); $('scope').style.opacity = G.zoom > 0.3 ? Math.min(1, (G.zoom - 0.3) / 0.5).toFixed(2) : 0;
  if (G.reloadT > 0) { G.reloadT -= dt; if (G.reloadT <= 0) { G.reloadT = 0; G.ammo = Math.min(G.mag, ammoOf(WEAPONS[G.wi])); } }
  if (G.ammoDirty && (G.saveT = (G.saveT || 8) - dt) <= 0) { G.saveT = 8; G.ammoDirty = false; store(); }
  G.noAmmoT -= dt;
  hero.animate(dt, time); placePropsInHands(); heroBlob.visible = hero.root.visible; heroBlob.position.set(hero.pos.x, (G.onStair || G.holeOK ? G.gy || 0 : Math.min(hero.pos.y, G.gy || 0)) + 0.02, hero.pos.z); heroBlob.scale.setScalar(0.42 * clamp(1 - (hero.pos.y - (G.gy || 0)) / 4, 0.5, 1));
  if (koStars.visible) { const h = hero.local(0, 1.95, 0); koStars.children.forEach((s, i) => { const a = time * 3 + i * 2.09; s.position.set(h.x + Math.cos(a) * 0.3, h.y + Math.sin(time * 4 + i) * 0.04, h.z + Math.sin(a) * 0.3); s.rotation.y = time * 4; }); }
  updateBolts(dt);
  G.flowT -= dt; if (G.flowT <= 0) { G.flowT = 0.25; G.flow = World.bfs(...World.tileOf(hero.pos.x, hero.pos.z)); exploreAround(); }
  ctx.flow = G.flow; ctx.cfg = G.cfg; ctx.playerAlive = G.state !== 'ko' && G.state !== 'done'; ctx.wide = G.state === 'cam' || cams.near;
  if (st !== 'intro') Herd.update(dt, time, ctx);
  if (Swarm.n && st !== 'intro') { swarmEnv.flow = G.flow; swarmEnv.alive = playing(); swarmEnv.frozen = G.freezeT; G.popFx = 0; Swarm.update(dt, time, swarmEnv); }
  updatePickups(dt); updateChests(dt); updateBooms(dt); updateDrone(dt); updateShield(); updatePads(dt);
  if (Team.list.length && st !== 'intro') { teamTick(); Team.update(dt, time, teamEnv); }
  if (G.cfg.mode2) updateMode2(dt, st);
  // ambience: water drops from the ceiling, creatures calling from somewhere far off in the maze
  drips.update(dt, G.dripRate, hero.pos, WALL_H, p => { const q = panOf(p); if (q.d < 11) { sparkles.burst(p, '#cfeeff', 6, 1.6, 0.12, 0.35); Sound.at(q.pan, clamp(1 - q.d / 11, 0.1, 0.8), () => Sound.drip()); } });
  G.callT -= dt;
  if (G.callT <= 0 && (st === 'play' || st === 'cam')) { G.callT = 4 + Math.random() * 7;
    const far = Herd.list.filter(c => c.hp > 0 && !c.aggro && !c.golden && !c.frozen && Math.hypot(c.pos.x - hero.pos.x, c.pos.z - hero.pos.z) > 9);
    if (far.length) { const c = R.pick(Math.random, far), q = panOf(c.pos); Sound.at(q.pan, clamp(1.2 - q.d / 40, 0.12, 0.6), () => Sound.call(c.type)); } }
  // story: the padlock drops off the gate once you have the key
  if (G.lockT > 0 && World.exit.lock) { G.lockT += dt; const L0 = World.exit.lock; L0.position.y = 1.7 - Math.max(0, G.lockT - 0.25) * 2.2; L0.rotation.z = Math.min(1, G.lockT) * 0.6; L0.scale.setScalar(Math.max(0.01, 1 - Math.max(0, G.lockT - 0.4) * 1.6));
    if (G.lockT > 1.1) { L0.visible = false; G.lockT = 0; sparkles.burst(World.exit.pos.clone().setY(1.2), '#ffd36b', 30, 4, 0.25, 0.7); } }
  coins.update(dt, hero.pos, 2.6 + 1.6 * up('magnet'), p => { save.coins++; G.coinsGot++; Sound.coin(); if (G.coinsGot % 25 === 0) store(); if (G.coinsGot % 5 === 0) checkMissions(); });
  // exit gate
  const ex = World.exit; ex.uni.open.value = damp(ex.uni.open.value, G.exitOpen ? 1 : 0, 2, dt); ex.light.intensity = G.exitOpen ? 2.4 + Math.sin(time * 3) * 0.4 : 1.0; ex.gem.rotation.y = time * 1.5;
  const de = Math.hypot(ex.pos.x - hero.pos.x, ex.pos.z - hero.pos.z);
  if (ex.stairs && G.exitOpen && Math.random() < dt * 22) { const z = ex.z0 + Math.random() * (ex.zEnd - ex.z0 - 0.3), p = ex.local(z, (Math.random() - 0.5) * 2); sparkles.emit(p.x, ex.climb(z) + 0.1, p.z, 0, 1.1 + Math.random(), 0, '#ffe9a8', 0.15, 1.3, 0); }
  if (playing() && G.exitOpen && de < 1.3 && !(ex.stairs && walkStairs())) { if (G.cfg.mode2) modeWin(); else if (ex.stairs) climbStairs(); else levelComplete(); }
  else if (playing() && G.mode === 'story' && !G.exitOpen && de < 2.6 && G.exitWarnT <= 0) { toast('در خروج قفل است. ' + (G.cfg.boss ? 'غول بزرگ کلید را دارد!' : 'کلید آبی مرحله را پیدا کن.'), 3); G.exitWarnT = 6; Sound.empty(); }
  else if (playing() && G.mode === 'level' && !G.exitOpen && de < 2.6 && G.exitWarnT <= 0) { toast((ex.stairs ? 'پله‌های طبقهٔ بعد هنوز بسته است. ' : 'دروازه هنوز بسته است. ') + fa(aliveAll()) + ' موجود دیگر مانده.', 3); G.exitWarnT = 6; }
  G.exitWarnT -= dt;
  G.interact = nearestInteract();
  muzzle.intensity = damp(muzzle.intensity, 0, 22, dt);
  updateHud();
  G.mapT -= dt; if (G.mapT <= 0) { G.mapT = 0.1; drawMap(); }
}

// where a sound comes from, for stereo: -1 left … 1 right of the camera
function panOf(p) { const dx = p.x - camera.position.x, dz = p.z - camera.position.z, d = Math.hypot(dx, dz) || 1; return { pan: clamp((dx * -Math.cos(G.camYaw) + dz * Math.sin(G.camYaw)) / d, -1, 1), d }; }
function updateShield() {
  const on = G.shield > 0 && G.state !== 'ko'; shieldFx.visible = on; if (!on) return;
  shieldFx.position.set(hero.pos.x, 0.95, hero.pos.z); const u = shieldFx.material.uniforms; u.time.value = time;
  u.fade.value = G.shield < 2.5 ? 0.35 + 0.65 * (Math.sin(time * 16) > 0 ? 1 : 0) : 1;
}
// what the teammates need to know about the game
const teamEnv = {
  player: hero.pos, playerYaw: 0, flow: null, creatures: null, sparkles,
  shoot(m, w, from, dir, dmg, dist) { spawnBolt(w, from, dir, dmg * G.cfg.gunMul, false, dist, true); const q = panOf(from); if (q.d < 26) Sound.at(q.pan, clamp(0.55 - q.d / 50, 0.08, 0.4), () => Sound[w.snd]()); },
  toast(msg) { toast(msg, 2); }, down(m) { toast(m.spec.name + ' گیج شد و چند ثانیه نشست!', 2.2); },
  swarmNear(p, R) { if (!Swarm.n) return null; let best = -1, bd = R; Swarm.near(p.x, p.z, R, (k, d) => { if (d < bd && World.los(p, _lp.set(Swarm.x[k], 0, Swarm.z[k]))) { bd = d; best = k; } }); if (best < 0) return null;
    return { pos: new V3(Swarm.x[best], 0, Swarm.z[best]), y: 0, h: Swarm.r[best] * 2, hp: 1, def: {}, root: { visible: true }, mini: true }; }
};
function teamTick() { teamEnv.flow = G.flow; teamEnv.creatures = Herd.list; teamEnv.playerYaw = hero.yaw;
  const k = Team.list.map(m => Math.round(m.hp / m.maxHp * 20) + (m.dizzy > 0 ? 'z' : '')).join(',');
  if (hudCache.team !== k) { hudCache.team = k; Team.list.forEach((m, i) => { const e = $('team').children[i]; if (!e) return; e.classList.toggle('dz', m.dizzy > 0); e.querySelector('u').style.width = Math.round(Math.max(0, m.hp / m.maxHp) * 100) + '%'; }); } }
function updateDrone(dt) {
  const lv = up('drone'), D = drone; D.g.visible = lv > 0 && hero.hasGun && G.state !== 'loading' && G.state !== 'ko';
  if (!D.g.visible) return;
  const P = D.g.position, want = hero.local(1.05, 2.2 + Math.sin(time * 2.3) * 0.09, 0.35);
  if (P.distanceTo(want) > 8) P.copy(want);
  P.x = damp(P.x, want.x, 4, dt); P.y = damp(P.y, want.y, 5, dt); P.z = damp(P.z, want.z, 4, dt); World.collide(P, 0.3, true);
  D.fins.rotation.z += dt * 18; D.body.rotation.z = Math.sin(time * 1.7) * 0.08; D.body.rotation.x = 0.08 + Math.sin(time * 1.3) * 0.05;
  G.droneScan -= dt;
  if (G.droneScan <= 0) {
    G.droneScan = 0.2; let best = null, bd = 15;
    for (const c of Herd.list) { if (c.hp <= 0 || !c.root.visible) continue; const d = Math.hypot(c.pos.x - P.x, c.pos.z - P.z); if (d < bd && (c.aggro || d < 9) && World.los(P, c.pos)) { bd = d; best = c; } }
    G.droneT = best;
  }
  const tg = G.droneT && G.droneT.hp > 0 ? G.droneT : null;
  D.g.rotation.y = dampAngle(D.g.rotation.y, tg ? Math.atan2(tg.pos.x - P.x, tg.pos.z - P.z) : hero.yaw, 6, dt);
  for (const e of D.eyes) e.scale.y = damp(e.scale.y, 1.25, 10, dt);
  G.droneCd -= dt;
  if (tg && G.droneCd <= 0 && playing()) {
    G.droneCd = 1.15 / (1 + 0.3 * (lv - 1));
    const from = P.clone(), d = new V3(tg.pos.x, tg.y + tg.h * 0.5, tg.pos.z).sub(from).normalize(); from.addScaledVector(d, 0.25);
    spawnBolt(DRONE_SHOT, from, d, 5.5 * G.cfg.gunMul * (1 + 0.45 * (lv - 1)) * (1 + 0.12 * up('dmg')), false, 0, true);
    Sound.drone(); for (const e of D.eyes) e.scale.y = 0.3; sparkles.emit(from.x, from.y, from.z, d.x, d.y, d.z, '#ffe68a', 0.25, 0.15, 0);
  }
  if (Math.random() < dt * 10) sparkles.emit(P.x, P.y - 0.2, P.z, 0, -0.6, 0, '#7ff3ff', 0.12, 0.3, 0);
}

let perfMs = 0, perfN = 0, perfT = 0;
const _fd = new V3();
function frame(now) {
  requestAnimationFrame(frame);
  const rawMs = now - last, real = Math.min(0.05, rawMs / 1000); last = now; let dt = real;
  // adaptive resolution: if frames get slow during play, render fewer pixels; raise it again when there is room
  if (G.state === 'play' && rawMs > 0 && rawMs < 250) { perfMs += rawMs; perfN++; perfT += real;
    if (perfT > 2.5) { const avg = perfMs / perfN; if (avg > 25 && prScale > 0.6) { prScale = Math.max(0.6, prScale - 0.1); resize(); } else if (avg < 15 && prScale < 1) { prScale = Math.min(1, prScale + 0.05); resize(); } perfMs = perfN = perfT = 0; } }
  if (G.slow > 0) { G.slow -= real; dt *= 0.3; } else if (G.hitStop > 0) { G.hitStop -= real; dt *= 0.12; }
  time += dt;
  if (!World.group) return;
  if (G.state === 'menu') { hero.vel.set(0, 0, 0); hero.animate(dt, time); menuCamera(); updateDrone(dt); }
  else if (G.state !== 'pause' && G.state !== 'loading' && G.state !== 'beast') { update(dt); if (G.state !== 'cam') updateCamera(dt); }
  G.fovKick = G.fovKick > 0.002 ? damp(G.fovKick, 0, 7, real) : 0;
  const fov = (baseFov + 9 * G.fovKick) * (1 - 0.62 * G.zoom);
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); setPointScale(flameScale * Math.tan(baseFov * Math.PI / 360) / Math.tan(fov * Math.PI / 360)); }
  if (G.flash > 0) { G.flash = Math.max(0, G.flash - real * 1.4); $('flash').style.opacity = (G.flash * 0.75).toFixed(3); }
  weather.update(time, camera.position); nums.update(real); zaps.update(real);
  lantern.position.set(hero.pos.x, 2.4 + hero.pos.y, hero.pos.z);
  // the flashlight follows your aim (in the menu it just looks ahead); dust floats in its beam
  if (G.state !== 'loading') {
    const from = hero.hasGun && gunMesh.parent === hero.gunMount ? gunMesh.localToWorld(_fd.set(0, 0.14, 0.32)).clone() : hero.local(0, 1.42, 0.25);
    const dir = G.state === 'menu' || G.cine ? new V3(Math.sin(hero.yaw), -0.12, Math.cos(hero.yaw)).normalize() : camera.getWorldDirection(new V3());
    flashlight.update(real, time, from, dir, Math.max(1, G.aimDist - G.camDist), { on: G.state !== 'cam', boost: G.lamp > 0, lv: up('lamp'), beam: G.zoom < 0.5 });
  }
  mist.update(time, hero.pos); casings.update(dt, () => { if (G.clinkT <= 0) { G.clinkT = 0.07; Sound.casing(); } }); confetti.update(dt); puffs.update(dt); mflash.update(real); tracers.update(real);
  if (gunMesh.userData.rainbow) gunMesh.userData.mats.teal.color.setHSL((time * 0.15) % 1, 0.8, 0.55);
  World.updateLights(hero.pos.x, hero.pos.z, dt, time);
  World.flamePts.uni.time.value = time; if (World.tableFlames) World.tableFlames.uni.time.value = time; if (World.exit) World.exit.uni.time.value = time; World.padUni.time.value = time;
  sparkles.update(dt);
  if (G.state === 'cam') cams.render(real);
  else { cams.monitors(real, G.state !== 'loading' && Math.hypot(hero.pos.x - 2 * T - 4.6, hero.pos.z - DESK_Z) < 13); renderer.render(scene, camera); }
}

// ------------------------------------------------------------------ menus
function pause() { if (!playing()) return; G.state = 'pause'; G.firing = false; G.scopeHold = false; G.touchScope = false; unlock(); const ar = G.mode === 'arena', md = G.mode;
  $('pauseSub').textContent = ar ? 'میدان بقا — موج ' + fa(G.wave) + ' — بهترین ' + fa(save.arenaBest) : md === 'timed' ? 'زمان‌دار — ' + fmtTime(Math.ceil(G.timeLeft)) + ' مانده — ' + fa(G.kills) + ' موجود' : md === 'story' || G.cfg.mode2 ? G.cfg.name : 'مرحلهٔ ' + fa(G.L) + ' — ' + floorLabel();
  $('restartBtn').textContent = ar ? 'شروع دوبارهٔ میدان' : md === 'timed' ? 'شروع دوباره' : md === 'story' || G.cfg.mode2 ? 'شروع دوبارهٔ این مرحله' : G.floor > 0 ? 'شروع دوبارهٔ این طبقه' : 'شروع دوبارهٔ مرحله';
  $('pSens').value = save.sens; $('pStairs').value = save.stairs; $('pAuto').setAttribute('aria-pressed', save.autoFire); $('pAuto').textContent = save.autoFire ? 'روشن' : 'خاموش';
  $('pMis').innerHTML = G.missions.length ? '<h3>مأموریت‌های این مرحله</h3>' + misHTML() : ''; show('pause'); }
function resume() { G.state = 'play'; show(null); lock(); last = performance.now(); }
function toggleAuto() { save.autoFire = !save.autoFire; store(); for (const id of ['autoBtn', 'pAuto']) { $(id).setAttribute('aria-pressed', save.autoFire); $(id).textContent = save.autoFire ? 'روشن' : 'خاموش'; } }
function toMenu(then) { unlock(); store(); G.mode = 'level'; G.state = 'loading'; show('loading'); setTimeout(() => { buildLevel(save.max, true); G.state = 'menu'; refreshMenu(); show('menu'); if (typeof then === 'function') then(); }, 40); }
const toMenuThen = f => toMenu(f);
function refreshMenu() {
  const ck = save.ckpt && save.ckpt.L === save.max && save.ckpt.f > 0 ? save.ckpt : null;
  $('playBtn').textContent = ck ? 'ادامه از مرحلهٔ ' + fa(save.max) + '، طبقهٔ ' + fa(ck.f + 1) : save.max > 1 ? 'ادامه از مرحلهٔ ' + fa(save.max) : 'شروع بازی';
  $('sndBtn').setAttribute('aria-pressed', save.sound); $('sndBtn').textContent = save.sound ? 'روشن' : 'خاموش';
  $('vibBtn').setAttribute('aria-pressed', save.vib); $('vibBtn').textContent = save.vib ? 'روشن' : 'خاموش';
  $('mCoins').textContent = fa(save.coins); $('mStars').textContent = fa(totalStars());
  $('sens').value = save.sens; $('quality').value = save.quality;
  $('autoBtn').setAttribute('aria-pressed', save.autoFire); $('autoBtn').textContent = save.autoFire ? 'روشن' : 'خاموش'; $('stairsSel').value = save.stairs;
  $('mRank').innerHTML = rankHTML(true); $('nameIn').value = save.name;
  $('storyBtn').innerHTML = 'حالت داستانی' + `<small>${save.story > STORY_N ? 'تمام شد! ★ ' + fa(Object.values(save.sstars).reduce((a, b) => a + (b | 0), 0)) : 'مرحلهٔ ' + fa(save.story) + ' از ' + fa(STORY_N) + ' — ' + storyWorld(Math.min(save.story, STORY_N)).name}</small>`;
  $('timedBtn').innerHTML = 'زمان‌دار' + `<small>${save.timedBest ? 'رکورد ' + fa(save.timedBest) + ' موجود' : 'سه دقیقه'}</small>`;
  $('wheelBtn').classList.toggle('ready', save.wheelDay !== today()); $('achBtn').textContent = 'دستاوردها ' + fa(save.ach.length) + '/' + fa(ACHIEVEMENTS.length);
  { const rv = save.mstage.reverse | 0, nd = MODES2.slice(1).reduce((n, d) => n + ((save.mstage[d.id] | 0) > d.n ? 1 : 0), 0);
    $('revBtn').innerHTML = 'حالت برعکس' + `<small>${rv > 12 ? 'تمام شد!' : 'مرحلهٔ ' + fa(Math.max(1, rv)) + ' از ۱۲ — تو موجودی'}</small>`; $('modesBtn').innerHTML = 'حالت‌های تازه' + `<small>${nd ? fa(nd) + ' از ۵ تمام شد' : '۵ حالت با موجودات تازه'}</small>`; }
  $('arenaBtn').innerHTML = 'میدان بقا' + `<small>${save.arenaBest ? 'رکورد ' + fa(save.arenaBest) + ' موج' : 'موج‌های بی‌پایان'}</small>`;
}
function openLevels() {
  const g = $('lvGrid'); $('lvSub').textContent = fa(save.max) + ' مرحله از ' + fa(MAX_LEVEL) + ' باز شده است. مرحله‌های طلایی‌دور (هر پنج مرحله) رئیس دارند. مرحله‌های قرمز «انبوه» هستند (۱۸ تا ۲۲: موجودات ۴۰ برابر؛ ۴۰، ۵۰، ۵۲ و ۵۳: ۲۰۰ برابر و خیلی قوی‌تر) و مرحله‌های سبز «استراحت» (۲۳، ۲۴، ۵۴ و ۵۵: فقط یک موجود ضعیف در هر طبقه).';
  g.innerHTML = Array.from({ length: MAX_LEVEL }, (_, i) => { const n = i + 1, st = save.stars[n] | 0; const sp = LEVEL_SPECIAL[n]; return `<button data-l="${n}" class="${n < save.max ? 'done' : n === save.max ? 'cur' : ''}${n % 5 === 0 ? ' boss' : ''}${sp ? ' sp-' + sp.k : ''}" ${n > save.max ? 'disabled' : ''} aria-label="مرحله ${fa(n)}${sp ? '، ' + sp.label : ''}${st ? '، ' + fa(st) + ' ستاره' : ''}">${fa(n)}${sp ? `<i>${sp.tag}</i>` : ''}${st ? `<small>${'★'.repeat(st)}${'☆'.repeat(3 - st)}</small>` : ''}</button>`; }).join('');
  show('levels'); const cur = g.querySelector('.cur'); if (cur) cur.scrollIntoView({ block: 'center' });
}
$('lvGrid').addEventListener('click', e => { const b = e.target.closest('button[data-l]'); if (b && !b.disabled) resumeOrStart(+b.dataset.l); });
$('playBtn').onclick = () => resumeOrStart(save.max);
$('arenaBtn').onclick = () => startArena();
$('timedBtn').onclick = () => startTimed();
$('storyBtn').onclick = openStory; $('storyBack').onclick = () => { refreshMenu(); show('menu'); };
$('storyGrid').addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (b && !b.disabled) startStory(+b.dataset.s); });
$('lbBtn').onclick = () => openBoard(null);
$('autoBtn').onclick = toggleAuto; $('pAuto').onclick = toggleAuto;
$('pSens').oninput = e => { save.sens = +e.target.value; $('sens').value = save.sens; store(); };
$('nameIn').onchange = e => { save.name = e.target.value.trim().slice(0, 14); store(); };
$('lvBtn').onclick = openLevels; $('lvBack').onclick = () => show('menu');
$('sndBtn').onclick = () => { save.sound = !save.sound; Sound.init(); Sound.setOn(save.sound); store(); refreshMenu(); };
$('sens').oninput = e => { save.sens = +e.target.value; store(); };
for (const id of ['stairsSel', 'pStairs']) $(id).onchange = e => { save.stairs = e.target.value === 'auto' ? 'auto' : 'walk'; $('stairsSel').value = $('pStairs').value = save.stairs; store(); };
$('quality').onchange = e => { save.quality = e.target.value; store(); resize(); toMenu(); };
$('resumeBtn').onclick = resume; $('restartBtn').onclick = retryFloor; $('menuBtn').onclick = toMenu;
$('nextBtn').onclick = () => { if (G.mode === 'story') { const s = G.cfg.story; if (s >= STORY_N) { toMenu(); setTimeout(openStory, 120); } else startStory(s + 1); } else startLevel(G.L >= MAX_LEVEL ? 1 : G.L + 1); };
$('doneMenu').onclick = toMenu;
$('retryBtn').onclick = retryFloor; $('koMenu').onclick = toMenu;
$('paperView').addEventListener('click', e => { if (e.target.id === 'paperView') closeRead(); });
$('vibBtn').onclick = () => { save.vib = !save.vib; store(); refreshMenu(); buzz(30); };

// ------------------------------------------------------------------ v6: story map and leaderboards
function openStory() {
  const tot = Object.values(save.sstars).reduce((a, b) => a + (b | 0), 0);
  $('storySub').textContent = (save.story > STORY_N ? 'هر ' + fa(STORY_N) + ' مرحله را تمام کردی!' : fa(save.story - 1) + ' مرحله از ' + fa(STORY_N) + ' تمام شده.') + ' ستاره‌ها: ' + fa(tot) + ' از ' + fa(STORY_N * 3) + '. هر مرحله یک کلید و یک در خروج دارد؛ هر پنج مرحله یک غول بزرگ.';
  $('storyGrid').innerHTML = STORY_WORLDS.map((w, wi) => `<section style="--wc:${w.col}"><h3>${w.name}</h3><div>${[1, 2, 3, 4].map(k => { const s = wi * 4 + k, st = save.sstars[s] | 0, open = s <= save.story;
    return `<button data-s="${s}" class="${s < save.story ? 'done' : s === save.story ? 'cur' : ''}${storyBoss(s) ? ' boss' : ''}" ${open ? '' : 'disabled'} aria-label="مرحلهٔ ${fa(s)}${storyBoss(s) ? '، غول' : ''}">${fa(s)}${storyBoss(s) ? '<em>غول</em>' : ''}<small>${'★'.repeat(st)}${'☆'.repeat(3 - st)}</small></button>`; }).join('')}</div></section>`).join('');
  show('storyView'); const cur = $('storyGrid').querySelector('.cur'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
}
let lbMode = 'arena', lbMark = null, lbFrom = 'menu';
function renderLB() { $('lbTabA').setAttribute('aria-pressed', lbMode === 'arena'); $('lbTabT').setAttribute('aria-pressed', lbMode === 'timed'); $('lbTable').innerHTML = lbTable(save, lbMode, lbMark); }
function openBoard(mode) { lbFrom = 'menu'; lbMark = null; lbMode = mode || lbMode; $('lbHead').classList.add('hidden'); $('lbBtns').classList.add('hidden'); $('lbBack').classList.remove('hidden'); renderLB(); show('lbView'); }
function showResults(mode, mark, title, sub, rec, stats) {
  lbFrom = 'game'; lbMode = mode; lbMark = mark; $('lbHead').classList.remove('hidden'); $('lbBtns').classList.remove('hidden'); $('lbBack').classList.add('hidden');
  $('lbT').textContent = title; $('lbS').textContent = sub; $('lbRec').classList.toggle('hidden', !rec); $('lbName').value = save.name;
  $('lbStats').innerHTML = stats.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join(''); $('lbAgain').textContent = mode === 'arena' ? 'دوباره در میدان' : 'دوباره زمان‌دار';
  $('lbNameRow').classList.toggle('hidden', mark == null); renderLB(); show('lbView'); if (rec) { Sound.rank(); buzz(80); }
}
$('lbTabA').onclick = () => { lbMode = 'arena'; renderLB(); }; $('lbTabT').onclick = () => { lbMode = 'timed'; renderLB(); };
$('lbName').onchange = e => { save.name = e.target.value.trim().slice(0, 14); for (const m of ['arena', 'timed']) for (const r of save.lb[m]) if (r.id === lbMark) r.n = save.name || 'کاوشگر'; store(); renderLB(); };
$('lbAgain').onclick = () => { if (lbMode === 'arena') startArena(); else startTimed(); };
$('lbMenu').onclick = toMenu; $('lbShop').onclick = () => openShop('lbView'); $('lbBack').onclick = () => { refreshMenu(); show('menu'); };

// ------------------------------------------------------------------ workshop
let shopFrom = 'menu', shopTab = 'gun', skinW = null;
const ammoQty = {}, AMMO_MAX = 60;
function teamShopHTML(coin) {
  return `<div class="item wide"><b>هم‌تیمی‌ها</b><p>آدم‌های کمکی دنبالت می‌آیند و به موجودات شلیک می‌کنند. تیر خودشان را دارند و از تیرهای تو خرج نمی‌کنند. اگر جانشان تمام شود چند ثانیه گیج می‌نشینند و دوباره بلند می‌شوند. با «تمرین» قوی‌تر می‌شوند.</p></div>` +
    TEAM.map((t, i) => { const own = save.team.own.includes(t.id), on = own && !save.team.off.includes(t.id), lv = save.team.lv[t.id] | 0, w = WEAPONS.find(x => x.id === t.gun), tc = teamTrainCost(i, lv);
      return `<div class="item mate${on ? ' sel' : ''}${own ? '' : ' lockd'}"><div class="mIcon" style="--j:${t.jacket};--d:${t.jacketD};--s:${t.skin};--h:${t.hair}"><i></i><span>${t.name}</span><em style="--c:${w.glow}">${w.short}</em></div><p>${t.desc}</p>
        ${own ? `<div class="wup"><span>تمرین<small>جان و قدرت شلیک بیشتر</small></span><div class="pips">${Array.from({ length: TEAM_TRAIN }, (_, q) => `<i class="${q < lv ? 'on' : ''}"></i>`).join('')}</div><button class="buy sm${lv < TEAM_TRAIN && save.coins < tc ? ' poor' : ''}" data-team="train:${t.id}" ${lv >= TEAM_TRAIN ? 'disabled' : ''}>${lv >= TEAM_TRAIN ? 'کامل' : coin(tc)}</button></div>
        <button class="buy alt" data-team="toggle:${t.id}">${on ? 'همراهت می‌آید ✓' : 'در خانه می‌ماند'}</button>` : `<button class="buy${save.coins < t.cost ? ' poor' : ''}" data-team="buy:${t.id}">استخدام ${coin(t.cost)}</button>`}</div>`; }).join('');
}
function teamAction(arg, b) {
  const [act, id] = arg.split(':'), i = TEAM.findIndex(t => t.id === id), t = TEAM[i]; if (!t) return false;
  if (act === 'buy') { if (save.team.own.includes(id)) return false; if (save.coins < t.cost) { nope(b); return false; } save.coins -= t.cost; save.team.own.push(id); Sound.buy(); buzz(30); toast(t.name + ' به تیمت پیوست!', 2.5); }
  else if (act === 'train') { const lv = save.team.lv[id] | 0, c = teamTrainCost(i, lv); if (lv >= TEAM_TRAIN) return false; if (save.coins < c) { nope(b); return false; } save.coins -= c; save.team.lv[id] = lv + 1; Sound.buy(); buzz(20); }
  else if (act === 'toggle') { const k = save.team.off.indexOf(id); if (k >= 0) save.team.off.splice(k, 1); else save.team.off.push(id); Sound.swap(); }
  return true;
}
function renderTeamHud() { const el = $('team'); if (!Team.list.length) { el.innerHTML = ''; el.classList.add('hidden'); return; } el.classList.remove('hidden');
  el.innerHTML = Team.list.map((m, k) => `<span data-k="${k}"><b>${m.spec.name}</b><i><u></u></i></span>`).join(''); hudCache.team = ''; }
function ammoShopHTML(coin) {
  const head = `<div class="item wide ammoHead"><b>مهمات</b><p>برای رفتن به هر مرحله باید تیر داشته باشی. قیمت هر خشاب به نوع تیر بستگی دارد؛ برای هر تفنگ هر چند خشاب که بخواهی بخر: هر چه بیشتر، هزینه بیشتر.
    ${save.bombGift ? 'هدیهٔ یک‌بارهٔ ۲۰۰ تیر بمب را قبلاً گرفته‌ای.' : 'اگر وسط بازی همهٔ تیرهایت تمام شود، بازی <b>فقط یک بار برای همیشه</b> ۲۰۰ تیر بمب هدیه می‌دهد.'}</p></div>`;
  return head + WEAPONS.map(w => {
    const own = owns(w), n = ammoOf(w), m = magOf(w), q = ammoQty[w.id] || (ammoQty[w.id] = 5), cost = magCost(w);
    const icon = `<div class="gIcon" style="--c:${w.glow};--b:${skinOf(w).body || w.body}"><i></i><span>${w.short}</span></div>`;
    const stock = `<p class="stock">در انبار: <b>${fa(n)}</b> تیر${m ? ' (≈ ' + fa(Math.floor(n / m)) + ' خشاب)' : ''}</p>`;
    if (w.gift) return `<div class="item ammo${n ? '' : ' lockd'}">${icon}<b>${AMMO_NAME[w.id]}</b>${stock}<p>فروشی نیست: فقط یک بار هدیه داده می‌شود${save.bombGift ? ' (گرفته‌ای)' : ''}.</p></div>`;
    if (!own) return `<div class="item ammo lockd">${icon}<b>${AMMO_NAME[w.id]} <small>${w.name}</small></b>${stock}<button class="buy" disabled>${w.buy ? 'اول این تفنگ را از بخش سلاح‌ها بخر' : 'تفنگش در مرحلهٔ ' + fa(w.unlock) + ' باز می‌شود'}</button></div>`;
    return `<div class="item ammo">${icon}<b>${AMMO_NAME[w.id]} <small>${w.name}</small></b>${stock}<p>هر خشاب ${fa(m)} تیر: ${coin(cost)}</p>
      <div class="qty"><button class="qb" data-aq="${w.id}:-1" aria-label="کمتر">−</button><input type="range" min="1" max="${AMMO_MAX}" value="${q}" data-ar="${w.id}" aria-label="تعداد خشاب"><button class="qb" data-aq="${w.id}:1" aria-label="بیشتر">+</button></div>
      <output>${fa(q)} خشاب — ${fa(q * m)} تیر</output>
      <div class="row2"><button class="buy${save.coins < cost * q ? ' poor' : ''}" data-ab="${w.id}">خرید ${coin(cost * q)}</button><button class="buy alt sm" data-amax="${w.id}">حداکثر</button></div></div>`;
  }).join('');
}
function openShop(from) { shopFrom = from; renderShop(); show('shop'); $('shopList').scrollTop = 0; }
function renderShop() {
  $('shopCoins').textContent = fa(save.coins);
  for (const [id, t] of [['tabGun', 'gun'], ['tabAmmo', 'ammo'], ['tabTeam', 'team'], ['tabSkin', 'skin'], ['tabUp', 'up'], ['tabSup', 'sup'], ['tabOut', 'out']]) $(id).setAttribute('aria-pressed', shopTab === t);
  const coin = n => `<i class="coin"></i> ${fa(n)}`, bar = (k, l) => `<div class="gbar"><span>${l}</span><i><b style="width:${Math.round(clamp(k, 0.06, 1) * 100)}%"></b></i></div>`;
  if (shopTab === 'ammo') { $('shopList').innerHTML = ammoShopHTML(coin); return; }
  if (shopTab === 'team') { $('shopList').innerHTML = teamShopHTML(coin); return; }
  if (shopTab === 'gun') { $('shopList').innerHTML = WEAPONS.map((w, i) => { if (w.gift) return '';
      const own = owns(w), cur = (save.wpn | 0) === i && own;
      let act;
      if (own) act = `<div class="wups">${WUPS.map(u => { const lv = wl(w, u.k), full = lv >= u.max, cost = wupCost(w, lv); return `<div class="wup"><span>${u.name}<small>${u.desc}</small></span><div class="pips">${Array.from({ length: u.max }, (_, q) => `<i class="${q < lv ? 'on' : ''}"></i>`).join('')}</div><button class="buy sm${!full && save.coins < cost ? ' poor' : ''}" data-wu="${w.id}:${u.k}" ${full ? 'disabled' : ''}>${full ? 'کامل' : coin(cost)}</button></div>`; }).join('')}</div>
        <button class="buy alt" data-eq="${i}" ${cur ? 'disabled' : ''}>${cur ? 'در دست توست' : 'دست گرفتن'}</button>`;
      else if (w.buy) act = `<button class="buy${save.coins < w.buy ? ' poor' : ''}" data-gun="${w.id}">خرید ${coin(w.buy)}</button>`;
      else act = `<button class="buy" disabled>در مرحلهٔ ${fa(w.unlock)} باز می‌شود</button>`;
      return `<div class="item gun${cur ? ' sel' : ''}${own ? '' : ' lockd'}"><div class="gIcon" style="--c:${w.glow};--b:${skinOf(w).body || w.body}"><i></i><span>${w.short}</span></div><b>${w.name}${w.buy && !own ? ' <em class="new">تازه</em>' : ''}</b><p>${WEAPON_DESC[w.id] || ''}</p>
        ${bar(w.dmg * Math.max(1, w.pellets) / 60, 'آسیب')}${bar(0.1 / w.cd, 'سرعت')}${bar(w.mag / 60, 'خشاب')}${act}</div>`; }).join(''); return; }
  if (shopTab === 'skin') { const open = WEAPONS.filter(owns); const sw = open.find(w => w.id === skinW) || (owns(WEAPONS[save.wpn | 0]) ? WEAPONS[save.wpn | 0] : open[0]); skinW = sw.id;
    $('shopList').innerHTML = `<div class="item wide"><b>رنگ کدام سلاح را عوض کنی؟</b><div class="wchips">${open.map(w => `<button data-sw="${w.id}" aria-pressed="${w === sw}" style="--c:${w.glow}">${w.short}</button>`).join('')}</div><p>هر رنگ را یک بار بخری، روی همهٔ سلاح‌هایت می‌توانی بزنی.</p></div>` +
      SKINS.map(k => { const own = save.skins.includes(k.id), sel = (save.wskin[sw.id] || 'base') === k.id, cols = k.sw || [sw.body, '#e9eef2', '#2c3338'];
        return `<div class="item${sel ? ' sel' : ''}"><div class="swatch${k.rainbow ? ' rb' : ''}">${cols.map(c => `<i style="background:${c}"></i>`).join('')}</div><b>${k.name}</b>
          <button class="buy${!own && save.coins < k.cost ? ' poor' : ''}" data-skin="${k.id}" ${sel ? 'disabled' : ''}>${sel ? 'روی ' + sw.short : own ? 'رنگ کردن ' + sw.short : coin(k.cost)}</button></div>`; }).join(''); return; }
  $('shopList').innerHTML = shopTab === 'sup' ? SUPERS.map(x => {
    const own = save.supers.includes(x.id), sel = save.superSel === x.id;
    return `<div class="item${sel ? ' sel' : ''}"><div class="supIcon" style="--c:${x.col}"><i></i></div><b>${x.name}</b><p>${x.desc}</p>
      <button class="buy${!own && save.coins < x.cost ? ' poor' : ''}" data-sup="${x.id}" ${sel ? 'disabled' : ''}>${sel ? 'انتخاب شده' : own ? 'انتخاب' : coin(x.cost)}</button></div>`;
  }).join('') : shopTab === 'up' ? UPGRADES.map(u => {
    const lv = up(u.id), full = lv >= u.max, cost = upCost(u, lv);
    return `<div class="item"><b>${u.name}</b><p>${lv && u.desc2 ? u.desc2 : u.desc}</p><div class="pips">${Array.from({ length: u.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>
      <button class="buy${!full && save.coins < cost ? ' poor' : ''}" data-up="${u.id}" ${full ? 'disabled' : ''}>${full ? 'کامل شد' : coin(cost)}</button></div>`;
  }).join('') : OUTFITS.map(o => {
    const own = save.owned.includes(o.id), sel = save.outfit === o.id;
    return `<div class="item${sel ? ' sel' : ''}"><div class="swatch"><i style="background:${o.jacket}"></i><i style="background:${o.jacketD}"></i><i style="background:${o.pants}"></i></div><b>${o.name}</b>
      <button class="buy${!own && save.coins < o.cost ? ' poor' : ''}" data-out="${o.id}" ${sel ? 'disabled' : ''}>${sel ? 'پوشیده‌ای' : own ? 'پوشیدن' : coin(o.cost)}</button></div>`;
  }).join('');
}
function nope(b) { Sound.empty(); buzz(15); if (b.animate) b.animate([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 220 }); }
$('shopList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; Sound.init();
  if (b.dataset.gun) {
    const w = WEAPONS.find(x => x.id === b.dataset.gun); if (owns(w)) return; if (save.coins < w.buy) return nope(b);
    save.coins -= w.buy; save.guns.push(w.id); save.wpn = WEAPONS.indexOf(w); grantStarterAmmo(); Sound.buy(); buzz(30); stat('guns');
    if (hero.hasGun) { G.wi = save.wpn; G.ammoW[G.wi] = Math.min(magOf(w), ammoOf(w)); G.ammo = G.ammoW[G.wi]; applyWeapon(); } hudCache.skills = null;
  } else if (b.dataset.wu) {
    const [id, k] = b.dataset.wu.split(':'), w = WEAPONS.find(x => x.id === id), u = WUPS.find(x => x.k === k), lv = wl(w, k), cost = wupCost(w, lv); if (lv >= u.max) return;
    if (save.coins < cost) return nope(b); save.coins -= cost; save.wup[id] = Object.assign({}, save.wup[id], { [k]: lv + 1 }); Sound.buy(); buzz(20);
    if (WEAPONS[G.wi] === w) { G.mag = magOf(w); }
  } else if (b.dataset.eq) {
    const i = +b.dataset.eq; save.wpn = i; if (hero.hasGun && weaponOpen(i)) { G.ammoW[G.wi] = G.ammo; G.wi = i; G.ammo = Math.min(G.ammoW[i] | 0, ammoOf(WEAPONS[i])); applyWeapon(); } Sound.swap();
  } else if (b.dataset.aq) { // − / + on a magazine counter
    const [id, d] = b.dataset.aq.split(':'); ammoQty[id] = clamp((ammoQty[id] || 5) + (+d), 1, AMMO_MAX); Sound.swap(); renderShop(); return;
  } else if (b.dataset.amax) { const w = WEAPONS.find(x => x.id === b.dataset.amax); ammoQty[w.id] = clamp(Math.floor(save.coins / magCost(w)), 1, AMMO_MAX); Sound.swap(); renderShop(); return;
  } else if (b.dataset.ab) { // buy magazines
    const w = WEAPONS.find(x => x.id === b.dataset.ab), q = ammoQty[w.id] || 5, cost = magCost(w) * q; if (!owns(w) || w.gift) return;
    if (save.coins < cost) return nope(b); save.coins -= cost; save.ammo[w.id] += magOf(w) * q; Sound.buy(); buzz(20); stat('mags', q);
    toast(fa(q) + ' خشاب ' + AMMO_NAME[w.id] + ' خریدی (' + fa(magOf(w) * q) + ' تیر).', 2.2);
  } else if (b.dataset.team) { if (!teamAction(b.dataset.team, b)) return;
  } else if (b.dataset.sw) { skinW = b.dataset.sw; Sound.swap();
  } else if (b.dataset.skin) {
    const k = SKINS.find(x => x.id === b.dataset.skin); if (!save.skins.includes(k.id)) { if (save.coins < k.cost) return nope(b); save.coins -= k.cost; save.skins.push(k.id); Sound.buy(); } else Sound.swap();
    save.wskin[skinW] = k.id; if (WEAPONS[G.wi].id === skinW) applyWeapon();
  } else if (b.dataset.up) {
    const u = UPGRADES.find(x => x.id === b.dataset.up), lv = up(u.id), cost = upCost(u, lv); if (lv >= u.max) return;
    if (save.coins < cost) return nope(b);
    save.coins -= cost; save.up[u.id] = lv + 1; Sound.buy(); buzz(20);
  } else if (b.dataset.out) {
    const o = OUTFITS.find(x => x.id === b.dataset.out);
    if (!save.owned.includes(o.id)) { if (save.coins < o.cost) return nope(b); save.coins -= o.cost; save.owned.push(o.id); Sound.buy(); } else Sound.swap();
    save.outfit = o.id; applyOutfit();
  } else if (b.dataset.sup) {
    const x = SUPERS.find(q => q.id === b.dataset.sup);
    if (!save.supers.includes(x.id)) { if (save.coins < x.cost) return nope(b); save.coins -= x.cost; save.supers.push(x.id); Sound.buy(); } else Sound.swap();
    save.superSel = x.id; hudCache.sup = -1;
  }
  store(); renderShop();
});
$('tabGun').onclick = () => { shopTab = 'gun'; renderShop(); $('shopList').scrollTop = 0; };
$('tabAmmo').onclick = () => { shopTab = 'ammo'; renderShop(); $('shopList').scrollTop = 0; }; $('tabTeam').onclick = () => { shopTab = 'team'; renderShop(); $('shopList').scrollTop = 0; };
// the magazine slider updates its own row without redrawing the list
$('shopList').addEventListener('input', e => { const r = e.target.closest('[data-ar]'); if (!r) return; const w = WEAPONS.find(x => x.id === r.dataset.ar), q = ammoQty[w.id] = +r.value, row = r.closest('.item');
  row.querySelector('output').textContent = fa(q) + ' خشاب — ' + fa(q * magOf(w)) + ' تیر'; const bb = row.querySelector('[data-ab]'); bb.innerHTML = 'خرید <i class="coin"></i> ' + fa(q * magCost(w)); bb.classList.toggle('poor', save.coins < q * magCost(w)); }); $('tabSkin').onclick = () => { shopTab = 'skin'; renderShop(); $('shopList').scrollTop = 0; };
$('tabUp').onclick = () => { shopTab = 'up'; renderShop(); }; $('tabOut').onclick = () => { shopTab = 'out'; renderShop(); }; $('tabSup').onclick = () => { shopTab = 'sup'; renderShop(); };
$('shopBack').onclick = () => { if (shopFrom === 'menu') refreshMenu(); show(shopFrom); };
$('shopBtn').onclick = () => openShop('menu'); $('doneShop').onclick = () => openShop('done'); $('koShop').onclick = () => openShop('ko');

// ------------------------------------------------------------------ achievements page
function openAch() {
  $('achSub').textContent = fa(save.ach.length) + ' از ' + fa(ACHIEVEMENTS.length) + ' دستاورد باز شده است. هر دستاورد سکه جایزه می‌دهد.';
  $('achGrid').innerHTML = ACHIEVEMENTS.map(a => { const on = save.ach.includes(a.id), v = Math.min(a.n, achValue(a));
    return `<div class="ach${on ? ' on' : ''}"><i class="medal"></i><div><b>${a.name}</b><p>${a.desc}</p>${on ? '' : `<div class="prog"><i style="width:${Math.round(v / a.n * 100)}%"></i></div><small>${fa(v)} از ${fa(a.n)}</small>`}</div><em>${on ? '✓' : '<i class="coin"></i>' + fa(a.coins)}</em></div>`; }).join('');
  show('achView'); $('achGrid').scrollTop = 0;
}
$('achBtn').onclick = openAch; $('achBack').onclick = () => { refreshMenu(); show('menu'); };

// ------------------------------------------------------------------ daily lucky wheel
let spinning = false, wheelRot = 0;
function refreshWheel() {
  const can = save.wheelDay !== today(); $('spinBtn').disabled = !can || spinning; $('spinBtn').textContent = spinning ? 'در حال چرخیدن…' : can ? 'چرخاندن' : 'فردا دوباره بیا';
  if (!spinning && !can && !$('wheelMsg').textContent) $('wheelMsg').textContent = 'امروز گردونه را چرخانده‌ای. فردا دوباره شانست را امتحان کن!';
}
function openWheel() { Sound.init(); $('wheelMsg').textContent = ''; drawWheel($('wheelCv'), wheelRot); refreshWheel(); show('wheelView'); }
function spinWheel() {
  if (spinning || save.wheelDay === today()) return; Sound.init(); spinning = true; save.wheelDay = today(); store(); $('wheelMsg').textContent = '';
  const tot = WHEEL.reduce((a, x) => a + x.w, 0); let r = Math.random() * tot, idx = 0; for (; idx < WHEEL.length - 1; idx++) { r -= WHEEL[idx].w; if (r <= 0) break; }
  const a = Math.PI * 2 / WHEEL.length, TAU = Math.PI * 2, start = wheelRot, base = start - (start % TAU);
  const target = base + TAU * 6 + (((-idx * a) % TAU) + TAU) % TAU + (Math.random() - 0.5) * a * 0.6, t0 = performance.now(), dur = 4300;
  let lastSeg = Math.floor((start + a / 2) / a); refreshWheel();
  const step = now => {
    const t = clamp((now - t0) / dur, 0, 1), e = 1 - Math.pow(1 - t, 3.2); wheelRot = start + (target - start) * e; drawWheel($('wheelCv'), wheelRot);
    const seg = Math.floor((wheelRot + a / 2) / a); if (seg !== lastSeg) { lastSeg = seg; Sound.tick(); }
    if (t < 1) { requestAnimationFrame(step); return; }
    spinning = false; const w = WHEEL[idx]; let msg;
    if (w.t === 'coins') { save.coins += w.v; msg = fa(w.v) + ' سکه بردی!'; }
    else if (w.t === 'super') { save.bonus.super = true; msg = 'قدرت ویژه! مرحلهٔ بعد با نوار قدرت ویژهٔ پر شروع می‌کنی.'; }
    else { save.bonus.shield = true; msg = 'سپر آغازین! مرحلهٔ بعد با سپر شروع می‌کنی.'; }
    $('wheelMsg').textContent = 'جایزه: ' + msg; Sound.win(); buzz(80); stat('spins'); store(); refreshWheel(); refreshMenu();
  };
  requestAnimationFrame(step);
}
$('wheelBtn').onclick = openWheel; $('spinBtn').onclick = spinWheel; $('wheelBack').onclick = () => { if (spinning) return; refreshMenu(); show('menu'); };

// ------------------------------------------------------------------ boot
Sound.on = save.sound;
addEventListener('resize', resize);
resize();
document.fonts && document.fonts.ready.then(() => { if (World.group && G.state === 'menu') { } });
setTimeout(() => { buildLevel(save.max, true); G.state = 'menu'; refreshMenu(); show('menu'); requestAnimationFrame(frame); setTimeout(checkAch, 1200); }, 30);
window.__game = { startMode, openModes, modeWin, freeCage, get m2() { return G.m2; }, jump, shockwave, startStory, startTimed, openStory, openBoard, showResults, timedSpawn, storyConfig, addXP, flashlight, confetti, puffs, casings, tracers, openStoryGate, aimInfo, fire, renderShop, setShopTab(t) { shopTab = t; renderShop(); }, get prScale() { return prScale; }, useSuper, startArena, openWheel, spinWheel, openAch, checkMissions, nextWave, zaps, pickups, misHTML, superOf, bolts, buildLevel, renderer, G, hero, World, Herd, startLevel, interact, cams, nextFloor, climbStairs, retryFloor, resumeOrStart, useComputer, teleport, closeRead, camera, save, chests, coins, drone, switchWeapon, dash, openShop, addPickup, store, nearestInteract, forceKillAll() { for (const c of Herd.list.slice()) if (c.hp > 0) Herd.damage(c, 1e9, ctx); } };
}
