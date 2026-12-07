// صدا: موتور تماماً سنتزی WebAudio (بدون فایل): افکت لایه‌ای، ریورب رویه‌ای، لیمیتر، موسیقی مولّد.
// حلقه‌ها (باید خاموش شوند): jetpack(on)، zipline(on)، focus(on). setWind/setZipSpeed/setTimeScale/setIntensity پیوسته‌اند.

const { max, min, pow, abs, random: R } = Math;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const rnd = (a, b) => a + R() * (b - a);
const vary = (x, p = .06) => x * (1 + (R() * 2 - 1) * p);
const pick = a => a[(R() * a.length) | 0];
const mtof = m => 440 * pow(2, (m - 69) / 12);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0,1); return t * t * (3 - 2 * t); };
const hum = () => R() * .004;
const sv = (p, v, t) => p.setValueAtTime(v, t);
const lr = (p, v, t) => p.linearRampToValueAtTime(v, t);
const xr = (p, v, t) => p.exponentialRampToValueAtTime(v, t);
const tg = (p, v, t, k) => p.setTargetAtTime(v, t, k);
const cx = (p, t) => p.cancelScheduledValues(t);
// کد کوتاه موج/فیلتر
const WT = { s: 'sine', t: 'triangle', q: 'square', w: 'sawtooth' };
const FT = { l: 'lowpass', h: 'highpass', b: 'bandpass' };
// لایه‌های روی خروجی افکت (o.O(...) و ...)
const HM = { O: '_osc', N: '_nz', G: '_gr', W: '_wh', S: '_swoosh', B: '_bell', C: '_chordS', P: '_pan' };
function env(p, t, a, v, d, h = 0) {
  a = max(a, .001);
  sv(p, 0, t);
  lr(p, max(v, 2e-4), t + a);
  if (h > 0) sv(p, max(v, 2e-4), t + a + h);
  xr(p, 1e-4, t + a + h + max(d, .005));
}

// مقام‌ها؛ shur: درجهٔ دوم کرن (۵۰- سنت)
const SCALES = {
  maj: [0,2,4,5,7,9,11], min: [0,2,3,5,7,8,10], dor: [0,2,3,5,7,9,10], lyd: [0,2,4,6,7,9,11],
  phr: [0,1,3,5,7,8,10], hm: [0,2,3,5,7,8,11], pd: [0,1,4,5,7,8,10], shur: [0,1.5,3,5,7,8,10],
};
// ساز: موج۱، موج۲، نسبت/میزان موج۲، حمله، افت، نگه، افت‌نگه، رهایی، فیلتر×f آغاز/پایان/زمان، Q، بلندی، ویبراتو، گلیس
const I = (w, w2, r, m, a, d, s, sd, rl, c0, c1, cd, q, v, vib = 0, gl = 0) => ({ w, w2, r, m, a, d, s, sd, rl, c0, c1, cd, q, v, vib, gl });
const INS = {
  pluck: I('t','s',2,.3,.002,.16,0,0,.08,14,4,.08,1,.2),
  airy: I('t','s',3.01,.16,.004,.32,0,0,.15,10,5,.15,0,.2),
  sawArp: I('w','w',1.008,.8,.002,.1,.25,0,.05,10,2.5,.06,6,.075),
  sqArp: I('q','q',2.003,.25,.002,.09,.15,0,.04,8,2.5,.05,4,.06),
  bell: I('s','s',2.76,.45,.001,.8,0,0,.5,40,30,.5,0,.13),
  glass: I('s','s',4.07,.28,.002,1.2,0,0,.8,40,30,.5,0,.12),
  marimba: I('s','s',3.93,.22,.001,.2,0,0,.08,20,8,.05,0,.24),
  steel: I('steel','s',2,.2,.002,.32,0,0,.12,24,9,.1,1,.16),
  santur: I('santur','santur',1.0035,.85,.001,.07,.3,.7,.25,24,7,.06,0,.11),
  tar: I('tar','w',2.002,.22,.002,.12,.18,.5,.12,14,3.5,.07,4,.17),
  oud: I('tar','t',1.003,.4,.002,.15,.15,.4,.1,10,3,.08,3,.16),
  sub: I('s','t',2,.2,.004,.3,.6,0,.07,12,6,.1,0,.32),
  sawB: I('w','q',.5,.45,.003,.14,.45,0,.05,18,5,.06,6,.15),
  synB: I('w','w',1.006,.7,.003,.18,.5,0,.05,14,4,.08,3,.13),
  distB: I('q','w',.5,.6,.002,.12,.6,0,.04,24,6,.05,8,.11),
  woodB: I('t','s',1,.5,.003,.2,.2,0,.06,10,4,.08,0,.3),
  sqLead: I('q','w',1.004,.4,.01,.25,.7,0,.1,10,6,.2,2,.065,14,.04),
  sawLead: I('w','w',1.01,.7,.008,.3,.75,0,.12,9,5,.2,3,.06,12,.05),
  flute: I('t','s',2,.15,.05,.4,.8,0,.12,8,6,.3,0,.12,10,.03),
  ney: I('t','w',1,.12,.09,.5,.85,0,.2,6,5,.3,1,.11,24,.09),
  theremin: I('s','t',1,.2,.06,.5,.9,0,.25,10,8,.3,0,.12,28,.15),
};
const PADS = {
  saw: { w: 'w', c: 1400, q: 1, at: .6, v: .03 },
  gate: { w: 'w', c: 1900, q: 2, at: .05, v: .034, gate: 'x.x.x.x.x.x.x.x.', lo: .22 },
  warm: { w: 't', c: 2600, q: 0, at: .7, v: .06 },
  air: { w: 't', c: 3200, q: 0, at: 1.6, v: .055 },
  dark: { w: 'w', c: 700, q: 3, at: .5, v: .045 },
  brass: { w: 'w', c: 2000, q: 1, at: .04, v: .04, gate: 'x..x..x...x.x...', lo: .1 },
  drone: { w: 'organ', c: 1500, q: 0, at: 1.5, v: .045 },
};
// درام‌ها: k=[f0,f1,افت‌گام,افت,بلندی] s=[تُن,فیلترنویز,Q,افت,بلندی,سهم‌تُن] h=[f,افت,افت‌باز,بلندی,باندپس؟] p=[f,Q,افت,بلندی,کف؟]
const KITS = {
  std: { k: [150,48,.06,.12,.6], s: [185,1900,.8,.055,.26,.45], h: [8500,.012,.07,.085,0], p: [2600,1.8,.02,.16,1] },
  synth: { k: [160,42,.07,.15,.65], s: [200,1500,.7,.07,.3,.35], h: [9000,.01,.09,.08,0], p: [1800,1.5,.02,.18,1] },
  soft: { k: [120,50,.05,.1,.42], s: [240,2400,1,.04,.12,.3], h: [9500,.01,.05,.05,0], p: [5200,1.2,.015,.09,0] },
  darb: { k: [110,62,.04,.11,.5], s: [300,2000,1,.04,.15,.3], h: [7000,.012,.05,.06,1], p: [3200,3.5,.025,.22,0] },
  glass: { k: [90,45,.06,.16,.35], s: [300,3000,1,.05,.1,.2], h: [11000,.02,.12,.05,1], p: [6000,4,.02,.05,0] },
  heavy: { k: [115,34,.1,.2,.75], s: [130,1100,.9,.085,.34,.65], h: [7500,.01,.06,.06,0], p: [320,1.4,.09,.34,0] },
  wood: { k: [130,50,.05,.11,.5], s: [260,2200,1,.04,.14,.4], h: [8000,.01,.05,.05,0], p: [1150,7,.03,.26,0] },
  tropic: { k: [140,46,.06,.12,.58], s: [420,3200,1.2,.035,.18,.35], h: [8500,.01,.06,.07,0], p: [5500,1.3,.018,.08,0] },
  daf: { k: [104,70,.05,.16,.5], s: [220,1500,1,.05,0,0], h: [6500,.05,.12,.07,1], p: [2300,2.2,.018,.26,0] },
};
// الگوها: x تأکید، o معمولی، - شبح؛ بیس: o اکتاو، f پنجم
const THEMES = {
  sunset: { bpm: 104, root: 57, sc: 'min', prog: [0,3,6,2], p2: [5,6,0,0], sw: .04,
    K: 'x.......x.x.....', S: '....x.......x...', H: 'o.o.o.o.o.o.o.o.', P: '..............-.', B: 'x.....x.x...o...',
    kit: 'std', bass: 'synB', pad: 'saw', arp: { i: 'pluck', r: 2, m: 'ud', o: 2, pr: .9 }, lead: { i: 'sqLead' }, rev: .3, dly: .22 },
  neon: { bpm: 118, root: 54, sc: 'min', prog: [0,5,6,4], p2: [3,4,5,5],
    K: 'x...x...x...x...', S: '....x.......x...', H: '..o...o...o...o.', P: '....x.......x...', B: 'x.o.x.o.x.o.x.o.',
    kit: 'synth', bass: 'sawB', pad: 'gate', arp: { i: 'sqArp', r: 1, m: 'up', o: 2, pr: 1, l: .8 }, lead: { i: 'sawLead' }, rev: .35, dly: .28 },
  morning: { bpm: 96, root: 62, sc: 'maj', prog: [0,4,5,3], p2: [3,4,0,0], sw: .06,
    K: 'x.......x.......', P: '..-.o.-...-.o.-.', B: 'x.......x...f...',
    kit: 'soft', bass: 'woodB', pad: 'warm', arp: { i: 'airy', r: 2, m: 'rnd', o: 2, pr: .75, l: 1.6 }, lead: { i: 'flute' },
    low: { i: 'bell', m: 'comp', pat: '......x.......x.', o: 1, l: 3 }, rev: .4, dly: .3 },
  desert: { bpm: 100, root: 52, sc: 'pd', prog: [0,1,0,6], p2: [3,1,0,0],
    K: 'x..x..x...x.....', H: '..-...-...-...-.', P: '....x..-....x.-.', B: 'x..x..x...x.....',
    kit: 'darb', bass: 'sub', pad: 'warm', pv: .7, arp: { i: 'pluck', r: 2, m: 'rnd', o: 1, pr: .5 }, lead: { i: 'ney' },
    low: { i: 'oud', m: 'ost', seq: [0,1,2,1,0,-1,0,1], pat: 'x.xx.x.xx.x.x.x.', l: 1.2 }, rev: .35, dly: .2 },
  frozen: { bpm: 76, root: 59, sc: 'min', prog: [0,5,2,6], p2: [5,3,0,4],
    K: 'x...............', H: '....-.......-...', B: 'x...............',
    kit: 'glass', bass: 'sub', pad: 'air', arp: { i: 'glass', r: 2, m: 'rnd', o: 2, pr: .45, l: 3 }, lead: { i: 'theremin' },
    low: { i: 'bell', m: 'drone' }, rev: .55, dly: .35, dt: 6 },
  volcano: { bpm: 90, root: 52, sc: 'phr', prog: [0,1,0,6], p2: [5,6,0,1],
    K: 'x.....x.x.x.....', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.', P: '......x.......xx', B: 'x..x..x.x..x.x..',
    kit: 'heavy', bass: 'distB', pad: 'dark', arp: { i: 'sawArp', r: 2, m: 'up', o: 1, pr: .8 }, lead: { i: 'sqLead' }, rev: .35, dly: .15 },
  space: { bpm: 80, root: 60, sc: 'lyd', ch: 'sev', prog: [0,1,0,4], p2: [5,3,1,0],
    K: 'x.........x.....', H: '..-...-...-...-.', B: 'x.........x.....',
    kit: 'soft', bass: 'sub', pad: 'air', arp: { i: 'bell', r: 2, m: 'up', o: 2, pr: .6, l: 3 }, lead: { i: 'theremin', o: 0 }, rev: .6, dly: .4, dt: 6 },
  forest: { bpm: 98, root: 55, sc: 'dor', prog: [0,3,0,6], p2: [2,3,6,0], sw: .08,
    K: 'x.....x...x.....', H: '-.-.-.-.-.-.-.-.', P: '..x...x.-.x...x.', B: 'x.....x...x...o.',
    kit: 'wood', bass: 'woodB', pad: 'warm', arp: { i: 'marimba', r: 2, m: 'ud', o: 2, pr: .9 }, lead: { i: 'flute' },
    low: { i: 'marimba', m: 'comp', pat: '..x...x...x...x.', l: 1.2 }, rev: .35, dly: .2 },
  tropic: { bpm: 104, root: 60, sc: 'maj', prog: [0,4,5,3], p2: [3,4,0,0], sw: .05,
    K: 'x...x...x...x...', S: '...x..x....x..x.', H: '..o...o...o...o.', P: '-.-o-.-o-.-o-.-o', B: 'x..x..x.x..x..x.',
    kit: 'tropic', bass: 'woodB', pad: 'warm', pv: .6, arp: { i: 'steel', r: 2, m: 'rnd', o: 2, pr: .8 }, lead: { i: 'flute' },
    low: { i: 'marimba', m: 'comp', pat: '..x...x...x...x.' }, rev: .3, dly: .22 },
  synth: { bpm: 100, root: 57, sc: 'min', prog: [0,5,2,6], p2: [3,5,6,6],
    K: 'x.......x.......', S: '....x.......x...', H: '..o...o...o...o.', B: 'x.x.x.x.x.x.x.x.',
    kit: 'synth', bass: 'synB', pad: 'saw', arp: { i: 'sawArp', r: 1, m: 'up', o: 2, pr: 1, l: .85 }, lead: { i: 'sawLead' }, rev: .45, dly: .35 },
  // حال‌وهوای شور: سنتور با ریز، تار، دف/تنبک ۶/۸ — ملودی‌ها مولّدند
  persia: { bpm: 100, root: 55, sc: 'shur', bar: 12, ch: 'five', po: -1, prog: [0,0,6,0], p2: [3,3,6,0], persian: 1,
    K: 'x.....x.....', H: 'x...-.x.-.-.', P: '..-.x...x.x-', B: 'x.....x.....',
    kit: 'daf', bass: 'sub', bv: .5, pad: 'drone', arp: { i: 'santur' }, lead: { i: 'ney', o: 0 }, low: { i: 'tar', o: 0 }, rev: .4, dly: .1, dt: 4 },
  boss: { bpm: 140, root: 50, sc: 'hm', prog: [0,5,3,4], p2: [5,4,5,4], io: .2,
    K: 'x..x..x.x..x..x.', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.', P: '............x.x.', B: 'x.xxx.xxx.xxx.xx',
    kit: 'heavy', bass: 'distB', pad: 'brass', arp: { i: 'sawArp', r: 1, m: 'ud', o: 1, pr: 1, l: .7 }, lead: { i: 'sqLead' }, rev: .3, dly: .12 },
  menu: { bpm: 84, root: 53, sc: 'maj', ch: 'sev', prog: [0,3,5,4], p2: [1,4,0,0], io: -.15,
    K: 'x.........x.....', P: '....-.......-...', B: 'x.......x.......',
    kit: 'soft', bass: 'sub', pad: 'warm', arp: { i: 'pluck', r: 2, m: 'ud', o: 2, pr: .85 }, lead: { i: 'flute' }, rev: .45, dly: .3 },
  // زیست‌بوم‌های ۵.۰ — شهر ویران: فریژین تیره، کوبهٔ سنگین، بیس خش‌دار، زنگ دور و ترمین سرگردان
  ruins: { bpm: 92, root: 50, sc: 'phr', prog: [0,1,5,0], p2: [3,1,6,0],
    K: 'x.....x...x.....', S: '....x.......x...', H: '-.-.-.-.-.-.-.-.', P: '..........x...x.', B: 'x.....x...x..x..',
    kit: 'heavy', bass: 'distB', pad: 'dark', arp: { i: 'sawArp', r: 2, m: 'rnd', o: 1, pr: .45 }, lead: { i: 'theremin', o: 0 },
    low: { i: 'bell', m: 'comp', pat: '......x.......x.', o: 0, l: 3 }, rev: .45, dly: .3, dt: 6 },
  // قلعه‌های معلق: لیدین جادویی، زنگ‌های چنگ‌مانند، فلوت و ماریمبا
  skycastle: { bpm: 88, root: 62, sc: 'lyd', ch: 'sev', prog: [0,1,4,3], p2: [5,1,3,4], sw: .05,
    K: 'x.......x.......', H: '....-.......-...', P: '..-...-...-...-.', B: 'x.......x...f...',
    kit: 'soft', bass: 'woodB', pad: 'air', arp: { i: 'bell', r: 2, m: 'ud', o: 2, pr: .9, l: 2 }, lead: { i: 'flute' },
    low: { i: 'marimba', m: 'comp', pat: 'x.....x.....x...', l: 1.5 }, rev: .55, dly: .35, dt: 6 },
  // سیاره‌های معلق: دورین تپنده، آرپ مربعی، ترمین و پهپاد شیشه‌ای
  planets: { bpm: 108, root: 57, sc: 'dor', prog: [0,6,5,3], p2: [3,4,6,0],
    K: 'x.......x.x.....', S: '....x.......x...', H: '..o...o...o...o.', P: '......-.......-.', B: 'x.x...x.x.x...x.',
    kit: 'synth', bass: 'synB', pad: 'air', arp: { i: 'sqArp', r: 1, m: 'up', o: 2, pr: .85, l: .7 }, lead: { i: 'theremin', o: 1 },
    low: { i: 'glass', m: 'drone' }, rev: .55, dly: .4, dt: 3 },
};
const THEME_IDS = Object.keys(THEMES);
const R16 = ['x...x...x.x.x...','x..x..x...x.x...','x.x.x...x...x...','x.....x.x.x.....','x..x..x.x..x..x.','x...x.x.x...x.x.','x.......x...x...','..x.x.x...x.x...'];
const WALK = [-2,-1,-1,0,1,1,2,3,-3,1,-1];
const PR1 = [[2,2,2,2,2,2],[4,2,4,2],[2,2,2,6],[2,1,1,2,2,4],[3,1,2,3,1,2],[6,2,2,2]];
const PR2 = [[2,2,2,6],[4,2,6],[2,2,2,2,4],[1,1,2,2,6],[3,1,2,6]];

