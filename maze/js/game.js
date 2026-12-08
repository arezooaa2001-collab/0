// game.js — renderer, input (mouse, keys, touch), camera, shooting, level flow, HUD, menus
'use strict';
{
const $ = id => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches;
const SAVE_KEY = 'darkMaze.save.v1';
let save = { max: 1, sound: true, sens: 1, quality: isTouch ? 'low' : 'high', best: {} };
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && typeof s === 'object') save = Object.assign(save, s); } catch (e) { }
const store = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { } };
save.max = clamp(save.max | 0 || 1, 1, MAX_LEVEL);

// ------------------------------------------------------------------ renderer
const canvas = $('c');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' }); }
catch (e) { $('loadTxt').textContent = 'مرورگر تو از WebGL پشتیبانی نمی‌کند؛ بازی اجرا نمی‌شود.'; throw e; }
renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 500);
let flameScale = 600;
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, save.quality === 'high' ? 1.75 : 1.25)); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = w < h ? 74 : 62; camera.updateProjectionMatrix();
  flameScale = h * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
  if (World.flamePts) { World.flamePts.uni.scale.value = flameScale; World.tableFlames.uni.scale.value = flameScale; }
  sparkles.uni.scale.value = flameScale;
}

// ------------------------------------------------------------------ actors
const hero = new Hero(); scene.add(hero.root); hero.onStep = run => Sound.step(run);
const gunMesh = buildGun(); hero.gun = gunMesh;
const sparkles = new Sparkles(scene, 900);
const muzzle = new THREE.PointLight('#6ff6ff', 0, 9, 2); scene.add(muzzle);
const lantern = new THREE.PointLight('#ffd9a8', 0.9, 8, 2); scene.add(lantern);
const boltGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6); boltGeo.rotateX(Math.PI / 2);
const glowGeo = new THREE.CylinderGeometry(0.1, 0.1, 1.2, 6); glowGeo.rotateX(Math.PI / 2);
const boltMat = [new THREE.MeshBasicMaterial({ color: '#9ffcff', toneMapped: false }), new THREE.MeshBasicMaterial({ color: '#ffe68a', toneMapped: false })];
const glowMat = [new THREE.MeshBasicMaterial({ color: '#4ff0ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), new THREE.MeshBasicMaterial({ color: '#ffc04a', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })];
const koStars = new THREE.Group(); for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), new THREE.MeshBasicMaterial({ color: '#ffe36b', toneMapped: false })); koStars.add(s); } koStars.visible = false; scene.add(koStars);
const bolts = [], pickups = [];

// ------------------------------------------------------------------ state
const G = { state: 'loading', L: 1, cfg: null, hp: 100, maxHp: 100, ammo: 16, mag: 16, reloadT: 0, fireCd: 0, power: 0, kills: 0, score: 0, time: 0, inv: 0,
  firing: false, aimHold: 0, explored: null, flow: null, flowT: 0, exitOpen: false, exitFlow: null, camYaw: 0, camPitch: -0.1, cine: null, cineW: 0, cineLast: null,
  auto: null, introT: 0, shake: 0, interact: null, camDist: 3.1, hintT: 0, run: false, readShown: false, mapT: 0, exitWarnT: 0 };
let time = 0, last = performance.now();
const keys = {};
const playing = () => G.state === 'play';

// ------------------------------------------------------------------ UI helpers
let toastTimer = 0;
function toast(msg, sec) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), (sec || 3.5) * 1000); }
function banner(a, b) { $('bannerT').textContent = a; $('bannerS').textContent = b; $('banner').classList.add('show'); setTimeout(() => $('banner').classList.remove('show'), 2600); }
const overlays = ['menu', 'levels', 'pause', 'paperView', 'done', 'ko', 'loading'];
function show(id) { for (const o of overlays) $(o).classList.toggle('hidden', o !== id); const inGame = !['menu', 'levels', 'loading'].includes(id || '') && G.state !== 'menu';
  $('hud').classList.toggle('hidden', !inGame); $('touch').classList.toggle('hidden', !(isTouch && inGame && !id)); }
