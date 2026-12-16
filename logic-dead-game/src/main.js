// Logic Dead: Magic Fully Activated — bootstrap, title flow, main loop
import * as THREE from 'three';
import { G } from './core/ctx.js';
import { Events } from './core/events.js';
import { Input } from './core/input.js';
import { Audio } from './core/audio.js';
import { Engine, QUALITY } from './core/engine.js';
import { fa, esc } from './core/util.js';
import { Save, defaultState } from './systems/save.js';
import { SkySystem } from './world/sky.js';
import { Particles } from './world/particles.js';
import { Spawned } from './world/spawnables.js';
import { WorldMgr } from './world/worldmgr.js';
import { Crowd } from './entities/crowd.js';
import { Characters } from './entities/characters.js';
import { Vehicles } from './entities/vehicles.js';
import { Player } from './entities/player.js';
import { CameraCtl } from './entities/camera.js';
import { Magic } from './systems/magic.js';
import { Economy } from './systems/economy.js';
import { Minigames } from './systems/minigames.js';
import { Phone } from './systems/phone.js';
import { Story } from './systems/story.js';
import { Sandbox } from './systems/sandbox.js';
import { UI } from './ui/ui.js';
import { EPISODES, CHAPTERS } from './data/episodes.js';

const BOOT_KEY = 'ldmfa_boot';
const $ = id => document.getElementById(id);
function loading(on, txt) { const l = $('loading'); if (!l) return; l.style.display = on ? 'flex' : 'none'; if (txt) l.querySelector('span').textContent = txt; }

/** pick a starting quality level from the device */
function detectQuality() {
  const touch = Input.isTouch, mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4; let gpu = '';
  try { const gl = G.renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); if (ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)).toLowerCase(); } catch (e) { }
  const weak = /mali-4|mali-t|adreno \(tm\) [1-4]\d\d|powervr sgx|swiftshader|llvmpipe|intel\(r\) hd graphics [2-5]/.test(gpu);
  const strong = /rtx|radeon rx|geforce gtx 1[0-9]|apple m[1-9]|adreno \(tm\) 7[3-9]\d/.test(gpu);
  if (weak || mem <= 2) return 0;
  if (touch) return mem >= 8 && cores >= 8 ? 3 : mem >= 4 ? 2 : 1;
  return strong ? 5 : cores >= 8 ? 4 : 3;
}

function createSystems() {
  G.sky = new SkySystem(); G.particles = new Particles();
  G.magic = new Magic(); G.econ = new Economy(); G.mini = new Minigames(); G.phone = new Phone(); G.story = new Story(); G.sandbox = new Sandbox(); G.save = Save;
  G.crowd = new Crowd(); G.chars = new Characters(); G.vehicles = new Vehicles(); G.spawned = new Spawned(); G.world = new WorldMgr();
  G.ui = new UI(); G.player = new Player(); G.cam = new CameraCtl();
}

function applySettings() {
  const s = G.S.settings;
  Audio.vol.master = s.volume ?? 0.8; Audio.vol.music = s.music ?? 0.55; Audio.vol.sfx = s.sfx ?? 0.9; Audio.applyVolumes?.();
  G.camera.fov = s.fov || 70; G.camera.updateProjectionMatrix();
  if (G.cam && s.camMode) G.cam.mode = s.camMode;
  G.ui.applyHudSettings();
}

