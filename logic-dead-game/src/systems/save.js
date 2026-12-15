// Save system: autosave (every 30 s + on hide), 3 manual slots, deep-merge with defaults
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { fa } from '../core/util.js';

const KEY = 'ldmfa_v1_';
export function defaultState(mode = 'story') {
  return {
    v: 1, mode, created: Date.now(), saved: 0, playTime: 0,
    settings: { quality: -1, autoQuality: true, autoMax: 9, renderScale: 1, volume: 0.8, music: 0.55, sfx: 0.9, sens: 1, touchSens: 1, invertY: false, fov: 70, camMode: 'third', storyIntros: true, showFps: false, pointerLock: true, musicOverride: null, hudScale: 1, btnOpacity: 0.85, autoWeather: true },
    player: { form: 'pot', pixel: false, scale: 1, bodyguards: 0, magicOn: true, aura: false, phoneTheme: 'normal', dim: 'earth', pos: null, yaw: Math.PI, layer: 1,
      outfit: { skin: 0xf1c27d, shirt: 0xd32f2f, pants: 0x263238, shoes: 0x111111, hair: 0x2b1b10, hairStyle: 'short', hat: 'pot', hatColor: 0xc7ccd4, glasses: null, cape: null, style: 'casual', chain: false, gloves: false, potColor: 0xc7ccd4, potHat: null, potEnamel: false, potDots: false } },
    econ: { money: '250000', earned: '0', infinite: false },
    biz: { restaurant: 1, hotel: 1, factory: 1, miniFactories: 0 },
    cars: { owned: {} },
    flags: { dog: false },
    world: { time: 9, day: 1, weather: 'clear', cityStyle: 0, gold: {}, goldAll: false, goldRegions: [], damaged: {}, cleanCity: false, cleanSea: false, candyLand: false, freeze: false, gravityMul: 1, jumpMul: 1, speedBoost: 1, magicPower: 1, partyMode: false, peopleScale: 1, wizardHouses: false, carField: null, pixelView: false, clockStop: false, slowmo: false, shieldAll: false, monstersFriendly: false, lightsAll: false },
    sim: { gravity: 1, time: 1, npcSpeed: 1, carSpeed: 1, playerSpeed: 1, npcDensity: 1, events: true },
    stats: { population: '8000000000', wizards: '0', carsSpawned: '0', spells: 0, built: 0 },
    story: { ep: 0, prog: [], started: {}, sideActive: null, sideProg: [], sideDone: {} },
    magic: { quick: ['car', 'house', 'grow', 'shrink', 'fireworks', 'goldNear', 'danceAll', 'blink', 'moneyRain'], used: {} },
    spawned: [], spawnedCars: [], feed: [], party: null, buff: null,
    voxel: { seed: 1337, edits: {}, inv: {}, tools: {}, armor: null, hot: [] },
    custom: [], scenarios: [],
  };
}
function merge(d, s) {
  if (s === undefined || s === null) return d;
  if (Array.isArray(d) || typeof d !== 'object' || d === null) return s;
  const o = { ...d }; for (const k in s) o[k] = (k in d) && typeof d[k] === 'object' && d[k] !== null && !Array.isArray(d[k]) ? merge(d[k], s[k]) : s[k]; return o;
}
export const Save = {
  key(slot) { return KEY + slot; },
  has(slot = 'auto') { try { return !!localStorage.getItem(this.key(slot)); } catch (e) { return false; } },
  info(slot) { try { const s = JSON.parse(localStorage.getItem(this.key(slot)) || 'null'); if (!s) return null; return { saved: s.saved, ep: s.story?.ep || 0, mode: s.mode, day: s.world?.day || 1, money: s.econ?.money }; } catch (e) { return null; } },
  snapshot() {
    const S = G.S; S.saved = Date.now();
    if (G.player) { const p = G.player; S.player.pos = [p.pos.x, p.pos.y, p.pos.z]; S.player.yaw = p.yaw; S.player.dim = G.dim?.id === 'custom' ? 'earth' : G.dim?.id || 'earth'; S.player.layer = G.dim?.layer || 1; if (G.dim?.id === 'custom') S.player.pos = null; }
    G.voxel?.persist?.();
    return JSON.stringify(S);
  },
  write(slot, silent) {
    try { const data = this.snapshot(); localStorage.setItem(this.key(slot), data); if (!silent) G.ui.toast(slot === 'auto' ? '💾 ذخیره خودکار' : `💾 در خانه ${fa(slot)} ذخیره شد`); Events.emit('saved', slot); return true; }
    catch (e) {
      // quota: drop heavy optional parts and retry once
      try { G.S.feed = G.S.feed.slice(0, 10); const ed = G.S.voxel.edits; const keys = Object.keys(ed); if (keys.length > 20000) for (const k of keys.slice(0, keys.length - 20000)) delete ed[k]; localStorage.setItem(this.key(slot), this.snapshot()); return true; }
      catch (e2) { G.ui?.toast('⚠️ ذخیره نشد: حافظه مرورگر پر است'); return false; }
    }
  },
  read(slot = 'auto') { try { const raw = localStorage.getItem(this.key(slot)); if (!raw) return null; return merge(defaultState(), JSON.parse(raw)); } catch (e) { console.error(e); return null; } },
  remove(slot) { try { localStorage.removeItem(this.key(slot)); } catch (e) { } },
  auto() { if (G.S && G.started) this.write('auto', true); },
  init() {
    this.t = 0;
    addEventListener('pagehide', () => this.auto());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.auto(); });
  },
  update(dt) { if (!G.started) return; G.S.playTime = (G.S.playTime || 0) + dt; this.t += dt; if (this.t > 30) { this.t = 0; this.write('auto', true); G.ui.saveBlink?.(); } },
};
