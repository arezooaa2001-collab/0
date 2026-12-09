// game.js — renderer, input (mouse, keys, touch), camera, shooting, level flow, HUD, menus
'use strict';
{
const $ = id => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches;
const SAVE_KEY = 'darkMaze.save.v1';
let save = { max: 1, sound: true, sens: 1, quality: isTouch ? 'low' : 'high', best: {}, coins: 0, up: {}, outfit: 'teal', owned: ['teal'], stars: {}, vib: true, wpn: 0,
  supers: ['nova'], superSel: 'nova', stat: {}, ach: [], mis: {}, wheelDay: '', bonus: {}, arenaBest: 0 };
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && typeof s === 'object') save = Object.assign(save, s); } catch (e) { }
const store = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { } };
save.max = clamp(save.max | 0 || 1, 1, MAX_LEVEL); save.coins = Math.max(0, save.coins | 0);
for (const k of ['up', 'stars', 'best', 'stat', 'mis', 'bonus']) if (!save[k] || typeof save[k] !== 'object') save[k] = {};
if (!Array.isArray(save.owned)) save.owned = ['teal'];
if (!Array.isArray(save.ach)) save.ach = [];
if (!Array.isArray(save.supers) || !save.supers.includes('nova')) save.supers = ['nova'].concat(Array.isArray(save.supers) ? save.supers : []);
if (!SUPERS.some(x => x.id === save.superSel) || !save.supers.includes(save.superSel)) save.superSel = 'nova';
save.arenaBest = Math.max(0, save.arenaBest | 0);
if (isTouch) document.body.classList.add('touch');
const up = id => save.up[id] | 0;
const buzz = ms => { if (save.vib && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) { } };
const weaponOpen = i => hero.hasGun && WEAPONS[i].unlock <= Math.max(G.L, save.max);
const magOf = w => Math.round(w.mag * (1 + 0.2 * up('mag')));
const dashCdOf = () => 1.7 * (1 - 0.14 * up('dash')) * (G.boots > 0 ? 0.5 : 1);

// ------------------------------------------------------------------ renderer
const canvas = $('c');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' }); }
catch (e) { $('loadTxt').textContent = 'مرورگر تو از WebGL پشتیبانی نمی‌کند؛ بازی اجرا نمی‌شود.'; throw e; }
renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 500);
let flameScale = 600, baseFov = 62;
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, save.quality === 'high' ? 1.75 : 1.25)); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = baseFov = w < h ? 74 : 62; camera.updateProjectionMatrix();
  flameScale = h * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
  setPointScale(flameScale);
}
// glowing point sprites (flames, sparkles, weather) size themselves from the picture height
function setPointScale(v) { if (World.flamePts) World.flamePts.uni.scale.value = v; if (World.tableFlames) World.tableFlames.uni.scale.value = v; sparkles.uni.scale.value = v; weather.setScale(v); }

// ------------------------------------------------------------------ actors
const hero = new Hero(); scene.add(hero.root); hero.onStep = run => Sound.step(run);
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
    meteor: [new THREE.IcosahedronGeometry(0.19, 1), new THREE.SphereGeometry(0.46, 12, 8)] }[id];
  const core = id === 'bubble' ? new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, toneMapped: false }) : new THREE.MeshBasicMaterial({ color: col, toneMapped: false });
  return (LOOKS[k] = { geo: shapes[0], ggeo: shapes[1], mat: core, gmat: new THREE.MeshBasicMaterial({ color: gl, transparent: true, opacity: id === 'bubble' ? 0.3 : id === 'meteor' ? 0.6 : 0.38, blending: THREE.AdditiveBlending, depthWrite: false }) });
}
const boomGeo = new THREE.RingGeometry(0.85, 1, 40); boomGeo.rotateX(-Math.PI / 2);

// ------------------------------------------------------------------ state
const G = { state: 'loading', L: 1, cfg: null, hp: 100, maxHp: 100, ammo: 16, mag: 16, reloadT: 0, fireCd: 0, power: 0, kills: 0, score: 0, time: 0, inv: 0,
  firing: false, aimHold: 0, explored: null, flow: null, flowT: 0, exitOpen: false, exitFlow: null, camYaw: 0, camPitch: -0.1, cine: null, cineW: 0, cineLast: null,
  auto: null, introT: 0, shake: 0, interact: null, camDist: 3.1, hintT: 0, run: false, readShown: false, mapT: 0, exitWarnT: 0,
  wi: 0, ammoW: [], coinsGot: 0, combo: 0, comboT: 0, dashT: 0, dashCd: 0, dashV: new V3(), shield: 0, boots: 0, triple: 0, slow: 0, hitStop: 0, fovKick: 0,
  dmgTaken: 0, droneCd: 1, droneT: null, droneScan: 0, wheelT: 0, newWeapon: null, flash: 0,
  floor: 0, floors: 1, par: 0, climb: null, arrive: null, padCd: 0, padLock: null, floorStart: null,
  super: 0, freezeT: 0, meteors: [], key: false, ms: newTally(), missions: [], misRun: new Set(), lastW: 'blaster', mode: 'level', wave: 0, waveT: 0, waveWait: false, kills0: 0 };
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
const overlays = ['menu', 'levels', 'pause', 'paperView', 'done', 'ko', 'loading', 'shop', 'camView', 'achView', 'wheelView'];
function show(id) { for (const o of overlays) $(o).classList.toggle('hidden', o !== id); const inGame = !['menu', 'levels', 'loading', 'shop', 'camView', 'achView', 'wheelView'].includes(id || '') && G.state !== 'menu';
  $('hud').classList.toggle('hidden', !inGame); $('touch').classList.toggle('hidden', !(isTouch && inGame && !id)); }