function startGame(S, how) {
  G.S = S;
  let q = S.settings.quality; if (q === -1 || q === undefined || q === null) { q = detectQuality(); S.settings.autoMax = Math.min(9, q + 3); }
  Engine.applyQuality(q, true);
  createSystems(); applySettings();
  const P = S.player; const pos = P.pos && P.pos.every(Number.isFinite) ? new THREE.Vector3(P.pos[0], P.pos[1] + 0.3, P.pos[2]) : null;
  let dim = P.dim && P.dim !== 'custom' ? P.dim : 'earth';
  try { G.world.setDim(dim, { pos, yaw: P.yaw, layer: P.layer }); }
  catch (e) { console.error(e); G.world.setDim('earth', {}); dim = 'earth'; }
  if (S.mode === 'free') { S.econ.infinite = true; }
  G.started = true; G.ui.updateHud(true); G.ui.updateStory(); G.ui.refreshQuick(); Engine.resize();
  loading(false);
  if (how === 'episode') setTimeout(() => G.story.jump(S._jump | 0), 400);
  else if (S.mode === 'story') { if (how === 'new') setTimeout(() => G.story.start(), 400); else G.story.start(); }
  else if (how === 'new') { G.ui.banner('🧪 حالت آزاد (سندباکس)', 'پول بی‌نهایت • همه جادوها • دکمه 🧪 یا کلید Y برای منوی سندباکس'); }
  if (how !== 'new' && how !== 'episode') G.ui.toast(`خوش برگشتی! روز ${fa(S.world.day)} • قسمت ${fa(Math.min(93, S.story.ep + 1))}`);
  if (!localStorage.getItem('ldmfa_helped')) { setTimeout(() => G.ui.toast(Input.isTouch ? '❓ برای راهنمای کنترل‌ها دکمه ❓ بالای صفحه رو بزن' : '❓ کلیدها: WASD حرکت • Q جادو • F پرواز • E تعامل • Esc تنظیمات • دکمه ❓ راهنما', 7), 3500); try { localStorage.setItem('ldmfa_helped', '1'); } catch (e) { } }
  Save.write('auto', true);
}

window.__G = G; window.__E = Engine;
G.boot = {
  /** restart into a fresh game (reloads the page for a clean memory state) */
  newGame(mode = 'story', wipe = true) {
    G.started = false; if (wipe) Save.remove('auto');
    try { sessionStorage.setItem(BOOT_KEY, JSON.stringify({ act: 'new', mode })); } catch (e) { }
    location.reload();
  },
  load(slot) {
    G.started = false; try { sessionStorage.setItem(BOOT_KEY, JSON.stringify({ act: 'load', slot })); } catch (e) { }
    location.reload();
  },
  toTitle() { Save.auto(); G.started = false; try { sessionStorage.removeItem(BOOT_KEY); } catch (e) { } location.reload(); },
};

function pick(kind, slot) {
  loading(true, 'در حال ساختن دنیا... 🍲');
  setTimeout(() => {
    try {
      if (kind === 'continue') { const S = Save.read('auto'); if (S) return startGame(S, 'continue'); kind = 'story'; }
      if (kind === 'load') { const S = Save.read(slot); if (S) return startGame(S, 'load'); kind = 'story'; }
      if (kind === 'episode') { const S = Save.read('auto') || defaultState('story'); Object.defineProperty(S, '_jump', { value: slot, enumerable: false }); return startGame(S, 'episode'); }
      startGame(defaultState(kind === 'free' ? 'free' : 'story'), 'new');
    } catch (e) { console.error(e); fatal(e); }
  }, 60);
}

function fatal(e) { const f = $('fatal'); if (!f) return; f.style.display = 'flex'; f.querySelector('p').textContent = 'خطا: ' + (e?.message || e); loading(false); }

let last = performance.now(), errN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; last = now; if (!(dt > 0)) return; if (dt > 0.1) dt = 0.1; // delta clamp
  G.time += dt; G.frame++;
  if (!G.started) return;
  Input.update();
  try {
    if (G.dim.id !== 'voxel') for (let n = 1; n <= 9; n++) if (Input.pressed('digit' + n)) { const id = G.S.magic.quick[n - 1]; if (id) G.magic.cast(id); }
    G.player.update(dt); // moveBody sub-steps internally by travelled distance
    G.cam.update(dt); G.dim.update(dt);
    G.crowd.update(dt); G.chars.update(dt); G.vehicles.update(dt); G.spawned.update(dt);
    G.magic.update(dt); G.econ.update(dt); G.story.update(dt); G.world.update(dt);
    G.particles.update(dt); G.sky.update(dt); G.ui.update(dt); Save.update(dt);
    errN = 0;
  } catch (e) { console.error(e); if (++errN === 1) G.ui?.toast('⚠️ خطای کوچک: ' + e.message, 4); if (errN > 200) { errN = 0; } }
  Engine.render(); Engine.trackFps(dt);
  Input.endFrame();
}

