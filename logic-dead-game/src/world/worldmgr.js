// World manager: dimension switching with fade, game clock, weather cycle, random events
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { Engine } from '../core/engine.js';
import { fa, pick, rand } from '../core/util.js';
import { Overworld } from '../dims/overworld.js';
import { VoxelWorld } from '../dims/voxel.js';
import { Mars, Space, AlienPlanet } from '../dims/planets.js';
import { SkyLayers } from '../dims/skylayers.js';
import { ZeroWorld } from '../dims/zero.js';
import { HorrorWorld } from '../dims/horror.js';
import { CustomWorld } from '../dims/custom.js';

export const DIMS = {
  earth: { name: 'زمین (شهرها، جنگل، کوه، بیابان، دریا)', icon: '🌍', make: () => new Overworld() },
  voxel: { name: 'دنیای پیکسلی (بلوکی)', icon: '🟩', make: () => new VoxelWorld() },
  mars: { name: 'مریخ', icon: '🔴', make: () => new Mars() },
  space: { name: 'فضا و سیاره‌های خیالی', icon: '🪐', make: () => new Space() },
  alien: { name: 'شهر فضایی‌ها (سیاره زورگ)', icon: '👽', make: () => new AlienPlanet() },
  sky: { name: 'آسمان‌های چندلایه (تا آسمان ۹۰۰۰)', icon: '☁️', make: () => new SkyLayers() },
  zero: { name: 'دنیای صفر منطق', icon: '🌀', make: () => new ZeroWorld() },
  horror: { name: 'دنیای کارتونی ترسناک', icon: '👻', make: () => new HorrorWorld() },
};
// destinations in the other worlds (y is snapped to the ground after the world is built)
export const PLACES = [
  ['mars', 'mars_spawn', '🛬 محل فرود مریخ', 0, 2, -8], ['mars', 'mars_main', '🏛️ گنبد اصلی مریخ', 0, 2, 47], ['mars', 'mars_food', '🍽️ رستوران مریخی', -70, 2, 15], ['mars', 'mars_hotel', '🏨 هتل مریخی', 70, 2, 15], ['mars', 'mars_potato', '🥔 گلخانه سیب‌زمینی', -55, 2, -73], ['mars', 'mars_dance', '💃 آزمایشگاه رقص', 60, 2, -68], ['mars', 'mars_rocket', '🚀 موشک مریخ (سفر به فضا)', 48, 2, -14],
  ['space', 'space_station', '🛰️ ایستگاه فضایی', 0, 2.2, 0], ['space', 'space_mars', '🔴 کنار سیاره مریخ', -900, 100, -480], ['space', 'space_zorg', '👽 کنار سیاره زورگ', 900, 300, -640], ['space', 'space_candy', '🍭 کنار سیاره آب‌نباتی', -500, 500, 760], ['space', 'space_melon', '🍉 کنار سیاره هندوانه‌ای', 600, -200, 870], ['space', 'space_pot', '🍲 کنار سیاره قابلمه غول‌پیکر', 0, 700, -1060], ['space', 'space_ring', '🎵 کنار سیاره حلقه‌دار', -1300, -300, 470], ['space', 'space_pixel', '🟩 کنار سیاره مکعبی', 1300, -100, 490],
  ['alien', 'alien_city', '🛸 شهر فضایی‌ها', 0, 2, -10], ['alien', 'alien_tower', '🗼 برج فضایی', 0, 2, 44], ['alien', 'alien_food', '🍽️ رستوران فضایی', -26, 2, -8],
  ['zero', 'zero_start', '🌀 ورودی دنیای صفر منطق', 0, 2, -4], ['zero', 'zero_nora', '🏠 خانه وارونه نورا', 0, 2, 26],
  ['horror', 'horror_start', '🎃 ورودی دنیای ترسناک', 0, 2, -6], ['horror', 'horror_house', '🏚️ خانه جن‌زده', 0, 2, 56],
  ['voxel', 'voxel_spawn', '🟩 شروع دنیای پیکسلی', 8.5, 2, 8.5],
];
for (const [dim, id, name, x, y, z] of PLACES) G.pois[id] ||= { id, name, x, y, z, dim, snap: dim !== 'space' };
const RANDOM_EVENTS = [
  ['ufo', '🛸 یک بشقاب‌پرنده از بالای شهر رد شد!', () => { G.magic.cast('aliens', true, { quiet: true, force: true }); }],
  ['carRain', '🚗 خبر فوری: از آسمان ماشین می‌بارد!', () => G.magic.cast('carRain', true, { quiet: true, force: true })],
  ['snow', '❄️ برف ناگهانی در وسط تابستان!', () => G.magic.cast('snow', true, { quiet: true, force: true })],
  ['party', '🎉 مردم خودجوش جشن گرفتن!', () => G.magic.cast('danceAll', true, { quiet: true, force: true })],
  ['money', '💸 یک کامیون پول چپ کرد! همه خوشحالن!', () => G.magic.cast('moneyRain', true, { quiet: true, force: true })],
  ['fireworks', '🎆 آتش‌بازی بی‌دلیل! چون چرا که نه؟', () => G.magic.cast('fireworks', true, { quiet: true, force: true })],
  ['meteor', '☄️ شهاب‌سنگ‌های آب‌نباتی!', () => G.magic.cast('meteor', true, { quiet: true, force: true })],
  ['giant', '🗿 یک غول کارتونی از دور دست تکون داد!', () => { G.cam.shake(0.5); Audio.sfx('land', 2); }],
  ['fruit', '🍓 باران توت‌فرنگی و طالبی!', () => G.magic.cast('fruitRain', true, { quiet: true, force: true })],
  ['nora', '🌀 یک تکه از دنیای صفر منطق وارد شهر شد! همه برعکس راه می‌رن!', () => { G.crowd.npcs.forEach(n => { if (n.active) n.backwards = !n.backwards; }); }],
];

