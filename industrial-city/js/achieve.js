import { G, faNum } from './core.js';
import { Audio } from './audio.js';
import { emit } from './particles.js';

// ---------------------------------------------------------------------------------------------
// Achievements: small goals across the whole game. Each one pays a reward once and is announced
// with a golden banner; the trophy button lists them all.
// ---------------------------------------------------------------------------------------------
export const ACH = [
  { id: 'fly', icon: '🚁', name: 'خلبان', desc: 'با هلیکوپتر از زمین بلند شو.', reward: 150 },
  { id: 'land', icon: '🛬', name: 'فرود نرم', desc: 'هلیکوپتر را آرام روی زمین بنشان.', reward: 120 },
  { id: 'roof', icon: '🏢', name: 'فرود روی بام', desc: 'هلیکوپتر را روی بام یک ساختمان بنشان.', reward: 300 },
  { id: 'high', icon: '☁️', name: 'بر فراز ابرها', desc: 'با هلیکوپتر به ارتفاع ۱۵۰ متری برس.', reward: 200 },
  { id: 'skytrip', icon: '🗺️', name: 'سفر هوایی', desc: 'با هلیکوپتر از روی کوه‌ها به منطقهٔ دیگری پرواز کن.', reward: 350 },
  { id: 'nightfly', icon: '🔦', name: 'گشت شبانه', desc: 'شب با نورافکن روشن پرواز کن.', reward: 200 },
  { id: 'jet', icon: '🚀', name: 'مرد موشکی', desc: 'با جت‌پک پرواز کن.', reward: 150 },
  { id: 'jethigh', icon: '🌠', name: 'ستارهٔ آسمان', desc: 'با جت‌پک ۴۰ متر اوج بگیر.', reward: 250 },
  { id: 'photo', icon: '📸', name: 'عکاس صنعتی', desc: 'در حالت عکاسی یک عکس بگیر.', reward: 100 },
  { id: 'dog', icon: '🐕', name: 'بهترین دوست', desc: 'سگت را نوازش کن.', reward: 100 },
  { id: 'fetch', icon: '🎾', name: 'توپ‌بازی', desc: 'برای سگت توپ پرتاب کن تا آن را بیاورد.', reward: 120 },
  { id: 'car', icon: '🚗', name: 'راننده', desc: 'پشت فرمان یک ماشین بنشین.', reward: 80 },
  { id: 'fork', icon: '🏗️', name: 'لیفتراک‌ران', desc: 'سوار لیفتراک شو.', reward: 80 },
  { id: 'train', icon: '🚆', name: 'مسافر قطار', desc: 'سوار قطار مسافری شو.', reward: 100 },
  { id: 'm10', icon: '🏅', name: 'کارگر نمونه', desc: '۱۰ ماموریت انجام بده.', reward: 400, check: (s) => (s.stats.missions || 0) >= 10 },
  { id: 'm50', icon: '🏆', name: 'افسانهٔ صنعت‌شهر', desc: '۵۰ ماموریت انجام بده.', reward: 1500, check: (s) => (s.stats.missions || 0) >= 50 },
  { id: 'rich', icon: '💰', name: 'سرمایه‌دار', desc: '۵۰۰۰ سکه پول داشته باش.', reward: 500, check: (s) => s.money >= 5000 },
  { id: 'world', icon: '🧭', name: 'جهانگرد', desc: 'همهٔ شش منطقه را ببین.', reward: 600, check: (s) => (s.visited || []).length >= 6 },
  { id: 'flips', icon: '🤸', name: 'بندباز', desc: '۲۵ ملق یا پشتک بزن.', reward: 200, check: (s) => (s.stats.flips || 0) + (s.stats.backflips || 0) >= 25 },
  { id: 'fire', icon: '🧯', name: 'آتش‌نشان', desc: 'یک آتش‌سوزی را خاموش کن.', reward: 200, check: (s) => (s.stats.fires || 0) >= 1 },
];
const BY = Object.fromEntries(ACH.map((a) => [a.id, a]));
const $ = (id) => document.getElementById(id);

export class Achievements {
  constructor(UI) { this.UI = UI; this.queue = []; this.showT = 0; this.checkT = 0; }
  has(id) { return !!(G.save.ach && G.save.ach[id]); }
  count() { return ACH.filter((a) => this.has(a.id)).length; }
  give(id) {
    const a = BY[id];
    if (!a || this.has(id) || G.state !== 'play') return;
    (G.save.ach || (G.save.ach = {}))[id] = Date.now();
    this.queue.push(a);
  }
  update(dt) {
    if (G.state !== 'play') return;
    if ((this.checkT -= dt) <= 0) { this.checkT = 2; for (const a of ACH) if (a.check && !this.has(a.id) && a.check(G.save)) this.give(a.id); }
    if (this.showT > 0) { this.showT -= dt; if (this.showT <= 0) $('achPop').classList.remove('on'); return; }
    if (!this.queue.length || G.paused) return;
    const a = this.queue.shift(), el = $('achPop');
    $('apI').textContent = a.icon; $('apN').textContent = a.name; $('apD').textContent = a.desc; $('apR').textContent = '+' + faNum(a.reward);
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    this.showT = 4.2;
    $('achDot').classList.remove('hidden');
    Audio.play('big');
    const p = G.player;
    this.UI.addMoney(a.reward, p ? p.pos : null, true);
    if (p) emit.confetti(p.pos.x, p.pos.y + 2.4, p.pos.z);
    G.saveNow();
  }
  render() {
    const box = $('achList'); box.textContent = ''; $('achDot').classList.add('hidden');
    for (const a of ACH) {
      const got = this.has(a.id), d = document.createElement('div');
      d.className = 'ach' + (got ? ' got' : '');
      d.innerHTML = '<i></i><div><b></b><span></span></div><em></em>';
      d.querySelector('i').textContent = got ? a.icon : '🔒';
      d.querySelector('b').textContent = a.name; d.querySelector('span').textContent = a.desc;
      d.querySelector('em').textContent = got ? '✓' : '+' + faNum(a.reward);
      box.appendChild(d);
    }
    $('achCount').textContent = faNum(this.count()) + ' از ' + faNum(ACH.length);
  }
}
