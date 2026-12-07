// فیزیک قدرت‌های «جادهٔ ستاره»؛ فقط به بازیکن اصلی وصل می‌شود (player.powers). حل‌گر، رقبا و بازیکن دوم ندارند،
// پس قابل‌عبور بودن مسیرها بدون این‌ها سنجیده می‌شود. Player.step بعد از گرانش air() و setGround پیش از هر چیز land() را صدا می‌زند.
import { PHYS } from './config.js';
import { damp } from './util.js';

export const POW = {
  glideFall: 2.3, // سرعت پایین آمدن با بال (متر بر ثانیه)
  glideCatch: 7, // نرمی رسیدن به آن
  glideMax: 5, // بیشترین ثانیهٔ بال در یک پرواز
  glideFade: 0.6, // ثانیه‌های آخر بال کم‌کم بسته می‌شود
  poundMinAir: 0.12,
  poundClear: 2.2, // کمترین فاصله تا زمین زیر پا (نزدیک‌تر = آماده شدن برای غلت، نه کوبش)
  poundMaxFall: 7, // سقوط تندتر از این = بازیکن برای غلتِ پیش از فرود بلند سُر زده، نه کوبش
  poundWind: 0.1, // مکث کوتاه پیش از کوبیدن
  poundV: 26,
  poundBounce: 1.25, // ضریب فنر بعد از کوبش (ارتفاع ≈ ۱٫۵۶ برابر)
  chainWindow: 0.12, // تا این‌قدر بعد از فرود پریدی = زنجیره
  chainMinAir: 0.3, // پرواز قبلی باید واقعی باشد
  chainMax: 3,
  chainJump: 0.04, // هر حلقه ۴٪ پرش بلندتر
  chainBoost: 0.35, // و این‌قدر ثانیه شتاب بیشتر
};

export class PowerKit {
  constructor(on) {
    this.on = { glide: false, pound: false, chain: false, ...on };
    this.cb = null; // (name, arg) ← glide(on) | pound | poundLand(col) | crumble(col) | chain(n)
    this.reset();
  }
  reset() {
    this.gliding = false;
    this.glideT = 0;
    this.airHold = false;
    this.pounding = false;
    this.poundT = 0;
    this.sinceLand = 9;
    this.landAir = 0;
    this.chain = 0;
  }
  emit(name, arg) {
    if (this.cb) this.cb(name, arg);
  }
  // آزاد در هوا: هیچ حالت ویژه‌ای که قدرت‌ها با آن تداخل کنند
  free(pl) {
    return !pl.grounded && !pl.wall && !pl.grap && !pl.busy && pl.knockT <= 0 && pl.pu.jet <= 0 && pl.inFan < 0;
  }
  // فاصلهٔ کف پا تا بالاترین سطح جامد زیرش (بی‌نهایت اگر زیرش خالی است)
  clearance(pl) {
    const P = pl.pos;
    let top = -Infinity;
    for (const c of pl.near) {
      if (!c.solid || c.wall || c.top > P.y + 0.05 || c.top <= top) continue;
      if (pl.supports(c, P.x, P.z, 0.2)) top = c.top;
    }
    return P.y - top;
  }

