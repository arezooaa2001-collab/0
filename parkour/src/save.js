// ذخیره و بازیابی پیشرفت بازیکن (localStorage با محافظت از خطا)
import { MODES, MAX_LEVEL } from './config.js';

const KEY = 'ouj_parkour_save_v1';
const BACKUP_KEY = 'ouj_parkour_save_backup_v1';
export const SAVE_VERSION = 2;
export const LAB_DEFAULTS = { tricks: true, flow: true, moves: true, powerups: true, shortcuts: true, cinematic: true, ghost: true, coach: true, boss: true, physicsBots: true, rivals: true, announcer: true, weather: true, drone: true, emotes: true, godrays: true, mechanics: true, keys: true, minimap: true, podium: true, crowd: true, powers: true, cinemaCam: false, dynMusic: true, weatherFx: true };

const DEFAULTS = () => ({
  coins: 0,
  maxLevel: 1, // بالاترین مرحلهٔ باز
  level: 1, // مرحلهٔ انتخابی فعلی
  stats: {}, // level -> { rank, time }
  totalCoins: 0,
  totalFalls: 0,
  wins: 0,
  upgrades: { speed: 0, jump: 0, doubleJump: 0, magnet: 0 },
  owned: { palettes: ['theme'], lightings: ['theme'], outfits: ['default'], customLight: false, customColor: false, tricks: ['front'], grapple: false, focus: false, cosmetics: [] },
  version: SAVE_VERSION,
  stats2: {},
  medals: {},
  insight: 0,
  equip: { emote: [], trail: '', aura: '', landFx: '', jumpFx: '', back: '', drone: '' },
  achievements: {},
  daily: { date: '', missions: [], wheelDate: '', loginDate: '', streak: 0 },
  season: { id: '', points: 0, claimed: [] },
  prestige: 0,
  rivals: {},
  modeMax: { forward: 1, down: 1, up: 1 },
  myLevels: [],
  ghosts: {},
  story: { chapter: 0, level: 0, done: [] },
  rank: { points: 0 },
  local: {},
  seenChangelog: '',
  tutorialDone: false,
  errors: [],
  settings: {
    mode: 'forward',
    quality: 'auto',
    lighting: 'theme',
    palette: 'theme',
    outfit: 'default',
    customLight: { enabled: false, sun: 1, elev: 30, exposure: 1, bloom: 1, warmth: 0 },
    customColor: { enabled: false, base: '#ff7a3d', trim: '#3de1ff' },
    sfx: 0.8,
    music: 0.45,
    sens: 1,
    invertY: false,
    camDist: 1,
    showFps: false,
    haptics: true,
    playerName: 'تو',
    apiKey: '',
    model: 'claude-opus-5-5',
    botChat: true,
    reduceMotion: false,
    runnerVision: 'classic',
    lab: { ...LAB_DEFAULTS },
    btnScale: 1,
    leftHanded: false,
    colorblind: 'none',
    textScale: 1,
    lang: 'fa',
    firstPerson: false,
    ttsOn: true,
  },
  seenTutorial: false,
  infiniteCoins: false,
});

function merge(base, over) {
  if (!over || typeof over !== 'object') return base;
  for (const k of Object.keys(base)) {
    if (over[k] === undefined) continue;
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) base[k] = merge(base[k], over[k]);
    else base[k] = over[k];
  }
  // کلیدهای اضافه (مثل آمار مراحل)
  for (const k of Object.keys(over)) if (!(k in base)) base[k] = over[k];
  return base;
}