function init() {
  try { Engine.init(); } catch (e) { return; }
  G.S = defaultState(); Engine.applyQuality(2, true);
  Input.init(G.renderer.domElement); Save.init(); document.body.classList.toggle('touch', !!Input.isTouch);
  addEventListener('error', e => console.error(e.error || e.message));
  document.addEventListener('gesturestart', e => e.preventDefault());
  // first user gesture unlocks audio
  const unlock = () => { Audio.init(); removeEventListener('pointerdown', unlock); }; addEventListener('pointerdown', unlock);
  loading(false);
  requestAnimationFrame(frame);
  let boot = null; try { boot = JSON.parse(sessionStorage.getItem(BOOT_KEY) || 'null'); sessionStorage.removeItem(BOOT_KEY); } catch (e) { }
  if (boot?.act === 'new') return pick(boot.mode);
  if (boot?.act === 'load') return pick('load', boot.slot);
  showTitle();
}
function showTitle() {
  // the UI class needs game systems, so the title screen is driven by a light standalone handler
  const t = $('title'); t.style.display = 'flex';
  const has = Save.has('auto'), info = Save.info('auto'), slots = [1, 2, 3].filter(n => Save.has(n));
  const tb = t.querySelector('.tbtns');
  const main = () => { tb.style.width = ''; tb.innerHTML = `${has ? `<button data-t="continue" class="big">▶️ ادامه بازی <small>روز ${fa(info?.day || 1)} • قسمت ${fa(Math.min(93, (info?.ep || 0) + 1))} از ۹۳</small></button>` : ''}<button data-t="story" class="big">📖 داستان جدید (۹۳ قسمت)</button><button data-t="eps" class="big">📚 انتخاب قسمت <small>هر ۹۳ قسمت باز است</small></button><button data-t="free" class="big">🧪 حالت آزاد (سندباکس)</button>${slots.length ? '<button data-t="load">💾 بارگذاری ذخیره‌ها</button>' : ''}<button data-t="help">❓ راهنما</button>`; };
  main();
  t.onclick = e => {
    const b = e.target.closest('button'); if (!b) return; Audio.init(); Audio.sfx('click'); const k = b.dataset.t;
    if (k === 'help') { const h = t.querySelector('.thelp'); h.style.display = h.style.display === 'block' ? 'none' : 'block'; return; }
    if (k === 'load') { tb.innerHTML = slots.map(n => { const i = Save.info(n) || {}; return `<button data-l="${n}" class="big">💾 خانه ${fa(n)} • روز ${fa(i.day || 1)} • قسمت ${fa((i.ep || 0) + 1)}</button>`; }).join('') + '<button data-t="back">بازگشت</button>'; return; }
    if (k === 'back') return main();
    if (k === 'eps') { tb.innerHTML = '<div class="eppick">' + CHAPTERS.map((c, ci) => { const eps = EPISODES.map((e, i) => [e, i]).filter(([e]) => e.chapter === ci); return eps.length ? `<div class="chap"><b>فصل ${fa(ci)}: ${esc(c)}</b><div class="eplist">${eps.map(([e, i]) => `<button class="ep" data-ep="${i}">🎬 ${fa(i + 1)}. ${esc(e.t)}</button>`).join('')}</div></div>` : ''; }).join('') + '</div><button data-t="back">بازگشت</button>'; tb.style.width = 'min(780px,94vw)'; return; }
    if (b.dataset.ep) { t.style.display = 'none'; return pick('episode', +b.dataset.ep); }
    if ((k === 'story' || k === 'free') && has) { if (!confirm('بازی جدید شروع بشه؟ ذخیره خودکار قبلی پاک می‌شه (خانه‌های ذخیره ۱ تا ۳ می‌مونن).')) return; Save.remove('auto'); }
    t.style.display = 'none';
    if (b.dataset.l) return pick('load', +b.dataset.l);
    pick(k);
  };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
