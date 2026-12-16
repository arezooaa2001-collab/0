// Game hub: boot, main loop, modes (title / ship / foot / interior / cutscene / photo), ship & on-foot control,
// boarding & rowing ashore, interiors, environment, HUD feed, saving, Android integration.
// Gameplay systems (combat, treasure, fishing, quests, npcs, wildlife...) register in this.sys.
import * as THREE from 'three';
import { clamp, damp, wrapAngle, lerp } from '../core/util.js';
import { setAnisotropy } from '../core/textures.js';
import { shaderTime, windUniform } from '../core/materials.js';
import { Renderer, QUALITY_PRESETS } from '../fx/post.js';
import { EnvLight } from '../fx/envlight.js';
import { Sky } from '../env/sky.js';
import { Ocean } from '../env/ocean.js';
import { Weather } from '../env/weather.js';
import { Particles } from '../fx/particles.js';
import { Terrain } from '../world/terrain.js';
import { World } from '../world/world.js';
import { ISLANDS, SHIPS, TITLES, WEATHER_TYPES, ITEMS } from '../world/data.js';
import { Input } from './input.js';
import { CameraController } from './camera.js';
import { Ship } from './ship.js';
import { Player } from './player.js';
import { ShipModel } from '../models/ship.js';
import { Character, charRim } from '../models/character.js';
import { TouchUI } from '../ui/touch.js';
import { AudioSystem } from '../audio.js';
import { Market, Actions } from './actions.js';
import { newState, defaultShipData, readSlot, writeSlot, readPrefs, writePrefs, lastSlot, defaultSettings } from './state.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const SHORE_R_LAND = [6, 14, 26, 40, 56, 72], SHORE_R_SEA = [15, 30, 50, 80]; // beaches are wide and gentle: the waterline can be 50 m off
export const HERO_LOOK = { skin: 0xeab38f, hair: 0x4a2a14, hairStyle: 'messy', hat: 'tricorn', shirt: 0xf6f1e4, stripes: 0xd1442f, coat: 0x2f5fa8, pants: 0x6b4a2a, belt: 0x5a3820, scarf: 0xf2c230, boots: 0x3a2414 };

export class Game {
  constructor(opts = {}) {
    this.opts = opts; this.canvas = document.getElementById('game'); this.uiRoot = document.getElementById('ui');
    this.time = 0; this.frame = 0; this.paused = false; this.mode = 'loading'; this.sys = {}; this.systemList = [];
    this.inInterior = false; this.underwater = false; this.hudTimer = 0; this.autosaveT = 60; this.slot = 'auto';
    this.fpsAvg = 60; this.dayPrev = 9; this.cutscene = null; this.abortRide = null;
    // locks never go below 0: a transition that was cut short by cancelTransient may still release its lock later
    let locks = 0; Object.defineProperty(this, 'locks', { get: () => locks, set: (v) => { locks = Math.max(0, v | 0); }, enumerable: true }); this.boat = null; this.dinghy = null; this.nightMats = [];
  }