export class SaveData {
  constructor() {
    this.data = DEFAULTS();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        // انتقال به نسخهٔ ۲ با پشتیبان خودکار
        if (!parsed.version || parsed.version < SAVE_VERSION) {
          try { if (!localStorage.getItem(BACKUP_KEY)) localStorage.setItem(BACKUP_KEY, raw); } catch (e) { /* ignore */ }
          this.migrated = true;
        }
        this.data = merge(DEFAULTS(), parsed);
        this.data.version = SAVE_VERSION;
        const mm = this.data.modeMax;
        // پیشرفت جداگانهٔ هر حالت؛ در انتقال، هیچ مرحله‌ای از دست نمی‌رود
        if (this.migrated) for (const k of ['forward', 'down', 'up']) mm[k] = Math.max(mm[k] || 1, this.data.maxLevel);
        this.data.settings.lab = { ...LAB_DEFAULTS, ...(this.data.settings.lab || {}) };
      }
    } catch (e) {
      /* حالت خصوصی مرورگر */
    }
    this.listeners = [];
    this.data.maxLevel = Math.min(MAX_LEVEL, Math.max(1, this.data.maxLevel | 0));
    this.data.level = Math.min(this.data.maxLevel, Math.max(1, this.data.level | 0));
    this._t = 0;
  }
  get s() {
    return this.data.settings;
  }
  save() {
    clearTimeout(this._t);
    this._t = setTimeout(() => this.flush(), 150);
  }
  flush() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (e) {
      /* ignore */
    }
  }
  modeUnlocked(id) {
    const m = MODES.find((x) => x.id === id);
    return !!m && this.data.maxLevel > m.unlock;
  }
  // شمارنده‌های آماری برای دستاوردها و ماموریت‌ها
  stat(key, n = 1, max = false) {
    const st = this.data.stats2;
    const before = st[key] || 0;
    st[key] = max ? Math.max(before, n) : before + n;
    if (st[key] !== before) {
      for (const f of this.listeners) f(key, st[key], max ? st[key] - before : n);
      this.save();
    }
  }
  onStat(f) {
    this.listeners.push(f);
  }
  lab(k) {
    return this.data.settings.lab[k] !== false;
  }
  logError(msg) {
    const e = this.data.errors;
    e.push(`${new Date().toISOString()} ${String(msg).slice(0, 400)}`);
    while (e.length > 30) e.shift();
    this.save();
  }
  exportCode() {
    const d = { ...this.data, settings: { ...this.data.settings, apiKey: '' } };
    return 'OUJ1:' + btoa(unescape(encodeURIComponent(JSON.stringify(d))));
  }
  importCode(code) {
    const m = String(code).trim().match(/^OUJ1:([A-Za-z0-9+/=]+)$/);
    if (!m) return false;
    try {
      const d = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
      if (!d || typeof d !== 'object' || !d.settings) return false;
      try { localStorage.setItem(BACKUP_KEY + '_import', JSON.stringify(this.data)); } catch (e) { /* ignore */ }
      const key = this.data.settings.apiKey;
      this.data = merge(DEFAULTS(), d);
      this.data.settings.apiKey = key;
      this.data.version = SAVE_VERSION;
      this.flush();
      return true;
    } catch (e) {
      return false;
    }
  }
  addCoins(n) {
    this.data.coins += n;
    this.data.totalCoins += Math.max(0, n);
    if (n > 0) this.stat('coinsEarned', n);
    this.save();
  }
  get infinite() {
    return !!this.data.infiniteCoins;
  }
  canAfford(n) {
    return this.infinite || this.data.coins >= n;
  }
  spend(n) {
    if (this.infinite) return true;
    if (this.data.coins < n) return false;
    this.data.coins -= n;
    this.save();
    return true;
  }
  modeMaxLevel(mode) {
    return Math.min(MAX_LEVEL, Math.max(1, this.data.modeMax[mode] || 1));
  }
  completeLevel(level, rank, time, mode = this.data.settings.mode) {
    const key = `${mode}:${level}`;
    const st = this.data.stats[key] || {};
    if (!st.rank || rank < st.rank) st.rank = rank;
    if (!st.time || time < st.time) st.time = time;
    this.data.stats[key] = st;
    const before = this.data.maxLevel;
    const mm = this.data.modeMax;
    const firstClearOfMode = level === MAX_LEVEL && (mm[mode] || 1) <= MAX_LEVEL && !this.data.stats2['modeDone_' + mode];
    if (level >= (mm[mode] || 1) && level < MAX_LEVEL) mm[mode] = level + 1;
    if (firstClearOfMode) this.stat('modeDone_' + mode, 1);
    this.data.maxLevel = Math.max(this.data.maxLevel, mm.forward || 1, mm.down || 1, mm.up || 1);
    this.stat('maxLevel' + mode[0].toUpperCase() + mode.slice(1), level, true);
    if (rank === 1) this.data.wins++;
    this.save();
    // حالت‌هایی که تازه باز شدند
    return MODES.filter((m) => before <= m.unlock && this.data.maxLevel > m.unlock);
  }
  reset() {
    this.data = DEFAULTS();
    this.flush();
  }
}