export class WorldMgr {
  constructor() { this.cache = {}; this.wT = rand(180, 300); this.evT = rand(90, 160); this.busy = false; }
  get dimName() { return DIMS[G.dim?.id]?.name || G.dim?.name || ''; }
  /** instant (no fade) dimension setup, used at boot */
  setDim(id, opt = {}) {
    const old = G.dim;
    if (old) { if (old.id === 'earth') { G.scene.remove(old.root); old.paused = true; } else { old.dispose(); G.scene.remove(old.root); } }
    let d;
    if (id === 'earth' && this.cache.earth) { d = this.cache.earth; G.scene.add(d.root); d.paused = false; }
    else { const def = DIMS[id]; d = id === 'custom' ? new CustomWorld(opt.cfg) : def.make(); if (opt.layer && d.setLayer) d.layerStart = opt.layer; G.dim = d; d.build(); if (id === 'earth') this.cache.earth = d; }
    G.dim = d; if (opt.layer && d.setLayer) d.setLayer(opt.layer, true);
    G.sky.setMode(d.skyMode || 'earth', d.skyOpt || {});
    G.crowd.attach(); G.chars.attach(); G.vehicles.attach(); G.spawned.attach(); G.particles.reattach(); G.magic.reattach();
    G.crowd.applyQuality();
    const pos = opt.pos || d.spawn;
    if (opt.snap && opt.pos && d.heightAt) { let h = d.heightAt(pos.x, pos.z); if (d.surf) h = d.surf(Math.floor(pos.x), Math.floor(pos.z)) + 0.6; if (h > -1000) pos.y = h + 0.6; } G.player.teleport(new THREE.Vector3(pos.x, pos.y + (opt.pos ? 0 : 0.5), pos.z), opt.yaw ?? d.spawnYaw);
    if (G.player.flying && !d.forceFly && id !== 'sky' && id !== 'space') { G.player.flying = false; G.ui.setFlyUI(false); }
    G.S.player.dim = id;
    Audio.setMusic(G.S.settings.musicOverride && id === 'earth' ? G.S.settings.musicOverride : d.music);
    Engine.setPixelMode(id === 'voxel' ? false : !!G.S.world.pixelView);
    G.ui.onDim?.(d); G.cam.snap();
    Events.emit('dim', id);
  }
  switchDim(id, opt = {}) {
    if (this.busy) return; if (G.dim?.id === id && !opt.layer && id !== 'custom') { if (opt.pos) G.player.teleport(opt.pos); return; }
    this.busy = true; G.ui.closeAll();
    G.ui.fade(() => { try { this.setDim(id, opt); G.ui.toast((DIMS[id]?.icon || '🌌') + ' ' + (id === 'custom' ? (opt.cfg?.name || 'دنیای جدید') : DIMS[id].name)); } catch (e) { console.error(e); G.ui.toast('خطا در سفر: ' + e.message); } this.busy = false; Audio.sfx('teleport'); });
  }
  travel(dim, poiId) {
    const q = G.pois[poiId]; const pos = q ? new THREE.Vector3(q.x, q.y + 0.5, q.z) : null;
    if (q?.snap && G.dim.id === dim && pos && G.dim.heightAt) { const h = G.dim.heightAt(pos.x, pos.z); if (h > -1000) pos.y = h + 0.6; }
    if (G.dim.id !== dim) this.switchDim(dim, { pos, snap: !!q?.snap }); else if (pos) { G.magic.fx(G.player.pos.clone(), 0xb388ff); G.player.teleport(pos); Audio.sfx('teleport'); G.magic.fx(pos.clone(), 0xb388ff); Events.emit('teleport'); }
  }
  enterSky() { const p = G.player.pos; this.switchDim('sky', { layer: 1, pos: new THREE.Vector3(p.x % 200, 0, p.z % 200) }); }
  createWorld(cfg) { (G.S.custom ||= []).push(cfg); if (G.S.custom.length > 12) G.S.custom.shift(); Events.emit('createWorld', cfg); this.switchDim('custom', { cfg }); }
  update(dt) {
    const W = G.S.world, sim = G.S.sim;
    if (!W.clockStop) { W.time += dt * (24 / 1200) * (sim.time ?? 1); if (W.time >= 24) { W.time -= 24; W.day++; Events.emit('newDay', W.day); } }
    // automatic weather changes on earth
    if (G.dim.id === 'earth' && G.S.settings.autoWeather) { this.wT -= dt; if (this.wT < 0) { this.wT = rand(200, 400); const w = pick(['clear', 'clear', 'clear', 'cloudy', 'rain', 'fog', 'snow', 'storm']); W.weather = w; } }
    if (W.weather === 'storm' && Math.random() < dt * 0.15) G.sky.strike();
    // random funny events (sandbox can toggle)
    if (sim.events !== false && G.dim.id === 'earth') { this.evT -= dt; if (this.evT < 0) { this.evT = rand(120, 240); this.randomEvent(); } }
    Audio.ambience?.((W.weather === 'rain' || W.weather === 'storm') && G.dim.id === 'earth' ? 1 : 0, G.dim.id === 'sky' || G.player.flying ? 1 : W.weather === 'storm' ? 0.7 : 0.15);
  }
  randomEvent(id) { const e = id ? RANDOM_EVENTS.find(e => e[0] === id) : pick(RANDOM_EVENTS); if (!e) return; G.ui.banner('📰 خبر فوری', e[1]); try { e[2](); } catch (er) { console.error(er); } Events.emit('randomEvent', e[0]); }
  get events() { return RANDOM_EVENTS; }
}
