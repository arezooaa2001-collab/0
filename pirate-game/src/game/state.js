// Save state: defaults, migration, persistence to localStorage with an Android bridge mirror
// (window.AndroidBridge.saveData/loadData) so progress survives app restarts and WebView data clears.
import { SHIPS } from '../world/data.js';

const KEY = 'stormy-sea-treasures:';
export const SLOTS = ['auto', 0, 1, 2];

export function defaultShipData(type) {
  return { upgrades: { sails: 0, hull: 0, cannons: 0, hold: 0, anchor: 0, lantern: 0 }, custom: { hull: 'natural', sail: 'cream', flag: 'skull', figure: type === 'golden' ? 'dragon' : 'none' }, hp: SHIPS[type].hp };
}
export function defaultSettings() {
  return { quality: 'auto', master: 0.85, music: 0.6, sfx: 0.9, muted: false, vibrate: true, sens: 1, invertY: false, fps: false, btnAlpha: 0.78, layout: null };
}
export function newState(name = 'ناخدا', parrotName = 'پیکو') {
  return {
    v: 2, name, parrotName, gold: 150, xp: 0, level: 1,
    ship: 'sloop', ships: { sloop: defaultShipData('sloop') },
    inv: { bait: 5, meal: 1 }, ammo: { chain: 4, color: 3 }, ammoType: 'normal',
    crew: [], pet: null, museum: {}, found: { port: true }, visited: {},
    story: { chapter: 0, step: 0, flags: {} }, side: {}, tracked: null, waypoint: null,
    ach: {}, stats: { treasures: 0, fish: 0, enemies: 0, bosses: 0, digs: 0, photos: 0, distance: 0, bottles: 0, swims: 0, dives: 0, dances: 0, sold: 0, earned: 0 },
    daily: { last: null, streak: 0 }, photos: [], mapPieces: [], digSites: {}, opened: {},
    settings: defaultSettings(), world: { hour: 9, day: 1, weather: 'sunny' },
    pos: { mode: 'foot', x: 0, z: 0, y: 0, heading: 0, shipX: null, shipZ: null, shipHeading: 0 },
    tutorial: { done: false, step: 0 }, playTime: 0, savedAt: 0, market: {},
    regions: {}, // per-region save data for the add-on regions (src/world/regions), keyed by region id
  };
}
function migrate(s) {
  const d = newState(s.name, s.parrotName);
  for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
  s.settings = { ...defaultSettings(), ...(s.settings || {}) };
  s.stats = { ...d.stats, ...(s.stats || {}) };
  for (const t of Object.keys(s.ships)) { const def = defaultShipData(t); s.ships[t] = { ...def, ...s.ships[t], upgrades: { ...def.upgrades, ...(s.ships[t].upgrades || {}) }, custom: { ...def.custom, ...(s.ships[t].custom || {}) } }; }
  s.v = 2; return s;
}
const bridge = () => (typeof window !== 'undefined' && window.AndroidBridge) || null;

export function writeSlot(slot, state) {
  const json = JSON.stringify(state);
  try { localStorage.setItem(KEY + slot, json); } catch (e) { console.warn('save failed', e); }
  try { bridge()?.saveData(KEY + slot, json); } catch (e) { console.warn('bridge save failed', e); }
  return true;
}
export function readSlot(slot) {
  let json = null;
  try { json = localStorage.getItem(KEY + slot); } catch { json = null; }
  if (!json) { try { json = bridge()?.loadData(KEY + slot) || null; } catch { json = null; } }
  if (!json) return null;
  try { return migrate(JSON.parse(json)); } catch { return null; }
}
export function deleteSlot(slot) { try { localStorage.removeItem(KEY + slot); } catch { /* ignore */ } try { bridge()?.saveData(KEY + slot, ''); } catch { /* ignore */ } }
export function slotInfo(slot) {
  const s = readSlot(slot); if (!s) return null;
  return { savedAt: s.savedAt, level: s.level, gold: s.gold, chapter: s.story.chapter, playTime: s.playTime, name: s.name };
}
// global (non-slot) preferences: settings survive new games
export function readPrefs() { try { return JSON.parse(localStorage.getItem(KEY + 'prefs') || bridge()?.loadData(KEY + 'prefs') || 'null'); } catch { return null; } }
export function writePrefs(p) { const j = JSON.stringify(p); try { localStorage.setItem(KEY + 'prefs', j); } catch { /* ignore */ } try { bridge()?.saveData(KEY + 'prefs', j); } catch { /* ignore */ } }
export function lastSlot() { let best = null, t = -1; for (const s of SLOTS) { const i = slotInfo(s); if (i && i.savedAt > t) { t = i.savedAt; best = s; } } return best; }