export class AudioFX {
  constructor() {
    this.ctx = null; this.sfxVol = .8; this.musicVol = .45; this.started = this.musicOn = this.focusOn = this._held = false;
    this.windLevel = this.mood = 0; this.themeId = 'sunset'; this.thId = this.th = null; this.iT = this.iS = .5; this.ts = 1;
    this.zipV = .5; this._act = []; this._jet = this._zip = null; this.L = {};
  }

  // opts اختیاری (تست): { context, music: false }
  init(opts) {
    if (this.ctx) { this._held = false; if (this.ctx.state === 'suspended' && !this._off) this.ctx.resume().catch(() => {}); return; }
    let ctx = opts && opts.context; this._off = !!ctx && typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
    if (!ctx) {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); if (!AC) return;
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { ctx = new AC(); } catch (e2) { return; } }
    }
    this.ctx = ctx;
    try { this._build(); } catch (e) { console.warn('audio init failed', e); this.ctx = null; return; }
    this.started = true; this._t0 = performance.now();
    if (!this._off && ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (!opts || opts.music !== false) this.startMusic();
  }

  _g(v = 0) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  // فیلتر k-rate: ضرایب هر ۱۲۸ نمونه حساب می‌شوند (CPU کمتر)
  _f(type, f, q = 0) {
    const x = this.ctx.createBiquadFilter(); x.type = FT[type] || type; x.frequency.value = f; x.Q.value = q;
    if (x.frequency.automationRate) x.frequency.automationRate = x.Q.automationRate = 'k-rate';
    return x;
  }
  _o(type, f) { const o = this.ctx.createOscillator(); this._setW(o, type); if (f) o.frequency.value = f; return o; }
  _s(buf) { const s = this.ctx.createBufferSource(); s.buffer = buf || this.nW; s.loop = true; return s; }
  _setW(o, w) { const pw = this.waves && this.waves[w]; if (pw) o.setPeriodicWave(pw); else if (w) o.type = WT[w] || w; }

  _build() {
    const c = this.ctx, G = v => this._g(v);
    // world (فیلتر تمرکز/آهستگی) → master → limiter
    const lim = (this.limiter = c.createDynamicsCompressor());
    lim.threshold.value = -5; lim.knee.value = 3; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .15;
    lim.connect(c.destination); (this.master = G(.8)).connect(lim); (this.world = this._f('l', this._top(), -3)).connect(this.master);
    this.sfxIn = G(1); this.sfxIn.connect((this.sfxOut = G(this.sfxVol))).connect(this.world); (this.uiOut = G(this.sfxVol)).connect(this.master);
    this.nW = this._mkNoise(2, 0); this.nP = this._mkNoise(2, 1); this.nB = this._mkNoise(2, 2); this.noiseBuf = this.nW;
    const conv = c.createConvolver(); conv.buffer = this._mkIR(1.5); (this.revIn = G(1)).connect(conv).connect(G(.9)).connect(this.world);
    (this.sfxSend = G(this.sfxVol)).connect(this.revIn);
    // mBus → mX (محو تعویض تم) → mOut؛ ریورب و اکو پیش از محو
    this.mBus = G(1); this.mBus.connect((this.mLP = this._f('l', this._top(), 0))).connect((this.mX = G(1))).connect((this.mOut = this.music = G(this.musicVol * .38))).connect(this.world);
    (this.mRev = G(.1)).connect(this.revIn); this._ml = this._mlS = true; this.mDly = G(.2); this.delay = c.createDelay(1.5);
    const dlp = this._f('l', 2800), fb = G(.32); this.mDly.connect(this.delay).connect(dlp).connect(fb).connect(this.delay);
    dlp.connect(this.mOut); this._mkWaves(); const n = 1024, cu = (this._dist = new Float32Array(n));
    for (let i = 0; i < n; i++) cu[i] = Math.tanh(((i / (n - 1)) * 2 - 1) * 3) / Math.tanh(3);
    this._mkWind(); this._mkBank(); if (this.focusOn) for (const o of this.mOscs) o.detune.value = -45;
    this._applyTheme(this.themeId, c.currentTime); this._applyFilter();
  }
  _top() { return min(20000, this.ctx.sampleRate * .45); }

  // نویز سفید/صورتی/قهوه‌ای با حلقهٔ بی‌درز
  _mkNoise(sec, kind) {
    const c = this.ctx, n = (c.sampleRate * sec) | 0, F = 2048, tmp = new Float32Array(n + F); let b0 = 0, b1 = 0, b2 = 0, br = 0;
    for (let i = 0; i < n + F; i++) {
      const w = R() * 2 - 1;
      if (kind === 1) {
        b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913; tmp[i] = (b0 + b1 + b2 + w * .1848) * .22;
      } else if (kind === 2) tmp[i] = (br = (br + .02 * w) / 1.02) * 3.5;
      else tmp[i] = w;
    }
    const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = i < F ? tmp[i] * (i / F) + tmp[n + i] * (1 - i / F) : tmp[i];
    return b;
  }
  // پاسخ ضربهٔ رویه‌ای: پیش‌تأخیر، بازتاب اولیه، دنبالهٔ تیره‌شونده
  _mkIR(sec) {
    const c = this.ctx, sr = c.sampleRate, n = (sr * sec) | 0, b = c.createBuffer(2, n, sr); const pre = (sr * .012) | 0, m = pow(.001, 1 / (n - pre));
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0, e = 1;
      for (let i = pre; i < n; i++) { lp += (R() * 2 - 1 - lp) * (.7 - (.55 * (i - pre)) / (n - pre)); d[i] = lp * e * min(1, (i - pre) / 256); e *= m; }
      for (let r = 0; r < 14; r++) { const i = pre + ((sr * (.004 + R() * .075)) | 0); if (i < n) d[i] += (R() * 2 - 1) * .45 * (1 - r / 16); }
    }
    return b;
  }
  _mkWaves() {
    const mk = (fn, n) => {
      const re = new Float32Array(n), im = new Float32Array(n); for (let i = 1; i < n; i++) im[i] = fn(i);
      return this.ctx.createPeriodicWave(re, im);
    };
    this.waves = {
      santur: mk(i => (abs(Math.sin(i * Math.PI * .13)) / pow(i, .55)) * (i % 7 ? 1 : 1.4), 40),
      tar: mk(i => (abs(Math.sin(i * Math.PI * .09)) / pow(i, .8)) * (i >= 3 && i <= 7 ? 1.5 : 1), 32),
      steel: mk(i => [0, 1, .75, .5, .18, .12, .08][i] || 0, 8),
      organ: mk(i => [0, 1, .45, .22, .12, .06][i] || 0, 6),
    };
  }
  _mkWind() {
    const ws = this._s(this.nP), wf = this._f('b', 320, .7), wf2 = this._f('b', 2400, 5);
    const wg = this._g(), wg2 = this._g(), wo = this._out(.15), lg1 = this._g(), lg2 = this._g(); ws.connect(wf).connect(wg);
    ws.connect(wf2).connect(wg2); const l1 = this._o('s', .13), l2 = this._o('s', .29); l1.connect(lg1).connect(wg.gain);
    l2.connect(lg2).connect(wf.frequency); ws.start(); l1.start(); l2.start(); this.wind = { wf, wg, wg2, lg1, lg2, wo, on: 0, off: 0 }; this.windFilter = wf;
    this.windGain = wg;
  }
  // بانک ثابت موسیقی: ۴۳ گره (۱۶ نوسان‌ساز، ۱ نویز)؛ نت‌ها فقط اتوماسیون‌اند
  _mkBank() {
    const B = this.mBus, RV = this.mRev, D = this.mDly; this.mOscs = [];
    const osc = (type = 's', track = true) => { const o = this._o(type); o.start(); if (track) this.mOscs.push(o); return o; };
    const voice = outs => {
      const v = { o1: osc(), o2: osc(), m2: this._g(), f: this._f('l', 2000), g: this._g(), P: null, lf: 0 }; v.o1.connect(v.f);
      v.o2.connect(v.m2).connect(v.f).connect(v.g); for (const d of outs) v.g.connect(d);
      return v;
    }; this.vb = voice([B]); this.va = [voice([B, RV, D]), voice([B, RV, D])]; this.vl = voice([B, RV, D]); this.vw = voice([B, RV]);
    const lg = (this.vl.lfo = this._g()); const lfo = osc('s', false); lfo.frequency.value = 5.3; lfo.connect(lg);
    lg.connect(this.vl.o1.detune); lg.connect(this.vl.o2.detune); const pf = this._f('l', 1200), pg = this._g(); pf.connect(pg).connect(B);
    pg.connect(RV); this.pad = { o: [osc(), osc(), osc()], f: pf, g: pg, lf: [0, 0, 0] }; for (const o of this.pad.o) o.connect(pf);
    const ns = this._s(this.nW); ns.start();
    const d = (this.dr = { ko: osc('s'), kg: this._g(), so: osc('t'), sog: this._g(), sf: this._f('b', 1800, 1), sg: this._g(),
      hf: this._f('h', 8000), hg: this._g(), qf: this._f('b', 2500, 2), qg: this._g() });
    d.ko.connect(d.kg).connect(B); d.so.connect(d.sog).connect(B); d.sog.connect(RV); ns.connect(d.sf).connect(d.sg).connect(B);
    d.sg.connect(RV); ns.connect(d.hf).connect(d.hg).connect(B); ns.connect(d.qf).connect(d.qg).connect(B); d.qg.connect(RV);
    this.mG = [this.vb.g, this.va[0].g, this.va[1].g, this.vl.g, this.vw.g, pg, d.kg, d.sog, d.sg, d.hg, d.qg].map(g => g.gain);
  }

  setVolumes(sfx, music) {
    this.sfxVol = clamp(+sfx || 0, 0, 1); this.musicVol = clamp(+music || 0, 0, 1); this._applyGains();
  }
  _applyGains() {
    const c = this.ctx; if (!c || !this.sfxOut) return; const now = c.currentTime, f = this.focusOn, mv = this.musicVol * .38 * (f ? .5 : 1);
    const T = (p, v, tau = .06) => tg(p, v, now, tau); T(this.sfxOut.gain, this.sfxVol * (f ? .72 : 1), .1);
    T(this.uiOut.gain, this.sfxVol); T(this.sfxSend.gain, this.sfxVol); T(this.mOut.gain, mv, .15);
    T(this.mRev.gain, mv * (this.th ? this.th.rev : .3), .15); this._mLink();
  }
  // موسیقی بی‌صدا → بانک موسیقی از گراف جدا می‌شود (بدون هزینهٔ CPU)
  _mLink() {
    const on = this.musicVol > .001; if (on === this._ml) return; this._ml = on; clearTimeout(this._mlT);
    const f = v => {
      if (v === this._mlS || this._ml !== v) return; this._mlS = v; const m = v ? 'connect' : 'disconnect';
      this.mX[m](this.mOut); this.mRev[m](this.revIn); this.mDly[m](this.delay);
    }; if (on) f(true); else this._mlT = setTimeout(() => f(false), 600);
  }
  suspend() {
    if (!this.ctx) return; this._held = true; if (this.ctx.state === 'running' && !this._off) this.ctx.suspend().catch(() => {});
  }
  resume() {
    if (!this.ctx) return; this._held = false; if (this.ctx.state === 'suspended' && !this._off) this.ctx.resume().catch(() => {});
  }

  // آمادگی + سقف صداهای هم‌زمان؛ در حالت توقف صدایی صف نمی‌شود
  _go(dur = .5, low = false) {
    const c = this.ctx; if (!c || this._held || c.state === 'closed') return false;
    if (c.state !== 'running' && !this._off && performance.now() - this._t0 > 1500) return false;
    const now = c.currentTime, a = this._act; let j = 0; for (let i = 0; i < a.length; i++) if (a[i] > now) a[j++] = a[i]; a.length = j;
    if (j >= (low ? 16 : 32)) return false; a.push(now + dur); return true;
  }
  _t(w = 0) { return this.ctx.currentTime + .005 + w; }
  _out(send = .1, pan = 0, ui = false) {
    const c = this.ctx, g = this._g(1); let n = g;
    if (pan && c.createStereoPanner) { g.p = c.createStereoPanner(); g.p.pan.value = clamp(pan, -1, 1); n = g.connect(g.p); }
    n.connect(ui ? this.uiOut : this.sfxIn); if (send > .001) n.connect(this._g(send)).connect(this.sfxSend);
    for (const k in HM) g[k] = (...a) => this[HM[k]](g, ...a);
    return g;
  }
  _pan(o, t, a, b, dur) {
    if (!o.p) return; sv(o.p.pan, clamp(a, -1, 1), t); lr(o.p.pan, clamp(b, -1, 1), t + dur);
  }
  _osc(d, t, type, f0, f1, dur, vol, a = .003, hold = 0, glide = 0) {
    const o = this._o(type), g = this._g(); sv(o.frequency, f0, t);
    if (f1 > 0 && f1 !== f0) xr(o.frequency, f1, t + (glide || a + hold + dur));
    env(g.gain, t, a, vol, dur, hold); o.connect(g).connect(d);
    o.start(t); o.stop(t + a + hold + dur + .03); return o;
  }
  _nz(d, t, dur, vol, ft = 'b', f0 = 1000, f1 = 0, q = 1, a = .003, buf, hold = 0) {
    const s = this._s(buf), f = this._f(ft, f0, q), g = this._g(); sv(f.frequency, f0, t);
    if (f1 > 0) xr(f.frequency, f1, t + a + hold + dur);
    env(g.gain, t, a, vol, dur, hold); s.connect(f).connect(g).connect(d);
    s.start(t, R() * 1.5); s.stop(t + a + hold + dur + .03); return f;
  }
  // دانه‌های نویز (سنگ‌ریزه، جرقه) با یک منبع
  _gr(d, t, n, span, vol, f0, f1, q = 2, gd = .012, buf) {
    const s = this._s(buf), f = this._f('b', f0, q), g = this._g(), ts = []; sv(g.gain, 0, t);
    for (let i = 0; i < n; i++) ts.push(pow(R(), 1.5) * span);
    ts.sort((x, y) => x - y); let end = t;
    for (const x of ts) {
      const tt = max(t + x, end + .002), dd = gd * rnd(.6, 1.5); sv(f.frequency, rnd(f0, f1), tt); sv(g.gain, 0, tt);
      lr(g.gain, max(vol * rnd(.35, 1), 2e-4), tt + .0015); xr(g.gain, 3e-4, (end = tt + dd));
    }
    sv(g.gain, 0, end + .001); s.connect(f).connect(g).connect(d); s.start(t, R()); s.stop(end + .05);
  }
  _wh(d, t, dur, f0, fp, f1, vol, q = 1.3) {
    const s = this._s(this.nP), f = this._f('b', f0, q), g = this._g(); sv(f.frequency, f0, t); xr(f.frequency, fp, t + dur * .45);
    xr(f.frequency, f1, t + dur); sv(g.gain, 0, t); lr(g.gain, vol, t + dur * .45); lr(g.gain, 0, t + dur);
    s.connect(f).connect(g).connect(d); s.start(t, R() * 1.5); s.stop(t + dur + .03);
  }
  _swoosh(d, t, n, pd, f0, f1, vol, q = 1.3) {
    const s = this._s(this.nP), f = this._f('b', f0, q), g = this._g(); sv(f.frequency, f0 * .6, t); sv(g.gain, 0, t);
    for (let i = 0; i < n; i++) {
      const tt = t + i * pd, k = n > 1 ? i / (n - 1) : 1, fc = f0 * pow(f1 / f0, k), vv = vol * (.75 + .25 * k);
      xr(f.frequency, fc * 1.8, tt + pd * .5); xr(f.frequency, fc * .7, tt + pd); lr(g.gain, vv, tt + pd * .5); lr(g.gain, vv * .08, tt + pd);
    }
    lr(g.gain, 0, t + n * pd + .04); s.connect(f).connect(g).connect(d); s.start(t, R() * 1.5); s.stop(t + n * pd + .08);
  }
  _lfo(t, dur, rate, depth, param, decay = false, type = 's') {
    const o = this._o(type, rate), g = this._g(); sv(g.gain, depth, t); if (decay) xr(g.gain, max(abs(depth) * .02, 1e-4), t + dur);
    o.connect(g).connect(param); o.start(t); o.stop(t + dur + .02);
  }
  _bell(d, t, f, dur, vol) {
    this._osc(d, t, 's', f, 0, dur, vol, .001); this._osc(d, t, 's', f * 2.76, 0, dur * .5, vol * .4, .001);
    this._osc(d, t, 's', f * 5.4, 0, dur * .25, vol * .15, .001);
  }
  // آکورد/استب دیتیون‌شده؛ pr ضریب سُر زیر
  _chordS(d, t, fs, dur, vol, c0, c1, type = 'w', a = .005, pr = 1) {
    const f = this._f('l', c0, 2), g = this._g(); sv(f.frequency, c0, t); xr(f.frequency, c1, t + a + dur); env(g.gain, t, a, vol, dur);
    f.connect(g).connect(d);
    for (const x of fs) for (const dt of [-7, 7]) {
      const o = this._o(type); o.detune.value = dt + rnd(-3, 3); sv(o.frequency, x, t); if (pr !== 1) xr(o.frequency, x * pr, t + a + dur);
      o.connect(f); o.start(t); o.stop(t + a + dur + .03);
    }
  }
  _clack(o, t) {
    const f = vary(1700, .08); o.N(t, .02, .22, 'h', 2500, 0, 0); o.O(t, 't', f, 0, .12, .05, .001); o.O(t, 's', f * 1.47, 0, .09, .035, .001);
  }

  // سازگاری با نسخهٔ قبل
  env(g, t, a, peak, dcy) {
    if (!g || !g.gain) return; cx(g.gain, t); sv(g.gain, .0001, t); xr(g.gain, max(peak, 2e-4), t + a); xr(g.gain, .0001, t + a + dcy);
  }
  tone(freq, dur, type = 's', vol = .3, slide = 0, when = 0, dest) {
    if (this._go(dur + .1)) this._osc(dest || this.sfxIn, this._t(when), type, freq, slide ? max(20, freq * slide) : 0, dur, vol, .005);
  }
  noise(dur, vol = .3, ftype = 'l', f0 = 1000, f1 = 0, when = 0, q = 1, dest) {
    if (this._go(dur + .1)) this._nz(dest || this.sfxIn, this._t(when), dur, vol, ftype, f0, f1, q, .004);
  }

  // kind: 'ground' | 'double' | 'wall'
  jump(kind) {
    if (!this._go(.4)) return; const t = this._t();
    if (kind === 'double') {
      const o = this._out(.22, rnd(-.15, .15)), b = vary(560, .04); o.W(t, vary(.34), 700, vary(3600, .1), 1800, .3, 1.1);
      o.O(t, 't', b, b * 1.9, .18, .09, .004); o.O(t + .045, 's', b * 1.5, b * 2.8, .22, .07, .004); o.N(t, .012, .12, 'h', 5000, 0, 0);
    } else if (kind === 'wall') {
      const o = this._out(.12, rnd(-.3, .3)); o.N(t, .035, .35, 'b', vary(1700, .1), 900, 1.6);
      o.O(t, 's', vary(150, .05), 80, .08, .22); o.W(t + .01, vary(.24), 600, vary(2400, .1), 1200, .22, 1.2); o.G(t, 3, .05, .12, 2000, 4000, 2, .008);
    } else {
      const o = this._out(.07); o.N(t, .012, .18, 'h', vary(3000, .1), 0, 0); o.O(t, 's', vary(150, .06), 300, .07, .18);
      o.W(t, vary(.2), 500, vary(1900, .12), 900, .2, 1.1);
    }
  }
  land(k = .5) {
    k = clamp(+k || 0, 0, 1); if (!this._go(.5)) return; const t = this._t(), o = this._out(.08 + .12 * k);
    o.N(t, .012, .08 + .14 * k, 'h', vary(2500, .15), 0, 0); o.O(t, 's', vary(125, .08), 42, .12 + .12 * k, .12 + .38 * k, .002);
    o.N(t, .1 + .12 * k, .1 + .22 * k, 'l', vary(1300, .15), 160, 0, .002, this.nP);
    if (k > .45) o.G(t + .02, 3 + ((k * 6) | 0), .25, .05 + .08 * k, 600, 2600, 2.5, .014);
  }
  // surface: 'stone' | 'metal' | 'ice' | 'wood' | 'grass'
  step(k = .5, surface = 'stone') {
    k = clamp(+k || 0, 0, 1); if (!this._go(.25, true)) return; const t = this._t(rnd(0, .006)), v = .05 + .075 * k;
    if (surface === 'metal') {
      const o = this._out(.16), f = vary(1250, .12); o.N(t, .02, v * 1.4, 'h', 3500, 0, 0);
      o.O(t, 't', f, f * .98, .14, v * .35, .001); o.O(t, 's', f * 2.41, 0, .09, v * .25, .001); o.O(t, 's', vary(95, .1), 60, .05, v * .8, .002);
    } else if (surface === 'ice') {
      const o = this._out(.12); o.N(t, .03, v * 1.3, 'h', vary(4200, .15), 0, 0);
      o.O(t, 's', vary(3000, .2), 0, .07, v * .18, .001); o.G(t, 3, .04, v * 1.2, 3000, 7000, 3, .006);
    } else if (surface === 'wood') {
      const o = this._out(.09), f = vary(240, .12); o.O(t, 't', f, f * .8, .06, v * .9, .001);
      o.N(t, .045, v * 1.2, 'b', vary(950, .15), 600, 3); o.N(t, .01, v * .7, 'h', 3000, 0, 0);
    } else if (surface === 'grass') {
      const o = this._out(.04); o.N(t, .09, v * .9, 'b', vary(3200, .2), 2200, 1.2, .012);
      o.G(t, 4, .07, v * .7, 2500, 6000, 1.5, .01); o.O(t, 's', vary(80, .1), 55, .04, v * .4, .004);
    } else {
      const o = this._out(.06); o.N(t, .012, v * 1.1, 'b', vary(2400, .2), 0, 1.5);
      o.N(t, .05, v * 1.1, 'b', vary(750, .15), 380, 1.2, .002, this.nP); o.O(t, 's', vary(92, .1), 58, .04, v * .9, .002);
    }
  }
  slide() {
    if (!this._go(.6)) return; const t = this._t(), o = this._out(.08); o.N(t, .45, .2, 'b', vary(1150, .1), 450, .9, .02, this.nP);
    o.G(t, 12, .42, .06, 1500, 3500, 2, .012); o.N(t, .35, .04, 'h', 4500, 0, 0, .03);
  }
  roll() {
    if (!this._go(.6)) return; const t = this._t(), o = this._out(.06);
    [0, .11, .23].forEach((d, i) => o.O(t + d, 's', vary(115, .1), 55, .09, .22 - i * .06, .003));
    o.N(t, .36, .13, 'b', vary(1600, .15), 900, 1.1, .04, this.nP); o.G(t, 6, .32, .05, 900, 2400, 2, .015);
  }
  hang() {
    if (!this._go(.3)) return; const t = this._t(), o = this._out(.08); o.N(t, .03, .3, 'b', vary(2100, .12), 0, 1.1);
    o.O(t, 's', vary(190, .08), 120, .07, .18, .002); o.N(t + .02, .12, .06, 'b', 3000, 1800, 2, .01);
  }
  vault() {
    if (!this._go(.5)) return; const t = this._t(), o = this._out(.08); o.N(t, .025, .25, 'b', vary(1900, .12), 0, 1.2);
    o.O(t, 's', vary(170, .08), 100, .06, .14, .002); o.S(t + .03, 1, vary(.26), 900, 900, .18, 1.2);
  }
  dash() {
    if (!this._go(.5)) return; const t = this._t(), o = this._out(.15, rnd(-.15, .15));
    o.W(t, vary(.28), 1300, vary(5200, .1), 1600, .34, .9); o.O(t, 's', 95, 38, .16, .42, .002);
    o.C(t, [vary(320, .05)], .16, .06, 1200, 3500, 'w', .004, 4); o.N(t, .01, .2, 'h', 4000, 0, 0);
  }
  swing() {
    if (!this._go(.8)) return; const t = this._t(), o = this._out(.12, -.4), D = vary(.55); o.P(t, -.4, .4, D); o.S(t, 1, D, 380, 380, .3, 1.1);
    const x = this._o('w'), g = this._g(); sv(x.frequency, vary(75, .1), t); lr(x.frequency, 95, t + .35); sv(g.gain, 0, t);
    for (let i = 0; i < 3; i++) { const tt = t + .05 + i * .09; lr(g.gain, 0, tt); lr(g.gain, .06, tt + .02); lr(g.gain, 0, tt + .07); }
    x.connect(this._f('b', vary(1100, .1), 9)).connect(g).connect(o); x.start(t); x.stop(t + .4);
  }
  grapple() {
    if (!this._go(.6)) return; const t = this._t(), o = this._out(.15, rnd(-.2, .2)), tl = t + vary(.15, .1), f = vary(1800, .08);
    o.W(t, .14, 1500, 6000, 3000, .22, 1); o.O(t, 't', 420, 1700, .12, .07, .002, 0, .1); o.N(tl, .02, .3, 'h', 2500, 0, 0); o.O(tl, 't', f, 0, .16, .06, .001);
    o.O(tl, 's', f * 1.63, 0, .12, .05, .001); o.O(tl, 's', vary(140, .1), 80, .07, .2, .002);
  }
  knock() {
    if (!this._go(.4)) return; const t = this._t(), o = this._out(.12, rnd(-.2, .2));
    o.O(t, 's', vary(100, .08), 40, .25, .45, .002); o.N(t, .18, .35, 'l', 1800, 260, 0, .002, this.nP);
    o.N(t, .04, .25, 'b', vary(950, .1), 0, 1); o.O(t, 'q', 85, 55, .12, .04, .002);
  }
  fall() {
    if (!this._go(1.2)) return; const t = this._t(), o = this._out(.3); this._lfo(t, 1, 6.5, 18, o.O(t, 's', vary(1000, .05), 160, .95, .09, .02).frequency);
    o.W(t, .9, 2600, 1500, 250, .22, .9);
  }
  bounce() {
    if (!this._go(.6)) return; const t = this._t(), o = this._out(.12);
    this._lfo(t, .5, 13, 25, o.O(t, 's', vary(150, .05), 520, .5, .32, .003, 0, .25).frequency, true);
    o.O(t + .01, 't', 300, 1000, .3, .07, .003, 0, .2); o.O(t, 's', 90, 45, .12, .3, .002); o.G(t + .02, 6, .3, .05, 2500, 5000, 4, .01);
  }
  zap() {
    if (!this._go(.5)) return; const t = this._t(), o = this._out(.15, rnd(-.2, .2)); o.G(t, 16, .32, .35, 2000, 9000, 1.2, .012);
    for (let i = 0; i < 4; i++) o.O(t + i * rnd(.025, .05), 'q', rnd(1000, 2600), rnd(300, 600), .05, .035, .001);
    o.O(t, 'w', vary(62, .05), 0, .3, .05, .005); o.N(t, .2, .18, 'h', 2500, 6000, 0);
  }
  crumble() {
    if (!this._go(.8)) return; const t = this._t(), o = this._out(.2, rnd(-.3, .3));
    o.N(t, .55, .2, 'l', 700, 120, 0, .01, this.nB); o.G(t, 14, .5, .16, 400, 2200, 3, .018); o.O(t, 's', 70, 40, .4, .15, .02);
  }
  thunder() {
    if (!this._go(3)) return; const t = this._t(), o = this._out(.5, rnd(-.5, .5)), d = rnd(0, .15);
    o.N(t + d, .25, .25, 'h', 1200, 300, 0, .002); o.N(t + d, .6, .35, 'l', 2500, 300, 0, .004, this.nP);
    for (let i = 0; i < 2; i++) o.N(t + d + .05 + i * rnd(.2, .5), rnd(1.8, 2.6), .4, 'l', 450, 55, 0, .08, this.nB);
    o.O(t + d, 's', 48, 30, 1.6, .18, .05);
  }
  // پیوسته (هر فریم مجاز)
  setWind(level) {
    if (!this.ctx || !this.wind) return; const l = clamp(+level || 0, 0, 1), w = this.wind, now = this.ctx.currentTime;
    // در سکون، زنجیرهٔ باد از گراف جدا می‌شود تا CPU مصرف نکند
    if (l > .005) { w.off = now + 1; if (!w.on) { w.on = 1; w.wg.connect(w.wo); w.wg2.connect(w.wo); } }
    else if (w.on && now > w.off) { w.on = 0; w.wg.disconnect(); w.wg2.disconnect(); }
    if (abs(l - this.windLevel) < .008 && this._wSet) return; this._wSet = true; this.windLevel = l; tg(w.wg.gain, l * .2, now, .15);
    tg(w.lg1.gain, l * .07, now, .2); tg(w.wf.frequency, 320 + l * 1500, now, .2); tg(w.lg2.gain, 60 + l * 300, now, .3); tg(w.wg2.gain, l * l * .045, now, .2);
  }

  // kind: 'front' | 'back' | 'spin' | 'side'
  trick(kind = 'front') {
    if (!this._go(.8)) return; const t = this._t();
    if (kind === 'spin') {
      const o = this._out(.15, -.6); o.S(t, 3, vary(.16), 700, 1500, .28);
      if (o.p) [.6, -.6, .6].forEach((p, i) => lr(o.p.pan, p, t + .16 * (i + 1)));
      o.O(t, 't', 200, 400, .48, .035, .05);
    } else if (kind === 'side') {
      const o = this._out(.13, -.7); o.P(t, -.7, .7, .4); o.S(t, 2, vary(.2), 900, 1300, .26); o.O(t, 's', 900, 1300, .36, .025, .05);
    } else {
      const bk = kind === 'back', p = bk ? .35 : -.35, o = this._out(.12, p), D = vary(bk ? .48 : .42), f = bk ? 700 : 900;
      o.P(t, p, -p, D); o.S(t, 1, D, f, f, .3); o.O(t, 't', bk ? 170 : 110, bk ? 110 : 170, D, .04, .05);
    }
  }
  // good: نیش صعودی (زیرتر با mult ۱..۴)، bad: ضربه + خراش
  trickLand(good = true, mult = 1) {
    if (!this._go(1)) return; const t = this._t();
    if (good) {
      const m = clamp(mult | 0 || 1, 1, 4), o = this._out(.3), b = 659.25 * pow(2, [0, 2, 4, 7][m - 1] / 12);
      [1, 1.2599, 1.4983, 2].forEach((r, i) => {
        const tt = t + .02 + i * .045; o.O(tt, 't', b * r, 0, .22, .09, .002); o.B(tt, b * r * 2, .3, .025);
      }); o.O(t, 's', 120, 55, .12, .2, .002); o.N(t + .05, .4, .05 + .02 * m, 'h', 6000, 0, 0, .05);
      if (m >= 3) o.C(t + .2, [b, b * 1.2599, b * 1.4983], .5, .025 + .01 * (m - 3), 5000, 1500);
      if (m >= 4) o.G(t + .15, 10, .5, .05, 6000, 10000, 4, .02);
    } else {
      const o = this._out(.1); o.O(t, 's', vary(105, .06), 42, .22, .45, .002);
      o.N(t, .15, .3, 'l', 1500, 200, 0, .002, this.nP); o.N(t + .05, .38, .2, 'b', 1500, 500, 1.4, .02, this.nP);
      o.G(t + .05, 10, .35, .08, 1200, 3000, 2, .012);
    }
  }
  flowStart() {
    if (!this._go(2.2)) return; const t = this._t(), o = this._out(.4), ti = t + .55, f = this._f('l', 300, 6), g = this._g();
    sv(f.frequency, 300, t); xr(f.frequency, 7000, ti); sv(g.gain, 0, t); lr(g.gain, .08, ti - .02); lr(g.gain, 0, ti + .03); f.connect(g).connect(o);
    for (const r of [1, 1.006, 1.498]) {
      const x = this._o('w'); sv(x.frequency, 110 * r, t); xr(x.frequency, 440 * r, ti); x.connect(f); x.start(t); x.stop(ti + .05);
    }
    o.N(t, .05, .25, 'h', 400, 6000, 0, .5); o.O(ti, 's', 95, 32, .9, .7, .002);
    o.N(ti, .6, .5, 'l', 2000, 120, 0, .002, this.nP); o.N(ti, 1.6, .16, 'h', 4500, 2500, 0, .002);
    o.C(ti, [220, 329.63, 440, 554.37], .9, .035, 4500, 500); o.G(ti, 8, .4, .06, 3000, 8000, 2, .02);
  }
  flowEnd() {
    if (!this._go(1)) return; const t = this._t(), o = this._out(.3); o.C(t, [330, 495], .7, .05, 3000, 200, 'w', .005, .25);
    o.W(t, .6, 2500, 1200, 200, .18, 1); o.O(t + .05, 's', 120, 40, .4, .25, .01);
  }

  // type: 'jetpack' | 'shield' | 'coin2' | 'magnet' | 'spring'
  powerup(type) {
    if (!this._go(1.2)) return; const t = this._t(), o = this._out(.3); [1318.5, 1661.2, 1975.5].forEach((f, i) => o.B(t + i * .035, f, .25, .03));
    if (type === 'jetpack') {
      o.N(t, .03, .3, 'l', 1800, 0, 0, .002, this.nP); o.O(t, 's', 130, 55, .15, .3, .002);
      o.N(t + .05, .45, .22, 'l', 300, 2600, 2, .15, this.nB); o.O(t + .04, 'q', 2400, 0, .012, .04, .001);
    } else if (type === 'shield') {
      const gg = this._g(1); gg.connect(o); this._lfo(t, .9, 14, .5, gg.gain);
      [440, 659.25, 880, 1318.5].forEach((f, i) => this._osc(gg, t + .03 * i, 's', f, f * 1.01, .6, .05, .12));
      o.O(t, 't', 300, 1200, .4, .06, .02, 0, .35); o.N(t, .7, .05, 'h', 5000, 9000, 0, .2);
    } else if (type === 'coin2') {
      for (let i = 0; i < 2; i++) {
        const b = 1318.5 * (i ? 1.5 : 1), tt = t + .06 + i * .09; o.O(tt, 't', b, 0, .25, .1, .002); o.O(tt, 's', b * 2, 0, .15, .04, .002);
      }
      o.G(t + .05, 12, .5, .05, 5000, 10000, 5, .025);
    } else if (type === 'magnet') {
      const gg = this._g(1); gg.connect(o); this._lfo(t, .7, 11, .6, gg.gain);
      this._chordS(gg, t, [110, 110.6], .6, .05, 700, 1600, 'q', .05); o.O(t, 's', 300, 1500, .15, .07, .003, 0, .12);
    } else if (type === 'spring') {
      this._lfo(t, .55, 17, 45, o.O(t, 's', 200, 800, .55, .25, .003, 0, .3).frequency, true); o.G(t, 8, .35, .05, 2500, 5000, 4, .012);
    } else o.C(t + .08, [880, 1108.7, 1318.5], .4, .03, 5000, 1500);
  }
  // حلقه تا jetpack(false)
  jetpack(on) {
    if (!this.ctx) return; const now = this.ctx.currentTime;
    if (on) {
      if (this._jet || this._held) return;
      const out = this._out(.08), g = this._g(), ns = this._s(this.nP), x = this._o('w', vary(52, .05)), lf = this._o('q', 21), g1 = this._g(.9);
      sv(g.gain, 0, now); tg(g.gain, .32, now, .06); g.connect(out); ns.connect(this._f('l', 650, 2)).connect(g1).connect(g);
      ns.connect(this._f('b', 2200, .7)).connect(this._g(.18)).connect(g); x.connect(this._f('l', 260)).connect(this._g(.35)).connect(g);
      lf.connect(this._g(.25)).connect(g1.gain); ns.start(now, R()); x.start(now); lf.start(now); this._jet = { g, srcs: [ns, x, lf] };
      out.N(now, .3, .3, 'l', 400, 2500, 1, .02, this.nB); out.O(now, 's', 90, 40, .2, .3);
    } else if (this._jet) {
      this._stopLoop(this._jet, now, .07); this._jet = null;
      if (!this._held) {
        const o = this._out(.05); o.N(now + .05, .08, .12, 'l', 900, 300, 0, .005, this.nP); o.N(now + .17, .06, .07, 'l', 800, 300, 0, .005, this.nP);
      }
    }
  }
  _stopLoop(L, now, tau) {
    cx(L.g.gain, now); tg(L.g.gain, 0, now, tau);
    for (const s of L.srcs) try { s.stop(now + .6); } catch (e) { /* ignore */ }
  }
  shieldBreak() {
    if (!this._go(1)) return; const t = this._t(), o = this._out(.35); o.G(t, 22, .45, .25, 3000, 9000, 3, .02);
    [2350, 3120, 4410, 5290].forEach((f, i) => o.O(t + i * .025, 's', vary(f, .05), f * .85, .35, .04, .001));
    o.C(t, [800], .45, .05, 4000, 300, 'w', .003, .15); o.N(t, .08, .3, 'h', 3000, 0, 0);
  }

  // حلقه تا zipline(false)؛ زیر با setZipSpeed(0..1)
  zipline(on) {
    if (!this.ctx) return; const now = this.ctx.currentTime;
    if (on) {
      if (this._zip || this._held) return; const out = this._out(.1), g = this._g(), o1 = this._o('w'), o2 = this._o('w'), bp = this._f('b', 900, 5);
      const zg = this._g(.05), hg = this._g(.05), ns = this._s(this.nW), lf = this._o('s', 31); sv(g.gain, 0, now); tg(g.gain, 1, now, .08);
      g.connect(out); o1.connect(bp); o2.connect(bp).connect(zg).connect(g); ns.connect(this._f('h', 3500)).connect(hg).connect(g);
      lf.connect(this._g(.02)).connect(zg.gain); for (const s of [o1, o2, lf]) s.start(now);
      ns.start(now, R());
      this._zip = { g, o1, o2, bp, zg, hg, srcs: [o1, o2, ns, lf] }; this._zipApply(now, true); this._clack(out, now);
    } else if (this._zip) { this._stopLoop(this._zip, now, .06); this._zip = null; if (!this._held) this._clack(this._out(.1), now + .01); }
  }
  setZipSpeed(v) {
    v = clamp(+v || 0, 0, 1); if (abs(v - this.zipV) < .01) return; this.zipV = v; if (this._zip && this.ctx) this._zipApply(this.ctx.currentTime);
  }
  _zipApply(now, snap) {
    const z = this._zip, v = this.zipV, f = 160 + 560 * v, tau = snap ? .005 : .08; tg(z.o1.frequency, f, now, tau);
    tg(z.o2.frequency, f * 1.503, now, tau); tg(z.bp.frequency, f * 3, now, tau); tg(z.hg.gain, .03 + .1 * v, now, .1); tg(z.zg.gain, .04 + .05 * v, now, .1);
  }

  // حالت تا focus(false): کاهش و فیلتر صدا، موسیقی ۴۵ سنت بم‌تر
  focus(on) {
    on = !!on; if (on === this.focusOn) return; this.focusOn = on; if (!this.ctx) return; this._applyGains(); this._applyFilter();
    const now = this.ctx.currentTime; for (const o of this.mOscs) tg(o.detune, on ? -45 : 0, now, on ? .3 : .45);
    if (this._held) return;
    const t = this._t(), o = this._out(.35, 0, true);
    if (on) {
      o.O(t, 's', 220, 55, .7, .28, .02); o.W(t, .6, 3000, 1200, 180, .16, .8); o.O(t + .05, 's', 70, 50, .25, .2, .01);
    } else { o.W(t, .4, 250, 1400, 2800, .14, .9); o.O(t, 's', 60, 170, .35, .16, .05); }
  }
  // پیوسته: s<1 → پایین‌گذر ملایم
  setTimeScale(s) {
    s = clamp(+s || 1, .2, 1); if (abs(s - this.ts) < .015 && !(s === 1 && this.ts !== 1)) return; this.ts = s; this._applyFilter();
  }
  _applyFilter() {
    const c = this.ctx; if (!c || !this.world) return; let f = this._top();
    if (this.ts < .98) f = min(f, 2500 + 12000 * pow((this.ts - .2) / .8, 1.5));
    if (this.focusOn) f = min(f, 800);
    tg(this.world.frequency, f, c.currentTime, this.focusOn ? .18 : .25);
  }

  coin(combo = 0) {
    if (!this._go(.4)) return; const t = this._t(), o = this._out(.2, rnd(-.1, .1)), b = 988 * pow(2, min(combo | 0, 12) / 12) * vary(1, .004);
    o.O(t, 'q', b, 0, .07, .03, .001); o.O(t, 's', b * 2, 0, .09, .05, .001);
    o.O(t + .055, 't', b * 1.5, 0, .28, .12, .002); o.O(t + .055, 's', b * 3, 0, .18, .04, .002); o.N(t, .03, .05, 'h', 7000, 0, 0);
  }
  checkpoint() {
    if (!this._go(1.2)) return; const t = this._t(), o = this._out(.35);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      o.B(t + i * .07, f, .5, .11); o.O(t + i * .07, 't', f, 0, .25, .07);
    }); o.N(t + .05, .6, .07, 'h', 4000, 9000, 0, .2); o.C(t + .28, [523.25, 659.25, 783.99], .6, .03, 4000, 1500, 't', .02);
  }
  finish(win) {
    if (!this._go(2.5)) return; const t = this._t(), o = this._out(.4), dt = win ? .11 : .13;
    const seq = win ? [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5] : [440, 554.37, 659.25, 880];
    seq.forEach((f, i) => {
      const tt = t + i * dt; o.O(tt, 't', f, 0, .3, .12, .004); o.C(tt, [f / 2], .3, .05, 2600, 700); o.B(tt, f * 2, .35, .03);
    }); const te = t + seq.length * dt; o.C(te, win ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25], 1.2, .035, 3500, 900, 'w', .01);
    if (win) { o.N(te - .2, 1.4, .09, 'h', 5000, 0, 0, .2); o.G(te, 10, .8, .05, 5000, 9000, 3, .02); }
  }
  click() {
    if (!this._go(.1, true)) return; const t = this._t(), o = this._out(.03, 0, true);
    o.O(t, 's', vary(1800, .03), 1400, .035, .08, .001); o.N(t, .008, .06, 'h', 6000, 0, 0);
  }
  buy() {
    if (!this._go(.8)) return; const t = this._t(), o = this._out(.2, 0, true);
    [783.99, 987.77, 1318.5].forEach((f, i) => {
      o.O(t + i * .06, 'q', f, 0, .12, .03, .002); o.B(t + i * .06, f * 2, .25, .035);
    }); o.G(t + .12, 7, .3, .06, 4000, 8000, 5, .03);
  }
  error() {
    if (!this._go(.5)) return; const t = this._t(), o = this._out(.05, 0, true); o.C(t, [220, 233], .14, .05, 1600, 600, 'q');
    o.C(t + .15, [165, 175], .2, .05, 1400, 500, 'q');
  }
  // n>0 بوق شمارش، n<=0 «برو»
  count(n) {
    if (!this._go(.6)) return; const t = this._t(), o = this._out(.18, 0, true);
    if (n > 0) {
      o.O(t, 't', 660, 0, .16, .18, .002); o.O(t, 's', 1320, 0, .1, .05, .002);
    } else {
      o.O(t, 't', 1318.5, 0, .5, .18, .002); o.O(t, 's', 1975.5, 0, .35, .06, .002);
      o.C(t, [659.25, 987.77], .5, .04, 4000, 1200); o.N(t, .4, .05, 'h', 6000, 0, 0, .01);
    }
  }
  countdownBeep(n) { this.count(n); }
  chat() {
    if (!this._go(.2, true)) return; const t = this._t(), o = this._out(.08, 0, true);
    o.O(t, 's', vary(1050, .03), 1350, .06, .06, .002, 0, .03); o.O(t + .05, 's', 1600, 0, .09, .05, .002);
  }
  // تشویق جمعیت (~۳ث)
  crowd() {
    if (!this._go(3.4)) return; const t = this._t(), D = 3;
    for (let i = 0; i < 7; i++) {
      const f0 = rnd(450, 1900), st = t + rnd(0, .35), pk = rnd(.05, .1), end = t + D - rnd(0, .6);
      const s = this._s(this.nP), f = this._f('b', f0, rnd(1.5, 4)), g = this._g(); sv(g.gain, 0, st); lr(g.gain, pk, st + rnd(.2, .45));
      for (let x = st + .5; x < end - .6; x += rnd(.12, .3)) { lr(g.gain, pk * rnd(.55, 1.1), x); lr(f.frequency, f0 * rnd(.85, 1.2), x); }
      lr(g.gain, pk * .6, end - .5); xr(g.gain, 5e-4, end); s.connect(f).connect(g).connect(this._out(.35, rnd(-.8, .8)));
      s.start(t, R() * 1.5); s.stop(end + .05);
    }
    for (let k = 0; k < 3; k++) {
      const s = this._s(this.nW), g = this._g(), end = t + D - .4; sv(g.gain, 0, t);
      for (let x = t + rnd(.1, .4); x < end; x += rnd(.06, .16)) {
        sv(g.gain, 0, x); lr(g.gain, .09 * rnd(.5, 1) * (1 - (x - t) / (D * 1.3)), x + .002); xr(g.gain, 5e-4, x + rnd(.02, .04));
      }
      s.connect(this._f('b', rnd(1100, 2200), 1.1)).connect(g).connect(this._out(.3, rnd(-.7, .7))); s.start(t, R() * 1.5); s.stop(end + .1);
    }
    for (let w = 0; w < 2; w++) {
      const tt = t + rnd(.4, 1.6);
      this._lfo(tt, .6, 9, 40, this._out(.3, rnd(-.6, .6)).O(tt, 's', rnd(1700, 2100), rnd(2600, 3000), .4, .03, .04, .15, .2).frequency);
    }
    this._out(.3).N(t, 1.6, .12, 'l', 700, 400, 0, .4, this.nB, .8);
  }
  bossRoar() {
    if (!this._go(2.2)) return;
    const c = this.ctx, t = this._t(), o = this._out(.45), ws = c.createWaveShaper(), f = this._f('l', 1500, 4), am = this._g(.6), g = this._g();
    ws.curve = this._dist; ws.oversample = '2x'; sv(f.frequency, 1500, t); xr(f.frequency, 700, t + 1.8);
    this._lfo(t, 1.8, 27, .4, am.gain); env(g.gain, t, .2, .22, .7, .9); ws.connect(f).connect(am).connect(g).connect(o);
    for (const r of [1, 1.012]) {
      const x = this._o('w'); sv(x.frequency, 60 * r, t); lr(x.frequency, 76 * r, t + .3); xr(x.frequency, 50 * r, t + 1.8); x.connect(ws);
      x.start(t); x.stop(t + 1.85);
    }
    o.N(t, .9, .18, 'b', 800, 450, .9, .2, this.nP, .5); o.O(t, 's', 48, 36, .8, .3, .15, .6);
  }
  bossStep() {
    if (!this._go(1)) return; const t = this._t(), o = this._out(.4, rnd(-.2, .2)); o.O(t, 's', vary(62, .06), 26, .7, .75, .002);
    o.N(t, .5, .5, 'l', 1000, 80, 0, .002, this.nB); o.N(t, .03, .3, 'b', 1300, 0, 1); o.G(t + .04, 10, .5, .1, 300, 1600, 2.5, .02);
  }
  // آژیر تعقیب (~۲.۵ث)
  alarm() {
    if (!this._go(2.6)) return; const t = this._t(), D = 2.2, f = this._f('l', 2600, 2), g = this._g(), lf = this._o('s', 1.5), lg = this._g(230);
    env(g.gain, t, .04, .07, .3, D - .3); f.connect(g).connect(this._out(.25)); lf.connect(lg);
    for (const [ty, r] of [['q', 1], ['w', 1.005]]) { const x = this._o(ty, 760 * r); lg.connect(x.frequency); x.connect(f); x.start(t); x.stop(t + D + .05); }
    lf.start(t); lf.stop(t + D + .05);
  }
  announcerSting() {
    if (!this._go(.9)) return; const t = this._t(), o = this._out(.35, 0, true), ti = t + .16;
    o.N(t, .02, .22, 'h', 900, 7000, 0, .15); o.C(ti, [392, 493.88, 587.33, 783.99], .55, .04, 5000, 900);
    o.B(ti, 1567.98, .7, .05); o.O(ti, 's', 110, 50, .25, .3, .002);
  }
  achievement() {
    if (!this._go(1.4)) return; const t = this._t(), o = this._out(.4, 0, true);
    [1046.5, 1318.5, 1568, 1975.5, 2093].forEach((f, i) => {
      o.B(t + i * .06, f, .6, .06); o.O(t + i * .06, 't', f / 2, 0, .2, .05);
    }); o.C(t + .3, [523.25, 659.25, 783.99, 987.77], .8, .025, 4500, 1200, 'w', .02); o.G(t + .25, 12, .7, .04, 6000, 11000, 5, .03);
  }
  levelUp() {
    if (!this._go(2)) return; const t = this._t(), o = this._out(.45, 0, true), ti = t + .35, tj = ti + .24;
    o.N(t, .03, .2, 'h', 500, 6000, 0, .32); o.C(t, [261.63, 329.63, 392], .05, .03, 600, 3000, 'w', .3); o.C(ti, [349.23, 440, 523.25], .22, .05, 4000, 1500);
    o.C(tj, [523.25, 659.25, 783.99, 1046.5], 1.1, .05, 5000, 900);
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => o.B(tj + i * .05, f * 2, .7, .04));
    o.O(tj, 's', 90, 40, .5, .4, .002); o.N(tj, 1.3, .08, 'h', 5000, 0, 0, .01);
  }
  wheelTick() {
    if (!this._go(.06, true)) return; const t = this._t(), o = this._out(.03, 0, true); o.N(t, .01, .25, 'b', vary(3200, .1), 0, 3);
    o.O(t, 's', vary(1900, .06), 1500, .02, .05, .001);
  }
  wheelWin() {
    if (!this._go(1.6)) return; const t = this._t(), o = this._out(.35, 0, true), te = t + .4;
    [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5].forEach((f, i) => {
      o.O(t + i * .045, 'q', f, 0, .08, .022, .002); o.O(t + i * .045, 't', f, 0, .12, .06, .002);
    }); o.C(te, [523.25, 659.25, 783.99, 1046.5], .9, .035, 5000, 1300);
    [1046.5, 1568, 2093].forEach((f, i) => o.B(te + i * .05, f, .8, .05)); o.G(te, 16, .8, .05, 4000, 9000, 6, .03);
  }
  photo() {
    if (!this._go(.4)) return; const t = this._t(), o = this._out(.06, 0, true); o.N(t, .014, .4, 'b', 5200, 0, 1.4);
    o.O(t, 'q', 1100, 700, .012, .05, .001); o.N(t + .06, .02, .35, 'b', 3400, 0, 1.6);
    o.O(t + .06, 's', 600, 420, .03, .1, .001); o.C(t + .1, [150], .16, .03, 900, 1300, 'w', .01, 1.25);
  }

  // عدد → تم به ترتیب فهرست
  setMood(i) {
    this.mood = i; const n = THEME_IDS.length; this.setTheme(typeof i === 'string' ? i : THEME_IDS[(((i | 0) % n) + n) % n]);
  }
  // id از THEMES (ناشناخته → sunset)
  setTheme(id) { this.themeId = THEMES[id] ? id : 'sunset'; }
  setIntensity(x) { this.iT = clamp(+x || 0, 0, 1); }
  // موسیقی پویا (cinema-music.js): ضریب سرعت آهنگ (از میزان بعد) و باز بودن پایین‌گذر موسیقی (۰ تا ۱)
  setDrive(tempo, open) {
    this.tempo = clamp(+tempo || 1, .8, 1.3); const c = this.ctx; if (!c || !this.mLP) return;
    const top = this._top(), f = min(top, 700 * pow(top / 700, clamp(+open, 0, 1)));
    if (abs(f - (this._lpF || 0)) > 25) { this._lpF = f; tg(this.mLP.frequency, f, c.currentTime, .3); }
  }
  // هشدار تندباد (cinema-weather.js): هوهوی نرم یک ثانیه قبل از باد
  gust(pan = 0) { if (!this._go(1.4)) return; this._out(.15, pan).W(this._t(), 1.25, 240, 1300, 380, .2, 1.1); }
  startMusic() {
    if (this.musicOn || !this.ctx) return; this.musicOn = true; this.timer = setInterval(() => this._tick(), 25);
  }
  schedule() { this._tick(); }

  _tick() {
    const c = this.ctx; if (!c || c.state !== 'running' || !this.th) return;
    const now = c.currentTime, g = this.mX.gain, dt = min(.5, max(0, now - (this._ln || now))); this._ln = now;
    this.iS += (this.iT - this.iS) * min(1, dt / 1.2);
    // تعویض تم: محو → اعمال → ظهور (دنبالهٔ ریورب هم‌پوشانی می‌دهد)
    if (this._sw && this.thId === this.themeId) { this._sw = 0; cx(g, now); tg(g, 1, now, .15); }
    if (this.thId !== this.themeId) {
      if (!this._sw) { cx(g, now); tg(g, 0, now, .08); this._sw = now + .32; return; }
      if (now < this._sw) return; this._applyTheme(this.themeId, now); this._sw = 0; cx(g, now); tg(g, 1, now + .05, .2);
    }
    const sd = this.sd;
    // عقب‌ماندگی (تب پنهان): گام‌های ازدست‌رفته رد می‌شوند، بدون انفجار نت
    if (this.nextT < now - .03) { const miss = Math.ceil((now - this.nextT) / sd); this.pos += miss; this.nextT += miss * sd; }
    // پیش‌نگری تطبیقی: پس از لگ/کندی تایمر بزرگ می‌شود (حداکثر ۱.۲ث) و آرام برمی‌گردد
    const pn = performance.now(), gap = this._pn ? (pn - this._pn) / 1000 : .025; this._pn = pn; this._jit = max(gap, (this._jit || .05) * .97);
    const ahead = typeof document !== 'undefined' && document.hidden ? 1.2 : clamp(this._jit * 2 + .08, .15, 1.2);
    for (let n = 0; this.nextT < now + ahead && n < 24; n++) {
      if (this.musicVol > .001) this._play(this.pos, max(this.nextT, now + .002));
      this.nextT += this.sd; this.pos++;
    }
  }
  _applyTheme(id, t) {
    const th = (this.th = THEMES[id] || THEMES.sunset), k = (this.kit = KITS[th.kit] || KITS.std), d = this.dr; this.thId = id;
    this.sd = 60 / th.bpm / 4; th.bar = th.bar || 16;
    for (const g of this.mG) { cx(g, t); tg(g, 0, t, .03); }
    const setP = (v, P) => {
      v.P = P || null; v.lf = 0; if (!P) return; this._setW(v.o1, P.w); this._setW(v.o2, P.w2); sv(v.m2.gain, P.m, t); sv(v.f.Q, P.q, t);
    }; setP(this.vb, INS[th.bass]); setP(this.va[0], th.arp && INS[th.arp.i]); setP(this.va[1], th.arp && INS[th.arp.i]);
    setP(this.vl, th.lead && INS[th.lead.i]); setP(this.vw, th.low && INS[th.low.i]); const P = (this.padP = PADS[th.pad] || PADS.saw);
    for (const o of this.pad.o) this._setW(o, P.w);
    sv(this.pad.f.Q, P.q, t); d.hf.type = k.h[4] ? 'bandpass' : 'highpass';
    sv(d.hf.frequency, k.h[0], t); sv(d.hf.Q, k.h[4] ? 1.1 : 0, t); sv(d.sf.frequency, k.s[1], t); sv(d.sf.Q, k.s[2], t);
    sv(d.qf.Q, k.p[1], t); tg(this.delay.delayTime, min(1.4, (th.dt || 3) * this.sd), t, .05); tg(this.mDly.gain, th.dly, t, .1);
    this.pos = this.arpRR = this.lowI = 0; this.nextT = t + .08; this.lm = this.pm = this.cm = null; this._applyGains();
  }
  // شدت ۰: پد + کوبهٔ سبک، ۰.۵: گروو کامل، ۱: ملودی + درام پرانرژی
  _layers(i) {
    const L = this.L; L.ie = i; L.pad = 1 - .2 * i; L.light = .5 + .5 * ss(0, .45, i); L.groove = ss(.06, .42, i); L.arp = ss(.18, .5, i);
    L.low = ss(.08, .38, i); L.lead = ss(.62, .9, i); L.drive = ss(.72, 1, i); return L;
  }
  _dm(deg) {
    const th = this.th, sc = SCALES[th.sc], o = Math.floor(deg / sc.length); return th.root + 12 * o + sc[deg - o * sc.length];
  }
  _chord(cd) {
    const th = this.th, ty = th.ch, r = this._dm(cd), ctr = th.root + (th.po || 0) * 12 + 5;
    const ns = ty === 'five' ? [r, r + 7, r + 12] : (ty === 'sev' ? [0, 2, 6] : [0, 2, 4]).map(x => this._dm(cd + x));
    return ns.map(m => { while (m < ctr - 7) m += 12; while (m >= ctr + 6) m -= 12; return m; }).sort((a, b) => a - b);
  }
  _snapCT(d) {
    const ty = this.th.ch, cd = this.cd || 0, n = SCALES[this.th.sc].length, set = ty === 'five' ? [0, 4] : ty === 'sev' ? [0, 2, 6] : [0, 2, 4];
    for (const o of [0, -1, 1, -2, 2, -3, 3]) if (set.includes((((d + o - cd) % n) + n) % n)) return d + o;
    return d;
  }
  // یک نت روی صدای ثابت
  _vn(v, t, m, dur, vel) {
    const P = v.P; if (!P || vel <= .001) return;
    const f = mtof(m), o1 = v.o1.frequency, o2 = v.o2.frequency, g = v.g.gain, pk = P.v * vel, fq = v.f.frequency, br = .75 + .25 * min(vel, 1.2);
    cx(o1, t); cx(o2, t);
    if (P.gl && v.lf) {
      sv(o1, v.lf, t); xr(o1, f, t + P.gl); sv(o2, v.lf * P.r, t); xr(o2, f * P.r, t + P.gl);
    } else { sv(o1, f, t); sv(o2, f * P.r, t); }
    v.lf = f; cx(g, t); tg(g, pk, t, P.a / 3 + 4e-4); if (P.a < dur) tg(g, pk * P.s, t + P.a, P.d);
    if (P.s > 0 && P.sd && P.a + 3 * P.d < dur) tg(g, 0, t + P.a + 3 * P.d, P.sd);
    tg(g, 0, t + dur, P.rl); cx(fq, t);
    tg(fq, clamp(f * P.c0 * br, 60, 16000), t, .0015); tg(fq, clamp(f * P.c1 * br, 60, 16000), t + .004, P.cd);
    if (v.lfo) { const lg = v.lfo.gain; cx(lg, t); tg(lg, 0, t, .02); if (P.vib) tg(lg, P.vib, t + .18, .25); }
  }
  _kick(t, v) {
    const K = this.kit.k, o = this.dr.ko.frequency, g = this.dr.kg.gain; cx(o, t); sv(o, K[0] * vary(1, .02), t); xr(o, K[1], t + K[2]);
    cx(g, t); tg(g, K[4] * v, t, .0012); tg(g, 0, t + .008, K[3]);
  }
  _snare(t, v) {
    const S = this.kit.s, d = this.dr, o = d.so.frequency, og = d.sog.gain, ng = d.sg.gain; cx(o, t); sv(o, S[0], t); xr(o, S[0] * .75, t + .05);
    for (const [p, a, tau] of [[og, S[5], S[3] * .6], [ng, 1, S[3]]]) { cx(p, t); tg(p, S[4] * a * v, t, .001); tg(p, 0, t + .004, tau); }
  }
  _hat(t, v, open, tau) {
    const H = this.kit.h, g = this.dr.hg.gain; cx(g, t); tg(g, H[3] * v, t, 8e-4); tg(g, 0, t + .003, tau || (open ? H[2] : H[1]));
  }
  _perc(t, v) {
    const P = this.kit.p, g = this.dr.qg.gain, f = this.dr.qf.frequency; cx(f, t);
    sv(f, P[0] * vary(1, .04) * (v < .5 && this.th.persian ? 1.45 : 1), t); cx(g, t);
    if (P[4]) {
      for (let i = 0; i < 3; i++) { tg(g, P[3] * v, t + i * .011, 8e-4); tg(g, P[3] * v * .15, t + i * .011 + .003, .004); }
      tg(g, 0, t + .035, P[2] * 2);
    } else { tg(g, P[3] * v, t, 8e-4); tg(g, 0, t + .003, P[2]); }
  }
  _play(st, t) {
    const th = this.th, B = th.bar, s = st % B, bar = (st / B) | 0, pb = bar % 4, sd = this.sd, P = this.padP;
    const L = this._layers(clamp(this.iS + (th.io || 0), 0, 1)), lv = P.v * L.pad * (th.pv || 1);
    if (s === 0 || !this.cm) this._bar(bar, t, L);
    if (P.gate) {
      if (P.gate[s] === 'x') { const g = this.pad.g.gain; cx(g, t); tg(g, lv, t, .005); tg(g, lv * P.lo, t + sd * .55, .04); }
    } else if (s === B / 2) tg(this.pad.g.gain, lv, t, P.at);
    if (th.sw && s % 2) t += th.sw * sd;
    this._drums(s, pb, bar, t, L);
    const ch = th.B && L.groove > .01 && th.B[s];
    if (ch && ch !== '.') {
      let l = 1;
      while (l < 8 && th.B[(s + l) % B] === '.') l++;
      const m = this._dm(this.cd) - 24 + (ch === 'o' ? 12 : ch === 'f' ? 7 : 0);
      this._vn(this.vb, t, m, l * sd * .9, (ch === '-' ? .5 : ch === 'x' ? 1 : .85) * L.groove * (th.bv || 1));
    }
    if (th.persian) this._persia(s, bar, t, L);
    else { this._arp(s, t, L); this._lead(s, pb, t, L); this._low(s, bar, t, L); }
  }
  _bar(bar, t, L) {
    if (this.tempo) this.sd = 60 / (this.th.bpm * this.tempo) / 4; // موسیقی پویا: فقط سر میزان
    const th = this.th, prog = ((((bar / 8) | 0) % 2) && th.p2) || th.prog, p = this.pad, P = this.padP; this.cd = prog[bar % prog.length];
    this.cm = this._chord(this.cd);
    this.cm.forEach((m, k) => {
      const fr = mtof(m) * (1 + (k - 1) * .0018), q = p.o[k].frequency; cx(q, t); sv(q, p.lf[k] || fr, t); xr(q, fr, t + .15); p.lf[k] = fr;
    }); if (!P.gate) tg(p.g.gain, P.v * L.pad * (th.pv || 1), t, P.at);
    tg(p.f.frequency, clamp(P.c * rnd(.75, 1.25) * (.75 + .5 * L.ie), 200, 12000), t, .7);
    if (th.persian) { if (bar % 2 === 0 || !this.pm) this._genPersia(); }
    else if ((bar % 4 === 0 && R() < .55) || !this.lm) this._genLead();
  }
  _drums(s, pb, bar, t, L) {
    const th = this.th, B = th.bar, per = th.persian, vel = ch => (ch === 'x' ? 1 : ch === 'o' ? .72 : ch === '-' ? .38 : 0); let v;
    if (th.K && (v = vel(th.K[s])) && (per ? L.light : L.groove) > .01) this._kick(t, v * (per ? L.light : L.groove));
    else if (per && L.drive > .2 && s === 3) this._kick(t, .5 * L.drive);
    else if (!per && L.drive > .05 && s % 4 === 0) this._kick(t, .7 * L.drive * L.groove);
    if (th.S && (v = vel(th.S[s])) && L.groove > .01) this._snare(t, v * L.groove);
    else if (!per && pb === 3 && s >= B - 4 && (L.drive > .3 || (bar % 8 === 7 && L.groove > .5))) this._snare(t, (.3 + .15 * (s - B + 4)) * L.groove);
    if (th.H && (v = vel(th.H[s]))) this._hat(t + hum(), v * L.light, false);
    else if (!per && L.drive > .05) { const op = s % 4 === 2 && L.drive > .5; this._hat(t, (op ? .6 : .3) * L.drive, op); }
    if (!per && s === 0 && pb === 0 && L.drive > .4) this._hat(t, .9 * L.drive, true, .5);
    if (th.P && (v = vel(th.P[s]))) this._perc(t + hum(), v * L.light);
    // ریز تنبک
    if (per && ((L.drive > .2 && s >= 10) || (pb === 3 && s >= 8 && L.groove > .3))) this._perc(t + this.sd / 2, (.3 + .05 * (s - 8)) * max(L.drive, .6));
  }
  // موتیف دومیزانی؛ ضرب قوی روی نت آکورد
  _genLead() {
    const B = this.th.bar, r = pick(R16) + pick(R16), ev = new Array(2 * B); let d = pick([0, 2, 4, 7]), prev = -1;
    for (let s = 0; s < 2 * B; s++) {
      if (r[s] !== 'x') continue; ev[s] = { d, l: 1, vr: R() < .3 ? pick([-1, 1]) : 0 }; if (prev >= 0) ev[prev].l = min(6, s - prev);
      prev = s; d = clamp(d + pick(WALK), -3, 9);
    }
    if (prev >= 0) Object.assign(ev[prev], { l: min(8, 2 * B - prev), last: 1 });
    this.lm = ev;
  }
  _arp(s, t, L) {
    const A = this.th.arp; if (!A || L.arp < .01 || s % A.r || R() > A.pr) return; const span = 3 * (A.o || 1), n = (s / A.r) | 0, per = max(1, span * 2 - 2);
    const idx = A.m === 'up' ? n % span : A.m === 'ud' ? (n % per < span ? n % per : per - (n % per)) : (R() * span) | 0;
    const m = this.cm[idx % 3] + 12 * ((idx / 3) | 0) + 12;
    this._vn(this.va[(this.arpRR = 1 - this.arpRR)], t + hum(), m, A.r * this.sd * (A.l || .9), (s % 4 === 0 ? 1 : .72) * L.arp * rnd(.85, 1));
  }
  _lead(s, pb, t, L) {
    const Ld = this.th.lead, B = this.th.bar, e = this.lm && this.lm[(pb % 2) * B + s]; if (!Ld || L.lead < .01 || !e) return; let d = e.d;
    if (pb >= 2 && e.vr && !e.last) d += e.vr;
    if (s % 4 === 0 || (pb === 3 && e.last)) d = this._snapCT(d);
    this._vn(this.vl, t, this._dm(d) + 12 * (Ld.o ?? 1), (pb === 3 && e.last ? e.l + 2 : e.l + .3) * this.sd, L.lead * rnd(.85, 1) * (s % 4 === 0 ? 1 : .8));
  }
  _low(s, bar, t, L) {
    const W = this.th.low; if (!W || L.low < .01) return;
    if (W.m === 'drone') {
      if (s === 0 && bar % 2 === 0) this._vn(this.vw, t, this._dm(this.cd) + 12 * (W.o || 0), this.th.bar * 2 * this.sd * .95, L.low);
      return;
    }
    const ch = W.pat[s]; if (!ch || ch === '.') return;
    const m = W.m === 'ost' ? this._dm(this.cd + W.seq[this.lowI++ % W.seq.length]) : this.cm[1 + (this.lowI++ % 2)];
    this._vn(this.vw, t, m + 12 * (W.o || 0), (W.l || 1.5) * this.sd, (ch === 'x' ? 1 : .7) * L.low);
  }
  // عبارت ۶/۸ شور: اوج در میزان اول، فرود به تونیک از درجهٔ کرن
  _genPersia() {
    const cen = this.cd === 3 ? 3 : 0, ev = new Array(24), peak = cen + pick([2, 3, 4, 4, 5]), R2 = pick(PR2), n2 = R2.length;
    let d = cen + pick([0, 0, 1, 2]), s = 0;
    for (const l of pick(PR1)) {
      ev[s] = { d, l, tr: l >= 4, gr: R() < .2 }; s += l; d = clamp(d + (d < peak ? pick([1, 1, 2]) : pick([-1, 1, 0, -2])), cen - 1, cen + 7);
    }
    R2.forEach((l, i) => {
      const dd = i === n2 - 1 ? cen : i === n2 - 2 ? cen + pick([1, 1, 2]) : Math.round(d + (cen + 2 - d) * (i / (n2 - 1))) + pick([0, 0, 1, -1]);
      ev[s] = { d: dd, l, tr: l >= 4, gr: l >= 3 && R() < .4 }; s += l;
    }); this.pm = ev;
  }
  _persia(s, bar, t, L) {
    const th = this.th, sd = this.sd, e = this.pm && this.pm[(bar % 2) * 12 + s], oc = 12;
    if (e && L.arp > .01) {
      const m = this._dm(e.d) + oc, va = this.va[(this.arpRR = 1 - this.arpRR)], vb = this.va[1 - this.arpRR];
      const vel = L.arp * rnd(.85, 1) * (s === 0 ? 1 : .82), dur = e.l * sd; let tt = t;
      if (e.gr) {
        // تکیه
        this._vn(vb, tt, this._dm(e.d + 1) + oc, sd * .4, vel * .55); tt += sd * .38;
      }
      if (e.tr) {
        // ریز سنتور با دو مضراب
        const iv = sd / 2;
        for (let x = tt, k = 0; x < t + dur - iv * .5; x += iv, k++) this._vn(k % 2 ? vb : va, x, m, iv * 1.6, vel * (k ? (k % 2 ? .55 : .68) * rnd(.9, 1.1) : 1));
      } else {
        this._vn(va, tt, m, dur * 1.4, vel); if (s === 0 && L.drive > .1) this._vn(vb, tt, m + 12, dur, vel * .35 * L.drive);
        else if (L.drive > .3 && e.l === 2) this._vn(vb, tt + sd, this._dm(0) + oc, sd * .8, vel * .32 * L.drive);
      }
      // نی/کمانچه: هتروفونی با سنتور
      if (L.lead > .01 && (e.l >= 3 || s === 0)) this._vn(this.vl, tt, this._dm(e.d) + 12 * (th.lead.o ?? 1), dur + sd, L.lead * .9);
    }
    if (L.low > .01 && th.low) {
      const o = 12 * (th.low.o || 0);
      if (bar % 4 === 3) {
        if (s % 2 === 0) this._vn(this.vw, t, this._dm(this.cd + [4, 3, 2, 1, 0, 0][s / 2]) + o, sd * 1.8, L.low * (s ? .8 : 1));
      } else {
        const ch = 'x.-.x.x.-.x.'[s];
        if (ch !== '.') this._vn(this.vw, t, this._dm(this.cd + (ch === 'x' ? 0 : 4)) + o, sd * 1.6, L.low * (ch === 'x' ? .9 : .55));
      }
    }
  }

  // سازگاری با نسخهٔ قبل
  synth(freq, dur, type, vol, t, dest, cutoff = 2000, attack = .006) {
    if (this.ctx) this._chordS(dest || this.mBus, t, [freq], dur, vol / 2, cutoff, cutoff, type, attack);
  }
  drum(kind, t, vol) {
    if (!this.dr) return; if (kind === 'kick') this._kick(t, 1);
    else if (kind === 'snare') this._snare(t, 1);
    else this._hat(t, ((vol || .04) / .04) * .5, false);
  }
}