function lock() { if (isTouch) return; try { const p = canvas.requestPointerLock && canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
function unlock() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { } }
const fmtTime = s => fa(Math.floor(s / 60)) + ':' + fa(String(Math.floor(s % 60)).padStart(2, '0'));

// ------------------------------------------------------------------ level build
function paperHTML(cfg) {
  const nm = t => CREATURES[t].name;
  let lv = '';
  if (cfg.L > 1) lv = `<div class="lv"><b>مرحلهٔ ${fa(cfg.L)}: ${cfg.name}</b><br>ساکنان این بخش: ${cfg.types.map(nm).join('، ')}${cfg.newest.length ? `<br>موجود تازه: <b>${cfg.newest.map(nm).join('، ')}</b>` : ''}${cfg.boss ? '<br>یک <b>رئیس تاج‌دار</b> هم جایی در این هزارتو منتظر توست.' : ''}</div>`;
  const k = isTouch;
  return `<button class="x" id="closePaperX" aria-label="بستن">×</button><h2>به هزارتوی تاریک خوش آمدی</h2>${lv}
  <p>مسافر عزیز، تو در دل یک هزارتوی بزرگ و تاریک بیدار شده‌ای. مشعل‌های روی دیوارها راهت را روشن می‌کنند.</p>
  <ol>
    <li>${cfg.L === 1 ? 'تفنگ نوری روی جعبهٔ چوبی جلوی تو است. اول آن را بردار؛ بدون آن نمی‌توانی از خودت دفاع کنی.' : 'تفنگ نوری همراه توست و با هر مرحله کمی قوی‌تر می‌شود.'}</li>
    <li>در تونل‌ها موجودات کوچک و بازیگوشی زندگی می‌کنند. هر بار که به آن‌ها شلیک کنی، در پایان به جرقه‌های رنگی تبدیل می‌شوند.</li>
    <li>بعضی موجودات از دور گلوله‌های نرم پرتاب می‌کنند؛ جا خالی بده!</li>
    <li>وقتی همهٔ موجودات یک مرحله شکست بخورند، دروازهٔ خروج روشن می‌شود. خودت را به آن برسان.</li>
    <li>قلب‌های قرمز جانت را پر می‌کنند و ستاره‌های طلایی تا چند ثانیه قدرت تفنگت را دو برابر می‌کنند.</li>
    <li>نقشهٔ کوچک گوشهٔ صفحه راه‌هایی را که رفته‌ای نشان می‌دهد. وقتی دروازه باز شود، مسیرش روی نقشه پیدا می‌شود.</li>
  </ol>
  <table><tr><th>کار</th><th>${k ? 'گوشی و تبلت' : 'کیبورد و موس'}</th></tr>
  <tr><td>حرکت</td><td>${k ? 'جوی‌استیک سمت چپ صفحه' : '<kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> یا کلیدهای جهت'}</td></tr>
  <tr><td>نگاه کردن</td><td>${k ? 'کشیدن انگشت در سمت راست صفحه' : 'حرکت موس'}</td></tr>
  <tr><td>شلیک</td><td>${k ? 'دکمهٔ شلیک (می‌توانی همزمان بکشی و نشانه بگیری)' : 'کلیک چپ یا <kbd>Space</kbd>'}</td></tr>
  <tr><td>دویدن</td><td>${k ? 'دکمهٔ دویدن یا هل دادن کامل جوی‌استیک' : '<kbd>Shift</kbd>'}</td></tr>
  <tr><td>پر کردن خشاب</td><td>${k ? 'دکمهٔ خشاب' : '<kbd>R</kbd>'}</td></tr>
  <tr><td>برداشتن و خواندن</td><td>${k ? 'دکمهٔ روشن پایین صفحه' : '<kbd>E</kbd>'}</td></tr>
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
  const nStar = 1 + Math.floor(cfg.n / 5);
  tiles.slice(0, cfg.hearts + nStar).forEach(([i, j], k) => addPickup(k < cfg.hearts ? 'heart' : 'star', new V3(i * T + R.range(rng, -1, 1), 0, j * T + R.range(rng, -1, 1))));
}
const heartShape = (() => { const s = new THREE.Shape(); s.moveTo(0, -0.25); s.bezierCurveTo(-0.05, -0.15, -0.3, -0.05, -0.3, 0.1); s.bezierCurveTo(-0.3, 0.28, -0.08, 0.32, 0, 0.18); s.bezierCurveTo(0.08, 0.32, 0.3, 0.28, 0.3, 0.1); s.bezierCurveTo(0.3, -0.05, 0.05, -0.15, 0, -0.25); return s; })();
const starShape = (() => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.13 : 0.3, a = i / 10 * Math.PI * 2 + Math.PI / 2; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } return s; })();
const pickGeo = { heart: new THREE.ExtrudeGeometry(heartShape, { depth: 0.1, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3 }), star: new THREE.ExtrudeGeometry(starShape, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }) };
pickGeo.heart.center(); pickGeo.star.center();
const pickMat = { heart: new THREE.MeshStandardMaterial({ color: '#ff4a6a', emissive: '#ff2a4a', emissiveIntensity: 0.6, roughness: 0.3 }), star: new THREE.MeshStandardMaterial({ color: '#ffd34a', emissive: '#ffb02a', emissiveIntensity: 0.8, roughness: 0.25, metalness: 0.3 }) };
function addPickup(kind, pos) { const m = new THREE.Mesh(pickGeo[kind], pickMat[kind]); m.position.copy(pos); scene.add(m); pickups.push({ kind, m, pos: pos.clone(), ph: Math.random() * 6 }); }

function buildLevel(L, forMenu) {
  const cfg = G.cfg = levelConfig(L); G.L = L;
  if (gunMesh.parent) gunMesh.parent.remove(gunMesh);
  for (const b of bolts) scene.remove(b.m); bolts.length = 0; sparkles.clear();
  World.build(cfg, scene, save.quality);
  resize(); World.flamePts.uni.fogD.value = World.tableFlames.uni.fogD.value = cfg.theme.fogD;
  hero.pos.copy(World.spawn); hero.yaw = World.spawnYaw; hero.vel.set(0, 0, 0); hero.act = null; hero.flinch = 0; hero.aimPitch = 0; hero.aiming = 0;
  G.camYaw = World.spawnYaw; G.camPitch = -0.1; G.camDist = 3;
  if (L === 1) { hero.hasGun = false; World.buildCrate(World.group, gunMesh); }
  else { hero.hasGun = true; World.crate = null; mountGun(); }
  Herd.spawn(cfg, scene); spawnPickups(cfg);
  G.hp = G.maxHp = cfg.playerHp; G.ammo = G.mag; G.reloadT = 0; G.power = 0; G.kills = 0; G.score = 0; G.time = 0; G.inv = 0; G.exitOpen = false; G.exitFlow = null;
  G.explored = new Uint8Array(World.W * World.W); G.flow = World.bfs(...World.tileOf(hero.pos.x, hero.pos.z)); G.firing = false; G.auto = null; G.cine = null; G.cineW = 0; G.readShown = false;
  World.exit.uni.open.value = 0; World.paper.position.copy(World.paperHome); World.paper.quaternion.copy(World.paperHomeQ);
  koStars.visible = false;
  $('lvName').textContent = 'مرحله ' + fa(L); $('lvTheme').textContent = cfg.name; $('boss').classList.add('hidden');
  $('paperBody').innerHTML = paperHTML(cfg);
  hudCache = {};
  if (!forMenu) { G.state = 'intro'; G.introT = 0; G.cine = introCam; G.cineW = 1; show(null); banner('مرحله ' + fa(L), cfg.name + (cfg.boss ? ' • مرحلهٔ رئیس' : '')); }
}
function mountGun() { hero.gunMount.add(gunMesh); gunMesh.position.set(0, 0, 0); gunMesh.quaternion.identity(); hero.hasGun = true; }
function startLevel(L) {
  Sound.init(); G.state = 'loading'; show('loading'); $('loadTxt').textContent = 'در حال ساختن مرحلهٔ ' + fa(L) + '…'; lock();
  setTimeout(() => { buildLevel(L, false); }, 40);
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
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (G.state === 'read' && ['KeyE', 'Escape', 'Enter', 'Space'].includes(e.code)) { closeRead(); return; }
  if (e.code === 'KeyE' || e.code === 'KeyF') interact();
  if (e.code === 'KeyR') startReload();
  if (e.code === 'Space' && playing()) G.firing = true;
  if ((e.code === 'Escape' || e.code === 'KeyP') && playing()) pause();
  else if (e.code === 'KeyP' && G.state === 'pause') resume();
});
addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'Space') G.firing = false; });
let wasLocked = false, dragBtn = -1;
canvas.addEventListener('mousedown', e => {
  Sound.init(); if (!playing() || isTouch) return;
  if (!document.pointerLockElement) lock();
  dragBtn = e.button; if (e.button === 0) G.firing = true;
});
addEventListener('mouseup', e => { if (e.button === 0) G.firing = false; dragBtn = -1; });
addEventListener('mousemove', e => { if (!playing() && G.state !== 'intro') return; if (document.pointerLockElement === canvas) look(e.movementX, e.movementY); else if (dragBtn >= 0) look(e.movementX, e.movementY, 1.2); });
canvas.addEventListener('contextmenu', e => e.preventDefault());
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
$('prompt').addEventListener('click', () => interact());
$('pauseBtn').addEventListener('click', () => { if (playing()) pause(); });

// ------------------------------------------------------------------ interactions
function nearestInteract() {
  if (!playing()) return null;
  const list = [];
  if (World.paper) list.push({ id: 'paper', p: World.table.position, r: 1.75, label: 'خواندن کاغذ' });
  if (!hero.hasGun && World.crate) list.push({ id: 'gun', p: World.crate.crate.position, r: 2.0, label: 'برداشتن تفنگ' });
  let best = null, bd = 1e9; for (const it of list) { const d = Math.hypot(it.p.x - hero.pos.x, it.p.z - hero.pos.z); if (d < it.r && d < bd) { bd = d; best = it; } }
  return best;
}
function interact() {
  const it = G.interact; if (!it || !playing()) return; Sound.init(); G.firing = false; $('toast').classList.remove('show');
  if (it.id === 'paper') {
    G.state = 'auto'; G.auto = { to: World.readSpot, yaw: World.readYaw, t: 0, then() { G.state = 'cine'; G.cine = readCam; hero.startAction('read', { paperHome: World.paperHome }); setTimeout(() => Sound.paper(), 750); } };
  } else if (it.id === 'gun') {
    const c = World.crate, yaw = Math.atan2(c.crate.position.x - c.spot.x, c.crate.position.z - c.spot.z);
    G.state = 'auto'; G.auto = { to: c.spot, yaw, t: 0, then() { G.state = 'cine'; G.cine = gunCam; const home = gunMesh.getWorldPosition(new V3()); G.gunHomeQ = gunMesh.getWorldQuaternion(new THREE.Quaternion());
      hero.startAction('gun', { gunHome: home, done() { mountGun(); G.state = 'play'; G.cine = null; World.crate.ring.visible = false; Sound.pickup(); toast('تفنگ نوری آماده است! حالا برو و موجودات هزارتو را پیدا کن.', 4.5); lock(); } }); } };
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
function startReload() { if (!hero.hasGun || G.reloadT > 0 || G.ammo === G.mag || !playing()) return; G.reloadT = 1.15; Sound.reload(); }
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
  G.fireCd = 0.15; G.ammo--; hero.recoil = 1; G.aimHold = 0.8;
  const m = gunMesh.localToWorld(gunMesh.userData.muzzle.clone()), aim = aimInfo(), d = aim.point.clone().sub(m).normalize();
  const pw = G.power > 0 ? 1 : 0; const b = new THREE.Mesh(boltGeo, boltMat[pw]); b.add(new THREE.Mesh(glowGeo, glowMat[pw]));
  b.position.copy(m); b.lookAt(m.clone().add(d)); scene.add(b);
  bolts.push({ m: b, d, life: 1.4, dmg: 10 * G.cfg.gunMul * (pw ? 2 : 1) });
  muzzle.position.copy(m); muzzle.intensity = 3; muzzle.color.set(pw ? '#ffc04a' : '#6ff6ff');
  sparkles.emit(m.x, m.y, m.z, d.x * 2, d.y * 2 + 0.5, d.z * 2, pw ? '#ffd36b' : '#8ffcff', 0.35, 0.12, 0);
  Sound.shoot(); G.camPitch = Math.min(0.7, G.camPitch + 0.005);
  if (G.ammo === 0) setTimeout(startReload, 220);
}
function updateBolts(dt) {
  let k = 0;
  for (const b of bolts) {
    b.life -= dt; const from = b.m.position.clone(), step = 72 * dt, to = from.clone().addScaledVector(b.d, step); let hit = null, hp = null;
    for (const c of Herd.list) {
      if (c.hp <= 0) continue; const ctr = new V3(c.pos.x, c.y + c.h * 0.5, c.pos.z), rad = Math.max(c.r, c.h * 0.5) * 1.05;
      const t = clamp(ctr.clone().sub(from).dot(b.d), 0, step), q = from.clone().addScaledVector(b.d, t);
      if (q.distanceToSquared(ctr) < rad * rad) { hit = c; hp = q; break; }
    }
    let wall = null; if (!hit) for (let t = 0; t <= step; t += 0.25) { const q = from.clone().addScaledVector(b.d, t); if (q.y < 0 || (!G.cfg.theme.sky && q.y > WALL_H) || World.wallAt(q.x, q.z)) { wall = q; break; } }
    if (hit) { sparkles.burst(hp, '#8ffcff', 10, 4, 0.2, 0.35); Herd.damage(hit, b.dmg, ctx, b.d); Sound.hit(); $('cross').classList.add('hit'); setTimeout(() => $('cross').classList.remove('hit'), 120); }
    else if (wall) sparkles.burst(wall, '#8ffcff', 6, 2.5, 0.16, 0.3);
    if (hit || wall || b.life <= 0) scene.remove(b.m); else { b.m.position.copy(to); bolts[k++] = b; }
  }
  bolts.length = k;
}
const ctx = {
  player: hero.pos, flow: null, cfg: null, camera, sparkles, playerAlive: true,
  hurt(dmg, from) {
    if (G.inv > 0 || !['play', 'auto'].includes(G.state)) return;
    G.hp -= dmg; G.inv = 0.55; hero.flinch = 1; G.shake = 0.22; Sound.hurt(); const h = $('hurt'); h.style.opacity = 1; setTimeout(() => h.style.opacity = 0, 180);
    const dx = hero.pos.x - from.x, dz = hero.pos.z - from.z, L = Math.hypot(dx, dz) || 1; hero.pos.x += dx / L * 0.35; hero.pos.z += dz / L * 0.35; World.collide(hero.pos, 0.35);
    if (G.hp <= 0) knockOut();
  },
  killed(c) {
    G.kills++; G.score += Math.round(c.def.score * (c.boss ? 12 : 1) * (1 + G.L / 40)); Sound.poof();
    if (!c.boss && Math.random() < 0.12) addPickup('heart', new V3(c.pos.x, 0, c.pos.z));
    if (c.boss) { $('boss').classList.add('hidden'); toast('رئیس تاج‌دار شکست خورد!', 3); }
    if (Herd.alive() === 0) openExit();
  }
};
function knockOut() {
  G.hp = 0; G.state = 'ko'; G.firing = false; G.auto = null; hero.startAction('ko'); G.cine = koCam; Sound.lose(); unlock(); koStars.visible = true;
  setTimeout(() => { if (G.state === 'ko') show('ko'); }, 2200);
}
function openExit() {
  G.exitOpen = true; Sound.door(); toast('همهٔ موجودات شکست خوردند! دروازهٔ خروج باز شد. مسیرش روی نقشه است.', 5);
  const [i, j] = World.exitTile; G.exitFlow = World.bfs(i, j); World.exit.light.color.set('#ffd98a');
}
function levelComplete() {
  G.state = 'done'; G.firing = false; hero.startAction('cheer'); G.cine = winCam; Sound.win(); unlock();
  const L = G.L; save.max = Math.max(save.max, Math.min(MAX_LEVEL, L + 1)); save.best[L] = Math.max(save.best[L] || 0, G.score); store();
  sparkles.burst(new V3(hero.pos.x, 1.8, hero.pos.z), '#ffd98a', 60, 6, 0.3, 1.4);
  setTimeout(() => {
    const final = L >= MAX_LEVEL;
    $('doneT').textContent = final ? 'تو قهرمان هزارتو شدی!' : 'مرحلهٔ ' + fa(L) + ' کامل شد!';
    $('doneS').textContent = final ? 'هر ' + fa(MAX_LEVEL) + ' مرحله را پشت سر گذاشتی. آفرین!' : 'مرحلهٔ بعد: ' + levelConfig(L + 1).name;
    $('dTime').textContent = fmtTime(G.time); $('dKills').textContent = fa(G.kills); $('dScore').textContent = fa(G.score);
    $('nextBtn').textContent = final ? 'شروع دوباره از مرحلهٔ ۱' : 'مرحلهٔ بعد';
    show('done');
  }, 1500);
}

// ------------------------------------------------------------------ per-frame play logic
function control(dt) {
  let ix = 0, iz = 0;
  if (keys.KeyW || keys.ArrowUp) iz += 1; if (keys.KeyS || keys.ArrowDown) iz -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1; if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  ix += joy.x; iz -= joy.y; const mag = Math.min(1, Math.hypot(ix, iz)); if (mag > 1e-3) { const L = Math.hypot(ix, iz); ix = ix / L * mag; iz = iz / L * mag; }
  const sprint = (keys.ShiftLeft || keys.ShiftRight || G.run || Math.hypot(joy.x, joy.y) > 0.95) && iz > 0.2;
  const cy = G.camYaw, fx = Math.sin(cy), fz = Math.cos(cy), rx = -Math.cos(cy), rz = Math.sin(cy);
  const sp = sprint ? 6.8 : (G.aimHold > 0 ? 3.8 : 4.4);
  const tx = (fx * iz + rx * ix) * sp, tz = (fz * iz + rz * ix) * sp;
  hero.vel.x = damp(hero.vel.x, tx, 11, dt); hero.vel.z = damp(hero.vel.z, tz, 11, dt);
  hero.pos.addScaledVector(hero.vel, dt); World.collide(hero.pos, 0.35); World.collideProps(hero.pos, 0.35);
  for (const c of Herd.list) { if (c.hp <= 0 || c.y > 1.2) continue; const dx = hero.pos.x - c.pos.x, dz = hero.pos.z - c.pos.z, d = Math.hypot(dx, dz), rr = c.r + 0.3; if (d < rr && d > 1e-4) { hero.pos.x += dx / d * (rr - d) * 0.5; hero.pos.z += dz / d * (rr - d) * 0.5; } }
  World.collide(hero.pos, 0.35);
  hero.sprint = sprint; const moving = Math.hypot(hero.vel.x, hero.vel.z) > 0.3;
  if (hero.hasGun && !(sprint && moving)) hero.yaw = dampAngle(hero.yaw, G.camYaw, 14, dt);
  else if (moving) hero.yaw = dampAngle(hero.yaw, Math.atan2(hero.vel.x, hero.vel.z), 10, dt);
  hero.aimPitch = G.camPitch + 0.08; hero.aiming = damp(hero.aiming, G.aimHold > 0 ? 1 : 0, 10, dt);
  if (G.firing) fire();
}
function updatePickups(dt) {
  let k = 0;
  for (const p of pickups) {
    p.m.position.set(p.pos.x, 1.0 + Math.sin(time * 2 + p.ph) * 0.12, p.pos.z); p.m.rotation.y = time * 1.8 + p.ph;
    const d = Math.hypot(p.pos.x - hero.pos.x, p.pos.z - hero.pos.z);
    if (playing() && d < 1.0 && (p.kind === 'star' || G.hp < G.maxHp)) {
      if (p.kind === 'heart') { G.hp = Math.min(G.maxHp, G.hp + G.maxHp * 0.35); toast('جان پر شد!', 1.6); } else { G.power = 12; toast('قدرت دوبرابر برای ۱۲ ثانیه!', 2); }
      sparkles.burst(p.m.position, p.kind === 'heart' ? '#ff7a8a' : '#ffd36b', 24, 4, 0.25, 0.8); Sound.pickup(); scene.remove(p.m); continue;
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
  if (G.exitOpen || E[ej * W + ei]) { c.fillStyle = G.exitOpen ? '#ffd98a' : '#b58cff'; c.beginPath(); c.arc(X(ei) + s / 2, Y(ej) + s / 2, s * 0.45 + 2, 0, 7); c.fill(); }
  c.fillStyle = '#ff7a8a'; for (const p of pickups) { const [i, j] = World.tileOf(p.pos.x, p.pos.z); if (E[j * W + i]) { c.fillRect(X(i) + s / 2 - 2, Y(j) + s / 2 - 2, 4, 4); } }
  const alive = Herd.alive(); const pulse = 0.6 + 0.4 * Math.sin(time * 6);
  for (const cr of Herd.list) { if (cr.hp <= 0) continue; const d = Math.hypot(cr.pos.x - hero.pos.x, cr.pos.z - hero.pos.z); if (d > 15 && alive > 3) continue;
    c.fillStyle = cr.boss ? '#ffd34a' : `rgba(255,110,90,${alive <= 3 ? pulse : 1})`; c.beginPath(); c.arc((W - 1) * s - cr.pos.x / T * s + s / 2, (W - 1) * s - cr.pos.z / T * s + s / 2, cr.boss ? 5 : 3.2, 0, 7); c.fill(); }
  const px = (W - 1) * s - hero.pos.x / T * s + s / 2, py = (W - 1) * s - hero.pos.z / T * s + s / 2, a = Math.atan2(-Math.cos(G.camYaw), -Math.sin(G.camYaw));
  c.save(); c.translate(px, py); c.rotate(a); c.fillStyle = '#4ff0e0'; c.strokeStyle = '#06302b'; c.lineWidth = 2; c.beginPath(); c.moveTo(9, 0); c.lineTo(-6, 6); c.lineTo(-3, 0); c.lineTo(-6, -6); c.closePath(); c.stroke(); c.fill(); c.restore();
}
let hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function updateHud() {
  const f = clamp(G.hp / G.maxHp, 0, 1); const w = Math.round(f * 100) + '%'; if (hudCache.hpw !== w) { hudCache.hpw = w; $('hpBar').style.width = w; }
  setText('hpTxt', fa(Math.max(0, Math.ceil(G.hp)))); setText('ammo', hero.hasGun ? fa(G.ammo) + ' / ' + fa(G.mag) : '—');
  setText('left', fa(Herd.alive()) + ' از ' + fa(Herd.list.length)); setText('power', G.power > 0 ? 'قدرت ×۲: ' + fa(Math.ceil(G.power)) : '');
  setText('reload', G.reloadT > 0 ? 'در حال پر کردن خشاب…' : '');
  const B = Herd.boss; const showBoss = B && B.hp > 0 && B.aggro; $('boss').classList.toggle('hidden', !showBoss);
  if (showBoss) { setText('bossName', 'رئیس تاج‌دار: ' + B.def.name); const bw = Math.round(B.hp / B.maxHp * 100) + '%'; if (hudCache.bw !== bw) { hudCache.bw = bw; $('bossBar').style.width = bw; } }
  const it = G.interact, pr = $('prompt'), lab = it ? it.label + (isTouch ? '' : '<kbd>E</kbd>') : '';
  if (hudCache.prompt !== lab) { hudCache.prompt = lab; pr.innerHTML = lab; pr.classList.toggle('hidden', !it); }
}

function update(dt) {
  const st = G.state;
  if (st === 'intro') { G.introT += dt; if (G.introT > 2.6) { G.state = 'play'; G.cine = null; const L0 = G.L; setTimeout(() => { if (G.L !== L0 || G.state !== 'play') return; if (L0 === 1) toast('پشت سرت یک میز هست. برگرد، نزدیکش برو و کاغذ روی آن را بخوان.', 6); else toast('همهٔ موجودات این مرحله را پیدا کن تا دروازهٔ خروج باز شود.', 4); }, 1100); } }
  if (st === 'play') { G.time += dt; control(dt); } else if (st !== 'auto') { hero.vel.multiplyScalar(Math.exp(-12 * dt)); }
  if (G.auto) autopilot(dt);
  G.fireCd -= dt; G.inv -= dt; G.hintT -= dt; G.aimHold -= dt; G.power = Math.max(0, G.power - dt);
  if (G.reloadT > 0) { G.reloadT -= dt; if (G.reloadT <= 0) { G.reloadT = 0; G.ammo = G.mag; } }
  hero.animate(dt, time); placePropsInHands();
  if (koStars.visible) { const h = hero.local(0, 1.95, 0); koStars.children.forEach((s, i) => { const a = time * 3 + i * 2.09; s.position.set(h.x + Math.cos(a) * 0.3, h.y + Math.sin(time * 4 + i) * 0.04, h.z + Math.sin(a) * 0.3); s.rotation.y = time * 4; }); }
  updateBolts(dt);
  G.flowT -= dt; if (G.flowT <= 0) { G.flowT = 0.25; G.flow = World.bfs(...World.tileOf(hero.pos.x, hero.pos.z)); exploreAround(); }
  ctx.flow = G.flow; ctx.cfg = G.cfg; ctx.playerAlive = G.state !== 'ko' && G.state !== 'done';
  if (st !== 'intro') Herd.update(dt, time, ctx);
  updatePickups(dt);
  // exit gate
  const ex = World.exit; ex.uni.open.value = damp(ex.uni.open.value, G.exitOpen ? 1 : 0, 2, dt); ex.light.intensity = G.exitOpen ? 2.4 + Math.sin(time * 3) * 0.4 : 1.0; ex.gem.rotation.y = time * 1.5;
  const de = Math.hypot(ex.pos.x - hero.pos.x, ex.pos.z - hero.pos.z);
  if (playing() && G.exitOpen && de < 1.3) levelComplete();
  else if (playing() && !G.exitOpen && de < 2.6 && G.exitWarnT <= 0) { toast('دروازه هنوز بسته است. ' + fa(Herd.alive()) + ' موجود دیگر مانده.', 3); G.exitWarnT = 6; }
  G.exitWarnT -= dt;
  G.interact = nearestInteract();
  muzzle.intensity = damp(muzzle.intensity, 0, 22, dt);
  updateHud();
  G.mapT -= dt; if (G.mapT <= 0) { G.mapT = 0.1; drawMap(); }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
  if (!World.group) return;
  if (G.state === 'menu') { hero.vel.set(0, 0, 0); hero.animate(dt, time); menuCamera(); }
  else if (G.state !== 'pause' && G.state !== 'loading') { update(dt); updateCamera(dt); }
  lantern.position.set(hero.pos.x, 2.4, hero.pos.z);
  World.updateLights(hero.pos.x, hero.pos.z, dt, time);
  World.flamePts.uni.time.value = time; World.tableFlames.uni.time.value = time; if (World.exit) World.exit.uni.time.value = time;
  sparkles.update(dt);
  renderer.render(scene, camera);
}

// ------------------------------------------------------------------ menus
function pause() { if (!playing()) return; G.state = 'pause'; G.firing = false; unlock(); $('pauseSub').textContent = 'مرحلهٔ ' + fa(G.L) + ' • ' + G.cfg.name; show('pause'); }
function resume() { G.state = 'play'; show(null); lock(); last = performance.now(); }
function toMenu() { unlock(); G.state = 'loading'; show('loading'); setTimeout(() => { buildLevel(save.max, true); G.state = 'menu'; refreshMenu(); show('menu'); }, 40); }
function refreshMenu() {
  $('playBtn').textContent = save.max > 1 ? 'ادامه از مرحلهٔ ' + fa(save.max) : 'شروع بازی';
  $('sndBtn').setAttribute('aria-pressed', save.sound); $('sndBtn').textContent = save.sound ? 'روشن' : 'خاموش';
  $('sens').value = save.sens; $('quality').value = save.quality;
}
function openLevels() {
  const g = $('lvGrid'); $('lvSub').textContent = fa(save.max) + ' مرحله از ' + fa(MAX_LEVEL) + ' باز شده است. مرحله‌های طلایی‌دور رئیس دارند.';
  g.innerHTML = Array.from({ length: MAX_LEVEL }, (_, i) => { const n = i + 1; return `<button data-l="${n}" class="${n < save.max ? 'done' : n === save.max ? 'cur' : ''}${n % 10 === 0 ? ' boss' : ''}" ${n > save.max ? 'disabled' : ''} aria-label="مرحله ${fa(n)}">${fa(n)}</button>`; }).join('');
  show('levels'); const cur = g.querySelector('.cur'); if (cur) cur.scrollIntoView({ block: 'center' });
}
$('lvGrid').addEventListener('click', e => { const b = e.target.closest('button[data-l]'); if (b && !b.disabled) startLevel(+b.dataset.l); });
$('playBtn').onclick = () => startLevel(save.max);
$('lvBtn').onclick = openLevels; $('lvBack').onclick = () => show('menu');
$('sndBtn').onclick = () => { save.sound = !save.sound; Sound.init(); Sound.setOn(save.sound); store(); refreshMenu(); };
$('sens').oninput = e => { save.sens = +e.target.value; store(); };
$('quality').onchange = e => { save.quality = e.target.value; store(); resize(); toMenu(); };
$('resumeBtn').onclick = resume; $('restartBtn').onclick = () => startLevel(G.L); $('menuBtn').onclick = toMenu;
$('nextBtn').onclick = () => startLevel(G.L >= MAX_LEVEL ? 1 : G.L + 1); $('doneMenu').onclick = toMenu;
$('retryBtn').onclick = () => startLevel(G.L); $('koMenu').onclick = toMenu;
$('paperView').addEventListener('click', e => { if (e.target.id === 'paperView') closeRead(); });

// ------------------------------------------------------------------ boot
Sound.on = save.sound;
addEventListener('resize', resize);
resize();
document.fonts && document.fonts.ready.then(() => { if (World.group && G.state === 'menu') { } });
setTimeout(() => { buildLevel(save.max, true); G.state = 'menu'; refreshMenu(); show('menu'); requestAnimationFrame(frame); }, 30);
window.__game = { buildLevel, renderer, G, hero, World, Herd, startLevel, interact, closeRead, camera, forceKillAll() { for (const c of Herd.list) if (c.hp > 0) Herd.damage(c, 1e9, ctx); } };
}