function lock() { if (isTouch) return; try { const p = canvas.requestPointerLock && canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
function unlock() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { } }
const fade = v => { $('fade').style.opacity = v; };
const floorLabel = () => G.floors > 1 ? 'طبقهٔ ' + fa(G.floor + 1) + ' از ' + fa(G.floors) + ' • ' + G.cfg.name : G.cfg.name;
const floorSecrets = () => { const L = G.L, F = G.floors, f = G.floor, v = f === vaultFloor(L, F), g = f === goldenFloor(L, F);
  return v && g ? ' این طبقه یک کلید طلایی، یک صندوق افسانه‌ای و یک موجود طلایی دارد!' : v ? ' در این طبقه یک کلید طلایی و یک صندوق افسانه‌ای پنهان است!' : g ? ' یک موجود طلایی هم این‌جا قایم شده.' : ''; };
const fmtTime = s => fa(Math.floor(s / 60)) + ':' + fa(String(Math.floor(s % 60)).padStart(2, '0'));

// ------------------------------------------------------------------ level build
function paperHTML(cfg) {
  const nm = t => CREATURES[t].name;
  let lv = '';
  if (cfg.L > 1) lv = `<div class="lv"><b>مرحلهٔ ${fa(cfg.L)}: ${cfg.name}</b><br>ساکنان این بخش: ${cfg.types.map(nm).join('، ')}${cfg.newest.length ? `<br>موجود تازه: <b>${cfg.newest.map(nm).join('، ')}</b>` : ''}${cfg.floors > 1 ? `<br>این مرحله <b>${fa(cfg.floors)} طبقه</b> دارد و هر طبقه دنیای خودش را دارد.` : ''}${cfg.bossLevel ? `<br>یک <b>رئیس تاج‌دار</b> هم ${cfg.floors > 1 ? 'در آخرین طبقه' : 'جایی در این هزارتو'} منتظر توست.` : ''}</div>`;
  const k = isTouch;
  return `<button class="x" id="closePaperX" aria-label="بستن">×</button><h2>به هزارتوی تاریک خوش آمدی</h2>${lv}
  <p>مسافر عزیز، تو در دل یک هزارتوی بزرگ و تاریک بیدار شده‌ای. مشعل‌های روی دیوارها راهت را روشن می‌کنند.</p>
  <ol>
    <li>${cfg.L === 1 ? 'تفنگ نوری روی جعبهٔ چوبی جلوی تو است. اول آن را بردار؛ بدون آن نمی‌توانی از خودت دفاع کنی.' : 'تفنگ نوری همراه توست و با هر مرحله کمی قوی‌تر می‌شود.'}</li>
    <li>در تونل‌ها موجودات کوچک و بازیگوشی زندگی می‌کنند. هر بار که به آن‌ها شلیک کنی، در پایان به جرقه‌های رنگی تبدیل می‌شوند.</li>
    <li>بعضی موجودات از دور گلوله‌های نرم پرتاب می‌کنند؛ جا خالی بده!</li>
    <li>وقتی همهٔ موجودات یک مرحله شکست بخورند، دروازهٔ خروج روشن می‌شود. خودت را به آن برسان.</li>
    <li>جایزه‌ها: <b>قلب</b> جانت را پر می‌کند، <b>ستاره</b> قدرت شلیک را دو برابر می‌کند، <b>سپر آبی</b> از تو محافظت می‌کند، <b>صاعقهٔ سبز</b> سریع‌ترت می‌کند و <b>سه گوی بنفش</b> هر شلیک را سه‌تایی می‌کند.</li>
    <li>با پیشرفت در مرحله‌ها سلاح‌های تازه باز می‌شوند: تفنگ پخشی (مرحلهٔ ${fa(3)})، لیزر رگباری (مرحلهٔ ${fa(6)})، حباب‌انداز با انفجار حبابی (مرحلهٔ ${fa(10)})، <b>صاعقهٔ زنجیره‌ای</b> که از یک موجود به موجودهای کناری می‌پرد (مرحلهٔ ${fa(15)}) و <b>دیسک بومرنگی</b> که از همه رد می‌شود و پیش تو برمی‌گردد (مرحلهٔ ${fa(22)}).</li>
    <li>با شکست دادن موجودات، نوار <b>قدرت ویژه</b> پر می‌شود. وقتی پر شد ${k ? 'دکمهٔ «ویژه»' : 'کلید <kbd>F</kbd>'} را بزن: <b>انفجار نور</b> همه را پرت می‌کند، <b>یخ زمان</b> موجودات را یخ می‌زند و <b>باران ستاره</b> از بالا روی آن‌ها ستاره می‌باراند. قدرتت را در کارگاه انتخاب کن.</li>
    <li>در هر مرحله یک <b>موجود طلایی</b> خجالتی قایم شده که حمله نمی‌کند و فقط فرار می‌کند. اگر قبل از فرارش بگیری، کلی سکه و قدرت ویژه می‌گیری. از مرحلهٔ ${fa(3)} هم در یکی از طبقه‌ها یک <b>کلید طلایی</b> و یک <b>صندوق افسانه‌ای</b> بنفش هست؛ کلید را پیدا کن تا گنج بزرگ را باز کنی.</li>
    <li><b>رئیس‌های تاج‌دار</b> حرکت‌های ویژه دارند: حلقه‌ای از گلوله‌های نرم پرتاب می‌کنند (از لای آن‌ها رد شو)، می‌پرند و زمین را می‌لرزانند (با جاخالی از روی موج رد شو) و دوستانشان را صدا می‌زنند.</li>
    <li>هر مرحله سه <b>مأموریت</b> دارد که سکهٔ اضافه می‌دهد؛ آن‌ها را در صفحهٔ توقف ببین. در منوی اصلی هم <b>میدان بقا</b> با موج‌های بی‌پایان، <b>دستاوردها</b> و <b>گردونهٔ شانس</b> روزانه منتظر توست.</li>
    <li>موجودات بعد از شکست سکه جا می‌گذارند. در بن‌بست‌ها هم <b>صندوق گنج</b> پیدا می‌شود. با سکه‌ها در <b>کارگاه</b> تفنگ و لباست را ارتقا بده یا یک <b>دستیار پرنده</b> بخر.</li>
    <li>با <b>جاخالی</b> یک لحظه سریع می‌پری و هیچ ضربه‌ای به تو نمی‌خورد. پشت سر هم شکست دادن موجودات <b>کمبو</b> می‌سازد و امتیاز بیشتری دارد.</li>
    <li>هر مرحله چند <b>طبقه</b> دارد: از ${fa(2)} طبقه در مرحله‌های اول تا ${fa(17)} طبقه در مرحله‌های آخر. همیشه از طبقهٔ اول شروع می‌کنی. جایی در هزارتو <b>پله‌هایی</b> هست که با تابلوی «پله به طبقهٔ بعد» و نشانهٔ پله روی نقشه پیدا می‌شوند. وقتی همهٔ موجودات آن طبقه شکست بخورند، پله‌ها باز می‌شوند و تو را به طبقهٔ بالا می‌برند. هر طبقه راه‌ها، محیط و موجودات خودش را دارد و در طبقه‌های بالا <b>سکوهای جادویی</b> هست که تو را به آن سر هزارتو می‌برند. دروازهٔ خروج فقط در آخرین طبقه است.</li>
    <li>کنار این میز دو <b>میز کامپیوتر</b> هست. کامپیوتر اول تصویر زندهٔ <b>دوربین‌های مخفی</b> و نقشهٔ زندهٔ کل هزارتو را نشان می‌دهد. با کامپیوتر دوم یک <b>دوربین پرندهٔ نامرئی</b> را با کشیدن روی صفحه هر جا که بخواهی می‌بری: بالا، پایین، چپ، راست، جلو و عقب.</li>
    <li>نقشهٔ کوچک گوشهٔ صفحه راه‌هایی را که رفته‌ای نشان می‌دهد. وقتی دروازه باز شود، مسیرش روی نقشه پیدا می‌شود. هر مرحله تا سه ستاره دارد: تمام کردن، آسیب کم و سرعت.</li>
  </ol>
  <table><tr><th>کار</th><th>${k ? 'گوشی و تبلت' : 'کیبورد و موس'}</th></tr>
  <tr><td>حرکت</td><td>${k ? 'جوی‌استیک سمت چپ صفحه' : '<kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> یا کلیدهای جهت'}</td></tr>
  <tr><td>نگاه کردن</td><td>${k ? 'کشیدن انگشت در سمت راست صفحه' : 'حرکت موس'}</td></tr>
  <tr><td>شلیک</td><td>${k ? 'دکمهٔ شلیک (می‌توانی همزمان بکشی و نشانه بگیری)' : 'کلیک چپ یا <kbd>Space</kbd>'}</td></tr>
  <tr><td>دویدن</td><td>${k ? 'دکمهٔ دویدن یا هل دادن کامل جوی‌استیک' : '<kbd>Shift</kbd>'}</td></tr>
  <tr><td>جاخالی</td><td>${k ? 'دکمهٔ جاخالی' : '<kbd>Q</kbd>'}</td></tr>
  <tr><td>عوض کردن سلاح</td><td>${k ? 'دکمهٔ سلاح' : '<kbd>1</kbd> تا <kbd>6</kbd> یا چرخ موس'}</td></tr>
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
  for (let k = 0; k < nPow; k++) kinds.push(R.pick(rng, ['shield', 'boots', 'triple']));
  tiles.slice(0, kinds.length).forEach(([i, j], k) => addPickup(kinds[k], new V3(i * T + R.range(rng, -1, 1), 0, j * T + R.range(rng, -1, 1))));
}
function addPickup(kind, pos) { const m = buildPowerup(kind); m.position.copy(pos); scene.add(m); pickups.push({ kind, m, pos: pos.clone(), ph: Math.random() * 6 }); }
const randomPower = () => R.pick(Math.random, ['shield', 'boots', 'triple', 'star']);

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
  const vaultHere = !cfg.arena && cfg.floor === vaultFloor(cfg.L, cfg.floors);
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
  const base = levelConfig(L), cfg = G.cfg = over || floorConfig(base, clamp(floor | 0, 0, base.floors - 1)); G.L = L; G.floor = cfg.floor; G.floors = cfg.floors;
  zaps.clear(); G.meteors = []; G.freezeT = 0;
  if (gunMesh.parent) gunMesh.parent.remove(gunMesh);
  for (const b of bolts) scene.remove(b.m); bolts.length = 0; sparkles.clear();
  World.build(cfg, scene, save.quality); cams.build(save.quality);
  resize(); World.flamePts.uni.fogD.value = cfg.theme.fogD; if (World.tableFlames) World.tableFlames.uni.fogD.value = cfg.theme.fogD;
  hero.pos.copy(World.spawn); hero.yaw = World.spawnYaw; hero.vel.set(0, 0, 0); hero.act = null; hero.flinch = 0; hero.aimPitch = 0; hero.aiming = 0;
  G.camYaw = World.spawnYaw; G.camPitch = -0.1; G.camDist = 3;
  if (L === 1 && G.floor === 0) { hero.hasGun = false; World.buildCrate(World.group, gunMesh); }
  else { hero.hasGun = true; World.crate = null; mountGun(); }
  Herd.spawn(cfg, scene); spawnPickups(cfg); G.key = false; spawnChests(cfg);
  if (!cfg.arena && cfg.floor === goldenFloor(L, cfg.floors)) Herd.addGolden(cfg);
  if (cfg.arena) World.exit.grp.visible = false;
  coins.clear(); nums.clear(); for (const b of booms) scene.remove(b.m); booms.length = 0; weather.build(cfg.theme, save.quality); weather.setScale(flameScale);
  G.ammoW = WEAPONS.map(magOf); G.wi = WEAPONS[save.wpn | 0] && weaponOpen(save.wpn | 0) ? save.wpn | 0 : 0; applyWeapon(); applyOutfit();
  G.newWeapon = !forMenu && !cfg.arena && L > 1 && save.max <= L ? WEAPONS.find(w => w.unlock === L) || null : null;
  G.coinsGot = 0; G.combo = 0; G.comboT = 0; G.dashT = 0; G.dashCd = 0; G.shield = 0; G.boots = 0; G.triple = 0; G.slow = 0; G.hitStop = 0; G.fovKick = 0; G.dmgTaken = 0; G.droneT = null; G.droneCd = 1;
  drone.g.position.copy(hero.local(1.05, 2.2, 0.35)); buildSkills();
  G.hp = G.maxHp = cfg.playerHp + 15 * up('hp'); G.ammo = G.ammoW[G.wi]; G.reloadT = 0; G.power = 0; G.kills = 0; G.score = 0; G.time = 0; G.inv = 0; G.exitOpen = false; G.exitFlow = null;
  G.explored = new Uint8Array(World.W * World.W); G.flow = World.bfs(...World.tileOf(hero.pos.x, hero.pos.z)); G.firing = false; G.auto = null; G.cine = null; G.cineW = 0; G.readShown = false;
  World.exit.uni.open.value = 0; if (World.paper) { World.paper.position.copy(World.paperHome); World.paper.quaternion.copy(World.paperHomeQ); }
  G.par = parTime(); G.climb = null; G.arrive = null; G.padCd = 0; G.padLock = null; G.floorStart = null;
  G.super = 0; G.ms = newTally(); G.misRun = new Set(); G.missions = cfg.arena || forMenu ? [] : levelMissions(L, cfg.floors); G.wave = 0; G.waveWait = !!cfg.arena; G.waveT = 3.5;
  if (carry) { // walking up from the floor below keeps score, ammo, buffs and most of your health
    G.hp = carry.hp == null ? G.maxHp : Math.min(G.maxHp, carry.hp + G.maxHp * 0.25);
    if (Array.isArray(carry.ammoW) && carry.ammoW.length === WEAPONS.length) G.ammoW = carry.ammoW.map((a, i) => Math.min(a | 0, magOf(WEAPONS[i])));
    if (WEAPONS[carry.wi] && weaponOpen(carry.wi)) { G.wi = carry.wi; applyWeapon(); } G.ammo = G.ammoW[G.wi];
    for (const k of ['score', 'kills', 'time', 'dmgTaken', 'coinsGot', 'power', 'shield', 'boots', 'triple', 'super']) G[k] = +carry[k] || 0;
    if (carry.ms && typeof carry.ms === 'object') G.ms = Object.assign(newTally(), JSON.parse(JSON.stringify(carry.ms)));
    G.misRun = new Set(Array.isArray(carry.misRun) ? carry.misRun : []);
    G.par = (+carry.par || 0) + parTime(); G.floorStart = JSON.parse(JSON.stringify(carry));
  } else if (!forMenu) { // prizes from the lucky wheel wait for the start of your next level
    if (save.bonus.super) { G.super = 100; delete save.bonus.super; G.bonusMsg = 'جایزهٔ گردونه: قدرت ویژه از اول پر است!'; }
    if (save.bonus.shield) { G.shield = 25; delete save.bonus.shield; G.bonusMsg = (G.bonusMsg ? G.bonusMsg + ' ' : 'جایزهٔ گردونه: ') + 'سپر آغازین فعال شد!'; }
  }
  koStars.visible = false;
  $('lvName').textContent = cfg.arena ? 'میدان بقا' : 'مرحله ' + fa(L); $('lvTheme').textContent = floorLabel(); $('boss').classList.add('hidden');
  renderMisHud();
  if (World.paper) $('paperBody').innerHTML = paperHTML(cfg);
  hudCache = {};
  if (!forMenu) {
    G.state = 'intro'; G.introT = 0; G.cine = introCam; G.cineW = 1; show(null);
    if (cfg.arena) banner('میدان بقا', 'موج‌های بی‌پایان • بهترین رکورد: ' + fa(save.arenaBest) + ' موج');
    else if (G.floor > 0) {
      banner('طبقهٔ ' + fa(G.floor + 1) + ' از ' + fa(G.floors), cfg.name + (cfg.boss ? ' • طبقهٔ رئیس' : ''));
      G.arrive = { t: 0 }; hero.pos.copy(World.arrival.from);
      save.ckpt = { L, f: G.floor, c: G.floorStart }; store();
    } else banner('مرحله ' + fa(L), cfg.name + (G.floors > 1 ? ' • ' + fa(G.floors) + ' طبقه' : '') + (cfg.boss ? ' • مرحلهٔ رئیس' : ''));
  }
}
function mountGun() { hero.gunMount.add(gunMesh); gunMesh.position.set(0, 0, 0); gunMesh.quaternion.identity(); hero.hasGun = true; buildSkills(); }
function applyWeapon() { const w = WEAPONS[G.wi]; setWeaponLook(gunMesh, gunParts, w); G.mag = magOf(w); hudCache.skills = null; }
function applyOutfit() { const o = OUTFITS.find(x => x.id === save.outfit) || OUTFITS[0]; hero.mat.jacket.color.set(o.jacket); hero.mat.jacketD.color.set(o.jacketD); hero.mat.pants.color.set(o.pants); }
function switchWeapon(i) {
  if (!playing() || i === G.wi || !WEAPONS[i] || !weaponOpen(i)) return;
  G.ammoW[G.wi] = G.ammo; G.wi = save.wpn = i; G.ammo = G.ammoW[i]; G.reloadT = 0; G.fireCd = 0.22; applyWeapon(); hero.recoil = 0.6;
  Sound.swap(); weaponPop(WEAPONS[i].name); buzz(10);
}
function cycleWeapon(d) { for (let k = 1; k < WEAPONS.length; k++) { const i = (G.wi + d * k + WEAPONS.length * 4) % WEAPONS.length; if (weaponOpen(i)) { switchWeapon(i); return; } } }
function buildSkills() {
  const el = $('skills');
  el.innerHTML = WEAPONS.map((w, i) => `<button class="slot" data-w="${i}" style="--c:${w.glow}" aria-label="${w.name}"><kbd>${fa(i + 1)}</kbd><i></i>${w.short}</button>`).join('') +
    '<div class="slot dash"><kbd>Q</kbd><i></i>جاخالی<b class="cd"></b></div><div class="slot sup"><kbd>F</kbd><i></i>ویژه<b class="fill"></b></div>';
  hudCache.skills = null;
}
$('skills').addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) switchWeapon(+b.dataset.w); });
function startLevel(L, floor, carry) {
  G.mode = 'level'; Sound.init(); G.state = 'loading'; show('loading'); lock();
  $('loadTxt').textContent = floor ? 'در حال بالا رفتن به طبقهٔ ' + fa(floor + 1) + ' از ' + fa(floorCount(L)) + '…' : 'در حال ساختن مرحلهٔ ' + fa(L) + '…';
  setTimeout(() => { buildLevel(L, false, floor, carry); fade(0); }, 40);
}
// continue a many-floored level from the last floor you reached
function resumeOrStart(L) { const c = save.ckpt; if (c && c.L === L && c.f > 0 && c.c) startLevel(L, c.f, c.c); else startLevel(L); }
function retryFloor() { if (G.mode === 'arena') { startArena(); return; } if (G.floor > 0 && G.floorStart) startLevel(G.L, G.floor, Object.assign({}, G.floorStart, { hp: null })); else startLevel(G.L); }
function climbStairs() {
  const ex = World.exit; G.state = 'climb'; G.firing = false; G.climb = { t: 0 }; G.cine = climbCam; Sound.stairs(); buzz(30);
  hero.yaw = Math.atan2(ex.side[0], ex.side[1]); toast('به طبقهٔ ' + fa(G.floor + 2) + ' می‌روی…', 2);
}
function updateClimb(dt) {
  const ex = World.exit, c = G.climb; c.t += dt;
  const z = -1.55 + Math.min(c.t, 1.9) * 2.0, p = ex.local(z);
  hero.pos.set(p.x, ex.climb(z), p.z); hero.vel.set(ex.side[0] * 2.2, 0, ex.side[1] * 2.2); hero.yaw = dampAngle(hero.yaw, Math.atan2(ex.side[0], ex.side[1]), 10, dt);
  if (c.t > 1.2 && !c.fade) { c.fade = true; fade(1); }
  if (c.t > 1.75 && !c.gone) { c.gone = true; nextFloor(); }
}
function nextFloor() {
  const left = coins.take(); save.coins += left; G.coinsGot += left; G.ammoW[G.wi] = G.ammo;
  const carry = { hp: G.hp, ammoW: G.ammoW.slice(), wi: G.wi, score: G.score, kills: G.kills, time: G.time, dmgTaken: G.dmgTaken, coinsGot: G.coinsGot, par: G.par, power: G.power, shield: G.shield, boots: G.boots, triple: G.triple,
    super: G.super, ms: G.ms, misRun: [...G.misRun] };
  store(); startLevel(G.L, G.floor + 1, carry);
}
function updateArrive(dt) { // climbing out of the stairwell onto a new floor
  const a = G.arrive, A = World.arrival; a.t += dt; const k = smooth(Math.min(1, a.t / 1.6)), z = A.from.z + (World.spawn.z - A.from.z) * k;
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
function blocked(p, r) { return World.wallAt(p.x + r, p.z + r) || World.wallAt(p.x - r, p.z + r) || World.wallAt(p.x + r, p.z - r) || World.wallAt(p.x - r, p.z - r); }
function safeCam(from, to) { const d = to.clone().sub(from), L = d.length(); d.normalize(); let t = 0.2; for (; t < L; t += 0.08) if (blocked(from.clone().addScaledVector(d, t), 0.22)) { t -= 0.12; break; } return from.clone().addScaledVector(d, Math.min(t, L)); }

const _pos = new V3(), _look = new V3();
function updateCamera(dt) {
  const cy = G.camYaw, cp = G.camPitch;
  const dir = new V3(Math.sin(cy) * Math.cos(cp), Math.sin(cp), Math.cos(cy) * Math.cos(cp)), right = new V3(-Math.cos(cy), 0, Math.sin(cy));
  const pivot = new V3(hero.pos.x, 1.62, hero.pos.z);
  let sh = 0.5; for (let t = 0.1; t <= 0.5; t += 0.05) if (blocked(pivot.clone().addScaledVector(right, t), 0.2)) { sh = Math.max(0, t - 0.15); break; }
  const shoulder = pivot.clone().addScaledVector(right, sh);
  const want = isTouch ? 3.4 : 3.1; let d = want;
  for (let t = 0.2; t <= want; t += 0.08) { const p = shoulder.clone().addScaledVector(dir, -t); if (blocked(p, 0.24) || (!G.cfg.theme.sky && p.y > WALL_H - 0.25) || p.y < 0.25) { d = Math.max(0.3, t - 0.12); break; } }
  G.camDist = d < G.camDist ? d : damp(G.camDist, d, 5, dt);
  _pos.copy(shoulder).addScaledVector(dir, -G.camDist); _look.copy(_pos).add(dir);
  G.cineW = damp(G.cineW, G.cine ? 1 : 0, G.cine ? 3.2 : 2.6, dt);
  if (G.cine) G.cineLast = G.cine();
  if (G.cineW > 0.002 && G.cineLast) {
    const head = hero.local(0, 1.5, 0), cpos = safeCam(head, G.cineLast.pos), w = smooth(G.cineW);
    _pos.lerp(cpos, w); _look.lerp(G.cineLast.look, w);
  }
  if (G.shake > 0) { G.shake = Math.max(0, G.shake - dt); const s = G.shake * 0.25; _pos.x += (Math.random() - 0.5) * s; _pos.y += (Math.random() - 0.5) * s; }
  camera.position.copy(_pos); camera.lookAt(_look);
}
function menuCamera() {
  const a = time * 0.08, c = new V3(2 * T, 0, 2 * T - 1.5);
  camera.position.set(c.x + Math.sin(a) * 5.2, 2.6 + Math.sin(time * 0.2) * 0.3, c.z + Math.cos(a) * 5.2 + 1.5); camera.lookAt(c.x, 1.1, c.z - 0.5);
}

// ------------------------------------------------------------------ input
function look(dx, dy, k) { const s = 0.0024 * save.sens * (k || 1); G.camYaw -= dx * s; G.camPitch = clamp(G.camPitch - dy * s, -0.95, 0.7); }
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (G.state === 'cam') { if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); cams.key(e, true); return; }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (G.state === 'read' && ['KeyE', 'Escape', 'Enter', 'Space'].includes(e.code)) { closeRead(); return; }
  if (e.code === 'KeyE') interact();
  if (e.code === 'KeyF') useSuper();
  if (e.code === 'KeyR') startReload();
  if (e.code === 'KeyQ') dash();
  const dg = /^(Digit|Numpad)([1-6])$/.exec(e.code); if (dg) switchWeapon(+dg[2] - 1);
  if (e.code === 'Space' && playing()) G.firing = true;
  if ((e.code === 'Escape' || e.code === 'KeyP') && playing()) pause();
  else if (e.code === 'KeyP' && G.state === 'pause') resume();
});
addEventListener('keyup', e => { keys[e.code] = false; cams.key(e, false); if (e.code === 'Space') G.firing = false; });
let wasLocked = false, dragBtn = -1;
canvas.addEventListener('mousedown', e => {
  Sound.init(); if (!playing() || isTouch) return;
  if (!document.pointerLockElement) lock();
  dragBtn = e.button; if (e.button === 0) G.firing = true;
});
addEventListener('mouseup', e => { if (e.button === 0) G.firing = false; dragBtn = -1; });
addEventListener('mousemove', e => { if (!playing() && G.state !== 'intro') return; if (document.pointerLockElement === canvas) look(e.movementX, e.movementY); else if (dragBtn >= 0) look(e.movementX, e.movementY, 1.2); });
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (G.state === 'cam') { cams.wheel(e); return; } if (!playing() || performance.now() < G.wheelT) return; G.wheelT = performance.now() + 140; cycleWeapon(e.deltaY > 0 ? 1 : -1); }, { passive: true });
document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === canvas; if (wasLocked && !l && playing()) pause(); wasLocked = l; });
let lockWarned = false;
document.addEventListener('pointerlockerror', () => { if (!lockWarned && playing()) { lockWarned = true; toast('برای چرخاندن دوربین، موس را با دکمهٔ راست نگه دار و بکش.', 5); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && playing()) pause(); });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; G.firing = false; });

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
const endTouch = e => { for (const t of e.changedTouches) { if (t.identifier === joy.id) { joy.id = null; joy.x = joy.y = 0; joyEl.style.display = 'none'; $('joyHint').style.opacity = 1; } if (looks.has(t.identifier)) { looks.delete(t.identifier); if (t.identifier === fireTouch) { fireTouch = null; G.firing = false; $('fireBtn').classList.remove('on'); } } } };
addEventListener('touchend', endTouch); addEventListener('touchcancel', endTouch);
let fireTouch = null;
$('fireBtn').addEventListener('touchstart', e => { e.preventDefault(); Sound.init(); const t = e.changedTouches[0]; fireTouch = t.identifier; looks.set(t.identifier, { x: t.clientX, y: t.clientY }); G.firing = true; $('fireBtn').classList.add('on'); }, { passive: false });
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
  for (const ch of chests) if (!ch.open) list.push({ id: 'chest', p: ch, r: ch.vault ? 2.3 : 1.9, label: ch.vault ? (G.key ? 'باز کردن صندوق افسانه‌ای' : 'صندوق افسانه‌ای • کلید طلایی لازم است') : 'باز کردن صندوق گنج', chest: ch });
  for (const d of cams.desks) list.push({ id: 'pc', p: d, r: 1.9, label: d.use, desk: d });
  let best = null, bd = 1e9; for (const it of list) { const d = Math.hypot(it.p.x - hero.pos.x, it.p.z - hero.pos.z); if (d < it.r && d < bd) { bd = d; best = it; } }
  return best;
}
function interact() {
  const it = G.interact; if (!it || !playing()) return; Sound.init(); G.firing = false; $('toast').classList.remove('show');
  if (it.id === 'chest') { openChest(it.chest); return; }
  if (it.id === 'pc') { useComputer(it.desk); return; }
  if (it.id === 'paper') {
    G.state = 'auto'; G.auto = { to: World.readSpot, yaw: World.readYaw, t: 0, then() { G.state = 'cine'; G.cine = readCam; hero.startAction('read', { paperHome: World.paperHome }); setTimeout(() => Sound.paper(), 750); } };
  } else if (it.id === 'gun') {
    const c = World.crate, yaw = Math.atan2(c.crate.position.x - c.spot.x, c.crate.position.z - c.spot.z);
    G.state = 'auto'; G.auto = { to: c.spot, yaw, t: 0, then() { G.state = 'cine'; G.cine = gunCam; const home = gunMesh.getWorldPosition(new V3()); G.gunHomeQ = gunMesh.getWorldQuaternion(new THREE.Quaternion());
      hero.startAction('gun', { gunHome: home, done() { mountGun(); G.state = 'play'; G.cine = null; World.crate.ring.visible = false; Sound.pickup(); toast('تفنگ نوری آماده است! این مرحله ' + fa(G.floors) + ' طبقه دارد. پله‌های طبقهٔ بالا روی نقشه با نشانهٔ بنفش پیدا است؛ همهٔ موجودات را پیدا کن تا باز شود.', 6); lock(); } }); } };
  }
}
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
function startReload() { if (!hero.hasGun || G.reloadT > 0 || G.ammo === G.mag || !playing()) return; G.reloadT = WEAPONS[G.wi].reload * (1 - 0.08 * up('mag')); Sound.reload(); }
const _dir = new V3();
function aimInfo() {
  const o = camera.position, dir = camera.getWorldDirection(_dir).clone();
  const t0 = Math.max(0.5, dir.dot(new V3(hero.pos.x, 1.2, hero.pos.z).sub(o)));
  let tHit = 90; for (let t = t0; t < 90; t += 0.2) { const p = o.clone().addScaledVector(dir, t); if (p.y < 0 || (!G.cfg.theme.sky && p.y > WALL_H) || World.wallAt(p.x, p.z)) { tHit = t; break; } }
  let best = null, bt = tHit, assist = null, ba = isTouch ? 0.12 : 0.06;
  for (const c of Herd.list) {
    if (c.hp <= 0 || !c.root.visible) continue; const ctr = new V3(c.pos.x, c.y + c.h * 0.5, c.pos.z), rad = Math.max(c.r, c.h * 0.5);
    const oc = ctr.clone().sub(o), tc = oc.dot(dir); if (tc < t0 || tc > tHit + rad) continue; const d2 = oc.lengthSq() - tc * tc;
    if (d2 < rad * rad) { const th = tc - Math.sqrt(rad * rad - d2); if (th < bt) { bt = th; best = c; } }
    else { const ang = Math.atan2(Math.sqrt(d2) - rad, tc); if (ang < ba && World.los(ctr, hero.pos)) { ba = ang; assist = { c, ctr }; } }
  }
  if (best) return { point: o.clone().addScaledVector(dir, bt), target: best };
  if (assist) return { point: assist.ctr, target: assist.c, assisted: true };
  return { point: o.clone().addScaledVector(dir, tHit), target: null };
}
function fire() {
  if (!hero.hasGun) { if (G.hintT <= 0) { toast(World.crate ? 'اول تفنگ را از روی جعبهٔ چوبی بردار.' : 'تفنگی در دست نداری.'); G.hintT = 3; } return; }
  if (G.reloadT > 0 || G.fireCd > 0) return;
  if (G.ammo <= 0) { Sound.empty(); startReload(); return; }
  const w = WEAPONS[G.wi];
  G.fireCd = w.cd / (1 + 0.1 * up('rate')); G.ammo--; hero.recoil = w.recoil; G.aimHold = 0.8;
  const m = gunMesh.localToWorld(gunMesh.userData.muzzle.clone()), aim = aimInfo(), d0 = aim.point.clone().sub(m), dist = d0.length(); d0.normalize();
  const pw = G.power > 0, dmg = w.dmg * G.cfg.gunMul * (1 + 0.12 * up('dmg')) * (pw ? 2 : 1);
  let pellets = w.pellets, fan = [0];
  if (G.triple > 0) { if (w.id === 'spread') pellets += 5; else if (!w.hitscan) fan = [0, -0.075, 0.075]; }
  if (w.hitscan) { chainZap(w, m, aim, dmg, pw); pellets = 0; }
  for (const a of fan) for (let k = 0; k < pellets; k++) {
    const d = d0.clone(); if (a) d.applyAxisAngle(UP, a);
    if (w.spread) d.add(new V3(Math.random() * 2 - 1, (Math.random() * 2 - 1) * 0.6, Math.random() * 2 - 1).multiplyScalar(w.spread)).normalize();
    spawnBolt(w, m, d, a ? dmg * 0.6 : dmg, pw, dist);
  }
  muzzle.position.copy(m); muzzle.intensity = w.id === 'laser' ? 1.6 : 3; muzzle.color.set(pw ? '#ffc04a' : w.glow);
  sparkles.emit(m.x, m.y, m.z, d0.x * 2, d0.y * 2 + 0.5, d0.z * 2, pw ? '#ffd36b' : w.col, w.id === 'spread' ? 0.6 : 0.35, 0.12, 0);
  Sound[w.snd](); G.camPitch = Math.min(0.7, G.camPitch + w.kick); if (w.id === 'spread') { G.shake = Math.max(G.shake, 0.06); buzz(12); }
  if (G.ammo === 0) setTimeout(startReload, 220);
}
function spawnBolt(w, from, d, dmg, pw, dist, drone) {
  const L = boltLook(w.id, pw), b = new THREE.Mesh(L.geo, L.mat); b.add(new THREE.Mesh(L.ggeo, L.gmat));
  b.position.copy(from); if (w.boomer) d.y *= 0.3; b.lookAt(from.clone().add(d)); scene.add(b);
  const vel = d.clone().multiplyScalar(w.speed); if (w.grav) vel.y += 0.5 * w.grav * Math.min(dist, 30) / w.speed;
  bolts.push({ m: b, vel, life: w.life, dmg, grav: w.grav || 0, splash: w.splash || 0, knock: w.knock, col: pw ? '#ffd36b' : w.col, drone: !!drone, wid: w.id,
    boomer: !!w.boomer, out: w.boomer ? w.range / w.speed : 0, age: 0, ret: false, hits: w.boomer ? new Set() : null, speed: w.speed, meteor: w.id === 'meteor' });
}
// chain lightning: an instant bolt to the creature you aim at, then on to its nearest neighbours
function chainZap(w, m, aim, dmg, pw) {
  const col = pw ? '#ffc04a' : w.glow; let tgt = aim.target && aim.target.hp > 0 && aim.point.distanceTo(m) < 40 ? aim.target : null;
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
    if (L < 0.75 || b.life <= 0) { scene.remove(b.m); if (L < 0.75) { Sound.catchDisc(); if (G.ammo < G.mag && WEAPONS[G.wi].id === 'disc' && G.reloadT <= 0) G.ammo++; } return false; }
    b.vel.copy(d.divideScalar(L).multiplyScalar(b.speed * 1.25));
  }
  const sp = b.vel.length(), step = sp * dt; _from.copy(b.m.position); _bd.copy(b.vel).divideScalar(sp || 1); _to.copy(_from).addScaledVector(_bd, step);
  for (const c of Herd.list) {
    if (c.hp <= 0 || b.hits.has(c)) continue; _ctr.set(c.pos.x, c.y + c.h * 0.5, c.pos.z); const rad = Math.max(c.r, c.h * 0.5) + 0.2;
    const t = clamp(_q.copy(_ctr).sub(_from).dot(_bd), 0, step); _q.copy(_from).addScaledVector(_bd, t);
    if (_q.distanceToSquared(_ctr) < rad * rad) { b.hits.add(c); hitCreature(c, _q.clone(), b); }
  }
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
    let wall = null; if (!hit) for (let t = 0; t <= step; t += 0.25) { _q.copy(_from).addScaledVector(_bd, t); if (_q.y < 0 || (!G.cfg.theme.sky && _q.y > WALL_H) || World.wallAt(_q.x, _q.z)) { wall = _q.clone(); break; } }
    if (hit) { if (b.splash) explode(hp, b); else hitCreature(hit, hp, b); }
    else if (wall) { if (b.splash) explode(wall.addScaledVector(_bd, -0.3), b); else sparkles.burst(wall, b.col, 6, 2.5, 0.16, 0.3); }
    else if (b.life <= 0 && b.splash) explode(_from.clone(), b);
    if (hit || wall || b.life <= 0) scene.remove(b.m);
    else { b.m.position.copy(_to); if (b.grav) b.m.lookAt(_to.clone().add(_bd)); bolts[k++] = b; }
  }
  bolts.length = k;
}
function flashCross() { $('cross').classList.add('hit'); setTimeout(() => $('cross').classList.remove('hit'), 120); }
function hitCreature(c, p, b) {
  const crit = !b.drone && Math.random() < 0.1 + 0.05 * up('crit'), dmg = b.dmg * (crit ? 2 : 1);
  sparkles.burst(p, crit ? '#ffe36b' : b.col, crit ? 18 : 9, crit ? 5 : 4, 0.2, 0.35);
  G.lastW = b.drone ? 'drone' : b.wid || 'blaster'; if (crit) { G.ms.crits++; checkMissions(); }
  const maxHp = c.maxHp, done = Herd.damage(c, dmg, ctx, _bd.clone().multiplyScalar(b.knock || 1)) || dmg;
  if (!b.drone) addSuper(Math.min(6, 14 * done / maxHp) + (c.boss ? 0.35 : 0));
  nums.add(p, fa(Math.max(1, Math.round(done))) + (crit ? '!' : ''), crit ? 'crit' : b.drone ? 'drone' : c.frozen > 0 ? 'block' : '');
  if (crit) { Sound.crit(); G.shake = Math.max(G.shake, 0.05); } else Sound.hit();
  flashCross();
}
function explode(p, b) {
  const R0 = b.splash; let any = false;
  sparkles.burst(p, b.col, 46, 7, 0.36, 0.85); sparkles.burst(p, '#ffffff', 16, 5, 0.25, 0.5);
  const ring = new THREE.Mesh(boomGeo, new THREE.MeshBasicMaterial({ color: b.col, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  ring.position.set(p.x, Math.max(0.05, p.y * 0.3), p.z); scene.add(ring); booms.push({ m: ring, t: 0, r: R0 });
  G.lastW = b.wid || 'bubble';
  for (const c of Herd.list) {
    if (c.hp <= 0) continue; const ctr = new V3(c.pos.x, c.y + c.h * 0.5, c.pos.z), d = ctr.distanceTo(p); if (d > R0 + c.r) continue;
    const dmg = b.dmg * (1 - 0.6 * clamp(d / R0, 0, 1)), push = ctr.clone().sub(p).setY(0); push.normalize().multiplyScalar(b.knock);
    const maxHp = c.maxHp, done = Herd.damage(c, dmg, ctx, push) || dmg; nums.add(ctr, fa(Math.round(done)), 'splash'); any = true;
    if (!b.meteor) addSuper(Math.min(6, 14 * done / maxHp));
  }
  if (any) flashCross();
  muzzle.position.copy(p); muzzle.intensity = 6; muzzle.color.set(b.col);
  Sound.boom(); G.shake = Math.max(G.shake, 0.3 * clamp(1 - hero.pos.distanceTo(p) / 14, 0, 1)); buzz(45);
}
function updateBooms(dt) {
  let k = 0;
  for (const b of booms) { b.t += dt; const f = b.t / (b.dur || 0.45); if (f >= 1) { scene.remove(b.m); b.m.material.dispose(); continue; } b.m.scale.setScalar(0.3 + f * b.r); b.m.material.opacity = 0.8 * (1 - f); booms[k++] = b; }
  booms.length = k;
}
const ctx = {
  player: hero.pos, flow: null, cfg: null, camera, sparkles, playerAlive: true,
  hurt(dmg, from) {
    if (G.inv > 0 || !['play', 'auto', 'cam'].includes(G.state)) return;
    if (G.state === 'cam') { cams.exit(); toast('یک موجود به تو رسید و از پشت کامپیوتر بلند شدی!', 3); }
    if (G.shield > 0) { G.inv = 0.4; Sound.block(); sparkles.burst(new V3(hero.pos.x, 1.0, hero.pos.z), '#8fd8ff', 16, 4, 0.22, 0.5); nums.add(new V3(hero.pos.x, 1.9, hero.pos.z), 'سپر', 'block'); return; }
    G.hp -= dmg; G.dmgTaken += dmg; G.inv = 0.55; hero.flinch = 1; G.shake = 0.22; Sound.hurt(); buzz(45); const h = $('hurt'); h.style.opacity = 1; setTimeout(() => h.style.opacity = 0, 180);
    G.combo = 0; G.comboT = 0;
    const dx = hero.pos.x - from.x, dz = hero.pos.z - from.z, L = Math.hypot(dx, dz) || 1; hero.pos.x += dx / L * 0.35; hero.pos.z += dz / L * 0.35; World.collide(hero.pos, 0.35);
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
      $('boss').classList.add('hidden'); G.slow = 1.5; G.flash = 1; Sound.slowmo(); buzz(220); shout('رئیس شکست خورد!');
      addPickup(randomPower(), new V3(c.pos.x + 1, 0, c.pos.z)); sparkles.burst(at, '#ffd36b', 60, 8, 0.4, 1.4); stat('bosses');
    }
    G.ms.combo = Math.max(G.ms.combo, G.combo); G.ms.wk[G.lastW] = (G.ms.wk[G.lastW] | 0) + 1;
    if (G.lastW !== 'super' && G.lastW !== 'meteor') addSuper(c.boss ? 35 : 8 + Math.min(6, G.combo)); statMax('combo', G.combo); stat('kills'); checkMissions();
    if (Herd.alive() === 0) { if (G.mode === 'arena') waveCleared(); else openExit(); }
  },
  bossIntro(c) { shout('رئیس تاج‌دار!'); Sound.bossIntro(); G.shake = Math.max(G.shake, 0.3); buzz(120); toast('از لای حلقهٔ گلوله‌هایش رد شو و موج زمین‌لرزه‌اش را با جاخالی رد کن!', 4.5); },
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
  if (!playing() || !hero.hasGun) return;
  if (G.super < 100) { if (G.hintT <= 0) { weaponPop('قدرت ویژه هنوز پر نشده: ' + fa(Math.floor(G.super)) + '٪'); G.hintT = 1.2; } return; }
  const s = superOf(); G.super = 0; G.ms.supers++; stat('supers'); checkMissions();
  hero.recoil = 1.6; G.fovKick = 1; buzz(140); shout(s.name + '!');
  if (s.id === 'freeze') freezeAll(); else if (s.id === 'meteor') meteors(); else nova();
}
function nova() {
  const p = new V3(hero.pos.x, 1, hero.pos.z), R0 = 15, dmg = 80 * G.cfg.gunMul * (1 + 0.12 * up('dmg')); G.lastW = 'super';
  for (const c of Herd.list) {
    if (c.hp <= 0) continue; const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z); if (d > R0) continue;
    const push = new V3(c.pos.x - p.x, 0, c.pos.z - p.z).normalize().multiplyScalar(5 * (1 - d / R0) + 1);
    const done = Herd.damage(c, dmg * (1 - 0.45 * d / R0) * (c.boss ? 0.6 : 1), ctx, push); nums.add(new V3(c.pos.x, c.y + c.h, c.pos.z), fa(Math.round(done)), 'crit');
  }
  Herd.clearShots(p, R0);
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
  for (let k = 0; q.length < 6 && k < 40; k++) { const a = Math.random() * 6.283, r = 2 + Math.random() * 5, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (!World.wallAt(x, z)) q.push({ p: new V3(x, 0, z) }); }
  q.forEach((m, i) => { m.t = 0.12 + i * 0.13; }); G.meteors = q; Sound.meteor(); G.flash = 0.25;
}
function dropMeteor(m) {
  const c = m.c && m.c.hp > 0 ? m.c : null, x = c ? c.pos.x : m.p ? m.p.x : hero.pos.x, z = c ? c.pos.z : m.p ? m.p.z : hero.pos.z;
  const from = new V3(x + (Math.random() - 0.5) * 0.8, G.cfg.theme.sky ? 11 : WALL_H - 0.3, z + (Math.random() - 0.5) * 0.8), to = new V3(x, c ? c.y + c.h * 0.4 : 0.1, z);
  spawnBolt(METEOR, from, to.sub(from).normalize(), 62 * G.cfg.gunMul * (1 + 0.12 * up('dmg')), false, 0);
  addRing(new V3(x, 0, z), 1.6, 0.5, '#ff9ae8'); Sound.meteor();
}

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
  $('achName').textContent = a.name; $('achCoins').textContent = '+' + fa(a.coins) + ' سکه'; const el = $('achPop'); el.classList.add('show'); Sound.ach(); buzz(40);
  setTimeout(() => { el.classList.remove('show'); setTimeout(nextAch, 450); }, 2900);
}
const misClaimed = m => ((save.mis[G.L] | 0) >> m.i) & 1;
function checkMissions() {
  if (!G.missions.length) return; G.ms.coins = G.coinsGot; let changed = false;
  for (const m of G.missions) {
    if (G.misRun.has(m.i) || missionValue(m, G.ms) < m.n) continue;
    G.misRun.add(m.i); changed = true; const txt = MISSION_TEXT[m.id](m);
    if (!misClaimed(m)) { save.mis[G.L] = (save.mis[G.L] | 0) | (1 << m.i); save.coins += m.reward; stat('missions'); toast('✓ مأموریت انجام شد: ' + txt + ' • ' + fa(m.reward) + '+ سکه', 3.5); }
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
  G.mode = 'arena'; Sound.init(); G.state = 'loading'; show('loading'); lock(); $('loadTxt').textContent = 'در حال ساختن میدان بقا…';
  setTimeout(() => { const Lb = clamp(save.max, 3, MAX_LEVEL); buildLevel(Lb, false, 0, null, arenaConfig(Lb)); fade(0); }, 40);
}
function nextWave() {
  G.wave++; G.waveWait = false; const k = G.wave, cfg = G.cfg, Lw = Math.min(MAX_LEVEL, cfg.L + k * 3);
  const wc = Object.assign({}, cfg, { hpMul: cfg.hpMul * (1 + 0.1 * (k - 1)), dmgMul: cfg.dmgMul * (1 + 0.04 * (k - 1)), spdMul: Math.min(1.7, cfg.spdMul * (1 + 0.02 * (k - 1))), rangedMul: cfg.rangedMul * (1 + 0.03 * k) });
  wc.types = pickTypes(Math.random, Lw, cfg.theme.fav || [], Math.min(5, 1 + Math.ceil(k / 2)), null); Herd.cfg = wc; Herd.prune();
  const W = World.W, fl = G.flow, far = [], near = [];
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const v = fl[j * W + i]; if (v >= 4) far.push([i, j, v]); else if (v >= 2) near.push([i, j, v]); }
  const tiles = far.length ? far : near.length ? near : [[2, 2, 0]], n = Math.min(26, 3 + Math.floor(k * 1.7)), boss = k % 5 === 0;
  for (let q = 0; q < n; q++) { const [i, j] = R.pick(Math.random, tiles), pos = new V3(i * T + (Math.random() - 0.5) * 2, 0, j * T + (Math.random() - 0.5) * 2); World.collide(pos, 0.6); Herd.addAt(R.pick(Math.random, wc.types), pos, wc, false).pop = 0.5; sparkles.burst(new V3(pos.x, 0.6, pos.z), '#ffffff', 10, 3, 0.2, 0.5); }
  if (boss) { const t = tiles.reduce((a, b) => b[2] > a[2] ? b : a, tiles[0]); Herd.addAt(wc.types[0], new V3(t[0] * T, 0, t[1] * T), wc, true); }
  if (k % 4 === 3) Herd.addGolden(wc, fl);
  banner('موج ' + fa(k), fa(n + (boss ? 1 : 0)) + ' موجود' + (boss ? ' • رئیس تاج‌دار!' : '')); Sound.wave(); buzz(60);
}
function waveCleared() {
  const k = G.wave; G.waveWait = true; G.waveT = 5.5; G.slow = Math.max(G.slow, 0.6); shout('موج ' + fa(k) + ' پاک شد!');
  G.hp = Math.min(G.maxHp, G.hp + G.maxHp * 0.25); coins.burst(new V3(hero.pos.x, 2.2, hero.pos.z), 4 + k, 0.8);
  const W = World.W, tiles = []; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const v = G.flow[j * W + i]; if (v >= 2 && v <= 6) tiles.push([i, j]); }
  for (let q = 0; q < (k % 2 ? 1 : 2) && tiles.length; q++) { const [i, j] = R.pick(Math.random, tiles); addPickup(q ? 'heart' : randomPower(), new V3(i * T, 0, j * T)); }
  save.arenaBest = Math.max(save.arenaBest, k); statMax('wave', k); store();
}
function knockOut() {
  G.hp = 0; G.state = 'ko'; G.firing = false; G.auto = null; hero.startAction('ko'); G.cine = koCam; Sound.lose(); unlock(); koStars.visible = true; store(); buzz(300);
  const ar = G.mode === 'arena', done = ar ? Math.max(0, G.wave - (G.waveWait ? 0 : 1)) : 0;
  $('koT').textContent = ar ? 'میدان بقا تمام شد!' : 'از هوش رفتی!';
  $('koS').textContent = ar ? fa(done) + ' موج را پاک کردی' + (done && done >= save.arenaBest ? ' و رکورد تازه زدی!' : '. بهترین رکوردت ' + fa(save.arenaBest) + ' موج است.') + ' ' + fa(G.kills) + ' موجود و ' + fa(G.coinsGot) + ' سکه.'
    : 'موجودات بازیگوش این بار برنده شدند. نفس عمیقی بکش و دوباره امتحان کن.';
  $('retryBtn').textContent = ar ? 'دوباره در میدان' : 'دوباره امتحان کن';
  setTimeout(() => { if (G.state === 'ko') show('ko'); }, 2200);
}
function openExit() {
  G.exitOpen = true; Sound.door(); if (!Herd.boss) { G.slow = Math.max(G.slow, 0.8); shout('همه پاک شد!'); } toast(World.exit.stairs ? 'همهٔ موجودات این طبقه شکست خوردند! پله‌های طبقهٔ ' + fa(G.floor + 2) + ' باز شد. مسیرش روی نقشه است.' : 'همهٔ موجودات شکست خوردند! دروازهٔ خروج باز شد. مسیرش روی نقشه است.', 5);
  const [i, j] = World.exitTile; G.exitFlow = World.bfs(i, j); World.exit.light.color.set('#ffd98a');
}
function levelComplete() {
  G.state = 'done'; G.firing = false; hero.startAction('cheer'); G.cine = winCam; Sound.win(); unlock();
  const L = G.L; save.max = Math.max(save.max, Math.min(MAX_LEVEL, L + 1)); save.best[L] = Math.max(save.best[L] || 0, G.score);
  const left = coins.take(); save.coins += left; G.coinsGot += left; if (save.ckpt && save.ckpt.L === L) delete save.ckpt;
  const par = G.par, safe = G.dmgTaken <= G.maxHp * (0.4 + 0.25 * (G.floors - 1)), fast = G.time <= par, stars = 1 + (safe ? 1 : 0) + (fast ? 1 : 0);
  save.stars[L] = Math.max(save.stars[L] | 0, stars); store(); checkAch();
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
  Sound.dash(); buzz(20); sparkles.burst(new V3(hero.pos.x, 0.3, hero.pos.z), '#ffd9a0', 14, 3, 0.2, 0.4);
}
function control(dt) {
  const [ix, iz] = moveInput();
  const sprint = (keys.ShiftLeft || keys.ShiftRight || G.run || Math.hypot(joy.x, joy.y) > 0.95) && iz > 0.2;
  const cy = G.camYaw, fx = Math.sin(cy), fz = Math.cos(cy), rx = -Math.cos(cy), rz = Math.sin(cy);
  const sp = (sprint ? 6.8 : (G.aimHold > 0 ? 3.8 : 4.4)) * (1 + 0.06 * up('speed')) * (G.boots > 0 ? 1.35 : 1);
  const tx = (fx * iz + rx * ix) * sp, tz = (fz * iz + rz * ix) * sp;
  if (G.dashT > 0) {
    G.dashT -= dt; hero.vel.copy(G.dashV);
    for (let k = 0; k < 2; k++) sparkles.emit(hero.pos.x + (Math.random() - 0.5) * 0.4, 0.4 + Math.random() * 1.2, hero.pos.z + (Math.random() - 0.5) * 0.4, 0, 0.2, 0, G.boots > 0 ? '#c8ff5a' : '#8ffcff', 0.3, 0.35, 0);
  } else { hero.vel.x = damp(hero.vel.x, tx, 11, dt); hero.vel.z = damp(hero.vel.z, tz, 11, dt); }
  if (G.boots > 0 && Math.hypot(hero.vel.x, hero.vel.z) > 3 && Math.random() < dt * 20) sparkles.emit(hero.pos.x, 0.08, hero.pos.z, 0, 0.4, 0, '#c8ff5a', 0.22, 0.4, 0);
  hero.pos.addScaledVector(hero.vel, dt); World.collide(hero.pos, 0.35); World.collideProps(hero.pos, 0.35);
  for (const c of Herd.list) { if (c.hp <= 0 || c.y > 1.2) continue; const dx = hero.pos.x - c.pos.x, dz = hero.pos.z - c.pos.z, d = Math.hypot(dx, dz), rr = c.r + 0.3; if (d < rr && d > 1e-4) { hero.pos.x += dx / d * (rr - d) * 0.5; hero.pos.z += dz / d * (rr - d) * 0.5; } }
  World.collide(hero.pos, 0.35);
  hero.sprint = sprint || G.dashT > 0; const moving = Math.hypot(hero.vel.x, hero.vel.z) > 0.3;
  if (hero.hasGun && !((sprint || G.dashT > 0) && moving)) hero.yaw = dampAngle(hero.yaw, G.camYaw, 14, dt);
  else if (moving) hero.yaw = dampAngle(hero.yaw, Math.atan2(hero.vel.x, hero.vel.z), 10, dt);
  hero.aimPitch = G.camPitch + 0.08; hero.aiming = damp(hero.aiming, G.aimHold > 0 ? 1 : 0, 10, dt);
  if (G.firing) fire();
}
function updatePickups(dt) {
  let k = 0;
  for (const p of pickups) {
    p.m.position.set(p.pos.x, 1.0 + Math.sin(time * 2 + p.ph) * 0.12, p.pos.z); p.m.rotation.y = time * 1.8 + p.ph;
    const d = Math.hypot(p.pos.x - hero.pos.x, p.pos.z - hero.pos.z);
    if (playing() && d < 1.0 && (p.kind !== 'heart' || G.hp < G.maxHp)) {
      const P = POWERS[p.kind], at = new V3(hero.pos.x, 1.9, hero.pos.z);
      if (p.kind === 'key') { G.key = true; toast('کلید طلایی را برداشتی! حالا صندوق افسانه‌ای بنفش را پیدا کن.', 4.5); Sound.key(); buzz(40); shout('کلید طلایی!'); sparkles.burst(p.m.position, '#ffd34a', 40, 5, 0.3, 0.9); scene.remove(p.m); continue; }
      if (p.kind === 'heart') { const h = Math.min(G.maxHp - G.hp, G.maxHp * 0.35); G.hp += h; nums.add(at, '+' + fa(Math.round(h)), 'heal'); }
      else if (p.kind === 'star') G.power = P.dur;
      else if (p.kind === 'shield') { G.shield = P.dur; Sound.shield(); }
      else if (p.kind === 'boots') { G.boots = P.dur; G.dashCd = Math.min(G.dashCd, 0.3); }
      else if (p.kind === 'triple') G.triple = P.dur;
      toast(p.kind === 'heart' ? 'جان پر شد!' : P.name + ' برای ' + fa(P.dur) + ' ثانیه!', 1.8); buzz(25);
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
  if (G.mode !== 'arena' && (G.exitOpen || E[ej * W + ei] || World.exit.stairs)) { c.fillStyle = G.exitOpen ? '#ffd98a' : '#b58cff'; c.beginPath(); c.arc(X(ei) + s / 2, Y(ej) + s / 2, (s * 0.45 + 2) * (World.exit.stairs && !G.exitOpen ? 1.1 + 0.15 * Math.sin(time * 4) : 1), 0, 7); c.fill();
    if (World.exit.stairs) { c.fillStyle = '#2a1406'; const x0 = X(ei) + s / 2, y0 = Y(ej) + s / 2, u = Math.max(2, s * 0.14); for (let k = 0; k < 3; k++) c.fillRect(x0 - u * 2 + k * u, y0 + u * 1.5 - (k + 1) * u, u * (4 - k), u * 0.7); } }
  for (const p of World.pads) for (const q of [p.a, p.b]) { const [i, j] = World.tileOf(q.x, q.z); if (!E[j * W + i]) continue; c.strokeStyle = p.col; c.lineWidth = 2.5; c.beginPath(); c.arc(X(i) + s / 2, Y(j) + s / 2, s * 0.3 + 1.5, 0, 7); c.stroke(); }
  for (const ch of chests) { if (ch.open) continue; const [i, j] = World.tileOf(ch.x, ch.z); if (!E[j * W + i]) continue;
    if (ch.vault) { c.fillStyle = '#ffd34a'; c.fillRect(X(i) + s / 2 - 6, Y(j) + s / 2 - 5, 12, 10); c.fillStyle = '#a05aff'; c.fillRect(X(i) + s / 2 - 4, Y(j) + s / 2 - 3, 8, 6); }
    else { c.fillStyle = '#ffcf4a'; c.fillRect(X(i) + s / 2 - 4, Y(j) + s / 2 - 3, 8, 6); } }
  for (const p of pickups) { const [i, j] = World.tileOf(p.pos.x, p.pos.z); if (!E[j * W + i]) continue;
    if (p.kind === 'key') { const x0 = X(i) + s / 2, y0 = Y(j) + s / 2; c.fillStyle = '#ffd34a'; c.beginPath(); c.moveTo(x0, y0 - 6); c.lineTo(x0 + 5, y0); c.lineTo(x0, y0 + 6); c.lineTo(x0 - 5, y0); c.closePath(); c.fill(); }
    else { c.fillStyle = '#ff7a8a'; c.fillRect(X(i) + s / 2 - 2, Y(j) + s / 2 - 2, 4, 4); } }
  const alive = Herd.alive(); const pulse = 0.6 + 0.4 * Math.sin(time * 6);
  for (const cr of Herd.list) { if (cr.hp <= 0) continue; const d = Math.hypot(cr.pos.x - hero.pos.x, cr.pos.z - hero.pos.z); const cx = (W - 1) * s - cr.pos.x / T * s + s / 2, cy = (W - 1) * s - cr.pos.z / T * s + s / 2;
    if (cr.golden) { if (!cr.spooked && d > 20) continue; c.fillStyle = '#ffe24a'; c.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 2.6 : 6.5, a = k / 10 * 6.283 - Math.PI / 2 + time * 2; c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } c.closePath(); c.fill(); continue; }
    if (d > 15 && alive > 3 && G.mode !== 'arena') continue;
    c.fillStyle = cr.frozen > 0 ? '#9fe8ff' : cr.boss ? '#ffd34a' : `rgba(255,110,90,${alive <= 3 ? pulse : 1})`; c.beginPath(); c.arc(cx, cy, cr.boss ? 5 : 3.2, 0, 7); c.fill(); }
  const px = (W - 1) * s - hero.pos.x / T * s + s / 2, py = (W - 1) * s - hero.pos.z / T * s + s / 2, a = Math.atan2(-Math.cos(G.camYaw), -Math.sin(G.camYaw));
  c.save(); c.translate(px, py); c.rotate(a); c.fillStyle = '#4ff0e0'; c.strokeStyle = '#06302b'; c.lineWidth = 2; c.beginPath(); c.moveTo(9, 0); c.lineTo(-6, 6); c.lineTo(-3, 0); c.lineTo(-6, -6); c.closePath(); c.stroke(); c.fill(); c.restore();
}
let hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function updateHud() {
  const f = clamp(G.hp / G.maxHp, 0, 1); const w = Math.round(f * 100) + '%'; if (hudCache.hpw !== w) { hudCache.hpw = w; $('hpBar').style.width = w; }
  setText('hpTxt', fa(Math.max(0, Math.ceil(G.hp)))); setText('ammo', hero.hasGun ? fa(G.ammo) + ' / ' + fa(G.mag) : '—'); setText('wName', hero.hasGun ? WEAPONS[G.wi].short : 'خشاب');
  setText('left', fa(Herd.alive()) + ' از ' + fa(Herd.total()));
  if (G.mode === 'arena') setText('lvTheme', (G.waveWait ? (G.wave ? 'موج ' + fa(G.wave + 1) + ' تا ' + fa(Math.ceil(G.waveT)) + ' ثانیهٔ دیگر' : 'آماده باش…') : 'موج ' + fa(G.wave)) + ' • بهترین ' + fa(save.arenaBest));
  const sp = Math.floor(G.super);
  if (hudCache.sup !== sp) { hudCache.sup = sp; const full = sp >= 100, S = superOf(); $('supBar').style.width = sp + '%'; $('supWrap').classList.toggle('full', full); $('superBtn').style.setProperty('--s', sp / 100); $('superBtn').classList.toggle('ready', full);
    const sl = $('skills').querySelector('.sup'); if (sl) { sl.style.setProperty('--s', sp / 100); sl.classList.toggle('ready', full); }
    $('supLbl').textContent = full ? S.name + ' آماده است' + (isTouch ? '!' : ' • F') : S.name + ' ' + fa(sp) + '٪'; }
  const cs = fa(save.coins); if (hudCache.coinTxt !== cs) { const el = $('coinTxt'); if (hudCache.coinTxt !== undefined) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); } setText('coinTxt', cs); }
  const bf = [['power', 'star'], ['shield', 'shield'], ['boots', 'boots'], ['triple', 'triple']].filter(([k]) => G[k] > 0).map(([k, p]) => `<span style="--c:${POWERS[p].col}">${POWERS[p].name} ${fa(Math.ceil(G[k]))}</span>`).join('')
    + (G.key ? '<span style="--c:#ffd34a">کلید طلایی</span>' : '') + (G.freezeT > 0 ? `<span style="--c:#9fe8ff">یخ زمان ${fa(Math.ceil(G.freezeT))}</span>` : '');
  if (hudCache.buffs !== bf) { hudCache.buffs = bf; $('buffs').innerHTML = bf; }
  if (G.combo < 2 || G.comboT <= 0 || !playing()) $('combo').classList.remove('show');
  const sk = hero.hasGun + '|' + G.wi + '|' + WEAPONS.map((w, i) => weaponOpen(i) ? 1 : 0).join('');
  if (hudCache.skills !== sk) { hudCache.skills = sk; [...$('skills').querySelectorAll('[data-w]')].forEach(b => { const i = +b.dataset.w; b.classList.toggle('on', i === G.wi && hero.hasGun); b.classList.toggle('locked', !weaponOpen(i)); }); const w = WEAPONS[G.wi]; $('wpnBtn').innerHTML = hero.hasGun ? w.short + '<br>' + fa(G.wi + 1) + '/' + fa(WEAPONS.filter((x, i) => weaponOpen(i)).length) : 'سلاح'; $('wpnBtn').style.setProperty('--wc', w.glow + '99'); }
  const cdr = G.dashCd > 0 ? (G.dashCd / dashCdOf()).toFixed(2) : '0';
  if (hudCache.cd !== cdr) { hudCache.cd = cdr; const d = $('skills').querySelector('.cd'); if (d) d.style.setProperty('--cd', Math.min(1, +cdr)); $('dashBtn').style.setProperty('--r', 1 - Math.min(1, +cdr)); }
  setText('reload', G.reloadT > 0 ? 'در حال پر کردن خشاب…' : '');
  const B = Herd.boss; const showBoss = B && B.hp > 0 && B.aggro; $('boss').classList.toggle('hidden', !showBoss);
  if (showBoss) { setText('bossName', 'رئیس تاج‌دار: ' + B.def.name); const bw = Math.round(B.hp / B.maxHp * 100) + '%'; if (hudCache.bw !== bw) { hudCache.bw = bw; $('bossBar').style.width = bw; } }
  const it = G.interact, pr = $('prompt'), lab = it ? it.label + (isTouch ? '' : '<kbd>E</kbd>') : '';
  if (hudCache.prompt !== lab) { hudCache.prompt = lab; pr.innerHTML = lab; pr.classList.toggle('hidden', !it); }
}

function update(dt) {
  const st = G.state;
  if (st === 'intro') { G.introT += dt; if (G.introT > 2.6) { G.state = 'play'; G.cine = null; const L0 = G.L, F0 = G.floor; setTimeout(() => { if (G.L !== L0 || G.floor !== F0 || G.state !== 'play') return; if (L0 === 1) toast('پشت سرت یک میز هست. برگرد، نزدیکش برو و کاغذ روی آن را بخوان.', 6);
    else if (G.mode === 'arena') toast('موج‌ها یکی‌یکی از راه می‌رسند. تا جایی که می‌توانی دوام بیاور! بین موج‌ها جانت کمی پر می‌شود.', 5);
    else if (F0 > 0) toast((World.lastFloor ? 'آخرین طبقه! همهٔ موجودات را پیدا کن تا دروازهٔ خروج باز شود.' : 'طبقهٔ تازه با راه‌ها و موجودات تازه! پله‌های طبقهٔ بعد روی نقشه پیدا است؛ همه را پیدا کن تا باز شود.' + (World.pads.length ? ' سکوهای جادویی تو را به آن سر هزارتو می‌برند.' : '')) + floorSecrets(), 6);
    else if (G.newWeapon) { toast('سلاح تازه باز شد: ' + G.newWeapon.name + '! ' + (isTouch ? 'با دکمهٔ سلاح' : 'با کلید ' + fa(WEAPONS.indexOf(G.newWeapon) + 1)) + ' انتخابش کن.', 5.5); shout(G.newWeapon.name); } else toast((G.floors > 1 ? 'این مرحله ' + fa(G.floors) + ' طبقه دارد. پله‌های طبقهٔ بالا روی نقشه با نشانهٔ بنفش پیدا است؛ همهٔ موجودات این طبقه را پیدا کن تا باز شود.' : 'همهٔ موجودات این مرحله را پیدا کن تا دروازهٔ خروج باز شود.') + floorSecrets(), 5.5);
    if (G.bonusMsg) { const m = G.bonusMsg; G.bonusMsg = null; setTimeout(() => toast(m, 4), 6500); } }, 1100); } }
  if (st === 'play' && G.mode === 'arena' && G.waveWait) { G.waveT -= dt; if (G.waveT <= 0) nextWave(); }
  if (G.meteors.length) { for (const m of G.meteors) m.t -= dt; while (G.meteors.length && G.meteors[0].t <= 0) dropMeteor(G.meteors.shift()); }
  G.freezeT = Math.max(0, G.freezeT - dt); $('frost').style.opacity = G.freezeT > 0 ? Math.min(1, G.freezeT / 1.2).toFixed(2) : 0;
  if (st === 'play' || st === 'cam') G.time += dt;
  if (st === 'play') control(dt); else if (st !== 'auto') { hero.vel.multiplyScalar(Math.exp(-12 * dt)); }
  if (G.auto) autopilot(dt);
  if (st === 'climb') updateClimb(dt); else if (G.arrive) updateArrive(dt);
  G.fireCd -= dt; G.inv -= dt; G.hintT -= dt; G.aimHold -= dt; G.power = Math.max(0, G.power - dt);
  G.shield = Math.max(0, G.shield - dt); G.boots = Math.max(0, G.boots - dt); G.triple = Math.max(0, G.triple - dt); G.comboT -= dt; G.dashCd = Math.max(0, G.dashCd - dt);
  if (G.reloadT > 0) { G.reloadT -= dt; if (G.reloadT <= 0) { G.reloadT = 0; G.ammo = G.mag; } }
  hero.animate(dt, time); placePropsInHands();
  if (koStars.visible) { const h = hero.local(0, 1.95, 0); koStars.children.forEach((s, i) => { const a = time * 3 + i * 2.09; s.position.set(h.x + Math.cos(a) * 0.3, h.y + Math.sin(time * 4 + i) * 0.04, h.z + Math.sin(a) * 0.3); s.rotation.y = time * 4; }); }
  updateBolts(dt);
  G.flowT -= dt; if (G.flowT <= 0) { G.flowT = 0.25; G.flow = World.bfs(...World.tileOf(hero.pos.x, hero.pos.z)); exploreAround(); }
  ctx.flow = G.flow; ctx.cfg = G.cfg; ctx.playerAlive = G.state !== 'ko' && G.state !== 'done'; ctx.wide = G.state === 'cam' || cams.near;
  if (st !== 'intro') Herd.update(dt, time, ctx);
  updatePickups(dt); updateChests(dt); updateBooms(dt); updateDrone(dt); updateShield(); updatePads(dt);
  coins.update(dt, hero.pos, 2.6 + 1.6 * up('magnet'), p => { save.coins++; G.coinsGot++; Sound.coin(); if (G.coinsGot % 25 === 0) store(); if (G.coinsGot % 5 === 0) checkMissions(); });
  // exit gate
  const ex = World.exit; ex.uni.open.value = damp(ex.uni.open.value, G.exitOpen ? 1 : 0, 2, dt); ex.light.intensity = G.exitOpen ? 2.4 + Math.sin(time * 3) * 0.4 : 1.0; ex.gem.rotation.y = time * 1.5;
  const de = Math.hypot(ex.pos.x - hero.pos.x, ex.pos.z - hero.pos.z);
  if (ex.stairs && G.exitOpen && Math.random() < dt * 16) { const z = Math.random() * 3.2 - 0.9, p = ex.local(z, (Math.random() - 0.5) * 2); sparkles.emit(p.x, ex.climb(z) + 0.1, p.z, 0, 1.1 + Math.random(), 0, '#ffe9a8', 0.15, 1.3, 0); }
  if (playing() && G.exitOpen && de < 1.3) { if (ex.stairs) climbStairs(); else levelComplete(); }
  else if (playing() && G.mode !== 'arena' && !G.exitOpen && de < 2.6 && G.exitWarnT <= 0) { toast((ex.stairs ? 'پله‌های طبقهٔ بعد هنوز بسته است. ' : 'دروازه هنوز بسته است. ') + fa(Herd.alive()) + ' موجود دیگر مانده.', 3); G.exitWarnT = 6; }
  G.exitWarnT -= dt;
  G.interact = nearestInteract();
  muzzle.intensity = damp(muzzle.intensity, 0, 22, dt);
  updateHud();
  G.mapT -= dt; if (G.mapT <= 0) { G.mapT = 0.1; drawMap(); }
}

function updateShield() {
  const on = G.shield > 0 && G.state !== 'ko'; shieldFx.visible = on; if (!on) return;
  shieldFx.position.set(hero.pos.x, 0.95, hero.pos.z); const u = shieldFx.material.uniforms; u.time.value = time;
  u.fade.value = G.shield < 2.5 ? 0.35 + 0.65 * (Math.sin(time * 16) > 0 ? 1 : 0) : 1;
}
function updateDrone(dt) {
  const lv = up('drone'), D = drone; D.g.visible = lv > 0 && hero.hasGun && G.state !== 'loading' && G.state !== 'ko';
  if (!D.g.visible) return;
  const P = D.g.position, want = hero.local(1.05, 2.2 + Math.sin(time * 2.3) * 0.09, 0.35);
  if (P.distanceTo(want) > 8) P.copy(want);
  P.x = damp(P.x, want.x, 4, dt); P.y = damp(P.y, want.y, 5, dt); P.z = damp(P.z, want.z, 4, dt); World.collide(P, 0.3);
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

function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.05, (now - last) / 1000); last = now; let dt = real;
  if (G.slow > 0) { G.slow -= real; dt *= 0.3; } else if (G.hitStop > 0) { G.hitStop -= real; dt *= 0.12; }
  time += dt;
  if (!World.group) return;
  if (G.state === 'menu') { hero.vel.set(0, 0, 0); hero.animate(dt, time); menuCamera(); updateDrone(dt); }
  else if (G.state !== 'pause' && G.state !== 'loading') { update(dt); if (G.state !== 'cam') updateCamera(dt); }
  if (G.fovKick > 0.002 || camera.fov !== baseFov) { G.fovKick = G.fovKick > 0.002 ? damp(G.fovKick, 0, 7, real) : 0; camera.fov = baseFov + 9 * G.fovKick; camera.updateProjectionMatrix(); }
  if (G.flash > 0) { G.flash = Math.max(0, G.flash - real * 1.4); $('flash').style.opacity = (G.flash * 0.75).toFixed(3); }
  weather.update(time, camera.position); nums.update(real); zaps.update(real);
  lantern.position.set(hero.pos.x, 2.4, hero.pos.z);
  World.updateLights(hero.pos.x, hero.pos.z, dt, time);
  World.flamePts.uni.time.value = time; if (World.tableFlames) World.tableFlames.uni.time.value = time; if (World.exit) World.exit.uni.time.value = time; World.padUni.time.value = time;
  sparkles.update(dt);
  if (G.state === 'cam') cams.render(real);
  else { cams.monitors(real, G.state !== 'loading' && Math.hypot(hero.pos.x - 2 * T - 4.6, hero.pos.z - DESK_Z) < 13); renderer.render(scene, camera); }
}

// ------------------------------------------------------------------ menus
function pause() { if (!playing()) return; G.state = 'pause'; G.firing = false; unlock(); const ar = G.mode === 'arena';
  $('pauseSub').textContent = ar ? 'میدان بقا • موج ' + fa(G.wave) + ' • بهترین ' + fa(save.arenaBest) : 'مرحلهٔ ' + fa(G.L) + ' • ' + floorLabel();
  $('restartBtn').textContent = ar ? 'شروع دوبارهٔ میدان' : G.floor > 0 ? 'شروع دوبارهٔ این طبقه' : 'شروع دوبارهٔ مرحله';
  $('pMis').innerHTML = G.missions.length ? '<h3>مأموریت‌های این مرحله</h3>' + misHTML() : ''; show('pause'); }
function resume() { G.state = 'play'; show(null); lock(); last = performance.now(); }
function toMenu() { unlock(); G.mode = 'level'; G.state = 'loading'; show('loading'); setTimeout(() => { buildLevel(save.max, true); G.state = 'menu'; refreshMenu(); show('menu'); }, 40); }
function refreshMenu() {
  const ck = save.ckpt && save.ckpt.L === save.max && save.ckpt.f > 0 ? save.ckpt : null;
  $('playBtn').textContent = ck ? 'ادامه از مرحلهٔ ' + fa(save.max) + '، طبقهٔ ' + fa(ck.f + 1) : save.max > 1 ? 'ادامه از مرحلهٔ ' + fa(save.max) : 'شروع بازی';
  $('sndBtn').setAttribute('aria-pressed', save.sound); $('sndBtn').textContent = save.sound ? 'روشن' : 'خاموش';
  $('vibBtn').setAttribute('aria-pressed', save.vib); $('vibBtn').textContent = save.vib ? 'روشن' : 'خاموش';
  $('mCoins').textContent = fa(save.coins); $('mStars').textContent = fa(totalStars());
  $('sens').value = save.sens; $('quality').value = save.quality;
  $('wheelBtn').classList.toggle('ready', save.wheelDay !== today()); $('achBtn').textContent = 'دستاوردها ' + fa(save.ach.length) + '/' + fa(ACHIEVEMENTS.length);
  $('arenaBtn').textContent = 'میدان بقا' + (save.arenaBest ? ' • رکورد ' + fa(save.arenaBest) + ' موج' : '');
}
function openLevels() {
  const g = $('lvGrid'); $('lvSub').textContent = fa(save.max) + ' مرحله از ' + fa(MAX_LEVEL) + ' باز شده است. مرحله‌های طلایی‌دور رئیس دارند. هر مرحله چند طبقه دارد که با پله به هم راه دارند.';
  g.innerHTML = Array.from({ length: MAX_LEVEL }, (_, i) => { const n = i + 1, st = save.stars[n] | 0; return `<button data-l="${n}" class="${n < save.max ? 'done' : n === save.max ? 'cur' : ''}${n % 10 === 0 ? ' boss' : ''}" ${n > save.max ? 'disabled' : ''} aria-label="مرحله ${fa(n)}${st ? '، ' + fa(st) + ' ستاره' : ''}">${fa(n)}${st ? `<small>${'★'.repeat(st)}${'☆'.repeat(3 - st)}</small>` : ''}</button>`; }).join('');
  show('levels'); const cur = g.querySelector('.cur'); if (cur) cur.scrollIntoView({ block: 'center' });
}
$('lvGrid').addEventListener('click', e => { const b = e.target.closest('button[data-l]'); if (b && !b.disabled) resumeOrStart(+b.dataset.l); });
$('playBtn').onclick = () => resumeOrStart(save.max);
$('arenaBtn').onclick = () => startArena();
$('lvBtn').onclick = openLevels; $('lvBack').onclick = () => show('menu');
$('sndBtn').onclick = () => { save.sound = !save.sound; Sound.init(); Sound.setOn(save.sound); store(); refreshMenu(); };
$('sens').oninput = e => { save.sens = +e.target.value; store(); };
$('quality').onchange = e => { save.quality = e.target.value; store(); resize(); toMenu(); };
$('resumeBtn').onclick = resume; $('restartBtn').onclick = retryFloor; $('menuBtn').onclick = toMenu;
$('nextBtn').onclick = () => startLevel(G.L >= MAX_LEVEL ? 1 : G.L + 1); $('doneMenu').onclick = toMenu;
$('retryBtn').onclick = retryFloor; $('koMenu').onclick = toMenu;
$('paperView').addEventListener('click', e => { if (e.target.id === 'paperView') closeRead(); });
$('vibBtn').onclick = () => { save.vib = !save.vib; store(); refreshMenu(); buzz(30); };

// ------------------------------------------------------------------ workshop
let shopFrom = 'menu', shopTab = 'up';
function openShop(from) { shopFrom = from; renderShop(); show('shop'); $('shopList').scrollTop = 0; }
function renderShop() {
  $('shopCoins').textContent = fa(save.coins);
  $('tabUp').setAttribute('aria-pressed', shopTab === 'up'); $('tabOut').setAttribute('aria-pressed', shopTab === 'out'); $('tabSup').setAttribute('aria-pressed', shopTab === 'sup');
  const coin = n => `<i class="coin"></i> ${fa(n)}`;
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
  if (b.dataset.up) {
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
window.__game = { useSuper, startArena, openWheel, spinWheel, openAch, checkMissions, nextWave, zaps, pickups, misHTML, superOf, bolts, buildLevel, renderer, G, hero, World, Herd, startLevel, interact, cams, nextFloor, climbStairs, retryFloor, resumeOrStart, useComputer, teleport, closeRead, camera, save, chests, coins, drone, switchWeapon, dash, openShop, addPickup, store, nearestInteract, forceKillAll() { for (const c of Herd.list) if (c.hp > 0) Herd.damage(c, 1e9, ctx); } };
}
