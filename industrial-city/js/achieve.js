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
  { id: 'world', icon: '🧭', name: 'جهانگرد', desc: 'همهٔ شش منطقهٔ اصلی را ببین.', reward: 600, check: (s) => [0, 1, 2, 3, 4, 5].every((i) => (s.visited || []).includes(i)) },
  { id: 'explore10', icon: '🗺️', name: 'کاشف', desc: '۱۰ منطقهٔ تازه را کشف کن.', reward: 500, check: (s) => (s.visited || []).filter((i) => i >= 6).length >= 10 },
  { id: 'explore50', icon: '🌍', name: 'ماجراجوی بزرگ', desc: '۵۰ منطقهٔ تازه را کشف کن.', reward: 2000, check: (s) => (s.visited || []).filter((i) => i >= 6).length >= 50 },
  { id: 'explore100', icon: '👑', name: 'فرمانروای سرزمین‌ها', desc: 'همهٔ ۱۰۰ منطقهٔ تازه را کشف کن.', reward: 6000, check: (s) => (s.visited || []).filter((i) => i >= 6).length >= 100 },
  { id: 'gold1', icon: '⛑️', name: 'کلاه طلایی', desc: 'اولین کلاه طلایی را پیدا کن.', reward: 150 },
  { id: 'gold25', icon: '🥇', name: 'شکارچی طلا', desc: '۲۵ کلاه طلایی جمع کن.', reward: 1200 },
  { id: 'gold100', icon: '💛', name: 'معدن طلا', desc: '۱۰۰ کلاه طلایی جمع کن.', reward: 4000 },
  { id: 'goldzone', icon: '✨', name: 'پاکسازی کامل', desc: 'هر پنج کلاه طلایی یک منطقه را پیدا کن.', reward: 600 },
  { id: 'chest1', icon: '🧰', name: 'گنج‌یاب', desc: 'یک صندوق گنج باز کن.', reward: 200 },
  { id: 'chest10', icon: '💎', name: 'دزد دریایی', desc: '۱۰ صندوق گنج باز کن.', reward: 1500 },
  { id: 'cannon', icon: '💥', name: 'گلولهٔ انسانی', desc: 'با توپ انسانی شلیک شو.', reward: 150 },
  { id: 'zip', icon: '🧗', name: 'زیپ‌لاین‌سوار', desc: 'با زیپ‌لاین از برجی به برج دیگر برو.', reward: 120 },
  { id: 'geyser', icon: '⛲', name: 'فوارهٔ داغ', desc: 'آبفشان تو را به آسمان پرتاب کند.', reward: 120 },
  { id: 'tele', icon: '🌀', name: 'تله‌پورت', desc: 'از دروازهٔ تله‌پورت رد شو.', reward: 100 },
  { id: 'ferris', icon: '🎡', name: 'چرخ و فلک', desc: 'یک دور کامل چرخ و فلک بزن.', reward: 150 },
  { id: 'slide', icon: '🛝', name: 'سرسرهٔ غول', desc: 'از سرسرهٔ پیچ‌دار پایین بیا.', reward: 120 },
  { id: 'balloon', icon: '🎈', name: 'بالن‌سوار', desc: 'با بالن هوای گرم پرواز کن.', reward: 200 },
  { id: 'cable', icon: '🚡', name: 'تله‌کابین', desc: 'سوار تله‌کابین شو.', reward: 120 },
  { id: 'rocket', icon: '🚀', name: 'پرتاب موشک', desc: 'شمارش معکوس و پرتاب یک موشک را ببین.', reward: 300 },
  { id: 'fireworks', icon: '🎆', name: 'شب آتش‌بازی', desc: 'آتش‌بازی را راه بینداز.', reward: 120 },
  { id: 'drink', icon: '🥤', name: 'پرانرژی', desc: 'از دستگاه نوشابهٔ انرژی‌زا بخر.', reward: 60 },
  { id: 'parkour', icon: '🏃', name: 'پارکورکار', desc: 'یک مسیر پارکور را تمام کن.', reward: 300 },
  { id: 'rings', icon: '⭕', name: 'خلبان حلقه‌ها', desc: 'مسیر حلقه‌های هوایی را تمام کن.', reward: 350 },
  { id: 'glide', icon: '🪂', name: 'پرنده', desc: 'با بال پرواز سه ثانیه سُر بخور.', reward: 150 },
  { id: 'grapple', icon: '🪝', name: 'مرد عنکبوتی', desc: 'با قلاب پرتابی خودت را بالا بکش.', reward: 150 },
  { id: 'djump', icon: '👟', name: 'پرش دوبل', desc: 'در هوا دوباره بپر.', reward: 100 },
  { id: 'hover', icon: '🛹', name: 'موج‌سوار هوا', desc: 'سوار هاوربرد شو.', reward: 120 },
  { id: 'slowmo', icon: '⏱️', name: 'استاد زمان', desc: 'زمان را آهسته کن.', reward: 120 },
  { id: 'pound', icon: '💢', name: 'زلزله', desc: 'از هوا با کوبش زمین فرود بیا (در هوا دکمهٔ ملق).', reward: 120 },
  { id: 'binoc', icon: '🔭', name: 'دیده‌بان', desc: 'با دوربین شکاری دور را ببین.', reward: 60 },
  { id: 'nitro', icon: '🔥', name: 'نیتروی آتشین', desc: 'با ماشین نیترو بزن (کلید N).', reward: 150 },
  { id: 'volcano', icon: '🌋', name: 'شاهد فوران', desc: 'فوران آتشفشان را ببین.', reward: 250 },
  { id: 'meteor', icon: '☄️', name: 'آرزوی شهابی', desc: 'یک بارش شهابی را ببین.', reward: 250 },
  { id: 'moon', icon: '🌙', name: 'قدم روی ماه', desc: 'در منطقهٔ ماه با جاذبهٔ کم بپر.', reward: 300 },
  { id: 'challenge', icon: '🎯', name: 'چالش‌جو', desc: 'یک چالش روزانه را انجام بده.', reward: 150 },
  { id: 'challenge3', icon: '🏅', name: 'روز کامل', desc: 'هر سه چالش یک روز را تمام کن.', reward: 400 },
  { id: 'daily7', icon: '📅', name: 'هفتهٔ طلایی', desc: 'هفت روز پشت سر هم بازی کن.', reward: 1000 },
  { id: 'fish10', icon: '🎣', name: 'ماهیگیر', desc: '۱۰ ماهی بگیر.', reward: 300, check: (s) => (s.stats.fish || 0) >= 10 },
  { id: 'miner', icon: '⛏️', name: 'معدنچی', desc: '۳۰ سنگ معدن استخراج کن.', reward: 400, check: (s) => (s.stats.ore || 0) >= 30 },
  { id: 'lumber', icon: '🪵', name: 'هیزم‌شکن', desc: '۳۰ تکه چوب جمع کن.', reward: 400, check: (s) => (s.stats.wood || 0) >= 30 },
  { id: 'coins500', icon: '🪙', name: 'سکه‌باز', desc: '۵۰۰ سکهٔ پراکنده جمع کن.', reward: 500, check: (s) => (s.stats.coins || 0) >= 500 },
  { id: 'combo1', icon: '🔥', name: 'اولین کامبو', desc: 'یک کامبوی ۵۰۰ امتیازی بزن و فرود بیا.', reward: 150 },
  { id: 'combo5k', icon: '🌋', name: 'استاد کامبو', desc: 'یک کامبوی ۵۰۰۰ امتیازی بزن.', reward: 500 },
  { id: 'combo20k', icon: '👑', name: 'افسانهٔ حرکات', desc: 'یک کامبوی ۲۰٬۰۰۰ امتیازی بزن.', reward: 1500 },
  { id: 'combo10x', icon: '✖️', name: 'ضریب ده', desc: 'ضریب کامبو را به ×۱۰ برسان.', reward: 600 },
  { id: 'spin720', icon: '🌀', name: 'گردباد انسانی', desc: 'در هوا چرخش ۷۲۰ بزن.', reward: 250 },
  { id: 'dash', icon: '💨', name: 'مثل برق', desc: 'با کفش داش داش بزن.', reward: 120 },
  { id: 'wallrun', icon: '🧱', name: 'روی دیوار', desc: 'روی دیوار بدو.', reward: 200 },
  { id: 'walljump', icon: '🦘', name: 'پرش نینجا', desc: 'از روی دیوار بپر.', reward: 200 },
  { id: 'smash25', icon: '🚧', name: 'خراب‌کار', desc: 'با ماشین یا موتور ۲۵ مخروط و بشکه و جعبه را بزن.', reward: 300 },
  { id: 'goal1', icon: '⚽', name: 'گل اول', desc: 'در زمین فوتبال گل بزن.', reward: 200 },
  { id: 'goal10', icon: '🥅', name: 'گلزن', desc: '۱۰ گل بزن.', reward: 600 },
  { id: 'goalkeeper', icon: '🤖', name: 'روبات را شکست بده', desc: 'از روبات دروازه‌بان گل بزن.', reward: 350 },
  { id: 'bike', icon: '🏍️', name: 'موتورسوار', desc: 'سوار موتورسیکلت شو.', reward: 120 },
  { id: 'wheelie', icon: '🤘', name: 'تک‌چرخ‌باز', desc: 'در مجموع ۱۰ ثانیه تک‌چرخ برو.', reward: 300 },
  { id: 'drift', icon: '🛞', name: 'سلطان دریفت', desc: 'در مجموع ۲۰ ثانیه دریفت کن.', reward: 350 },
  { id: 'garage', icon: '🔧', name: 'تیونینگ', desc: 'از گاراژ یک قطعه برای ماشینت بخر.', reward: 120 },
  { id: 'style', icon: '🦸', name: 'خوش‌تیپ', desc: 'از بخش استایل یک لباس یا وسیله بخر.', reward: 120 },
  { id: 'fashion', icon: '💃', name: 'ستارهٔ مد', desc: 'پنج وسیلهٔ استایل را همزمان بپوش.', reward: 500 },
  { id: 'drone', icon: '🛸', name: 'خلبان پهپاد', desc: 'پهپاد را پرواز بده.', reward: 150 },
  { id: 'dronehigh', icon: '📡', name: 'دید از بالا', desc: 'پهپاد را به ارتفاع ۴۰ متری ببر.', reward: 200 },
  { id: 'dronegold', icon: '🎯', name: 'شکار هوایی', desc: 'با پهپاد یک کلاه طلایی بگیر.', reward: 400 },
  { id: 'tornado', icon: '🌪️', name: 'سوار بر گردباد', desc: 'گردباد بلندت کند و پرتت کند!', reward: 500 },
  { id: 'ufo', icon: '👽', name: 'دیدار نزدیک', desc: 'زیر نور بشقاب‌پرنده بایست تا بالا کشیده شوی.', reward: 600 },
  { id: 'rainbow', icon: '🌈', name: 'رنگین‌کمان', desc: 'بعد از باران رنگین‌کمان را ببین.', reward: 150 },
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
