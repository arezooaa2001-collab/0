import { G, faNum } from './core.js';
import { Audio } from './audio.js';
import { emit } from './particles.js';

// ---------------------------------------------------------------------------------------------
// Daily play: a login reward that grows over a 7-day streak, three daily challenges that reset
// each day, and the stats page. Everything the attractions and abilities do calls bump(key, n).
// ---------------------------------------------------------------------------------------------
const DAY_REWARDS = [100, 150, 220, 300, 400, 550, 1000];
// challenge pool: key (or keys) counted, the amount, the reward, the text
const POOL = [
  { k: 'coins', n: 40, r: 220, t: 'سکه‌های پراکنده جمع کن', ic: '🪙' },
  { k: 'gold', n: 2, r: 450, t: 'کلاه طلایی پیدا کن', ic: '⛑️' },
  { k: 'flip', n: 15, r: 180, t: 'ملق یا پشتک بزن', ic: '🤸' },
  { k: 'mission', n: 3, r: 300, t: 'ماموریت انجام بده', ic: '📋' },
  { k: 'harvest', keys: ['ore', 'wood', 'crystal', 'ice', 'fruit', 'salt', 'harvest', 'fish'], n: 12, r: 260, t: 'برداشت کن (سنگ معدن، چوب، ماهی، میوه...)', ic: '⛏️' },
  { k: 'fish', n: 6, r: 240, t: 'ماهی بگیر', ic: '🎣' },
  { k: 'bounce', n: 10, r: 160, t: 'روی ترامپولین یا قارچ غول‌پیکر بپر', ic: '🍄' },
  { k: 'pad', n: 6, r: 160, t: 'از روی سکوی سرعت رد شو', ic: '⚡' },
  { k: 'cannon', n: 2, r: 220, t: 'با توپ انسانی شلیک شو', ic: '💥' },
  { k: 'zip', n: 2, r: 200, t: 'با زیپ‌لاین سُر بخور', ic: '🧗' },
  { k: 'geyser', n: 3, r: 200, t: 'با آبفشان به هوا پرتاب شو', ic: '⛲' },
  { k: 'tele', n: 4, r: 160, t: 'از دروازهٔ تله‌پورت رد شو', ic: '🌀' },
  { k: 'travel', n: 3, r: 260, t: 'به منطقه‌های دیگر سفر کن', ic: '🧭' },
  { k: 'newzone', n: 2, r: 400, t: 'منطقهٔ تازه‌ای کشف کن', ic: '🗺️' },
  { k: 'rings', n: 1, r: 350, t: 'مسیر حلقه‌های هوایی را تمام کن', ic: '⭕' },
  { k: 'parkour', n: 1, r: 350, t: 'مسیر پارکور را تمام کن', ic: '🏃' },
  { k: 'pound', n: 3, r: 180, t: 'کوبش زمین بزن (در هوا دکمهٔ ملق)', ic: '💢' },
  { k: 'drink', n: 1, r: 120, t: 'نوشابهٔ انرژی‌زا از دستگاه بخر', ic: '🥤' },
  { k: 'ride', keys: ['ferris', 'slide', 'balloon', 'cable', 'rocket', 'carousel'], n: 2, r: 300, t: 'سوار وسیلهٔ تفریحی شو (چرخ و فلک، سرسره، بالن...)', ic: '🎡' },
  { k: 'chest', n: 1, r: 500, t: 'یک صندوق گنج باز کن', ic: '🧰' },
  { k: 'drive', n: 600, r: 220, t: 'رانندگی کن (متر)', ic: '🚗' },
  { k: 'combo', n: 5, r: 220, t: 'کامبو بزن (چند حرکت پشت سر هم و فرود)', ic: '🔥' },
  { k: 'bigcombo', n: 1, r: 450, t: 'یک کامبوی ۲۰۰۰ امتیازی بزن', ic: '🏆' },
  { k: 'spin', n: 8, r: 180, t: 'چرخش هوایی بزن (در هوا دکمهٔ پشتک)', ic: '🌀' },
  { k: 'smash', n: 15, r: 200, t: 'با ماشین یا موتور مخروط و بشکه و جعبه را بزن و پخش کن', ic: '🚧' },
  { k: 'goal', n: 2, r: 300, t: 'در زمین فوتبال گل بزن', ic: '⚽' },
  { k: 'kick', n: 10, r: 150, t: 'به توپ فوتبال ضربه بزن', ic: '🦶' },
  { k: 'wallrun', n: 4, r: 260, t: 'روی دیوار بدو (کفش پارکور)', ic: '🧱' },
  { k: 'dash', n: 10, r: 200, t: 'داش بزن (کفش داش)', ic: '💨' },
  { k: 'drone', n: 1, r: 220, t: 'پهپاد را پرواز بده', ic: '🛸' },
];
const $ = (id) => document.getElementById(id);
const today = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
const dayNum = (s) => { const [y, m, d] = s.split('-').map(Number); return Math.round(new Date(y, m - 1, d).getTime() / 864e5); };

