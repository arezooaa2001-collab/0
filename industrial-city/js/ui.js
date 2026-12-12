import { THREE, G, clamp, faNum, faTime, fa1, PI } from './core.js';
import { emit } from './particles.js';
import { Audio } from './audio.js';
import { ZONES } from './zones.js';
import { THEMES } from './regions.js';
import { ABIL_TOOLS } from './abilities.js';
const MODALS = ['shop', 'zmap', 'settings', 'jobs', 'bcat', 'bshop', 'ach', 'daily'];

const $ = (id) => document.getElementById(id);
const _p = new THREE.Vector3();

export const TOOLS = [
  { id: 'wrench', icon: 'i-gear', name: 'آچار حرفه‌ای', desc: 'هر سطح کارهای تعمیری را ۲۰٪ سریع‌تر می‌کند.', prices: [150, 350, 700, 1200, 2000] },
  { id: 'boots', icon: 'i-boot', name: 'پوتین سبک ایمنی', desc: 'هر سطح ۸٪ به سرعت راه رفتن، دویدن و ملق اضافه می‌کند.', prices: [200, 450, 900, 1600] },
  { id: 'gloves', icon: 'i-glove', name: 'دستکش حمل بار', desc: 'هر سطح یک بار بیشتر در هر نوبت حمل می‌کنی.', prices: [300, 900] },
  { id: 'spring', icon: 'i-spring', name: 'زانوبند فنری', desc: 'پرش، ملق و پشتک بلندتر؛ رسیدن به بالای کانتینرها و سکوها آسان‌تر.', prices: [250, 600, 1100] },
  { id: 'drill', icon: 'i-drill', name: 'دریل شارژی', desc: 'کارهای آچاری و دریلی را تقریباً دو برابر سریع می‌کند.', prices: [1500] },
  { id: 'radio', icon: 'i-radio', name: 'بی‌سیم پیشرفته', desc: 'هر سطح ۱۵٪ پاداش بیشتر برای همه کارها و ماموریت‌ها.', prices: [400, 900, 1600, 2600] },
  { id: 'scanner', icon: 'i-scan', name: 'اسکنر کار', desc: 'کارهای کوچک را روی نقشه و لبه صفحه نشان می‌دهد.', prices: [800] },
  { id: 'jetpack', icon: 'i-jet', name: 'جت‌پک موشکی', desc: 'بپر و دکمهٔ پرش را نگه دار تا با شعله‌های موشک پرواز کنی! سطح ۲ سوخت بیشتر دارد. روی زمین خودش پر می‌شود.', prices: [600, 1500] },
  { id: 'dog', icon: 'i-paw', name: 'سگ همراه (پاپی)', desc: 'یک سگ باهوش و مهربان که همه‌جا دنبالت می‌آید، کنارت در هلیکوپتر می‌نشیند، توپ می‌آورد و نوازش را دوست دارد.', prices: [350] },
];
TOOLS.push(...ABIL_TOOLS);
export const HELMETS = [['#ffc21a', 0], ['#f4f4f0', 0], ['#ff7a00', 120], ['#2f7fd0', 120], ['#d8262a', 120], ['#3aa655', 120], ['#1d1d1f', 200], ['#d4af37', 900]];
export const VESTS = [['#ff7a00', 0], ['#d8ff1a', 0], ['#ffd21a', 120], ['#ff3b6b', 150], ['#38e1ff', 150], ['#9b5cff', 200]];
export const SKINS = ['#f1c7a0', '#d9a77c', '#c08a5e', '#9a6a45', '#7a4f33'];

// ranks: earned coins over the whole career move the worker up
export const RANKS = [
  [0, 'کارآموز'], [300, 'کارگر ساده'], [900, 'کارگر ماهر'], [2000, 'تکنسین'], [3800, 'استادکار'],
  [6500, 'سرپرست شیفت'], [10000, 'سرکارگر'], [15000, 'مهندس ارشد'], [22000, 'مدیر کارخانه'], [32000, 'رئیس صنعت‌شهر'],
];
export function rankOf(earned) { let i = 0; while (i + 1 < RANKS.length && earned >= RANKS[i + 1][0]) i++; return i; }

