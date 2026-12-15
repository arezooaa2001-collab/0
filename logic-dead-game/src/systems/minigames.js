// Minigames: rap battles, billion-page exams, find-the-6, illogical riddles, sliding & giant puzzles. All can be auto-solved by magic.
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { fa, faInt, esc, pick, rand, shuffle, randi } from '../core/util.js';
import { fmt, P10 } from '../core/bignum.js';

const RAP = [
  { q: 'رقیب: «قابلمه‌ای، تو آشپزخونه‌ای، جات توی کابینته!»', a: [['من قابلمه‌ام ولی دنیا زیر دستمه، کابینتت تو جیبمه!', 3], ['آره خب... کابینت جای خوبیه.', 0], ['من جادو می‌کنم، تو فقط حرف می‌زنی، ببین کی برنده‌ست!', 2]] },
  { q: 'رقیب: «ماشینات زیاده ولی رانندگی بلد نیستی!»', a: [['صدتا لامبورگینی... ببخشید، صدتا «رعد ۹۰۰۰» دارم، تو هنوز دوچرخه‌ای!', 3], ['راست می‌گی، دیروز زدم به تیر چراغ‌برق.', 0], ['ماشین من پرواز می‌کنه، ماشین تو هنوز پنچره!', 2]] },
  { q: 'رقیب: «رپ تو مثل آبگوشت سرده!»', a: [['آبگوشتم داغه، رپم داغ‌تره، تو هنوز داری فوت می‌کنی، داداش!', 3], ['آبگوشت سرد هم خوشمزه‌ست.', 1], ['من قابلمه‌ام، آبگوشت از من پخته می‌شه، حرف نزن!', 3]] },
  { q: 'رقیب: «جادوت تقلبیه، از اینترنت دانلود کردی!»', a: [['اینترنت رو خودم با جادو ساختم، دانلود از من شروع شد!', 3], ['نه، از نمایشگاه خریدم.', 0], ['جادوی من بدون وای‌فای هم کار می‌کنه، تو بدون شارژر خاموشی!', 2]] },
  { q: 'رقیب: «تو حتی نمی‌تونی یه ۶ رو بین ۹ها پیدا کنی!»', a: [['قبل از اینکه سؤال بیاد جوابو نوشتم، ۶ خودش اومد پیشم!', 3], ['کدوم ۶؟ همه‌ش ۹ بود که!', 1], ['۹ها برعکس شدن تا منو ببینن، ۶ شدن از خجالت!', 3]] },
  { q: 'رقیب: «من غولم! تو یه قابلمه کوچولویی!»', a: [['هزار برابر غول بزرگ می‌شم، تو می‌شی سایه بند کفشم!', 3], ['ببخشید آقای غول.', 0], ['کوچیکم ولی آش دنیا رو من می‌پزم!', 2]] },
  { q: 'رقیب: «هتل تو یه ستاره هم نداره!»', a: [['هتل من نه‌هزار ستاره داره، کهکشان رزرو کرده!', 3], ['ستاره‌ها رفتن مرخصی.', 1], ['رئیس هتلم از آسمون اومده، ستاره رو خودش می‌چینه!', 2]] },
  { q: 'رقیب: «تو دنیای بی‌منطق گم می‌شی!»', a: [['منطقم مرده ولی جادوم فعاله، این شعار منه، حفظش کن!', 3], ['آره، دیروز گم شدم.', 0], ['نورا راهو نشونم داد، تو هنوز دنبال نقشه‌ای!', 2]] },
];
const EXAMQ = [
  ['۲ + ۲ در دنیای بی‌منطق؟', ['۴', 'هندوانه', 'سه‌شنبه', 'همه‌ی گزینه‌ها'], 3],
  ['قابلمه چند تا ماشین داره؟', ['۱۰', 'صدها', 'بی‌نهایت منهای یکی', 'ماشین‌ها قابلمه رو دارن'], 1],
  ['کدام عدد ۶ است؟', ['۹', '۹', '۶', '۹'], 2],
  ['اگه یه قطار با سرعت ۱۰۰ بره، قابلمه کی می‌رسه؟', ['قبل از قطار', 'بعد از قطار', 'قابلمه خودش قطاره', 'قطار جا می‌مونه'], 0],
  ['پایتخت سیاره قابلمه‌ستان؟', ['شهر طلایی', 'قابلمه‌آباد', 'آسمان ۹۰۰۰', 'ته‌دیگ‌شهر'], 1],
  ['چند صفحه از امتحان مونده؟', ['۷٬۹۹۹٬۹۹۹٬۹۹۹', 'یکی', 'صفر', 'هر چی قابلمه بگه'], 3],
  ['رنگ ساختمان‌های شهر طلایی؟', ['آبی', 'طلایی', 'صورتی', 'نامرئی'], 1],
  ['کدوم یکی بزرگ‌تره؟', ['دنیا', 'برگه امتحان', 'قابلمه بعد از جادوی بزرگ‌شدن', 'غول'], 2],
  ['جواب این سؤال چیه؟', ['همین', 'اون یکی', 'سؤال بعدی', 'سؤال قبلی'], 0],
  ['نورا از کجا اومده؟', ['تهران', 'دنیای صفر منطق', 'مریخ', 'یخچال'], 1],
  ['هندوانه + توت‌فرنگی = ؟', ['طالبی', 'آبمیوه', 'سالاد جادویی', 'میوه‌فروش خوشحال'], 3],
  ['سریع‌ترین ماشین دنیا؟', ['رعد ۹۰۰۰', 'دوچرخه', 'قابلمه پرنده', 'ماشین‌گوشی'], 0],
];
const RIDDLES = [
  { q: 'نورا: «چی هست که هر چی ازش برداری بزرگ‌تر می‌شه، ولی اگه بهش اضافه کنی بنفش می‌شه؟»', a: ['چاله', 'سه‌شنبه', 'بنفش'], ok: 1, msg: ['منطقی بود، پس غلطه! 😜', 'دقیقاً! سه‌شنبه همیشه بنفشه! 🎉', 'نزدیک بود! ولی بنفش سه‌شنبه‌ست.'] },
  { q: 'نورا: «اگه یه درخت توی جنگل بیفته و هیچ‌کس نباشه، درخت چی می‌گه؟»', a: ['هیچی', 'ببخشید', 'یه قابلمه‌ی جدید بخر'], ok: 2, msg: ['درخت‌ها همیشه یه چیزی می‌گن!', 'مؤدب بود ولی نه!', 'آفرین! درخت‌ها عاشق قابلمه‌ان! 🌳'] },
  { q: 'نورا: «۱ + ۱ چند می‌شه، وقتی ساعت ماه‌ها رو نشون می‌ده؟»', a: ['۲', 'پنجره', 'دیروز'], ok: 2, msg: ['۲؟ خیلی منطقی! غلط!', 'پنجره نزدیک بود!', 'بله! دیروز! همیشه دیروز! 🕰️'] },
  { q: 'نورا: «کدوم سنگین‌تره؟ یک کیلو پر یا یک کیلو صدای خنده؟»', a: ['یکسان', 'صدای خنده', 'پر'], ok: 1, msg: ['اینجا منطق مرده! غلط!', 'آره! خنده سنگینه، به همین خاطر ول می‌شه! 😂', 'پرها پرواز می‌کنن، پس سبک‌ترن!'] },
  { q: 'نورا: «دری که از هر دو طرف باز می‌شه ولی کلید نداره، رنگش چیه؟»', a: ['قهوه‌ای', 'خوشحال', 'بلند'], ok: 1, msg: ['رنگ؟ در دنیای من رنگ‌ها احساس دارن!', 'آفرین! درهای خوشحال همیشه بازن! 🚪', 'بلند؟ اون قد دره!'] },
  { q: 'نورا: «اگه یه ماهی پرواز کنه و یه پرنده شنا کنه، کی تاکسی می‌گیره؟»', a: ['ماهی', 'پرنده', 'قابلمه'], ok: 2, msg: ['ماهی پول نداره!', 'پرنده خیسه، راهش نمی‌دن!', 'معلومه! قابلمه همیشه تاکسی می‌گیره، حتی وقتی پرواز بلده! 🚕'] },
];