export class Progress {
  constructor(UI, game) { this.UI = UI; this.game = game; this.dirtyT = 0; }
  get D() { return G.save.daily || (G.save.daily = { day: '', streak: 0, claimed: true, ch: [], prog: {}, best: 0 }); }
  // a new day: the streak goes on (or starts again), three fresh challenges
  roll() {
    const D = this.D, t = today();
    if (D.day === t) return false;
    const gap = D.day ? dayNum(t) - dayNum(D.day) : 99;
    D.streak = gap === 1 ? D.streak + 1 : 1;
    D.best = Math.max(D.best || 0, D.streak);
    D.day = t; D.claimed = false; D.prog = {};
    // two always-doable ones and one adventure
    const easy = ['coins', 'flip', 'mission', 'harvest', 'travel', 'bounce', 'pad'];
    const pick = (list) => list.splice(Math.floor(Math.random() * list.length), 1)[0];
    const A = POOL.filter((c) => easy.includes(c.k)), B = POOL.filter((c) => !easy.includes(c.k));
    D.ch = [pick(A), pick(A), pick(B)].map((c) => ({ k: c.k, done: false }));
    return true;
  }
  start() {
    const fresh = this.roll();
    // not in the middle of something: wait until the player is on foot with nothing else open
    const show = () => {
      if (this.D.claimed) return;
      const g = G.game, p = G.player, busy = G.state !== 'play' || this.UI.anyOpen() || g.riding || document.body.classList.contains('photo') || (G.builder && G.builder.active) || (p && (p.drive || p.seated || p.seq));
      if (busy) setTimeout(show, 3000); else this.UI.open('daily');
    };
    if (!this.D.claimed) setTimeout(show, fresh ? 2500 : 1200);
    this.badge();
  }
  bump(key, n = 1) {
    if (this.game.tricks) this.game.tricks.event(key);
    const D = this.D; if (!D.ch) return;
    if (D.day !== today()) { this.roll(); this.badge(); }
    for (const c of D.ch) {
      const P = POOL.find((q) => q.k === c.k); if (!P || c.done) continue;
      if (!(P.k === key || (P.keys && P.keys.includes(key)))) continue;
      D.prog[c.k] = (D.prog[c.k] || 0) + n;
      if (D.prog[c.k] >= P.n) {
        c.done = true;
        this.UI.addMoney(P.r, G.player ? G.player.pos : null, true);
        this.UI.big('چالش روزانه انجام شد!', P.ic + ' ' + P.t + ' · +' + faNum(P.r) + ' سکه', 3600);
        Audio.play('complete'); const p = G.player; if (p) emit.confetti(p.pos.x, p.pos.y + 2.4, p.pos.z);
        G.save.stats.challenges = (G.save.stats.challenges || 0) + 1;
        this.game.achieve('challenge');
        if (D.ch.every((q) => q.done)) { this.UI.addMoney(500, null, true); this.UI.toast('هر سه چالش امروز تمام شد! +۵۰۰ سکه جایزهٔ ویژه.', 'good', 'چالش روزانه', 5000); this.game.achieve('challenge3'); }
        this.badge(); G.saveNow && G.saveNow();
      }
    }
  }
  claim() {
    const D = this.D; if (D.claimed) return;
    const i = (D.streak - 1) % 7, r = DAY_REWARDS[i];
    D.claimed = true;
    this.UI.addMoney(r, G.player ? G.player.pos : null, true);
    Audio.play('big'); const p = G.player; if (p) emit.confetti(p.pos.x, p.pos.y + 2.4, p.pos.z);
    // the seventh day: a full energy bar too
    if (i === 6) { G.save.energy = 100; this.UI.energy(100, true); }
    if (D.streak >= 7) this.game.achieve('daily7');
    this.render(); this.badge(); G.saveNow && G.saveNow();
  }
  badge() { const b = $('dailyDot'); if (b) b.classList.toggle('hidden', this.D.claimed && this.D.ch.every((c) => c.done)); }
  render() {
    const D = this.D;
    const row = $('dDays'); row.textContent = '';
    const cur = (D.streak - 1) % 7;
    DAY_REWARDS.forEach((r, i) => {
      const el = document.createElement('div');
      el.className = 'dday' + (i < cur || (i === cur && D.claimed) ? ' got' : '') + (i === cur ? ' now' : '') + (i === 6 ? ' big' : '');
      el.innerHTML = '<small></small><b></b><i></i>';
      el.querySelector('small').textContent = 'روز ' + faNum(i + 1);
      el.querySelector('b').textContent = i === 6 ? '🎁' : '🪙';
      el.querySelector('i').textContent = faNum(r);
      row.appendChild(el);
    });
    const btn = $('dClaim');
    btn.disabled = D.claimed;
    btn.textContent = D.claimed ? 'جایزهٔ امروز گرفته شد ✓ فردا برگرد!' : 'گرفتن جایزهٔ روز ' + faNum(cur + 1) + ' (' + faNum(DAY_REWARDS[cur]) + ' سکه)';
    $('dStreak').textContent = 'روزهای پشت سر هم: ' + faNum(D.streak) + ' · بیشترین: ' + faNum(D.best || D.streak);
    const box = $('dCh'); box.textContent = '';
    for (const c of D.ch) {
      const P = POOL.find((q) => q.k === c.k); if (!P) continue;
      const v = Math.min(P.n, Math.floor(D.prog[c.k] || 0));
      const el = document.createElement('div'); el.className = 'item dch' + (c.done ? ' done' : '');
      el.innerHTML = '<div class="ic"></div><div><h4></h4><div class="bar"><i></i></div><p></p></div><em></em>';
      el.querySelector('.ic').textContent = P.ic;
      el.querySelector('h4').textContent = P.t;
      el.querySelector('.bar i').style.width = (v / P.n) * 100 + '%';
      el.querySelector('p').textContent = faNum(v) + ' از ' + faNum(P.n);
      el.querySelector('em').textContent = c.done ? '✓' : '+' + faNum(P.r);
      box.appendChild(el);
    }
  }
  // the stats page (a tab of the achievements window)
  renderStats() {
    const s = G.save.stats, box = $('statList'); box.textContent = '';
    const zones = (G.game.zones || []).length;
    const goldAll = Object.values(G.save.gold || {}).reduce((k, m) => { let c = 0; while (m) { c += m & 1; m >>= 1; } return k + c; }, 0);
    const rows = [
      ['💰', 'درآمد کل', s.earned], ['📋', 'ماموریت‌ها', s.missions], ['🔧', 'کارهای کوچک', s.side], ['🧭', 'مناطق دیده شده', (G.save.visited || []).length + ' از ' + zones],
      ['⛑️', 'کلاه‌های طلایی', goldAll + ' از ' + (zones - 6) * 5], ['🧰', 'صندوق‌های گنج', (G.save.chests || []).length], ['🪙', 'سکه‌های جمع شده', s.coins], ['🏆', 'چالش‌های روزانه', s.challenges],
      ['🤸', 'ملق', s.flips], ['🔄', 'پشتک', s.backflips], ['👟', 'پرش دوم در هوا', s.djumps], ['💢', 'کوبش زمین', s.pounds],
      ['🍄', 'پرش روی ترامپولین', s.bounces], ['⚡', 'سکوی سرعت', s.pads], ['💥', 'شلیک با توپ', s.cannon], ['🧗', 'زیپ‌لاین', s.zips],
      ['🪂', 'پرواز با بال', s.glides], ['🪝', 'قلاب پرتابی', s.grapples], ['⛏️', 'سنگ معدن', s.ore], ['🪵', 'چوب', s.wood], ['🎣', 'ماهی', s.fish],
      ['💎', 'کریستال', s.crystal], ['🍎', 'میوه', s.fruit], ['🧂', 'نمک', s.salt], ['🧊', 'یخ', s.ice], ['🚌', 'سفرها', s.trips], ['🧯', 'آتش خاموش شده', s.fires], ['🚗', 'رانندگی (متر)', Math.round(s.driven || 0)],
      ['🔥', 'کامبوها', s.combos], ['🏆', 'بهترین کامبو', s.bestCombo], ['🪙', 'سکه از کامبو', s.comboCoins], ['🌀', 'چرخش هوایی', s.spins], ['💨', 'داش', s.dashes], ['🧱', 'دیوارروی', s.wallruns],
      ['🦘', 'پرش از دیوار', s.walljumps], ['⚽', 'گل', s.goals], ['🦶', 'ضربه به توپ', s.kicks], ['🚧', 'خراب‌کاری با ماشین', s.smashes], ['🏍️', 'تک‌چرخ (ثانیه)', Math.round(s.wheelieT || 0)], ['🛞', 'دریفت (ثانیه)', Math.round(s.driftT || 0)],
      ['🛸', 'پرواز پهپاد', s.droneFlights], ['🌪️', 'سواری با گردباد', s.tornado], ['👽', 'دیدار با بشقاب‌پرنده', s.ufo],
    ];
    for (const [ic, t, v] of rows) {
      const el = document.createElement('div'); el.className = 'stat';
      el.innerHTML = '<i></i><span></span><b></b>';
      el.querySelector('i').textContent = ic; el.querySelector('span').textContent = t; el.querySelector('b').textContent = typeof v === 'string' ? v.replace(/\d+/g, (d) => faNum(+d)) : faNum(v || 0);
      box.appendChild(el);
    }
    const best = G.save.best || {}, keys = Object.keys(best);
    if (keys.length) {
      const h = document.createElement('h3'); h.className = 'jh'; h.textContent = 'بهترین زمان‌ها'; box.appendChild(h);
      for (const k of keys.slice(0, 30)) {
        const kind = k.startsWith('rg') ? 'rings' : 'pk', z = (G.game.zones || [])[parseInt(k.slice(2), 10)];
        const el = document.createElement('div'); el.className = 'stat';
        el.innerHTML = '<i></i><span></span><b></b>';
        el.querySelector('i').textContent = kind === 'rings' ? '⭕' : '🏃';
        el.querySelector('span').textContent = (kind === 'rings' ? 'حلقه‌ها · ' : 'پارکور · ') + (z ? z.short : '');
        el.querySelector('b').textContent = best[k].toLocaleString('fa-IR', { maximumFractionDigits: 1 }) + ' ثانیه';
        box.appendChild(el);
      }
    }
  }
}