export const UI = {
  init(game) {
    this.game = game;
    this.el = { money: $('money'), moneyV: $('moneyV'), zoneName: $('zoneName'), mTitle: $('mTitle'), mDesc: $('mDesc'), mBar: $('mBar'), mSteps: $('mSteps'), mReward: $('mReward'), mNext: $('mNext'), reqBtn: $('reqBtn'), sideList: $('sideList'), zpText: $('zpText'), zpBar: $('zpBar'), clock: $('clock'), toasts: $('toasts'), prompt: $('prompt'), promptT: $('promptT'), actBtn: $('actBtn'), actLbl: $('actLbl'), ring: $('workRing'), ringFg: $('ringFg'), ringT: $('ringT'), edge: $('edge'), edgeD: $('edgeD'), hud: $('hud'), vp: $('vehPrompt'), vpTitle: $('vpTitle'), vpText: $('vpText'), travel: $('travel'), trTitle: $('trTitle'), trText: $('trText'), trBar: $('trBar'), big: $('bigMsg'), bmT: $('bmT'), bmP: $('bmP'), fps: $('fps'), minimap: $('minimap') };
    this.mctx = this.el.minimap.getContext('2d');
    this.el.reqBtn.addEventListener('click', () => this.open('jobs'));
    $('jobsBtn').addEventListener('click', () => this.open('jobs'));
    $('shopBtn').addEventListener('click', () => this.open('shop'));
    $('mapBtn').addEventListener('click', () => this.open('zmap'));
    $('dailyBtn').addEventListener('click', () => this.open('daily'));
    $('dClaim').addEventListener('click', () => G.game.prog && G.game.prog.claim());
    $('achTabs').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { Audio.play('click'); this.achTab(b.dataset.t); }));
    $('setBtn').addEventListener('click', () => this.open('settings'));
    $('achBtn').addEventListener('click', () => this.open('ach'));
    $('callBtn').addEventListener('click', () => { Audio.init(); Audio.play('click'); G.game && G.game.callNear(); });
    $('zCall').addEventListener('click', () => { Audio.play('click'); this.close('zmap'); G.trip && G.trip.recall(); });
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => this.close(b.dataset.close)));
    document.querySelectorAll('.modal').forEach((m) => m.addEventListener('pointerdown', (e) => { if (e.target === m) this.close(m.id); }));
    document.querySelectorAll('#shop .tabs button').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll('#shop .tabs button').forEach((x) => x.classList.toggle('on', x === b));
      this.shopTab = b.dataset.tab;
      $('shopTools').classList.toggle('hidden', b.dataset.tab !== 'tools');
      $('shopLook').classList.toggle('hidden', b.dataset.tab !== 'look');
      $('shopGarage').classList.toggle('hidden', b.dataset.tab !== 'garage');
      $('shopStyle').classList.toggle('hidden', b.dataset.tab !== 'style');
      if (b.dataset.tab === 'garage' && G.game.garage) G.game.garage.render($('shopGarage'));
      if (b.dataset.tab === 'style' && G.game.wardrobe) G.game.wardrobe.render($('shopStyle'));
      Audio.play('click');
    }));
    // settings
    const seg = (id, key, fn) => {
      const root = $(id);
      root.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { const v = b.dataset[key]; fn(v); this.syncSettings(); Audio.play('click'); }));
    };
    seg('qSeg', 'q', (v) => game.setQuality(v));
    seg('sSeg', 's', (v) => { G.save.settings.sound = v === '1'; Audio.setEnabled(G.save.settings.sound); });
    seg('dSeg', 'd', (v) => (G.save.settings.daynight = v === '1'));
    seg('fSeg', 'f', (v) => { G.save.settings.fps = v === '1'; this.el.fps.classList.toggle('hidden', !G.save.settings.fps); });
    $('resetBtn').addEventListener('click', (e) => game.confirmTap(e.currentTarget, 'مطمئنی؟ دوباره بزن', () => game.resetSave()));
    $('vpDecline').addEventListener('click', () => { Audio.play('click'); G.trip && G.trip.decline(); });
    $('trSkip').addEventListener('click', () => { Audio.play('click'); G.trip && G.trip.skip(); });
    $('trCam').addEventListener('click', () => { Audio.play('click'); game.cam.travelMode = (game.cam.travelMode + 1) % 3; });
    seg('wSeg', 'w', (v) => (G.save.settings.weather = v === '1'));
    seg('jSeg', 'j', (v) => { G.save.settings.jumpPlus = v === '1'; if (v === '1') this.toast('پرش‌ها یک متر بلندتر شد!', 'good', null, 2400); });
    seg('kSeg', 'k', (v) => { G.save.settings.flipPlus = v === '1'; if (v === '1') this.toast('ملق و پشتک یک متر بالاتر می‌روند!', 'good', null, 2400); });
    this.el.rank = $('rank'); this.el.rkN = $('rkN'); this.el.rkBar = $('rkBar');
    this.el.race = $('race'); this.el.rcT = $('rcT'); this.el.rcC = $('rcC'); this.el.rcB = $('rcB');
    this.el.keysHtml = $('keys').innerHTML;
    this.floats = [];
  },
  open(id) {
    if (id === 'shop') this.renderShop();
    if (id === 'zmap') this.renderZones();
    if (id === 'settings') this.syncSettings();
    if (id === 'jobs') this.renderJobs();
    if (id === 'ach' && G.game.ach) { G.game.ach.render(); this.achTab('ach'); }
    if (id === 'daily' && G.game.prog) { G.game.prog.roll(); G.game.prog.render(); }
    for (const m of MODALS) $(m).classList.toggle('hidden', m !== id);
    G.paused = true; Audio.play('click');
  },
  achTab(t) {
    $('achTabs').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    $('achList').classList.toggle('hidden', t !== 'ach'); $('statList').classList.toggle('hidden', t !== 'stat');
    if (t === 'stat' && G.game.prog) G.game.prog.renderStats();
  },
  close(id) { $(id).classList.add('hidden'); G.paused = MODALS.some((m) => !$(m).classList.contains('hidden')); },
  anyOpen() { return MODALS.some((m) => !$(m).classList.contains('hidden')); },
  syncSettings() {
    const s = G.save.settings;
    const on = (id, key, val) => $(id).querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset[key] === val));
    on('wSeg', 'w', s.weather === false ? '0' : '1');
    on('jSeg', 'j', s.jumpPlus ? '1' : '0'); on('kSeg', 'k', s.flipPlus ? '1' : '0');
    on('qSeg', 'q', G.qAuto ? 'auto' : s.quality); { const q = $('qNow'); if (q) q.textContent = (G.qAuto ? 'الان: ' : '') + ({ low: 'سبک و روان', med: 'سایه و جزئیات متوسط', high: 'سایه دقیق، درخشش نور، رنگ سینمایی', ultra: 'بیشترین وضوح، سایه ۴K، درخشش کامل، جمعیت بیشتر' }[G.quality] || ''); } on('sSeg', 's', s.sound ? '1' : '0'); on('dSeg', 'd', s.daynight ? '1' : '0'); on('fSeg', 'f', s.fps ? '1' : '0');
  },
  // ------------------------------------------------------------ money & messages
  setMoney(v) { this.el.moneyV.textContent = faNum(v); },
  energy(v, bump) {
    const e = this.el.en || (this.el.en = { box: $('energy'), bar: $('enBar'), t: $('enV') });
    if (!e.box) return;
    e.bar.style.width = clamp(v, 0, 100) + '%';
    e.bar.style.background = v < 25 ? 'linear-gradient(90deg,#ff3b30,#ff7a00)' : v > 85 ? 'linear-gradient(90deg,#3ddc84,#b8f000)' : 'linear-gradient(90deg,#ffc21a,#3ddc84)';
    e.t.textContent = faNum(v) + '٪';
    e.box.classList.toggle('low', v < 25);
    if (bump) { e.box.classList.remove('bump'); void e.box.offsetWidth; e.box.classList.add('bump'); }
  },
  // gift: money that doesn't count as earned (promotion gifts), so one promotion can't trigger the next
  addMoney(n, worldPos, gift = false) {
    G.save.money = Math.max(0, G.save.money + n);
    if (n > 0 && !gift) G.save.stats.earned = (G.save.stats.earned || 0) + n;
    this.setMoney(G.save.money);
    this.el.money.classList.remove('bump'); void this.el.money.offsetWidth; this.el.money.classList.add('bump');
    if (worldPos && n > 0) this.floatText('+' + faNum(n), worldPos);
    this.rank(true);
  },
  // rank badge; a promotion pays a bonus and is celebrated
  rank(check) {
    const st = G.save.stats, e = st.earned || 0, i = rankOf(e);
    const lo = RANKS[i][0], hi = i + 1 < RANKS.length ? RANKS[i + 1][0] : lo;
    this.el.rkN.textContent = RANKS[i][1] + ' ★' + faNum(i + 1);
    this.el.rkBar.style.width = (hi > lo ? clamp((e - lo) / (hi - lo), 0, 1) * 100 : 100) + '%';
    if (G.save.rank == null) G.save.rank = i;
    if (check && i > G.save.rank) {
      G.save.rank = i;
      const bonus = (i + 1) * 100, p = G.player;
      setTimeout(() => {
        Audio.play('big');
        this.big('ترفیع گرفتی! ★' + faNum(i + 1), 'عنوان جدید: «' + RANKS[i][1] + '»، هدیه: ' + faNum(bonus) + ' سکه', 4200);
        if (p) emit.confetti(p.pos.x, p.pos.y + 2.2, p.pos.z);
        this.addMoney(bonus, p ? p.pos : null, true);
      }, 1800);
    }
  },
  // the transport button pulses after the transport left without the player
  callHint(on) { $('callBtn').classList.toggle('pulse', !!on); },
  // driving controls in place of the walking ones
  driveHud(on, kind) {
    const h = this.el.hud;
    const heli = !!on && kind === 'heli', bike = !!on && kind === 'bike';
    h.classList.toggle('drive', !!on); h.classList.toggle('fork', !!on && kind === 'fork'); h.classList.toggle('heli', heli); h.classList.toggle('bike', bike);
    const lbl = (id, t) => { const e = $(id).querySelector('span'); if (e) e.textContent = t; };
    lbl('dUp', heli ? 'بالا' : bike ? 'تک‌چرخ' : 'چنگال بالا'); lbl('dDown', heli ? 'پایین' : 'چنگال پایین');
    lbl('dHorn', heli ? 'نورافکن' : 'بوق'); lbl('dBrake', heli ? 'توقف' : 'ترمز');
    $('flyHud').classList.toggle('hidden', !heli);
    const k = $('keys');
    if (heli) k.innerHTML = 'جلو / عقب <kbd>W</kbd>/<kbd>S</kbd> · چرخش <kbd>A</kbd>/<kbd>D</kbd> · بالا <kbd>Space</kbd> · پایین <kbd>Shift</kbd> · توقف در هوا <kbd>Q</kbd> · نورافکن <kbd>H</kbd> · فرود و پیاده شدن <kbd>E</kbd>';
    else if (on) k.innerHTML = 'گاز / دنده عقب <kbd>W</kbd>/<kbd>S</kbd> · فرمان <kbd>A</kbd>/<kbd>D</kbd> · ترمز <kbd>Space</kbd> · بوق <kbd>H</kbd>' + (kind === 'fork' ? ' · چنگال <kbd>R</kbd>/<kbd>F</kbd>' : ' · نیترو <kbd>N</kbd> · دریفت: ترمز + فرمان در سرعت') + (bike ? ' · تک‌چرخ <kbd>R</kbd>' : '') + ' · پیاده شدن <kbd>E</kbd>';
    else k.innerHTML = this.el.keysHtml;
  },
  // the drone: the forklift's up / down buttons climb and sink, the stick flies it
  droneHud(on) {
    const lbl = (id, t) => { const e = $(id).querySelector('span'); if (e) e.textContent = t; };
    if (on) { lbl('dUp', 'بالا'); lbl('dDown', 'پایین'); }
    const k = $('keys');
    if (on) k.innerHTML = 'پرواز پهپاد <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> · بالا <kbd>Space</kbd> · پایین <kbd>Shift</kbd> · برگشت پهپاد <kbd>J</kbd> یا <kbd>E</kbd>';
    else if (!this.el.hud.classList.contains('drive')) k.innerHTML = this.el.keysHtml;
  },
  // altitude, speed and rotor speed while flying
  flyHud(V) {
    if (!this.fh) this.fh = { alt: $('fhAlt'), spd: $('fhSpd'), rpm: $('fhRpm'), vs: $('fhVs') };
    const f = this.fh;
    f.alt.textContent = faNum(Math.max(0, V.h)); f.spd.textContent = faNum(V.speed * 3.6);
    f.rpm.style.width = Math.round(V.spin * 100) + '%'; f.rpm.parentNode.parentNode.classList.toggle('low', V.spin < 0.99);
    f.vs.textContent = V.vy > 0.4 ? '▲' : V.vy < -0.4 ? '▼' : '•';
  },
  // race timer
  race(st) {
    const e = this.el;
    e.race.classList.toggle('hidden', !st); e.hud.classList.toggle('racing', !!st);
    if (!st) return;
    const m = Math.floor(st.t / 60), sec = st.t - m * 60;
    e.rcT.textContent = (m + ':' + (sec < 10 ? '0' : '') + sec.toFixed(1)).replace('.', '٫').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
    e.rcC.textContent = 'دروازه ' + faNum(Math.min(st.i, st.n)) + ' از ' + faNum(st.n);
    e.rcB.textContent = st.best ? 'رکورد: ' + fa1(st.best) : '';
  },
  floatText(text, wp) {
    _p.set(wp.x, wp.y + 2.1, wp.z).project(G.camera);
    if (_p.z > 1) return;
    const d = document.createElement('div'); d.className = 'float'; d.textContent = text;
    d.style.left = ((_p.x * 0.5 + 0.5) * innerWidth) + 'px'; d.style.top = ((-_p.y * 0.5 + 0.5) * innerHeight) + 'px';
    this.el.hud.appendChild(d); setTimeout(() => d.remove(), 1500);
  },
  toast(text, kind = '', tag = null, dur = 5200) {
    const box = this.el.toasts;
    const max = innerHeight < 520 ? 1 : innerWidth < 760 ? 2 : 3;
    while (box.children.length >= max) box.firstChild.remove();
    const d = document.createElement('div'); d.className = 'toast ' + kind;
    if (tag) { const t = document.createElement('span'); t.className = 'tag'; t.textContent = tag; d.appendChild(t); }
    const s = document.createElement('span'); s.textContent = text; d.appendChild(s);
    box.appendChild(d);
    setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 450); }, dur);
  },
  big(title, sub, dur = 3600) {
    this.el.bmT.textContent = title; this.el.bmP.textContent = sub || '';
    const b = this.el.big; b.classList.remove('hidden');
    const inner = b.firstElementChild; inner.style.animation = 'none'; void inner.offsetWidth; inner.style.animation = '';
    clearTimeout(this.bigT); this.bigT = setTimeout(() => b.classList.add('hidden'), dur);
  },
  // ------------------------------------------------------------ mission panel
  mission(v) {
    const e = this.el;
    if (e.mTitle.textContent !== v.title) e.mTitle.textContent = v.title;
    if (e.mDesc.textContent !== v.desc) e.mDesc.textContent = v.desc;
    e.mBar.style.width = (v.total ? (100 * v.done) / v.total : 0) + '%';
    e.mSteps.textContent = v.total ? 'پیشرفت: ' + faNum(v.done) + ' از ' + faNum(v.total) + (v.carry ? ' · در دست: ' + faNum(v.carry) : '') : '';
    e.mReward.textContent = v.reward ? faNum(v.reward) + ' سکه' : '—';
    e.mNext.textContent = 'ماموریت بعدی تا ' + faTime(v.next) + (v.pending ? ' · در صف: ' + faNum(v.pending) : '');
    e.reqBtn.classList.toggle('hidden', !!v.reward);
  },
  sideList(side, p) {
    const ul = this.el.sideList;
    const key = side.map((s) => s.label + Math.round(Math.hypot(s.pos.x - p.pos.x, s.pos.z - p.pos.z) / 5)).join('|');
    if (key === this.sideKey) return; this.sideKey = key;
    ul.textContent = '';
    if (!side.length) { const li = document.createElement('li'); li.textContent = 'به‌زودی...'; ul.appendChild(li); return; }
    for (const s of side) {
      const li = document.createElement('li');
      const a = document.createElement('span'); a.textContent = s.label;
      const b = document.createElement('span'); b.textContent = faNum(Math.hypot(s.pos.x - p.pos.x, s.pos.z - p.pos.z)) + ' متر | ' + faNum(s.pay) + ' سکه';
      li.append(a, b); ul.appendChild(li);
    }
  },
  zoneProgress(zp) {
    const n = Math.min(zp.done, zp.need);
    this.el.zpText.textContent = zp.completed ? 'این بخش تمام شد! منتظر ماشین اعزام باش' : 'پیشرفت این بخش: ' + faNum(n) + ' از ' + faNum(zp.need) + ' ماموریت';
    this.el.zpBar.style.width = (zp.completed ? 100 : (100 * n) / zp.need) + '%';
  },
  zone(name) { this.el.zoneName.textContent = name; },
  clock(h) { const hh = Math.floor(h), mm = Math.floor((h - hh) * 60); this.el.clock.textContent = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm; },
  // ------------------------------------------------------------ action prompt + work ring
  action(label) {
    if (label === this.lastAct) return; this.lastAct = label;
    const e = this.el;
    if (label) { e.promptT.textContent = label; e.prompt.classList.remove('hidden'); e.actBtn.classList.remove('off'); e.actLbl.textContent = label.length > 12 ? label.split(' ')[0] : label; }
    else { e.prompt.classList.add('hidden'); e.actBtn.classList.add('off'); e.actLbl.textContent = 'کار'; }
  },
  ring(k) {
    const e = this.el;
    if (k == null) { if (!this.ringHidden) { e.ring.classList.add('hidden'); this.ringHidden = true; } return; }
    if (this.ringHidden !== false) { e.ring.classList.remove('hidden'); this.ringHidden = false; }
    e.ringFg.setAttribute('stroke-dashoffset', String(251.3 * (1 - k)));
    e.ringT.textContent = faNum(k * 100) + '٪';
  },
  // ------------------------------------------------------------ off-screen objective arrow
  edge(t, cam) {
    const e = this.el;
    if (!t) { e.edge.classList.add('hidden'); e.edgeD.classList.add('hidden'); return; }
    _p.set(t.x, t.y + 0.6, t.z).project(cam);
    const behind = _p.z > 1;
    let x = _p.x, y = _p.y;
    if (behind) { x = -x; y = -y; }
    const inside = !behind && Math.abs(x) < 0.9 && Math.abs(y) < 0.86;
    const W = innerWidth, H = innerHeight;
    if (inside) {
      e.edge.classList.add('hidden');
      e.edgeD.classList.remove('hidden');
      e.edgeD.style.left = ((x * 0.5 + 0.5) * W) + 'px'; e.edgeD.style.top = ((-y * 0.5 + 0.5) * H) + 'px';
      e.edgeD.textContent = faNum(t.d) + ' متر';
    } else {
      const a = Math.atan2(y, x), r = Math.max(Math.abs(Math.cos(a)) / 0.9, Math.abs(Math.sin(a)) / 0.82);
      const ex = Math.cos(a) / r, ey = Math.sin(a) / r;
      const sx = (ex * 0.5 + 0.5) * W, sy = (-ey * 0.5 + 0.5) * H;
      e.edge.classList.remove('hidden');
      e.edge.style.left = sx + 'px'; e.edge.style.top = sy + 'px';
      e.edge.style.transform = 'rotate(' + (PI / 2 - a) + 'rad)';
      e.edgeD.classList.remove('hidden');
      e.edgeD.style.left = (sx - Math.cos(a) * 34) + 'px'; e.edgeD.style.top = (sy + Math.sin(a) * 34 + 26) + 'px';
      e.edgeD.textContent = faNum(t.d) + ' متر';
    }
  },
  // ------------------------------------------------------------ minimap
  buildMap(K) {
    const b = K.bounds || { x0: -70, x1: 70, z0: -70, z1: 70 };
    const S = 4, mx0 = b.x0 - 10, mz0 = -80, mw = b.x1 - b.x0 + 20, mh = b.z1 + 90;
    const c = document.createElement('canvas'); c.width = mw * S; c.height = mh * S;
    const x = c.getContext('2d');
    x.setTransform(S, 0, 0, S, -mx0 * S, -mz0 * S);
    x.fillStyle = '#26303a'; x.fillRect(mx0, mz0, mw, mh);
    x.fillStyle = '#323d48'; x.fillRect(b.x0, -48, b.x1 - b.x0, b.z1 + 48);
    x.fillStyle = '#1b2026';
    for (const r of K.mapPaint) if (r.t === 'road') x.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0);
    for (const col of G.colliders) {
      if (col.dyn || col.tag === 'veh' || col.tag === 'bound' || col.y1 < 0.6) continue;
      const h = col.y1;
      x.fillStyle = h > 6 ? '#7b8796' : h > 2.5 ? '#626e7c' : '#4e5965';
      if (col.t === 1) { x.beginPath(); x.arc(col.x, col.z, col.r, 0, 7); x.fill(); }
      else { x.save(); x.translate(col.x, col.z); x.rotate(-col.ry); x.fillRect(-col.hx, -col.hz, col.hx * 2, col.hz * 2); x.restore(); }
    }
    for (const r of K.mapPaint) if (r.t === 'shop' || r.t === 'home') { x.fillStyle = r.t === 'home' ? '#3ddc84' : '#ff5fa2'; x.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); }
    x.strokeStyle = 'rgba(255,194,26,.5)'; x.lineWidth = 0.6; x.strokeRect(b.x0, -70, b.x1 - b.x0, b.z1 + 70);
    this.mapCanvas = c; this.mapRect = [mx0, mz0, mw, mh];
    // the road corridors out to the tunnels lie outside that picture: drawn as plain shapes
    const out = this.mapOut = [];
    for (const r of K.corridors || []) out.push([r[0], r[1], r[2], r[3], '#26303a']);
    for (const r of K.mapPaint) if (r.t === 'road' && (r.x0 < mx0 || r.x1 > mx0 + mw || r.z1 > mz0 + mh)) out.push([r.x0, r.z0, r.x1, r.z1, '#1b2026']);
    for (const r of K.tunnels || []) out.push([r[0], r[1], r[2], r[3], '#06080a']);
  },
  drawMap(player, camYaw, missions, npcs, veh) {
    const ctx = this.mctx, W = 300, k = W / 80;
    const c = Math.cos(camYaw), s = Math.sin(camYaw);
    // u = dx*c - dz*s ; v = dx*s + dz*c  (camera forward points up)
    const px = player.pos.x, pz = player.pos.z;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#141a20'; ctx.fillRect(0, 0, W, W);
    const a = c * k, b = s * k, cc = -s * k, d = c * k;
    ctx.setTransform(a, b, cc, d, W / 2 - (a * px + cc * pz), W / 2 - (b * px + d * pz));
    for (const o of this.mapOut || []) { ctx.fillStyle = o[4]; ctx.fillRect(o[0], o[1], o[2] - o[0], o[3] - o[1]); }
    if (this.mapCanvas) { const r = this.mapRect; ctx.drawImage(this.mapCanvas, r[0], r[1], r[2], r[3]); }
    const dot = (x, z, r, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, z, r, 0, 7); ctx.fill(); };
    for (const n of npcs) if (!n.seated && !n.seq) dot(n.pos.x, n.pos.z, 0.9, '#e8edf2');
    if (veh) {
      ctx.save(); ctx.translate(veh.group.position.x, veh.group.position.z); ctx.rotate(-veh.group.rotation.y);
      ctx.fillStyle = '#ffc21a'; ctx.fillRect(-veh.halfW, -veh.len / 2, veh.halfW * 2, veh.len); ctx.restore();
    }
    if (G.save.tools.scanner) for (const sj of missions.side) dot(sj.pos.x, sj.pos.z, 1.3, '#3ddc84');
    const pulse = 1.6 + Math.sin(G.t * 5) * 0.4;
    for (const mk of missions.markers) {
      if (!mk.g.visible) continue;
      ctx.fillStyle = 'rgba(255,194,26,.25)'; ctx.beginPath(); ctx.arc(mk.g.position.x, mk.g.position.z, pulse * 1.8, 0, 7); ctx.fill();
      dot(mk.g.position.x, mk.g.position.z, 1.6, mk.slot && mk.slot.kind === 'drop' ? '#3ddc84' : mk.slot && mk.slot.kind === 'pickup' ? '#38e1ff' : '#ffc21a');
    }
    const fw = missions.free;
    if (fw && fw.survey) { const q = fw.survey.pts[fw.survey.i]; if (q) { ctx.fillStyle = 'rgba(179,136,255,.3)'; ctx.beginPath(); ctx.arc(q.x, q.z, pulse * 1.8, 0, 7); ctx.fill(); dot(q.x, q.z, 1.6, '#b388ff'); } }
    if (fw && fw.guide) { const q = fw.guide.marker.g.position; dot(q.x, q.z, 1.6, '#b388ff'); }
    // player arrow in screen space
    ctx.setTransform(1, 0, 0, 1, W / 2, W / 2);
    ctx.rotate(PI - player.facing + camYaw);
    ctx.fillStyle = '#ff7a00'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(10, 10); ctx.lineTo(0, 5); ctx.lineTo(-10, 10); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // north marker on the rim
    const nx = W / 2 + Math.sin(camYaw) * (W / 2 - 16), ny = W / 2 - Math.cos(camYaw) * (W / 2 - 16);
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.arc(nx, ny, 13, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffc21a'; ctx.font = '900 16px Vazirmatn, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('ش', nx, ny + 1);
  },
  // ------------------------------------------------------------ vehicle + travel
  vehPrompt(title, text, canDecline = true, mini = false) {
    const e = this.el;
    if (!title) { e.vp.classList.add('hidden'); return; }
    e.vp.classList.remove('hidden'); e.vp.classList.toggle('mini', !!mini);
    if (e.vpTitle.textContent !== title) e.vpTitle.textContent = title;
    if (e.vpText.textContent !== text) e.vpText.textContent = text;
    $('vpDecline').classList.toggle('hidden', !canDecline);
  },
  travel(on, title, text, k) {
    const e = this.el;
    e.travel.classList.toggle('hidden', !on);
    if (!on) return;
    if (title != null) e.trTitle.textContent = title;
    if (text != null) e.trText.textContent = text;
    if (k != null) e.trBar.style.width = (k * 100) + '%';
  },
  // ------------------------------------------------------------ shop
  renderShop() {
    if (this.shopTab === 'garage' && G.game.garage) G.game.garage.render($('shopGarage'));
    if (this.shopTab === 'style' && G.game.wardrobe) G.game.wardrobe.render($('shopStyle'));
    const box = $('shopTools'); box.textContent = '';
    for (const t of TOOLS) {
      const lv = G.save.tools[t.id] || 0, max = t.prices.length, price = t.prices[lv];
      const it = document.createElement('div'); it.className = 'item';
      it.innerHTML = `<div class="ic"><svg class="i" style="width:30px;height:30px"><use href="#${t.icon}"/></svg></div><div><h4></h4><p></p><div class="lv">${t.prices.map((_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div></div>`;
      it.querySelector('h4').textContent = t.name + (lv ? ' · سطح ' + faNum(lv) : '');
      it.querySelector('p').textContent = t.desc;
      const b = document.createElement('button'); b.className = 'buy';
      if (lv >= max) { b.textContent = 'کامل'; b.disabled = true; }
      else { b.textContent = faNum(price) + ' سکه'; b.disabled = G.save.money < price; b.addEventListener('click', () => this.buyTool(t)); }
      it.appendChild(b); box.appendChild(it);
    }
    const look = $('shopLook'); look.textContent = '';
    const group = (title, list, key) => {
      const g = document.createElement('div'); g.className = 'row'; g.style.flexWrap = 'wrap';
      const h = document.createElement('span'); h.textContent = title; g.appendChild(h);
      const sw = document.createElement('div'); sw.className = 'sw'; sw.style.paddingBottom = '14px';
      for (const [hex, price] of list) {
        const owned = price === 0 || G.save.owned.includes(key + hex);
        const b = document.createElement('button'); b.style.background = hex; b.setAttribute('aria-label', title + ' ' + hex);
        if (G.save.look[key] === hex) b.classList.add('on');
        if (!owned) { const sm = document.createElement('small'); sm.textContent = faNum(price) + '$'; b.appendChild(sm); }
        b.addEventListener('click', () => {
          if (!owned) {
            if (G.save.money < price) { Audio.play('deny'); this.toast('پول کافی نداری.', '', null, 2500); return; }
            this.addMoney(-price); G.save.owned.push(key + hex); Audio.play('buy');
          }
          G.save.look[key] = hex; this.game.applyLook(); this.renderShop(); G.saveNow();
        });
        sw.appendChild(b);
      }
      g.appendChild(sw); look.appendChild(g);
    };
    group('رنگ کلاه ایمنی', HELMETS, 'helmet');
    group('رنگ جلیقه', VESTS, 'vest');
    const st = G.save.stats;
    const p = document.createElement('p'); p.className = 'sub'; p.style.marginTop = '12px';
    p.textContent = `آمار: ${faNum(st.missions || 0)} ماموریت · ${faNum(st.side || 0)} کار کوچک · ${faNum(st.flips || 0)} ملق · ${faNum(st.backflips || 0)} پشتک · ${faNum(st.trips || 0)} سفر · درآمد کل ${faNum(st.earned || 0)} سکه`;
    look.appendChild(p);
  },
  buyTool(t) {
    const lv = G.save.tools[t.id] || 0, price = t.prices[lv];
    if (price == null || G.save.money < price) { Audio.play('deny'); return; }
    this.addMoney(-price);
    G.save.tools[t.id] = lv + 1;
    Audio.play('buy');
    if (t.id === 'dog') this.toast('پاپی حالا مال توست! دنبالت می‌آید. نوازشش کن یا از منوی حرکات برایش توپ پرت کن.', 'good', 'سگ همراه', 5200);
    else if (t.id === 'jetpack' && lv === 0) this.toast('جت‌پک روی پشتت است! بپر و دکمهٔ پرش را نگه دار.', 'good', 'جت‌پک', 5200);
    else if (ABIL_TOOLS.some((a) => a.id === t.id)) this.toast(t.name + ' مال توست! ' + t.desc, 'good', 'توانایی جدید', 6500);
    else this.toast(t.name + ' ارتقا یافت به سطح ' + faNum(lv + 1), 'good', 'خرید', 3000);
    G.game && G.game.onTool && G.game.onTool(t.id);
    this.renderShop(); G.saveNow();
  },
  // ------------------------------------------------------------ job board
  renderJobs() {
    const ms = G.game.missions, K = G.zone, box = $('jlist'), fb = $('flist');
    box.textContent = ''; fb.textContent = '';
    if (!K) return;
    const card = (icon, color, title, desc, btnText, disabled, fn) => {
      const it = document.createElement('div'); it.className = 'item';
      it.innerHTML = `<div class="ic" style="color:${color}"><svg class="i" style="width:26px;height:26px"><use href="#${icon}"/></svg></div><div><h4></h4><p></p></div>`;
      it.querySelector('h4').textContent = title; it.querySelector('p').textContent = desc;
      const b = document.createElement('button'); b.className = 'buy'; b.textContent = btnText; b.disabled = !!disabled;
      if (fn) b.addEventListener('click', () => { Audio.play('click'); fn(); });
      it.appendChild(b); return it;
    };
    for (const def of K.missions || []) {
      const cur = ms.cur && ms.cur.def === def;
      const reward = Math.round(def.reward * ms.rewardMul / 10) * 10;
      box.appendChild(card('i-hand', K.def.color, def.title, def.desc + ' (پاداش: ' + faNum(reward) + ' سکه)', cur ? 'در حال انجام' : ms.cur ? 'این را بکن' : 'شروع', cur, () => {
        ms.choose(def); this.close('jobs');
      }));
    }
    for (const J of ms.free.jobs) fb.appendChild(card('i-board', '#b388ff', J.title, J.desc + ' (' + J.payText + ')', 'نشانم بده', false, () => { ms.free.show(J); this.close('jobs'); }));
    const sv = ms.free.survey;
    fb.appendChild(card('i-phone', '#b388ff', 'نقشه‌برداری با گوشی', 'مثل نقشه‌بردارها کنار خیابان برو و با گوشی نقطه‌های نقشه را ثبت کن (هر نقطه ' + faNum(Math.round(24 * ms.rewardMul)) + ' سکه، نقشه کامل جایزه دارد).', sv ? 'در جریان' : 'شروع', !!sv, () => { ms.free.startSurvey(G.player); this.close('jobs'); }));
  },
  // the street map being drawn while surveying
  surveyMap(S, finished = false) {
    const el = $('survey');
    clearTimeout(this.svHide);
    if (!S) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const done = S.pts.filter((q) => q.done).length;
    $('svT').textContent = finished ? 'نقشه کامل شد ✓' : 'نقشه‌برداری ' + faNum(done) + ' از ' + faNum(S.pts.length);
    const c = $('svC'), x = c.getContext('2d'), W = c.width;
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const q of S.pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
    const span = Math.max(x1 - x0, z1 - z0, 20) + 16, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, k = W / span;
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#eef2ea'; x.fillRect(0, 0, W, W);
    x.setTransform(k, 0, 0, k, W / 2 - cx * k, W / 2 - cz * k);
    // what has been mapped so far: the streets near the taken points
    x.fillStyle = '#ffffff'; x.strokeStyle = '#c9d3c0'; x.lineWidth = 0.3;
    for (const r of (G.zone && G.zone.mapPaint) || []) if (r.t === 'road' && S.pts.some((q) => q.done && q.x > r.x0 - 9 && q.x < r.x1 + 9 && q.z > r.z0 - 9 && q.z < r.z1 + 9)) { x.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); x.strokeRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); }
    x.strokeStyle = '#1a73e8'; x.lineWidth = 1.6; x.lineJoin = 'round'; x.beginPath();
    S.pts.filter((q) => q.done).forEach((q, i) => (i ? x.lineTo(q.x, q.z) : x.moveTo(q.x, q.z))); x.stroke();
    S.pts.forEach((q, i) => { x.fillStyle = q.done ? '#e8453c' : i === done ? '#b388ff' : 'rgba(0,0,0,.18)'; x.beginPath(); x.arc(q.x, q.z, q.done ? 1.6 : 1.2, 0, 7); x.fill(); });
    if (finished) this.svHide = setTimeout(() => el.classList.add('hidden'), 7000);
  },
  renderZones() {
    const box = $('zlist'); box.textContent = '';
    const vis = G.save.visited || [], gold = G.save.gold || {}, chests = G.save.chests || [];
    const bits = (m) => { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; };
    const regs = ZONES.filter((z) => z.region);
    const found = vis.filter((i) => ZONES[i] && ZONES[i].region).length;
    const goldAll = Object.values(gold).reduce((k, m) => k + bits(m), 0);
    $('zSum').textContent = 'کشف شده: ' + faNum(found) + ' از ' + faNum(regs.length) + ' · کلاه طلایی: ' + faNum(goldAll) + ' از ' + faNum(regs.length * 5) + ' · صندوق گنج: ' + faNum(chests.length) + ' از ' + faNum(regs.length);
    // the theme chips
    const chips = $('zChips'); chips.textContent = '';
    const filt = this.zFilt || 'here';
    const chip = (key, label, color) => { const b = document.createElement('button'); b.textContent = label; if (color) b.style.setProperty('--c', color); b.classList.toggle('on', filt === key); b.addEventListener('click', () => { this.zFilt = key; Audio.play('click'); this.renderZones(); }); chips.appendChild(b); };
    chip('here', 'نزدیک من'); chip('main', 'مناطق اصلی'); chip('new', 'کشف نشده'); chip('all', 'همه (' + faNum(ZONES.length) + ')');
    for (const t of THEMES) chip(t.k, t.fa, t.color);
    const n = ZONES.length, cur = G.zoneIndex;
    let list = ZONES.map((z, i) => i);
    if (filt === 'here') list = list.filter((i) => { const d = Math.min((i - cur + n) % n, (cur - i + n) % n); return d <= 4; }).sort((a, b) => ((a - cur + n + 4) % n) - ((b - cur + n + 4) % n));
    else if (filt === 'main') list = list.filter((i) => !ZONES[i].region);
    else if (filt === 'new') list = list.filter((i) => !vis.includes(i));
    else if (filt !== 'all') list = list.filter((i) => ZONES[i].theme === filt);
    const cost = (i) => (vis.includes(i) ? 120 : 250);
    for (const i of list) {
      const z = ZONES[i];
      const it = document.createElement('div'); it.className = 'item zitem';
      const here = i === cur, visited = vis.includes(i), next = G.save.nextDest === i;
      it.innerHTML = `<div class="ic" style="color:${z.color}"><svg class="i" style="width:28px;height:28px"><use href="#i-map"/></svg></div><div class="zt"><h4></h4><p></p><div class="zb"></div></div><div class="zbtn"></div>`;
      it.querySelector('h4').textContent = faNum(i + 1) + '. ' + z.name;
      it.querySelector('p').textContent = z.desc;
      const zb = it.querySelector('.zb');
      const tag = (t, cls) => { const e = document.createElement('span'); e.textContent = t; if (cls) e.className = cls; zb.appendChild(e); };
      if (here) tag('اینجا هستی', 'here');
      else if (visited) tag('بازدید شده ✓', 'ok'); else tag('کشف نشده', 'new');
      if (z.region) { tag('⛑️ ' + faNum(bits(gold[i] || 0)) + '/۵', bits(gold[i] || 0) >= 5 ? 'ok' : ''); tag(chests.includes(i) ? '🧰 ✓' : '🧰', chests.includes(i) ? 'ok' : ''); }
      if (i === (cur + 1) % n) tag('تونل شرق →'); else if (i === (cur - 1 + n) % n) tag('← تونل غرب');
      const btns = it.querySelector('.zbtn');
      if (!here) {
        const go = document.createElement('button'); go.className = 'buy'; const c = cost(i);
        go.textContent = 'سفر سریع · ' + faNum(c) + ' سکه'; go.disabled = G.save.money < c || !!G.game.riding || !!(G.player && G.player.drive && G.player.drive.kind === 'heli');
        go.addEventListener('click', () => {
          if (G.save.money < c) { Audio.play('deny'); return; }
          this.addMoney(-c); Audio.play('tele'); this.close('zmap');
          G.game.rideTo(i, 'سفر سریع: به «' + z.name + '» رسیدی!');
        });
        btns.appendChild(go);
        const b = document.createElement('button'); b.className = 'buy alt';
        if (next) { b.textContent = 'مقصد بعدی ✓'; b.disabled = true; }
        else { b.textContent = 'مقصد ماشین اعزام'; b.addEventListener('click', () => { G.save.nextDest = i; Audio.play('click'); this.toast('ماشین اعزام بعدی به «' + z.name + '» می‌رود.', 'good', null, 3000); this.renderZones(); G.saveNow(); }); }
        btns.appendChild(b);
      }
      box.appendChild(it);
    }
    if (!list.length) { const p = document.createElement('p'); p.className = 'sub'; p.textContent = 'همهٔ مناطق را کشف کرده‌ای! 🎉'; box.appendChild(p); }
  },

};