  // هر زیرگام، بعد از گرانش
  air(pl, h, input, G) {
    const V = pl.vel, on = this.on;
    if (pl.grounded) {
      this.sinceLand += h;
      if (this.chain && this.sinceLand > POW.chainWindow) this.chain = 0;
      this.glideT = 0;
    } else if (pl.airT === 0 && V.y > 0) this.jumped(pl); // همین گام از زمین پرید
    // فشار تازه در هوا لازم است؛ نگه داشتن از روی زمین بال را باز نمی‌کند
    if (!input.jumpHeld) this.airHold = false;
    else if (input.jump && !pl.grounded && pl.airT > 0) this.airHold = true;
    const free = this.free(pl);

    // کوبش
    if (this.pounding) this.poundStep(pl, h, free);
    else if (on.pound && input.slide && free && pl.airT > POW.poundMinAir && V.y > -POW.poundMaxFall && this.clearance(pl) > POW.poundClear) this.startPound(pl);

    // بال‌پرواز
    const want = on.glide && free && !this.pounding && this.airHold && V.y < -0.5 && !pl.trick && this.glideT < POW.glideMax;
    if (want !== this.gliding) {
      this.gliding = want;
      if (want) { pl.char.flipT = -1; pl.char.trickT = -1; pl.trickBuf = 0; } // بدون چرخش
      this.emit('glide', want);
    }
    if (this.gliding) {
      this.glideT += h;
      const k = Math.min(1, (POW.glideMax - this.glideT) / POW.glideFade);
      // گرانش همین گام خنثی و سرعت سقوط نرم به سمت سُر خوردن (مثل فن هوا)
      V.y += G * (V.y < 0 ? PHYS.fallMult : 1) * h * k;
      V.y = damp(V.y, -POW.glideFall, POW.glideCatch * k, h);
      pl.fallStartY = pl.pos.y; // فرود بعد از بال «سقوط بلند» نیست
      pl.cutDone = true;
    }
  }
  startPound(pl) {
    this.pounding = true;
    this.poundT = 0;
    if (this.gliding) { this.gliding = false; this.emit('glide', false); }
    const V = pl.vel;
    V.x *= 0.2; V.z *= 0.2; V.y = 2.5;
    pl.trick = null;
    pl.trickBuf = 0;
    pl.char.trickT = -1;
    pl.char.flipT = -1;
    pl.cutDone = true;
    pl.slideBuf = 0;
    this.emit('pound');
  }
  poundStep(pl, h, free) {
    const V = pl.vel;
    // پرش دوبل، ریل، دیوار، قلاب، فن، ضربه … کوبش را لغو می‌کند
    if (!free || V.y > 3) { this.pounding = false; return; }
    this.poundT += h;
    const k = Math.exp(-12 * h);
    V.x *= k; V.z *= k;
    V.y = this.poundT < POW.poundWind ? damp(V.y, 0, 12, h) : -POW.poundV;
    pl.fallStartY = pl.pos.y;
    pl.slideBuf = 0;
  }
  // جهش از زمین؛ اگر درست بعد از فرود بود حلقهٔ زنجیره
  jumped(pl) {
    if (this.on.chain && this.sinceLand <= POW.chainWindow && this.landAir >= POW.chainMinAir) {
      this.chain = Math.min(POW.chainMax, this.chain + 1);
      pl.vel.y *= 1 + POW.chainJump * this.chain;
      pl.boostT = Math.max(pl.boostT, 0.4 + POW.chainBoost * this.chain);
      this.emit('chain', this.chain);
    } else this.chain = 0;
    this.sinceLand = 9;
  }
  // فرود (پیش از منطق فرود Player)؛ خروجی = ضریب سرعت فنر
  land(pl, c, impact) {
    this.sinceLand = 0;
    this.landAir = pl.airT;
    this.glideT = 0;
    this.airHold = false;
    if (this.gliding) { this.gliding = false; this.emit('glide', false); }
    if (!this.pounding) return 1;
    this.pounding = false;
    if (impact < 10) return 1; // مثلاً بالا رفتن از لبه وسط کوبش
    pl.fallStartY = pl.pos.y; // بدون گیجی فرود سخت
    this.emit('poundLand', c);
    // سکوی ترک‌خورده فوری می‌شکند (ماژول)؛ بازیکن خودکار از رویش می‌جهد تا با آن نیفتد
    if (c.kind === 'crumble') { pl.jumpBuf = Math.max(pl.jumpBuf, 0.12); this.emit('crumble', c); }
    return c.kind === 'bounce' ? POW.poundBounce : 1;
  }
}