  async init(progress = () => {}) {
    const step = async (p, label) => { progress(p, label); await tick(); };
    const prefs = readPrefs(); this.state = newState(); if (prefs?.settings) this.state.settings = { ...defaultSettings(), ...prefs.settings };
    await step(0.04, 'آماده کردن بوم نقاشی...');
    this.renderer = new Renderer(this.canvas); setAnisotropy(Math.min(8, this.renderer.maxAnisotropy));
    this.scene = new THREE.Scene(); this.outdoorScene = this.scene;
    this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.25, 6000); this.camera.position.set(0, 30, 120);
    this.renderer.setup(this.scene, this.camera);
    this.quality = this.renderer.q; this.renderer.onQuality = (q) => this.applyQualityPreset(q);
    // pick the saved quality before anything is built (vegetation density etc. are read at build time)
    this.renderer.setQuality(this.state.settings.quality || 'auto'); this.quality = this.renderer.q;
    await step(0.08, 'شکل دادن جزیره‌ها...');
    this.islands = ISLANDS.map((i) => ({ ...i }));
    this.terrain = new Terrain(this.islands);
    this.opts.planWorld?.(this.terrain, this.islands);
    this.terrain.precompute();
    await step(0.28, 'پر کردن دریا...');
    this.terrain.buildDepthTexture(1024);
    await step(0.36, 'رنگ‌آمیزی آسمان...');
    this.sky = new Sky(this.scene); this.sky.hour = 9;
    this.ocean = new Ocean(this.scene, this.terrain, this.quality.ocean);
    this.renderer.attachEnv(new EnvLight(this)); // sky lighting & reflections (medium+), rain wetness
    this.particles = new Particles(this.scene);
    this.applyQualityPreset(this.quality); // sun shadow size, ocean grid, particle budget for the chosen preset
    await step(0.46, 'ساختن خشکی‌ها...');
    this.world = new World(this);
    this.weather = new Weather(this);
    this.audio = new AudioSystem(); this.applyAudioSettings();
    // positional helper: play(name, { pos, vol }) -> distance attenuation + stereo pan from the camera
    const rawPlay = this.audio.play.bind(this.audio); const _r = new THREE.Vector3();
    this.audio.play = (name, o) => {
      if (!o || (!o.pos && o.vol === undefined)) return rawPlay(name, o);
      const q = { ...o }; if (o.vol !== undefined) q.volume = o.vol;
      if (o.pos) { const c = this.camera.position; const dx = o.pos.x - c.x, dy = (o.pos.y || 0) - c.y, dz = o.pos.z - c.z; const d = Math.hypot(dx, dy, dz); q.distance = d; _r.setFromMatrixColumn(this.camera.matrixWorld, 0); q.pan = d > 0.5 ? clamp((dx * _r.x + dz * _r.z) / d, -1, 1) * 0.8 : 0; }
      return rawPlay(name, q);
    };
    this.input = new Input(this.canvas);
    this.cameraCtl = new CameraController(this.camera, this);
    this.touch = new TouchUI(this.uiRoot, this.input, { vibrate: (ms) => this.vibrate(ms), layout: this.state.settings.layout });
    this.outdoorSpace = { colliders: this.world.colliders, terrain: this.terrain, ocean: this.ocean, surface: 'wood', bounds: (p) => { const d = Math.hypot(p.x, p.z); if (d > 2350) { p.x *= 2350 / d; p.z *= 2350 / d; } } };
    this.space = this.outdoorSpace;
    // construct gameplay systems early (world setup places NPCs); init() runs later
    for (const S of this.opts.systems || []) { const s = new S(this); this.sys[s.name] = s; this.systemList.push(s); }
    await step(0.55, 'تزئین جزیره‌ها...');
    if (this.opts.decorate) { this.world.setDecorator((isl) => this.opts.decorate(this, isl)); await this.opts.setupWorld?.(this, step); }
    await step(0.72, 'ساختن کشتی...');
    this.player = new Player(this, HERO_LOOK); this.scene.add(this.player.group);
    this.spawnPlayerShip(this.state.ship);
    this.market = new Market(this); this.actions = new Actions(this);
    // UI
    const U = this.opts.ui || {};
    this.ui = {};
    if (U.HUD) this.ui.hud = new U.HUD(this.uiRoot, this);
    if (U.MapView) this.ui.map = new U.MapView(this.uiRoot, this);
    if (U.Dialog) this.ui.dialog = new U.Dialog(this.uiRoot, this);
    if (U.Menus) this.ui.menus = new U.Menus(this.uiRoot, this);
    await step(0.8, 'بیدار کردن ملوان‌ها...');
    for (const s of this.systemList) await s.init?.(step);
    this.bindInput(); this.bindPlatform();
    this.applySettings();
    // build every island now, behind the loading bar, instead of mid-voyage (each one used to cost a 50–200 ms hitch)
    await this.prebuildWorld(step);
    await step(0.95, 'آماده‌ی دریانوردی!');
    // initial placement (title backdrop) — ship moored at the port
    this.resetToPort(true);
    this.world.decorateNear(this.player.pos.x, this.player.pos.z, 500);
    this.mode = 'title'; this.touch.setMode('none'); this.ui.hud?.setVisible?.(false);
    window.__game = this;
  }

  async prebuildWorld(step) {
    const W = this.world; if (!W.decorFn) return;
    const todo = this.islands.filter((i) => !W.decorated.has(i.id)); let n = 0, t0 = performance.now();
    for (const isl of todo) {
      W.decorated.add(isl.id); try { W.decorFn(isl); } catch (e) { console.error('decor', isl.id, e); }
      n++; if (performance.now() - t0 > 120) { t0 = performance.now(); await step(0.8 + 0.1 * n / todo.length, 'تزئین جزیره‌ها... ' + n + '/' + todo.length); }
    }
    await step(0.91, 'آماده کردن رنگ‌ها و نورها...');
    await this.precompile(); this.compiledFor = this.pipelineKey(this.quality);
  }
  // shaders differ with post-processing on/off (tone mapping in the material or not) and shadows on/off
  pipelineKey(q) { return (q?.post ? 'p' : 'd') + (q?.shadows > 0 ? 's' : 'n'); }
  // compile every material in the outdoor scene during loading so nothing compiles (and freezes) the first time it is seen
  async precompile() {
    // (three's compile() walks hidden objects too, and takes lights from the visible ones only — as in a real frame)
    const r = this.renderer.renderer; let p = null;
    // compile for the target the frame really goes to (the post-processing buffer → no tone mapping in the material)
    const prevRT = r.getRenderTarget(); const comp = this.renderer.composer; if (comp) r.setRenderTarget(comp.readBuffer);
    try { p = r.compileAsync ? r.compileAsync(this.scene, this.camera) : (r.compile(this.scene, this.camera), null); } catch (e) { console.warn('precompile', e); }
    r.setRenderTarget(prevRT);
    if (p) { try { await Promise.race([p, new Promise((res) => setTimeout(res, 15000))]); } catch (e) { console.warn('precompile', e); } }
  }

  // ---------- setup helpers ----------
  addSystem(s) { this.sys[s.name] = s; this.systemList.push(s); }
  spawnPlayerShip(type, at = null) {
    const prev = this.ship; const d = this.state.ships[type] || (this.state.ships[type] = defaultShipData(type));
    const pos = at || (prev ? { x: prev.pos.x, z: prev.pos.z, heading: prev.heading } : { x: 0, z: 0, heading: 0 });
    if (prev) { if (this.player.group.parent === prev.model.root) this.scene.add(this.player.group); prev.remove(); }
    this.ship = new Ship(this, type, d.custom, { player: true, x: pos.x, z: pos.z, heading: pos.heading, upgrades: d.upgrades, hp: d.hp, reloadTime: this.reloadTime() });
    this.ship.hp = Math.min(this.ship.maxHp, d.hp ?? this.ship.maxHp); this.ship.anchored = true; this.ship.sailLevel = 0; this.ship.sailTarget = 0;
    this.state.ship = type;
    if (prev && this.mode === 'ship') this.attachPlayerToHelm();
    this.sys.pets?.attach?.(this.ship);
    return this.ship;
  }
  reloadTime() { const g = this.state.crew.find((c) => c.role === 'gunner'); return 2.8 * (1 - 0.08 * (this.state.ships[this.state.ship]?.upgrades.cannons || 0)) * (g ? 1 - 0.06 * g.level : 1); }
  port() { return this.world.portInfo || null; }
  resetToPort(atStart = false) {
    const P = this.port();
    const pier = P ? P.mooring : { x: 0, z: 150, heading: Math.PI };
    this.ship.pos.set(pier.x, 0, pier.z); this.ship.heading = pier.heading; this.ship.speed = 0; this.ship.anchored = true; this.ship.sailTarget = 0; this.ship.sailLevel = 0;
    const sp = P ? P.spawn : { x: 0, y: 2, z: 205, heading: Math.PI };
    this.detachPlayer(); this.player.setPos(sp.x, sp.y ?? this.terrain.heightAt(sp.x, sp.z), sp.z, sp.heading);
    this.mode = atStart ? this.mode : 'foot';
    this.cameraCtl.snapBehind(sp.heading, 0.32);
  }

  applyQualityPreset(q) {
    this.quality = q;
    // a quality picked in the settings that switches post-processing or shadows needs every shader again: build them all
    // now, in one go behind the settings menu (after the renderer has rebuilt its pipeline), not one hitch per object later
    const key = this.pipelineKey(q);
    if (this.compiledFor && key !== this.compiledFor && !this.inInterior) { this.compiledFor = key; setTimeout(() => { if (this.pipelineKey(this.quality) === key && !this.inInterior) this.precompile(); }, 60); }
    if (this.sky) { const s = this.sky.sun; s.castShadow = q.shadows > 0; if (q.shadows > 0 && s.shadow.mapSize.x !== q.shadows) { s.shadow.mapSize.set(q.shadows, q.shadows); s.shadow.map?.dispose(); s.shadow.map = null; } }
    this.ocean?.setResolution?.(q.ocean); this.particles?.setScale(q.particles);
    this.camera.far = Math.max(2600, q.viewDist * 2.4); this.camera.updateProjectionMatrix();
  }
  applyAudioSettings() { const s = this.state.settings; const a = this.audio; if (!a) return; a.setMasterVolume(s.master); a.setMusicVolume(s.music); a.setSfxVolume(s.sfx); a.setMuted(s.muted); }
  applySettings() {
    const s = this.state.settings;
    this.renderer.setQuality(s.quality); this.renderer.setDynamicResolution(s.dynRes !== false); this.renderer.setTargetFps(s.fpsCap === 30 ? 30 : 60); this.applyAudioSettings();
    this.cameraCtl.sens = s.sens; this.cameraCtl.invertY = s.invertY;
    this.uiRoot.style.setProperty('--btn-alpha', s.btnAlpha);
    if (s.layout) { this.touch.layout = { ...this.touch.layout, ...s.layout }; this.touch.applyAll?.(); }
    writePrefs({ settings: s });
  }
  setSetting(key, value) { if (key === 'fpsCap30') { key = 'fpsCap'; value = value ? 30 : 0; } this.state.settings[key] = value; this.applySettings(); return { ok: true }; }
  vibrate(ms = 12) { if (!this.state?.settings.vibrate) return; try { if (window.AndroidBridge?.vibrate) window.AndroidBridge.vibrate(ms); else navigator.vibrate?.(ms); } catch { /* ignore */ } }

  bindInput() {
    const I = this.input;
    I.onPress = (a) => {
      this.audio.unlock?.();
      if (a === 'menu') { this.toggleMenu(); return; }
      if (this.mode === 'title') return;
      if (a === 'map') { this.ui.map?.isOpen ? this.ui.map.close() : this.ui.map?.open(); return; }
      if (a === 'photo') { if (!this.ui.menus?.isOpen() && this.mode !== 'cutscene') this.ui.menus?.open('photo'); return; } // the photo key works from play, not over a menu
    };
    const unlock = () => { this.audio.unlock?.(); };
    addEventListener('pointerdown', unlock, { passive: true }); addEventListener('keydown', unlock);
    addEventListener('resize', () => this.renderer.resize());
  }
  bindPlatform() {
    window.onAndroidBack = () => {
      const m = this.ui.menus; if (this.ui.dialog?.isOpen) { this.ui.dialog.close?.(); return true; }
      if (this.ui.map?.isOpen) { this.ui.map.close(); return true; }
      if (m?.isOpen()) { if (m.current === 'title') return true; m.back(); return true; }
      if (this.mode === 'cutscene' && this.skipCutscene()) return true; // a skippable cutscene or ride keeps playing behind a menu: back skips it instead
      if (this.mode !== 'title') m?.open('pause'); return true;
    };
    window.onAndroidPause = () => { this.audio.suspend?.(); if (this.mode !== 'title' && this.mode !== 'loading') this.save('auto'); };
    window.onAndroidResume = () => { this.audio.resume?.(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) window.onAndroidPause(); else window.onAndroidResume(); });
  }
  toggleMenu() { const m = this.ui.menus; if (!m || this.mode === 'title') return; if (m.isOpen()) m.back(); else if (this.mode !== 'cutscene' || !this.skipCutscene()) m.open('pause'); }
  skipCutscene() { const f = this.ui.dialog?.onSkip; if (!f) return false; this.audio.play('click'); f(); return true; }
  pause(on) { this.paused = !!on; if (on) this.input.clear(); }

  // ---------- new game / save / load ----------
  // end anything mid-animation that would otherwise finish into a freshly loaded / new game
  // (row-boat trip teleporting the player, a chest reveal paying out into another save...)
  cancelTransient() {
    if (this.rowing) { this.rowing = null; if (this.boat) this.boat.group.parent?.remove(this.boat.group); this.detachPlayer(); this.locks = Math.max(0, this.locks - 1); }
    for (const s of this.systemList) { try { s.cancel?.(); } catch (e) { console.warn('cancel', s.name, e); } }
    if (this.abortRide) { const f = this.abortRide; this.abortRide = null; try { f(); } catch (e) { console.warn('ride', e); } } // a region ride (Ferris wheel, zipline...)
    this.cutscene = null; if (this.cameraCtl) this.cameraCtl.cinematic = null;
    this.locks = 0; // nothing that held a lock (a ride, a transition) carries on into the new game
    this.ui.dialog?.cutscene?.(false); // letterbox off: it hides the HUD and touch controls
    this.ui.dialog?.close?.(); // a conversation (a quest turn-in, a merchant's shop) must not carry on into the loaded / new game
    if (this.player?.action) { this.player.action = null; this.player.actionT = 0; }
  }
  newGame({ name, parrotName }) {
    this.cancelTransient();
    const settings = this.state.settings; this.state = newState(name || 'ناخدا', parrotName || 'پیکو'); this.state.settings = settings;
    this.spawnPlayerShip('sloop'); this.resetToPort(); this.sky.hour = 9; this.weather.set('sunny', true);
    for (const s of this.systemList) s.reset?.();
    this.startPlay(true);
    return { ok: true };
  }
  continueGame() { const s = lastSlot(); if (s === null) return { ok: false, msg: 'ذخیره‌ای پیدا نشد' }; return this.load(s); }
  startPlay(isNew) {
    this.mode = this.mode === 'ship' ? 'ship' : 'foot'; this.paused = false; this.ui.menus?.close(); this.ui.hud?.setVisible?.(true);
    this.touch.setMode(this.mode === 'ship' ? 'ship' : 'foot');
    for (const s of this.systemList) s.onStart?.(isNew);
    this.pickMusic(0, true);
  }
  snapshot() {
    const S = this.state; const sh = this.ship;
    S.ships[S.ship].hp = Math.round(sh.hp);
    S.world = { hour: this.sky.hour, day: S.world.day || 1, weather: this.weather.type };
    S.pos = { mode: this.mode === 'interior' ? 'foot' : this.mode === 'ship' ? 'ship' : 'foot', x: this.inInterior ? this.interiorReturn.x : this.player.pos.x, y: this.inInterior ? this.interiorReturn.y : this.player.pos.y, z: this.inInterior ? this.interiorReturn.z : this.player.pos.z, heading: this.player.heading, shipX: sh.pos.x, shipZ: sh.pos.z, shipHeading: sh.heading, anchored: sh.anchored, dinghy: this.dinghy ? { x: this.dinghy.x, z: this.dinghy.z } : null };
    for (const s of this.systemList) s.save?.(S);
    S.savedAt = Date.now();
    return S;
  }
  save(slot = 'auto') {
    if (this.mode === 'title' || this.mode === 'loading') return { ok: false, msg: 'هنوز بازی شروع نشده' };
    if (this.mode === 'cutscene' || this.sys.combat?.inBattle?.()) { if (slot !== 'auto') return { ok: false, msg: 'الان نمی‌شه ذخیره کرد' }; return { ok: false }; }
    writeSlot(slot, this.snapshot()); this.slot = slot;
    return { ok: true, msg: 'بازی ذخیره شد' };
  }
  load(slot) {
    const S = readSlot(slot); if (!S) return { ok: false, msg: 'این خانه خالی است' };
    this.cancelTransient();
    S.settings = this.state.settings; this.state = S; this.slot = slot;
    if (this.inInterior) this.exitInterior(true);
    this.spawnPlayerShip(S.ship, { x: S.pos.shipX ?? 0, z: S.pos.shipZ ?? 150, heading: S.pos.shipHeading || 0 });
    this.ship.anchored = S.pos.anchored ?? true;
    this.sky.hour = S.world.hour ?? 9; this.weather.set(S.world.weather || 'sunny', true);
    for (const s of this.systemList) s.load?.(S);
    if (S.pos.dinghy) this.placeDinghy(S.pos.dinghy.x, S.pos.dinghy.z); else this.removeDinghy();
    if (S.pos.mode === 'ship') { this.mode = 'ship'; this.attachPlayerToHelm(); this.cameraCtl.snapBehind(this.ship.heading, 0.3); }
    else if (!Number.isFinite(S.pos.x) || !Number.isFinite(S.pos.z) || (!S.pos.x && !S.pos.z)) { this.resetToPort(); this.mode = 'foot'; } // damaged position: back to port, not into the sea
    else { this.mode = 'foot'; this.detachPlayer(); const y = Number.isFinite(S.pos.y) ? Math.max(S.pos.y, this.terrain.heightAt(S.pos.x, S.pos.z) - 1) : this.terrain.heightAt(S.pos.x, S.pos.z); this.player.setPos(S.pos.x, y, S.pos.z, S.pos.heading || 0); this.cameraCtl.snapBehind(S.pos.heading || 0, 0.3); }
    this.world.decorateNear(this.player.pos.x, this.player.pos.z, 500);
    this.startPlay(false);
    return { ok: true, msg: 'بازی بارگذاری شد' };
  }

  // ---------- progression ----------
  xpForLevel(l) { return 120 + (l - 1) * 70; }
  addXP(n) {
    const S = this.state; S.xp += Math.round(n); let up = false;
    while (S.xp >= this.xpForLevel(S.level)) { S.xp -= this.xpForLevel(S.level); S.level++; up = true; }
    if (up) {
      const t = this.title(); this.audio.play('levelUp'); this.ui.hud?.banner(`سطح ${faN(S.level)}!`, t);
      this.particles.fireworks?.(_v.copy(this.player.group.getWorldPosition(_v)).add(_v2.set(0, 3, 0)));
      this.sys.progress?.onLevel?.(S.level);
    }
  }
  title() { let t = TITLES[0].name; for (const x of TITLES) if (this.state.level >= x.level) t = x.name; return t; }
  addGold(n, toast = true) { const S = this.state; S.gold = Math.max(0, S.gold + Math.round(n)); if (n > 0) S.stats.earned += n; if (toast && n) this.ui.hud?.toast(`${n > 0 ? '+' : ''}${faN(n)} 🪙`, n > 0 ? 'gold' : 'red'); if (n > 0) this.audio.play(n > 50 ? 'coins' : 'coin'); }
  cargoUsed() { let n = 0; for (const [id, c] of Object.entries(this.state.inv)) { const it = ITEMS[id]; if (!it || it.kind === 'quest' || it.gadget) continue; n += c; } return n; }
  cargoMax() { const t = this.state.ship; return SHIPS[t].cargo + 10 * (this.state.ships[t].upgrades.hold || 0); }
  addItem(id, n = 1, toast = true) {
    const it = ITEMS[id]; if (!it) return false;
    // museum-grade finds (one-time chests, the temple altar) and gadgets are never thrown away: they may overfill the hold
    if (it.kind !== 'quest' && !it.museum && !it.gadget && this.cargoUsed() + n > this.cargoMax()) { this.ui.hud?.toast('انبار کشتی پر است! 📦', 'red'); this.audio.play('error'); return false; }
    this.state.inv[id] = (this.state.inv[id] || 0) + n; if (toast) this.ui.hud?.toast(`${it.icon} ${it.name} ${n > 1 ? '×' + faN(n) : ''}`, it.rarity >= 3 ? 'gold' : 'green');
    this.sys.quests?.onItem?.(id, n); return true;
  }
  removeItem(id, n = 1) { const c = this.state.inv[id] || 0; if (c < n) return false; if (c - n <= 0) delete this.state.inv[id]; else this.state.inv[id] = c - n; return true; }
  stat(k, n = 1) { this.state.stats[k] = (this.state.stats[k] || 0) + n; this.sys.progress?.check?.(); }
  toast(t, k) { this.ui.hud?.toast(t, k); }
  say(text, dur) { this.ui.hud?.parrot(text.replace('{name}', this.state.name).replace('{parrot}', this.state.parrotName), dur); this.sys.pets?.talk?.(dur || 4); this.audio.play('parrotTalk'); }

  // ---------- player attach / detach ----------
  attachPlayerToHelm() {
    const m = this.ship.model; const p = this.player; m.root.add(p.group);
    const hp = m.helmPos || new THREE.Vector3(0, m.dm.deck, -m.length * 0.3);
    p.group.position.copy(hp); p.group.rotation.set(0, 0, 0); p.char.play('steer'); p.state = 'ship';
  }
  detachPlayer() { const p = this.player; if (p.group.parent !== this.scene) { this.scene.add(p.group); } p.group.rotation.set(0, p.heading, 0); if (p.state === 'ship') p.state = 'ground'; }
  boardShip(fromPier = false) {
    if (this.mode === 'ship') return;
    const done = () => { this.removeDinghy(); this.mode = 'ship'; this.attachPlayerToHelm(); this.touch.setMode('ship'); this.cameraCtl.snapBehind(this.ship.heading, 0.32); this.audio.play('ladder'); this.pickMusic(0, true); this.sys.quests?.onEvent?.('board'); };
    if (fromPier || this.player.state === 'swim') { this.ui.dialog?.fade ? this.ui.dialog.fade(true, 0.35).then(() => { done(); this.ui.dialog.fade(false, 0.45); }) : done(); return; }
    // row back from the dinghy
    this.rowTo(this.dinghy ? { x: this.dinghy.x, z: this.dinghy.z } : this.player.pos, this.shipSideWater(), () => done(), true);
  }
  shipSideWater() { const s = this.ship; const sx = Math.cos(s.heading), sz = -Math.sin(s.heading); const b = s.model.beam * 0.5 + 2.2; return { x: s.pos.x + sx * b, z: s.pos.z + sz * b }; }
  disembark() {
    if (this.mode !== 'ship' || this.locks) return;
    const s = this.ship; const P = this.port();
    if (Math.abs(s.speed) > 2.5) { this.toast('اول سرعت کشتی رو کم کن ⚓', 'red'); this.audio.play('error'); return; }
    // docked at a pier: walk straight off
    if (P) for (const pier of P.piers || []) {
      if (Math.hypot(s.pos.x - pier.x, s.pos.z - pier.z) < pier.r) { s.anchored = true; this.leaveShipTo(pier.step.x, pier.step.y, pier.step.z, pier.step.heading); return; }
    }
    const near = this.terrain.nearestIsland(s.pos.x, s.pos.z);
    if (!near.island || near.dist > 150 || (near.island.hidden && !near.island.revealed)) { this.toast('خشکی نزدیک نیست! به جزیره نزدیک‌تر شو 🏝️', 'red'); this.audio.play('error'); return; }
    const land = this.world.landingSpot(near.island, s.pos.x, s.pos.z);
    if (Math.hypot(land.x - s.pos.x, land.z - s.pos.z) > 190) { this.toast('ساحل خیلی دور است؛ نزدیک‌تر برو 🏝️', 'red'); return; }
    s.anchored = true; this.audio.play('anchor');
    this.rowTo(this.shipSideWater(), land.water, () => { this.placeDinghy(land.water.x, land.water.z); this.leaveShipTo(land.x, land.y, land.z, Math.atan2(land.dx, land.dz), true); }, false);
  }
  leaveShipTo(x, y, z, heading, noFade = false) {
    const go = () => { this.detachPlayer(); this.player.setPos(x, y, z, heading); this.mode = 'foot'; this.touch.setMode('foot'); this.cameraCtl.snapBehind(heading, 0.3); this.pickMusic(0, true); this.sys.quests?.onEvent?.('land', this.terrain.islandAt(x, z)?.id); this.world.decorateNear(x, z, 300); };
    if (noFade || !this.ui.dialog?.fade) { go(); return; }
    this.ui.dialog.fade(true, 0.3).then(() => { go(); this.ui.dialog.fade(false, 0.45); });
  }
  // little rowboat trip between ship and shore (visible, skippable)
  rowTo(from, to, onDone, toShip) {
    this.locks++; const prevMode = this.mode; this.mode = 'cutscene'; this.touch.setMode('none');
    if (!this.boat) { this.boat = new ShipModel('rowboat', { hull: 'natural' }); this.boat.group.scale.setScalar(0.8); }
    const b = this.boat; this.scene.add(b.group); this.detachPlayer(); b.root.add(this.player.group);
    this.player.group.position.set(0, 0.2, -0.6); this.player.group.rotation.set(0, 0, 0); this.player.char.play('row');
    const dist = Math.hypot(to.x - from.x, to.z - from.z); const dur = clamp(dist / 16, 2.2, 6); let t = 0;
    const heading = Math.atan2(to.x - from.x, to.z - from.z);
    this.audio.play('splash'); void prevMode;
    this.rowing = (dt) => {
      t += dt * (this.input.pressed.has('interact') || this.input.pressed.has('jump') ? 6 : 1);
      const u = clamp(t / dur, 0, 1); const e = u * u * (3 - 2 * u);
      const x = lerp(from.x, to.x, e), z = lerp(from.z, to.z, e); const y = this.ocean.heightAt(x, z) - 0.1;
      b.group.position.set(x, y, z); b.group.rotation.set(0, heading, 0); b.root.rotation.z = Math.sin(this.time * 2) * 0.05;
      b.update(dt, { sailLevel: 0, speed: 3, night: this.sky.night });
      if (b.oars) for (const o of b.oars) o.rotation.x = Math.sin(this.time * 7) * 0.6;
      this.player.char.update(dt, 0);
      if (Math.random() < dt * 6) this.particles.splash(_v.set(x + Math.cos(heading) * 1.2, y + 0.2, z - Math.sin(heading) * 1.2), 0.3);
      // camera follows from behind-side
      _v.set(x - Math.sin(heading) * 9 + Math.cos(heading) * 4, y + 5, z - Math.cos(heading) * 9 - Math.sin(heading) * 4);
      this.camera.position.lerp(_v, 1 - Math.exp(-dt * 4)); this.camera.lookAt(x, y + 1, z);
      if (u >= 1) { this.rowing = null; this.scene.remove(b.group); this.detachPlayer(); this.locks--; this.mode = 'foot'; onDone(); }
    };
    void toShip;
  }
  placeDinghy(x, z) {
    this.removeDinghy();
    const m = new ShipModel('rowboat', { hull: 'natural' }); m.group.scale.setScalar(0.8);
    const y = Math.max(this.terrain.heightAt(x, z), this.ocean.heightAt(x, z) - 0.1);
    const isl = this.terrain.islandAt(x, z); const heading = isl ? Math.atan2(isl.x - x, isl.z - z) : 0;
    m.group.position.set(x, y, z); m.group.rotation.y = heading; this.scene.add(m.group);
    const it = this.world.addInteract({ id: 'dinghy', x, y: Math.max(0.5, y), z, r: 4.5, dy: 6, label: 'بازگشت به کشتی با قایق', icon: '🚣', use: () => this.boardShip() });
    this.dinghy = { x, z, model: m, it };
  }
  removeDinghy() { if (!this.dinghy) return; this.scene.remove(this.dinghy.model.group); this.dinghy.model.dispose(); this.world.removeInteract(this.dinghy.it); this.dinghy = null; }

  // ---------- interiors ----------
  async enterInterior(id, doorPos) {
    const mgr = this.sys.interiors; if (!mgr || this.locks) return;
    this.locks++; this.audio.play('door');
    await this.ui.dialog?.fade?.(true, 0.35);
    const inter = mgr.get(id); if (!inter) { this.locks--; await this.ui.dialog?.fade?.(false, 0.3); return; }
    const dy = Number.isFinite(doorPos.y) ? doorPos.y : this.terrain.heightAt(doorPos.x, doorPos.z); // a door without a height must not put the player at NaN
    this.interiorReturn = { x: doorPos.x, y: dy, z: doorPos.z, heading: (doorPos.rot ?? 0) + Math.PI };
    this.inInterior = true; this.interior = inter; this.scene = inter.scene; this.renderer.setScene(inter.scene);
    inter.scene.add(this.player.group, this.particles.normal.mesh, this.particles.add.mesh); this.space = inter.space;
    const sp = inter.data.spawn; this.player.setPos(sp.x, sp.y, sp.z, sp.rot ?? Math.PI); this.cameraCtl.snapBehind(this.player.heading, 0.35);
    this.mode = 'interior'; this.touch.setMode('interior'); mgr.onEnter?.(inter);
    this.pickMusic(0, true); this.sys.quests?.onEvent?.('enter', id);
    await this.ui.dialog?.fade?.(false, 0.45); this.locks--;
  }
  async exitInterior(instant = false) {
    if (!this.inInterior) return; this.locks++; this.audio.play('door');
    if (!instant) await this.ui.dialog?.fade?.(true, 0.35);
    this.sys.interiors?.onExit?.(this.interior);
    this.inInterior = false; this.interior = null; this.scene = this.outdoorScene; this.renderer.setScene(this.outdoorScene); this.scene.add(this.player.group, this.particles.normal.mesh, this.particles.add.mesh);
    this.space = this.outdoorSpace; const r = this.interiorReturn; this.player.setPos(r.x, r.y, r.z, r.heading); this.cameraCtl.snapBehind(r.heading, 0.3);
    this.mode = 'foot'; this.touch.setMode('foot'); this.pickMusic(0, true);
    if (!instant) await this.ui.dialog?.fade?.(false, 0.45); this.locks--;
  }

  // ---------- main loop ----------
  start() {
    let last = performance.now();
    const loop = () => {
      requestAnimationFrame(loop);
      const now = performance.now(); const raw = (now - last) / 1000;
      // optional 30 fps cap (steadier on weak phones, saves battery): skip vsyncs that come too early
      if (this.state.settings.fpsCap === 30 && raw < 1 / 30 - 0.004) return;
      last = now; this.rawDt = raw; const dt = Math.min(raw, 0.05);
      try { this.update(dt); } catch (e) { console.error(e); this.errCount = (this.errCount || 0) + 1; }
    };
    requestAnimationFrame(loop);
  }
  musicFor() {
    if (this.mode === 'title') return 'menu';
    if (this.sys.combat?.boss?.()) return 'boss';
    if (this.sys.combat?.inBattle?.()) return 'battle';
    if (this.inInterior) return this.interior?.music || (this.interior?.id?.startsWith('cave') || this.interior?.id === 'temple' ? 'cave' : 'port');
    // hysteresis: thresholds depend on the current mood so the music never flips back and forth at a boundary
    const cur = this.audio?._mode;
    if (this.weather?.storm > (cur === 'storm' ? 0.42 : 0.6)) return 'storm';
    const p = this.mode === 'ship' ? this.ship.pos : this.player.pos;
    const isl = this.terrain.islandAt(p.x, p.z, 1.45);
    if (isl && (isl.type === 'port' || isl.type === 'port2' || isl.music === 'port') && Math.hypot(p.x - isl.x, p.z - isl.z) < isl.r * (cur === 'port' ? 1.6 : 1.35)) return 'port';
    if (this.sky.night > (cur === 'night' ? 0.45 : 0.6)) return 'night';
    return 'sail';
  }

  update(dt) {
    this.frame++; this.time += dt; this.fpsAvg = lerp(this.fpsAvg, 1 / Math.max(dt, 1e-3), 0.05);
    const I = this.input; const menusOpen = this.ui.menus?.isOpen?.() && this.ui.menus.current !== 'photo';
    const blocked = this.paused || menusOpen || this.ui.map?.isOpen || this.ui.dialog?.isOpen;
    const simDt = this.paused || menusOpen || this.ui.map?.isOpen ? 0 : dt;
    if (!this.paused) shaderTime.value += simDt;
    if (this.mode !== 'title' && simDt > 0) this.state.playTime += dt;
    if (this.photoMode && this.sys.photo) { this.sys.photo.updateCamera(dt); if (!this.noRender) this.renderer.render(0); I.endFrame(); return; }
    // camera look input (drag / pinch)
    const look = I.consumeLook(); if (!blocked) this.cameraCtl.input(look.dx, look.dy, look.zoom);
    if (I.pressed.has('camera') || I.pressed.has('cam')) { const m = this.cameraCtl.cycleMode(this.mode === 'ship'); this.toast('🎥 ' + ({ close: 'نزدیک', far: 'دور', top: 'دید بالا', helm: 'دید سکان' }[m]), 'info'); }
    const wind = this.weather.wind;
    Character.focus = this.mode === 'foot' || this.mode === 'interior' ? this.player.pos : null; Character.focusOwner = this.player.char;
    // --- mode logic ---
    if (this.rowing) this.rowing(dt);
    else if (this.mode === 'title') this.updateTitle(dt);
    else if (this.mode === 'cutscene') { this.cutscene?.(dt); }
    else if (!blocked) {
      if (this.mode === 'ship') this.updateShipMode(dt);
      else if (this.mode === 'foot' || this.mode === 'interior') this.updateFootMode(dt);
    } else if (this.mode === 'foot' || this.mode === 'interior') { this.player.char.update(dt * 0.5, 0); }
    // --- ships, systems ---
    if (simDt > 0) {
      const ctl = this.mode === 'ship' && !blocked ? this.shipCtl : { rudder: 0, sail: null };
      this.ship.physics(simDt, ctl || { rudder: 0 }, wind);
      if (this.mode === 'ship') { this.state.stats.distance += Math.abs(this.ship.speed) * simDt; this.player.char.steerAmt = this.ship.steer; this.player.char.update(simDt, 0); }
      for (const s of this.systemList) s.update?.(simDt);
      this.market.update(simDt);
      this.particles.update(simDt);
    }
    this.ship.sync(simDt, wind, this.sky.night);
    // --- environment ---
    const focus = this.focusPoint();
    if (!this.inInterior) {
      const prevHour = this.sky.hour;
      this.sky.update(simDt, focus, this.camera, _v2.set(wind.x, 0, wind.z), this.quality);
      if (this.sky.hour < prevHour) this.state.world.day = (this.state.world.day || 1) + 1;
      this.weather.update(simDt, focus, this.camera);
      this.ocean.update(simDt, this.camera, this.sky, this.weather);
      this.world.update(simDt, this.camera.position, this.quality.viewDist);
      windUniform.value.set(wind.x, 0, wind.z);
      // windows, lanterns & lamps glow at night
      const n = this.sky.night; if (Math.abs(n - (this._nightPrev ?? -1)) > 0.01) { this._nightPrev = n; for (const m of this.nightMats) { const d = m.userData.dayIntensity ?? 0, k = m.userData.nightIntensity ?? 1; m.emissiveIntensity = d + (k - d) * n; } charRim.value = 0.3 * (1 - n * 0.8); }
    } else { this.interior?.update?.(simDt); this.sys.interiors?.update?.(simDt); }
    // camera
    if (this.debugCam) { this.camera.position.copy(this.debugCam.pos); this.camera.lookAt(this.debugCam.look); }
    else if (this.mode !== 'cutscene' && !this.rowing && this.mode !== 'title') this.cameraCtl.update(dt, this.cameraCtx());
    else if (this.cameraCtl.cinematic) this.cameraCtl.update(dt, {});
    // underwater grade
    const under = !this.inInterior && this.camera.position.y < this.ocean.heightAt(this.camera.position.x, this.camera.position.z) - 0.05;
    if (under !== this.underwater) { this.underwater = under; this.audio.setAmbience({ underwater: under }); }
    this.renderer.setGrade?.({ uUnder: under ? 1 : 0 });
    this.renderer.setSun?.(this.inInterior || under ? null : this.sky, this.camera);
    this.updateAudio(dt);
    // autosave
    if (this.mode !== 'title' && this.mode !== 'cutscene') { this.autosaveT -= dt; if (this.autosaveT <= 0) { this.autosaveT = 75; this.save('auto'); } }
    // HUD
    this.hudTimer -= dt; if (this.ui.hud && this.mode !== 'title') { this.ui.hud.update(dt, this.hudInfo()); }
    if (!this.noRender) { this.renderer.render(dt); this.renderer.trackFps(this.rawDt ?? dt); }
    I.endFrame();
  }
  focusPoint() { if (this.mode === 'ship' || this.mode === 'title') return _v.copy(this.ship.pos); return _v.copy(this.player.pos); }
  cameraCtx() {
    if (this.mode === 'ship') {
      const s = this.ship; const eye = s.model.helmPos ? s.deckWorld(_v2.copy(s.model.helmPos).add(new THREE.Vector3(0, 1.75, -0.3))) : null;
      return { target: _v.set(s.pos.x, s.bob + s.model.dm.deck * 0.6, s.pos.z), heading: s.heading, isShip: true, size: s.model.length, moving: Math.abs(s.speed) > 1, eye, speed: s.speed };
    }
    const p = this.player; return { target: p.pos, heading: p.heading, isShip: false, size: 1, moving: p.speed > 0.6, under: p.state === 'dive', interior: this.inInterior, clampDist: this.interior?.clampDist, colliders: this.inInterior ? null : this.world.colliders, speed: p.speed * 0.4 };
  }

  // ---------- ship mode ----------
  updateShipMode(dt) {
    const I = this.input; const s = this.ship; const mv = I.move();
    let rudder = 0;
    const keyboard = I.held.has('left') || I.held.has('right') || I.held.has('up') || I.held.has('down');
    if (keyboard && !I.joy.active) {
      rudder = (I.held.has('left') ? 1 : 0) - (I.held.has('right') ? 1 : 0);
      if (I.pressed.has('up')) { s.anchored = false; s.sailTarget = Math.min(1, s.sailTarget + 0.5); this.audio.play('sailUnfurl'); }
      if (I.pressed.has('down')) { s.sailTarget = Math.max(0, s.sailTarget - 0.5); }
    } else if (mv.mag > 0.12) {
      const yaw = this.cameraCtl.yaw; const wx = -Math.cos(yaw) * mv.x + Math.sin(yaw) * mv.y, wz = Math.sin(yaw) * mv.x + Math.cos(yaw) * mv.y;
      const desired = Math.atan2(wx, wz); rudder = clamp(wrapAngle(desired - s.heading) * 1.7, -1, 1) * clamp(mv.mag * 1.3, 0, 1);
      if (s.sailTarget < 0.25 && mv.mag > 0.55 && !s.anchored) { s.sailTarget = 1; this.audio.play('sailUnfurl'); }
    }
    const reverse = !I.joy.active && I.held.has('down') && s.sailTarget === 0 && !s.anchored;
    if (I.pressed.has('sail')) { if (s.anchored) { s.anchored = false; this.audio.play('anchor'); } s.sailTarget = s.sailTarget > 0.3 ? 0 : 1; this.audio.play('sailUnfurl'); this.touch.setOn?.('sail', s.sailTarget > 0.3); }
    if (I.pressed.has('anchor')) { s.anchored = !s.anchored; if (s.anchored) s.sailTarget = 0; this.audio.play('anchor'); this.touch.setOn?.('anchor', s.anchored); this.toast(s.anchored ? '⚓ لنگر انداخته شد' : '⚓ لنگر بالا کشیده شد'); }
    if (I.pressed.has('disembark')) this.disembark();
    if (I.pressed.has('fireLeft')) this.sys.combat?.playerFire('left');
    if (I.pressed.has('fireRight')) this.sys.combat?.playerFire('right');
    if (I.pressed.has('space')) { const rel = wrapAngle(this.cameraCtl.yaw - s.heading); this.sys.combat?.playerFire(rel > 0 ? 'left' : 'right'); }
    if (I.pressed.has('ammo') || I.pressed.has('ammo1') || I.pressed.has('ammo2') || I.pressed.has('ammo3')) this.sys.combat?.cycleAmmo(I.pressed.has('ammo1') ? 'normal' : I.pressed.has('ammo2') ? 'chain' : I.pressed.has('ammo3') ? 'color' : null);
    if (I.pressed.has('fish')) this.sys.fishing?.toggle();
    if (I.pressed.has('interact')) { const it = this.shipInteract(); if (it) it.use(); }
    this.shipCtl = { rudder, sail: null, reverse };
    this.touch.setOn?.('sail', s.sailTarget > 0.3); this.touch.setOn?.('anchor', s.anchored);
    this.touch.setCooldown?.('fireLeft', 1 - s.reload.left / s.reloadTime); this.touch.setCooldown?.('fireRight', 1 - s.reload.right / s.reloadTime);
    const near = this.terrain.nearestIsland(s.pos.x, s.pos.z); this.touch.setGlow?.('disembark', near.dist < 140 && Math.abs(s.speed) < 2.5);
    const it = this.shipInteract(); this.ui.hud?.prompt(it ? it.label : null, it?.icon);
  }
  shipInteract() { return this.world.nearestInteract(this.ship.pos, 'ship'); }

  // ---------- on foot ----------
  updateFootMode(dt) {
    const I = this.input; const p = this.player; const mv = I.move();
    const yaw = this.cameraCtl.yaw; const mx = -Math.cos(yaw) * mv.x + Math.sin(yaw) * mv.y, mz = Math.sin(yaw) * mv.x + Math.cos(yaw) * mv.y;
    if (I.pressed.has('run') && I.joy.active !== undefined && this.input.usingTouch) { p.runToggle = !p.runToggle; this.touch.setOn?.('run', p.runToggle); }
    const swim = p.state === 'swim' || p.state === 'dive';
    const ctl = { mx, mz, run: I.held.has('run') && !this.input.usingTouch, jump: I.pressed.has('jump') || I.pressed.has('space'), dive: I.pressed.has('dive') || (swim && I.pressed.has('dig')) };
    if (this.sys.fishing?.active) { ctl.mx = ctl.mz = 0; ctl.jump = false; }
    p.update(dt, ctl);
    // touch mode follows swim state
    const tm = this.inInterior ? 'interior' : swim ? 'swim' : 'foot'; if (this.touch.mode !== tm) this.touch.setMode(tm);
    // interactions
    const list = this.inInterior ? this.interior.interactables : this.world.interactables;
    let it = this.world.nearestInteract(p.pos, swim ? 'swim' : 'foot', list);
    if (!it && !this.inInterior && swim && this.ship && Math.hypot(p.pos.x - this.ship.pos.x, p.pos.z - this.ship.pos.z) < this.ship.halfLen + 5) it = { label: 'بالا رفتن از نردبان کشتی', icon: '🪜', use: () => this.boardShip() };
    this.nearInteract = it;
    this.ui.hud?.prompt(it ? it.label : null, it?.icon); this.touch.setGlow?.('interact', !!it);
    if (I.pressed.has('interact') && it && !p.busy()) it.use(p);
    if (I.pressed.has('dig') && !swim) this.sys.treasure?.dig();
    if (I.pressed.has('sword')) this.sys.combat?.swordSwing();
    if (I.pressed.has('fish')) this.sys.fishing?.toggle();
    if (I.pressed.has('dance') && p.onGround && !p.busy()) { p.doAction('dance', 4); this.particles.notes?.(_v.copy(p.pos).add(_v2.set(0, 2, 0))); this.stat('dances'); this.sys.quests?.onEvent?.('dance'); }
    if (I.pressed.has('cheer') && p.onGround && !p.busy()) p.doAction('cheer', 2);
    if (I.pressed.has('disembark') && this.dinghy && Math.hypot(p.pos.x - this.dinghy.x, p.pos.z - this.dinghy.z) < 8) this.boardShip();
    this.touch.setOn?.('run', p.runToggle);
  }

  // ---------- title backdrop ----------
  updateTitle(dt) {
    const t = this.time * 0.035 + 2.2; const s = this.ship.pos; const r = 95;
    _v.set(s.x + 20 + Math.sin(t) * r, 26 + Math.sin(t * 0.7) * 5, s.z + 40 + Math.cos(t) * r);
    if (this.frame < 3) this.camera.position.copy(_v); else this.camera.position.lerp(_v, 1 - Math.exp(-dt * 2));
    this.camera.lookAt(s.x + 10, 6, s.z + 40);
    this.player.char.update(dt, 0);
  }

  // ---------- audio ambience ----------
  // the sounds of where you are: breakers where land meets sea, water along a moving hull, crickets on land at night,
  // sails flapping when the ship points into the wind (levels 0..1, sampled with updateAudio twice a second)
  shoreAudio(inside, p, port) {
    const out = this._shoreOut || (this._shoreOut = { hull: 0, surf: 0, night: 0, luff: 0, creak: 0 }); out.hull = out.surf = out.night = out.luff = 0;
    const w = this.weather; const ship = this.mode === 'ship'; const s = this.ship; out.creak = ship ? clamp(0.3 + Math.abs(s.speed) * 0.035 + w.storm * 0.4, 0, 1) : 0;
    if (inside) return out;
    const T = this.terrain; const px = p.x, pz = p.z; const h0 = T.heightAt(px, pz);
    // breakers: how far the nearest waterline is (on land: nearest sea; at sea: nearest land), probed on rings
    let surf = 0; const onLand = !ship && h0 > 0.2; const R = ship ? SHORE_R_SEA : SHORE_R_LAND;
    for (let j = 0; j < R.length && !surf; j++) {
      const r = R[j]; let hit = false;
      for (let i = 0; i < 8 && !hit; i++) { const a = i * 0.785398 + j * 0.39; const h = T.heightAt(px + Math.cos(a) * r, pz + Math.sin(a) * r); hit = onLand ? h < 0.1 : h > 0.5; }
      if (hit) surf = 1 - r / (R[R.length - 1] * 1.25);
    }
    if (ship) surf *= 0.8; else if (h0 > 6) surf *= 0.45; // up on a hill the breakers are further off
    if (port) surf *= 0.5; // the harbour is sheltered: quays, not breakers
    out.surf = clamp(surf * (1 + w.storm * 0.4), 0, 1);
    if (ship) {
      out.hull = clamp(Math.abs(s.speed) / 10, 0, 1);
      const wd = Math.atan2(w.wind.x, w.wind.z); const rel = Math.abs(wrapAngle(wd - s.heading)); const into = clamp((rel - 2.45) / 0.5, 0, 1);
      out.luff = clamp(s.sailLevel * into * (0.6 + w.wind.strength * 0.5) + (Math.abs(s.sailLevel - s.sailTarget) > 0.12 ? 0.35 : 0), 0, 1);
    } else if (h0 > 0.4 && w.snowZone < 0.5) out.night = clamp((this.sky.night - 0.45) * 3, 0, 1) * (port ? 0.35 : 1) * (1 - w.rain * 0.8);
    return out;
  }
  updateAudio(dt) {
    const a = this.audio; a.update?.(dt); this._ambT = (this._ambT || 0) - dt; if (this._ambT > 0) return; this._ambT = 0.5;
    const w = this.weather; const inside = this.inInterior; const p = this.focusPoint();
    const near = this.terrain.nearestIsland(p.x, p.z); const isl = near.island; const landD = near.dist;
    const port = isl && (isl.type === 'port' || isl.type === 'port2') && landD < 60;
    a.setAmbience({
      wind: inside ? 0.05 : clamp(0.25 + w.wind.strength * 0.4 + w.storm * 0.4, 0, 1), waves: inside ? 0 : clamp(0.5 + w.storm * 0.4 - (this.mode === 'foot' && landD < -30 ? 0.35 : 0), 0, 1),
      rain: inside ? 0 : w.rain * (w.snowZone > 0.5 ? 0 : 1), storm: inside ? 0 : w.storm, seagulls: inside ? 0 : clamp(1 - Math.max(0, landD) / 200, 0, 0.8) * (1 - this.sky.night),
      crowd: port && !inside && this.sky.night < 0.7 ? 0.5 : inside && this.interior?.id === 'tavern' ? 0.7 : 0,
      fire: inside && (this.interior?.id === 'tavern' || this.interior?.id === 'captain') ? 0.6 : 0, jungle: !inside && isl && (isl.type === 'jungle' || isl.type === 'monkey') && landD < 40 ? 0.7 : 0,
      ...this.shoreAudio(inside, p, port),
    });
    this.pickMusic(0.5);
  }
  // Switch the music mood only after the new mood has held for a moment (battles start fast, calm returns slowly).
  pickMusic(dt, now = false) {
    const a = this.audio; const m = this.musicFor(); const cur = a._mode;
    if (m === cur) { this._musicWant = null; return; }
    if (m !== this._musicWant) { this._musicWant = m; this._musicWantT = 0; }
    this._musicWantT += dt;
    const need = now || !cur || cur === 'none' || cur === 'menu' || m === 'boss' || m === 'menu' ? 0 : m === 'battle' ? 0.4 : (cur === 'battle' || cur === 'boss') ? 6 : 2.5;
    if (this._musicWantT >= need) { this._musicWant = null; a.setMusic(m); }
  }

  // ---------- HUD feed ----------
  // facades used by the menus
  get dailyRewards() { return this.sys.progress?.dailyTable?.(); }
  museumReward(id) { const it = ITEMS[id]; return it ? { gold: Math.round(it.value * 0.4), xp: Math.round(it.value * 0.6 + 30) } : null; }
  shipMaxHp() { return this.ship?.maxHp ? Math.round(this.ship.maxHp) : 0; }
  hudInfo() {
    const S = this.state; const s = this.ship; const p = this.player; const onShip = this.mode === 'ship';
    const pos = onShip ? s.pos : this.inInterior ? this.interiorReturn : p.pos;
    const info = this._info || (this._info = {});
    info.gold = S.gold; info.hp = s.hp; info.maxHp = s.maxHp; info.level = S.level; info.xpFrac = S.xp / this.xpForLevel(S.level); info.title = this.title();
    info.hour = this.sky.hour; info.timeLabel = this.sky.timeLabel?.() || ''; info.weather = this.weather.type;
    const cd = this.camera.getWorldDirection(_v2); info.viewYaw = Math.atan2(cd.x, cd.z);
    info.playerX = pos.x; info.playerZ = pos.z; info.playerHeading = onShip ? s.heading : p.heading; info.mode = this.inInterior ? 'interior' : this.mode === 'foot' ? (p.state === 'swim' || p.state === 'dive' ? 'swim' : 'foot') : this.mode;
    info.quest = this.sys.quests?.target?.() || (S.waypoint ? { title: 'نقطه‌ی انتخابی', x: S.waypoint.x, z: S.waypoint.z } : null);
    info.speed = Math.abs(s.speed) * 1.94; info.sail = s.sailLevel; info.anchored = s.anchored; info.ammoType = S.ammoType; info.ammo = S.ammo;
    info.reload = { left: 1 - s.reload.left / s.reloadTime, right: 1 - s.reload.right / s.reloadTime };
    info.boss = this.sys.combat?.bossInfo?.() || null; info.air = p.state === 'dive' ? p.air : null; info.dig = this.sys.treasure?.digProgress ?? null;
    const isl = this.terrain.islandAt(pos.x, pos.z, 1.2); info.islandName = isl && S.found[isl.id] ? isl.name : null;
    info.ships = [...(this.sys.combat?.mapShips?.() || []), ...(this.sys.seatraffic?.mapShips?.() || [])]; info.markers = this.mapMarkers();
    info.fps = S.settings.fps ? Math.round(this.fpsAvg) : null; info.quality = this.renderer.qualityKey;
    return info;
  }
  mapMarkers() { const out = []; for (const s of this.systemList) if (s.markers) out.push(...s.markers()); return out; }
  location() { const P = this.port(); const p = this.mode === 'ship' ? this.ship.pos : this.player.pos; let port = null; if (P) for (const q of P.ports || []) if (Math.hypot(p.x - q.x, p.z - q.z) < q.r) port = q.id; return { port, inside: this.inInterior ? this.interior.id : null, mode: this.mode }; }
  mapInfo() {
    const s = this.ship; const p = this.mode === 'ship' ? s.pos : this.inInterior ? this.interiorReturn : this.player.pos;
    return { player: { x: p.x, z: p.z, heading: this.mode === 'ship' ? s.heading : this.player.heading }, ship: { x: s.pos.x, z: s.pos.z, heading: s.heading }, ships: [...(this.sys.combat?.mapShips?.() || []), ...(this.sys.seatraffic?.mapShips?.() || [])], markers: this.mapMarkers(), quest: this.sys.quests?.target?.() || null, waypoint: this.state.waypoint };
  }
  questInfo() { return this.sys.quests?.questInfo() || { chapter: null, side: [] }; }
  portrait(id) { return this.sys.npcs?.portrait?.(id) || null; }
  weatherInfo() { return WEATHER_TYPES[this.weather.type]; }
  presetName(k) { return QUALITY_PRESETS[k]?.name; }
}
export function faN(n) { return String(Math.round(n)).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]); }
export { lerp, damp };
