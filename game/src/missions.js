// Missions: progress from gameplay stats; completing all of them unlocks the Ultra graphics preset.
// Stats are saved between sessions.
import { G } from './ctx.js';
import { toast, banner } from './ui.js';

const STATS_KEY = 'shahr-bi-payan-stats-v1';
const has = (s, k) => (s.animalsSeen.has(k) ? 1 : 0);
export const MISSIONS = [
  { id: 'walk', icon: '🚶', name: 'قدم زدن در شهر', desc: '۳۰۰ متر پیاده‌روی کن', p: (s) => s.walked / 300 },
  { id: 'jump', icon: '⤒', name: 'پرش‌های پیاپی', desc: '۱۰ بار بپر', p: (s) => s.jumps / 10 },
  { id: 'car', icon: '🚗', name: 'اولین رانندگی', desc: 'سوار یک ماشین شو و ۲ کیلومتر رانندگی کن', p: (s) => s.driven / 2000 },
  { id: 'shift', icon: '⚙️', name: 'استاد دنده', desc: '۳۰ بار دنده عوض کن (جعبه‌دنده‌ی دستی)', p: (s) => s.shifts / 30 },
  { id: 'speed', icon: '💨', name: 'سرعت ۱۲۰', desc: 'به سرعت ۱۲۰ کیلومتر بر ساعت برس', p: (s) => s.maxSpeed / 120 },
  { id: 'bike', icon: '🏍️', name: 'موتورسوار', desc: '۵۰۰ متر موتورسواری کن', p: (s) => s.biked / 500 },
  { id: 'swim', icon: '🏊', name: 'شنا در دریا', desc: '۵۰ متر شنا کن', p: (s) => s.swam / 50 },
  { id: 'regions', icon: '🗺️', name: 'جهانگرد', desc: '۸ منطقه‌ی مختلف را کشف کن', p: (s) => s.regions.size / 8 },
  { id: 'house', icon: '🏠', name: 'مهمان خانه‌ها', desc: 'وارد ۳ خانه شو (درها با نزدیک شدن باز می‌شوند)', p: (s) => (s.housesSet ? s.housesSet.size : s.houses || 0) / 3 },
  { id: 'sand', icon: '🏰', name: 'هنرمند شن', desc: 'در ساحل با شن مجسمه بساز (۶۰ حرکت)', p: (s) => s.sand / 60 },
  { id: 'gear', icon: '🧗', name: 'آماده‌ی صعود', desc: 'تجهیزات کوهنوردی را از کلبه‌ی پایین کوه بگیر', p: (s) => (s.gear ? 1 : 0) },
  { id: 'summit', icon: '🏔️', name: 'فتح قله', desc: 'به قله‌ی کوه برس', p: (s) => (s.summit ? 1 : 0) },
  { id: 'tour', icon: '🚙', name: 'تور طبیعت', desc: 'یک تور جیپ در جنگل یا کوه برو', p: (s) => s.tours },
  { id: 'king', icon: '🦁', name: 'سلطان جنگل', desc: 'یک شیر و یک ببر را از نزدیک ببین', p: (s) => (has(s, 'lion') + has(s, 'tiger')) / 2 },
  { id: 'zoo', icon: '🐘', name: 'دوستدار حیوانات', desc: '۸ نوع حیوان مختلف ببین', p: (s) => s.animalsSeen.size / 8 },
  { id: 'birds', icon: '🐦', name: 'گنجشک‌پران', desc: '۱۰ پرنده را از روی شاخه بپران', p: (s) => s.birdsScared / 10 },
  { id: 'ride', icon: '🎡', name: 'شهربازی', desc: 'سوار چرخ و فلک، ترن هوایی یا تله‌کابین شو', p: (s) => s.rides },
  { id: 'goal', icon: '⚽', name: 'گلزن استادیوم', desc: 'در استادیوم یک گل بزن', p: (s) => s.goals },
  { id: 'air', icon: '🛹', name: 'پرواز با ماشین', desc: '۱.۵ ثانیه با ماشین در هوا باش (رمپ‌های پارک بدلکاری)', p: (s) => (s.airTime || 0) / 1.5 },
  { id: 'nitro', icon: '🔥', name: 'نیتروی آتشین', desc: 'در مجموع ۱۰ ثانیه نیترو بزن', p: (s) => s.nitro / 10 },
  { id: 'race', icon: '🏁', name: 'مسابقه‌ی زمانی', desc: 'یک دور کامل در پیست مسابقه بزن', p: (s) => (s.lapBest ? 1 : 0) },
  { id: 'night', icon: '🌙', name: 'رانندگی شبانه', desc: 'شب‌ها ۱ کیلومتر رانندگی کن', p: (s) => (s.nightDrive || 0) / 1000 },
  { id: 'boat', icon: '🚤', name: 'ناخدا', desc: 'سوار قایق موتوری شو', p: (s) => (s.boat ? 1 : 0) },
];