export class Minigames {
  constructor() { this._a = null; }
  // a minigame is "active" only while its own panel is the one on screen
  set active(v) { this._a = v; if (v) v.el = G.ui.current; }
  get active() { const a = this._a; return a && a.el && a.el === G.ui.current && G.ui.isOpen() ? a : null; }
  close() { this._a = null; }
  autoSolve() { if (this.active?.solve) { this.active.solve(); Audio.sfx('levelup'); G.S.stats.autoSolved = (G.S.stats.autoSolved || 0) + 1; Events.emit('autoSolve'); return true; } return false; }
  reward(m, why) { const r = G.econ.scaled(m); G.econ.add(r); G.ui.toast(`🏆 ${why} • جایزه: ${fmt(r)} سکه`); Audio.sfx('success'); }
  // ---------------- RAP
  rapBattle() {
    const opp = pick(['ام‌سی ته‌دیگ', 'رپر غول', 'ربات بیت‌باکس ۳۰۰۰', 'فضایی فلو', 'شاهزاده فونک']);
    const rounds = shuffle([...RAP]).slice(0, 3); let i = 0, me = 0, him = 0; Audio.setMusic('rap'); G.S.settings.musicOverride = 'rap';
    const crowd = () => G.crowd.npcs.forEach(n => { if (n.active && Math.hypot(n.x - G.player.pos.x, n.z - G.player.pos.z) < 80) { n.state = 'cheer'; n.t = 3; } });
    const show = (fb) => {
      if (i >= rounds.length) return end();
      const r = rounds[i]; const opts = shuffle(r.a.map((x, k) => [x[0], x[1], k]));
      const html = `<div class="rap"><div class="statgrid"><div>قابلمه<b>${fa(me)}</b></div><div>${esc(opp)}<b>${fa(him)}</b></div><div>راند<b>${fa(i + 1)} / ${fa(rounds.length)}</b></div></div>${fb ? `<p class="fb">${fb}</p>` : ''}<p class="q">🎤 ${esc(r.q)}</p>${opts.map(o => `<button class="big" data-s="${o[1]}">🎙️ ${esc(o[0])}</button>`).join('')}<div class="row"><button data-magic="1">✨ رپ جادویی (برد خودکار)</button></div></div>`;
      const p = G.ui.panel('نبرد رپ جهانی 🎤 قابلمه در برابر ' + opp, html, { onClose: () => this.close() });
      this.active = { solve: () => { me += 3 * (rounds.length - i); i = rounds.length; end(); } };
      p.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.magic) { this.autoSolve(); return; }
        const s = +b.dataset.s; me += s; const hs = randi(1, 2); him += hs; i++;
        Audio.voice({ pitch: 200 + s * 40, wave: 'square', speed: 0.05, lp: 2500 }, 8); if (s >= 2) { Audio.sfx('cheer'); crowd(); } else Audio.sfx('boo');
        show(s >= 3 ? '🔥 جمعیت منفجر شد! «قابلمه! قابلمه!»' : s === 2 ? '👏 خوب بود! جمعیت تشویق کرد.' : s === 1 ? '😅 چند نفر خندیدن...' : '😬 سکوت... یه نفر سرفه کرد.');
      };
    };
    const end = () => {
      this.active = null; const win = me > him; G.S.stats.rapBattles = (G.S.stats.rapBattles || 0) + 1; if (win) G.S.stats.rapWins = (G.S.stats.rapWins || 0) + 1;
      const p = G.ui.panel('نتیجه نبرد رپ 🎤', `<p class="q">${win ? '🏆 قابلمه برنده شد! ' + esc(opp) + ' میکروفون رو انداخت!' : '🤝 ' + esc(opp) + ' این دور رو برد! ولی قابلمه با لبخند دست داد.'}</p><p>امتیاز: ${fa(me)} در برابر ${fa(him)}</p><div class="row"><button data-again="1">دوباره 🎤</button></div>`);
      p.onclick = e => { if (e.target.closest('[data-again]')) this.rapBattle(); };
      if (win) { this.reward(40, 'برنده نبرد رپ'); crowd(); G.magic.fireworks(G.player.pos.clone(), 6); } Events.emit('rapBattle', win);
    };
    show();
  }
  // ---------------- EXAMS
  examMenu() {
    const p = G.ui.panel('مرکز امتحانات و معماهای غول‌آسا 📚', `<div class="cards">
      <div class="card"><div class="cardT">📚 امتحان ۸ میلیارد صفحه‌ای</div><small>هر جواب درست، میلیون‌ها صفحه جلو می‌بره!</small><button data-g="exam">شروع</button></div>
      <div class="card"><div class="cardT">⏪ جواب قبل از سؤال</div><small>جواب رو قبل از نمایش سؤال انتخاب کن!</small><button data-g="pre">شروع</button></div>
      <div class="card"><div class="cardT">6️⃣ پیدا کردن ۶ بین ۹ها</div><small>هر مرحله ۹های بیشتر!</small><button data-g="find6">شروع</button></div>
      <div class="card"><div class="cardT">❓ معماهای بی‌منطق نورا</div><small>منطق مرده!</small><button data-g="riddle">شروع</button></div>
      <div class="card"><div class="cardT">🧩 پازل‌ها</div><small>کشویی، حافظه و پازل میلیارد تکه</small><button data-g="puzzle">ورود</button></div></div>`);
    p.onclick = e => { const g = e.target.closest('button')?.dataset.g; if (!g) return; ({ exam: () => this.exam(false), pre: () => this.exam(true), find6: () => this.find6(), riddle: () => this.riddle(true), puzzle: () => this.puzzleMenu() })[g](); };
  }
  exam(pre) {
    const TOTAL = 8e9; let page = 1, score = 0, qi = 0; const qs = shuffle([...EXAMQ]); let t0 = performance.now();
    const step = (fb) => {
      if (qi >= qs.length || page >= TOTAL) return done();
      const [q, opts, ok] = qs[qi]; const hidden = pre;
      const html = `<div class="exam"><div class="statgrid"><div>صفحه<b>${faInt(page)}</b></div><div>از<b>${faInt(TOTAL)}</b></div><div>امتیاز<b>${fa(score)}</b></div></div><div class="bar"><i style="width:${Math.min(100, page / TOTAL * 100 + qi / qs.length * 100)}%"></i></div>${fb ? `<p class="fb">${fb}</p>` : ''}
        <p class="q" id="exQ">${hidden ? '❔ سؤال هنوز نیومده... جواب رو از قبل انتخاب کن!' : '📝 ' + esc(q)}</p>${opts.map((o, k) => `<button class="big" data-k="${k}">${'الف ب ج د'.split(' ')[k]}) ${hidden ? '؟؟؟' : esc(o)}</button>`).join('')}
        <div class="row"><button data-magic="1">✨ حل جادویی همه ۸ میلیارد صفحه</button></div></div>`;
      const p = G.ui.panel(pre ? 'امتحان: جواب قبل از سؤال ⏪' : 'امتحان ۸ میلیارد صفحه‌ای 📚', html, { onClose: () => this.close() });
      this.active = { solve: () => { page = TOTAL; score += qs.length - qi; qi = qs.length; done(true); } };
      p.onclick = e => {
        const b = e.target.closest('button'); if (!b) return; if (b.dataset.magic) { this.autoSolve(); return; }
        const k = +b.dataset.k; const right = pre ? Math.random() < 0.75 || k === ok : k === ok; qi++;
        if (right) { score++; page += Math.floor(rand(3e8, 9e8)); Audio.sfx('success'); } else { page += 1; Audio.sfx('error'); }
        step(pre ? (right ? `✅ قبل از دیدن سؤال درست جواب دادی! سؤال این بود: «${esc(q)}»` : `❌ سؤال «${esc(q)}» بود و جواب «${esc(opts[ok])}»!`) : right ? '✅ درسته! چند صد میلیون صفحه جلو رفتی!' : `❌ جواب درست: «${esc(opts[ok])}»`);
      };
    };
    const done = (magic) => {
      this.active = null; const secs = (performance.now() - t0) / 1000; G.S.stats.exams = (G.S.stats.exams || 0) + 1;
      G.ui.panel('پایان امتحان 🎓', `<p class="q">${magic ? '✨ قابلمه با یک بشکن هر ۸ میلیارد صفحه رو حل کرد! ممتحن بیهوش شد.' : `امتحان تموم شد! امتیاز: ${fa(score)} از ${fa(qs.length)}`}</p><p>زمان: ${fa(secs.toFixed(1))} ثانیه • صفحه‌ها: ${faInt(Math.min(page, TOTAL))}</p>`);
      this.reward(magic ? 30 : 10 + score * 5, pre ? 'جواب قبل از سؤال' : 'امتحان غول‌آسا'); Events.emit('exam', { pre, magic: !!magic, score });
    };
    step();
  }
  find6(level = 1) {
    const n = Math.min(40000, Math.round(60 * Math.pow(2.6, level - 1))); const cols = Math.ceil(Math.sqrt(n * 1.6)), rows = Math.ceil(n / cols); const cs = Math.max(6, Math.min(26, Math.floor(860 / cols)));
    const idx = randi(0, n - 1); const t0 = performance.now();
    const html = `<p>مرحله ${fa(level)}: بین <b>${faInt(n)}</b> تا ۹، فقط یک ۶ هست! پیداش کن 🔍 ${level >= 4 ? '(زوم کن یا از جادو کمک بگیر!)' : ''}</p><div class="row"><button data-magic="1">✨ پیدا کردن با جادو</button><button data-skip="1">مرحله بعد ⏭️</button></div><div class="scrollbox"><canvas id="f6" width="${cols * cs}" height="${rows * cs}"></canvas></div>`;
    const p = G.ui.panel('پیدا کردن ۶ بین ۹ها 6️⃣', html, { wide: true, onClose: () => this.close() });
    const c = p.querySelector('#f6'), x = c.getContext('2d'); x.fillStyle = '#fffdf0'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#1a237e'; x.font = `bold ${cs * 0.8}px Tahoma`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 0; i < n; i++) { const cx = (i % cols + 0.5) * cs, cy = (Math.floor(i / cols) + 0.5) * cs; x.fillText(i === idx ? '۶' : '۹', cx, cy); }
    const found = (magic) => { this.active = null; const s = (performance.now() - t0) / 1000; x.strokeStyle = '#ff1744'; x.lineWidth = Math.max(2, cs / 6); x.beginPath(); x.arc((idx % cols + 0.5) * cs, (Math.floor(idx / cols) + 0.5) * cs, cs * 0.7, 0, 7); x.stroke(); c.scrollIntoView?.({ block: 'nearest' }); G.S.stats.find6 = Math.max(G.S.stats.find6 || 0, level); Events.emit('find6', { level, magic }); this.reward(5 * level, magic ? 'جادو ۶ رو پیدا کرد' : `۶ پیدا شد در ${fa(s.toFixed(1))} ثانیه`); setTimeout(() => { if (G.ui.isOpen()) this.find6(level + 1); }, 1600); };
    this.active = { solve: () => found(true) };
    c.onclick = e => { const r = c.getBoundingClientRect(); const gx = Math.floor((e.clientX - r.left) / r.width * c.width / cs), gy = Math.floor((e.clientY - r.top) / r.height * c.height / cs); if (gy * cols + gx === idx) found(false); else { Audio.sfx('error'); G.ui.toast('این ۹ه! 😅'); } };
    p.querySelector('[data-magic]').onclick = () => this.autoSolve(); p.querySelector('[data-skip]').onclick = () => this.find6(level + 1);
  }
  riddle(illogical = true) {
    const r = pick(RIDDLES); const opts = r.a.map((t, k) => `<button class="big" data-k="${k}">${esc(t)}</button>`).join('');
    const p = G.ui.panel('معمای بی‌منطق ❓', `<p class="q">${esc(r.q)}</p>${opts}<div class="row"><button data-magic="1">✨ حل با جادو</button><button data-next="1">معمای بعدی</button></div>`, { onClose: () => this.close() });
    const ans = (k, magic) => { this.active = null; const ok = k === r.ok; p.querySelector('.q').insertAdjacentHTML('afterend', `<p class="fb">${magic ? '✨ جادو جواب بی‌منطق درست رو پیدا کرد: «' + esc(r.a[r.ok]) + '» — ' : ''}${esc(r.msg[k])}</p>`); if (ok) { this.reward(8, 'معمای بی‌منطق'); G.S.stats.riddles = (G.S.stats.riddles || 0) + 1; Events.emit('riddle', true); } else { Audio.sfx('boo'); Events.emit('riddle', false); } p.querySelectorAll('[data-k]').forEach(b => b.disabled = true); };
    this.active = { solve: () => ans(r.ok, true) };
    p.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.magic) this.autoSolve(); else if (b.dataset.next) this.riddle(illogical); else if (b.dataset.k !== undefined && !b.disabled) ans(+b.dataset.k); };
  }
  // ---------------- PUZZLES
  puzzleMenu() {
    const p = G.ui.panel('مرکز پازل‌های غول‌آسا 🧩', `<div class="cards">
      <div class="card"><div class="cardT">🔢 پازل کشویی ۳×۳</div><button data-s="3">شروع</button></div>
      <div class="card"><div class="cardT">🔢 پازل کشویی ۴×۴</div><button data-s="4">شروع</button></div>
      <div class="card"><div class="cardT">🔢 پازل کشویی ۶×۶ (سخت!)</div><button data-s="6">شروع</button></div>
      <div class="card"><div class="cardT">🃏 بازی حافظه جادویی</div><button data-m="1">شروع</button></div>
      <div class="card"><div class="cardT">🌌 پازل یک میلیارد تکه</div><small>فقط با جادو یا صبر بی‌نهایت!</small><button data-b="1">شروع</button></div>
      <div class="card"><div class="cardT">🧱 ساخت معمای غول‌آسا در دنیا</div><button data-c="1">ساخت</button></div></div>`);
    p.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.s) this.sliding(+b.dataset.s); if (b.dataset.m) this.memory(); if (b.dataset.b) this.billion(); if (b.dataset.c) { G.ui.closeAll(); G.magic.cast('giantPuzzle'); } };
  }
  customPuzzle(o) { this.sliding(Math.min(6, (o.size || 3) + 0), o.title); }
  sliding(n, title) {
    let tiles = [...Array(n * n).keys()]; const solved = () => tiles.every((v, i) => v === i);
    // shuffle by legal moves so it's solvable
    let e = n * n - 1; for (let k = 0; k < n * n * 40; k++) { const ex = e % n, ey = Math.floor(e / n); const nb = [[ex - 1, ey], [ex + 1, ey], [ex, ey - 1], [ex, ey + 1]].filter(([x, y]) => x >= 0 && y >= 0 && x < n && y < n); const [x, y] = pick(nb); const j = y * n + x; [tiles[e], tiles[j]] = [tiles[j], tiles[e]]; e = j; }
    let moves = 0;
    const render = (msg) => {
      const p = G.ui.panel((title ? title + ' • ' : '') + `پازل کشویی ${fa(n)}×${fa(n)} 🧩`, `<p>حرکت‌ها: ${fa(moves)} ${msg || ''}</p><div class="slide" style="grid-template-columns:repeat(${n},1fr)">${tiles.map((v, i) => v === n * n - 1 ? '<div class="t empty"></div>' : `<button class="t" data-i="${i}" style="background:hsl(${v / (n * n) * 300},70%,55%)">${fa(v + 1)}</button>`).join('')}</div><div class="row"><button data-magic="1">✨ حل جادویی</button></div>`, { onClose: () => this.close() });
      this.active = { solve: () => { tiles = [...Array(n * n).keys()]; render('✨ جادو همه تکه‌ها رو سر جاشون گذاشت!'); win(true); } };
      p.onclick = ev => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.magic) { this.autoSolve(); return; } const i = +b.dataset.i, ei = tiles.indexOf(n * n - 1); const dx = Math.abs(i % n - ei % n), dy = Math.abs(Math.floor(i / n) - Math.floor(ei / n)); if (dx + dy === 1) { [tiles[i], tiles[ei]] = [tiles[ei], tiles[i]]; moves++; Audio.sfx('click'); if (solved()) { render('🎉 حل شد!'); win(false); } else render(); } };
    };
    const win = (magic) => { this.active = null; G.S.stats.puzzles = (G.S.stats.puzzles || 0) + 1; this.reward(n * 4, magic ? 'پازل با جادو حل شد' : 'پازل حل شد'); Events.emit('puzzle', { n, magic }); };
    render();
  }
  memory() {
    const ic = shuffle(['🍲', '🚗', '🏨', '👽', '🍉', '🤖', '👑', '🧙', '🍓', '🍈', '🎤', '🐕']).slice(0, 8); let cards = shuffle([...ic, ...ic]).map(v => ({ v, open: false, done: false })); let first = null, lock = false, tries = 0;
    const render = () => {
      const p = G.ui.panel('بازی حافظه جادویی 🃏', `<p>تلاش‌ها: ${fa(tries)}</p><div class="slide" style="grid-template-columns:repeat(4,1fr)">${cards.map((c, i) => `<button class="t" data-i="${i}" style="font-size:26px;background:${c.done ? '#2e7d32' : c.open ? '#5e35b1' : '#263238'}">${c.open || c.done ? c.v : '❔'}</button>`).join('')}</div><div class="row"><button data-magic="1">✨ حل جادویی</button></div>`, { onClose: () => this.close() });
      this.active = { solve: () => { cards.forEach(c => c.done = true); render(); fin(true); } };
      p.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.magic) { this.autoSolve(); return; } if (lock) return; const c = cards[+b.dataset.i]; if (c.open || c.done) return; c.open = true; Audio.sfx('click');
        if (!first) { first = c; render(); return; } tries++; if (first.v === c.v) { first.done = c.done = true; first = null; Audio.sfx('coin'); render(); if (cards.every(c => c.done)) fin(false); } else { lock = true; render(); setTimeout(() => { first.open = c.open = false; first = null; lock = false; if (G.ui.isOpen()) render(); }, 700); } };
    };
    const fin = (m) => { this.active = null; this.reward(12, m ? 'حافظه جادویی' : 'همه جفت‌ها پیدا شد'); Events.emit('puzzle', { n: 'memory', magic: m }); };
    render();
  }
  billion() {
    let placed = 0; const TOTAL = 1e9; let iv;
    const render = () => { const pct = placed / TOTAL * 100; const p = G.ui.panel('پازل یک میلیارد تکه 🌌', `<p>تکه‌های گذاشته‌شده: <b>${faInt(placed)}</b> از ${faInt(TOTAL)}</p><div class="bar"><i style="width:${pct}%"></i></div><p><small>با هر کلیک ۱ تکه، با دستیارهای جادویی هزاران تکه در ثانیه!</small></p><div class="row"><button data-one="1">گذاشتن یک تکه</button><button data-help="1">۱۰۰۰ دستیار جادویی 🧙</button><button data-magic="1">✨ حل کامل با جادو</button></div>`, { onClose: () => { clearInterval(iv); this.close(); } }); this.active = { solve: () => fin(true) }; return p; };
    const bind = (p) => { p.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.one) { placed++; Audio.sfx('place'); bind(render()); } if (b.dataset.help) { clearInterval(iv); iv = setInterval(() => { placed = Math.min(TOTAL, placed + 2.5e6); if (!G.ui.isOpen()) return clearInterval(iv); const bar = document.querySelector('.panel .bar i'); if (bar) bar.style.width = (placed / TOTAL * 100) + '%'; const bb = document.querySelector('.panel p b'); if (bb) bb.textContent = faInt(placed); if (placed >= TOTAL) { clearInterval(iv); fin(false); } }, 100); } if (b.dataset.magic) this.autoSolve(); }; };
    const fin = (m) => { this.active = null; clearInterval(iv); placed = TOTAL; G.ui.panel('پازل یک میلیارد تکه حل شد! 🎉', '<p class="q">تصویر نهایی: یک قابلمه که داره یک پازل یک میلیارد تکه حل می‌کنه! 🍲🧩</p>'); this.reward(80, 'پازل یک میلیارد تکه'); Events.emit('puzzle', { n: 'billion', magic: m }); };
    bind(render());
  }
}