export class Missions {
  constructor() {
    this.done = new Set(G.settings.completed || []); this.tracked = null; this.t = 0; this.load();
    this.tracked = (MISSIONS.find((m) => !this.done.has(m.id)) || {}).id || null;
  }
  load() {
    try {
      const s = JSON.parse(localStorage.getItem(STATS_KEY) || 'null'); if (!s) return; const st = G.stats;
      for (const k in s) { if (k === 'regions' || k === 'animalsSeen') s[k].forEach((v) => st[k].add(v)); else if (typeof s[k] === 'number' || typeof s[k] === 'boolean') st[k] = s[k]; }
      if (s.housesN) st.houses = s.housesN;
    } catch (e) { /* ignore */ }
  }
  save() {
    const st = G.stats; const o = {};
    for (const k in st) { const v = st[k]; if (typeof v === 'number' || typeof v === 'boolean') o[k] = v; }
    o.regions = [...st.regions]; o.animalsSeen = [...st.animalsSeen]; o.housesN = st.housesSet ? Math.max(st.housesSet.size, st.houses || 0) : st.houses;
    try { localStorage.setItem(STATS_KEY, JSON.stringify(o)); } catch (e) { /* private mode */ }
  }
  list() { return MISSIONS.map((m) => ({ id: m.id, icon: m.icon, name: m.name, desc: m.desc, progress: Math.min(1, Math.max(0, m.p(G.stats) || 0)), done: this.done.has(m.id) })); }
  track(id) { this.tracked = id; }
  trackerText() {
    if (G.rides && G.rides.raceText) return G.rides.raceText;
    const m = MISSIONS.find((x) => x.id === this.tracked); if (!m || this.done.has(m.id)) return '';
    return `${m.icon} ${m.name} <span style="opacity:.8">${Math.floor(Math.min(1, m.p(G.stats)) * 100)}%</span>`;
  }
  onRegion(r) { this.bump(); }
  bump() { this.check(); }
  check() {
    let any = false;
    for (const m of MISSIONS) {
      if (this.done.has(m.id)) continue;
      if ((m.p(G.stats) || 0) >= 0.999) {
        this.done.add(m.id); any = true; banner('🏆 ماموریت انجام شد!', m.icon + ' ' + m.name, 3000); if (G.audio) G.audio.ui('mission');
        if (this.tracked === m.id) this.tracked = (MISSIONS.find((x) => !this.done.has(x.id)) || {}).id || null;
      }
    }
    if (any) {
      G.settings.completed = [...this.done];
      if (this.done.size >= MISSIONS.length && !G.settings.unlockedUltra) { G.settings.unlockedUltra = true; setTimeout(() => { banner('✨ کیفیت «فوق‌العاده» باز شد!', 'همه‌ی ماموریت‌ها را انجام دادی. از منوی تنظیمات فعالش کن.', 5000); if (G.audio) G.audio.ui('unlock'); }, 3200); }
      G.saveSettings(); this.save();
    }
  }
  update(dt) {
    this.t += dt; if (this.t < 1) return; this.t = 0;
    const p = G.player; if (p.vehicle && G.night > 0.6) G.stats.nightDrive = (G.stats.nightDrive || 0) + Math.abs(p.vehicle.speed);
    for (const s of G.summits) if (Math.hypot(p.pos.x - s.x, p.pos.z - s.z) < 25 && p.pos.y > s.h - 12 && !G.stats.summit) { G.stats.summit = true; banner('🏔️ به قله رسیدی!', 'چه منظره‌ای!', 3000); }
    this.check(); this.saveT = (this.saveT || 0) + 1; if (this.saveT > 10) { this.saveT = 0; this.save(); }
  }
}
