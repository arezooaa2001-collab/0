// 🎵 موسیقی پویا: «انرژی» دویدن (سرعت افقی، نوار جریان، زنجیرهٔ حرکت نمایشی) آهنگ را تند می‌کند (۰ تا +۱۸٪،
// فقط سر میزان، در audio.js)، لایه‌ها را می‌آورد (شدت → درام، آرپ، بیس، ملودی) و پایین‌گذر موسیقی را باز می‌کند.
// افتادن یا خراب شدن زنجیره همه را پایین می‌آورد. شدتِ خود بازی (نزدیک خط پایان، فوق‌سرعت، باس) کف است، نه جمع:
// game.updateMusic همان setIntensity را صدا می‌زند و اینجا با انرژی ترکیب می‌شود، پس هیچ‌وقت دوبار حساب نمی‌شود.
// هزینه: پنج بار در ثانیه چند ضرب و حداکثر یک اتوماسیون؛ یک فیلتر k-rate روی گذرگاه موسیقی.
import { clamp, smoothstep } from './util.js';

export const TEMPO_MAX = 0.18;
const TICK = 0.2;

// شدت نهایی: کف از بازی (۰.۵ عادی … ۰.۷ با پیشرفت؛ ۰.۸۵ به بالا یعنی پایان، فوق‌سرعت یا باس)
export function mixIntensity(base, energy) {
  const lo = clamp(0.2 + (base - 0.5), 0.05, 0.85);
  const dyn = lo + (1 - lo) * energy;
  return base >= 0.85 ? Math.max(base, dyn) : dyn;
}

export class DynMusic {
  constructor(game) {
    this.g = game;
    this.A = game.audio;
    this.energy = 0;
    this.base = 0.5;
    this.k = -1;
    this.tempo = 1;
    this.open = 1;
    this.T = 0;
    this.dropT = 0;
    const A = this.A;
    this._set = A.setIntensity.bind(A);
    // شدت بازی از اینجا رد می‌شود تا با انرژی ترکیب شود
    A.setIntensity = (x) => { this.base = clamp(+x || 0, 0, 1); this.push(true); };
    game.on('frame', (dt, realDt) => this.frame(realDt));
    game.on('fall', () => this.drop(0));
    game.on('player', (name, good) => { if (name === 'onTrickLand' && !good) this.drop(0.3); });
    game.on('levelLoaded', () => { this.energy = 0; this.dropT = 0; });
  }
  active() {
    return this.g.save.lab('dynMusic') && this.g.state === 'play';
  }
  frame(dt) {
    this.T -= dt;
    if (this.T > 0) return;
    this.T = TICK;
    const g = this.g, pl = g.player;
    if (this.active()) {
      const hs = Math.hypot(pl.vel.x, pl.vel.z);
      const speed = smoothstep(0.35, 1.3, hs / pl.baseSpeed);
      const flow = pl.overT > 0 ? 1 : clamp(pl.flow, 0, 1);
      const combo = pl.comboT > 0 ? clamp(pl.combo / 4, 0, 1) : 0;
      let want = clamp(0.55 * speed + 0.3 * flow + 0.25 * combo, 0, 1);
      if (pl.frozen || g.respawning) want = 0;
      this.dropT -= TICK;
      if (this.dropT > 0) want = Math.min(want, 0.1);
      // بالا رفتن آرام (۱.۶ ثانیه)، پایین آمدن تندتر
      const tau = want > this.energy ? 1.6 : 0.7;
      this.energy += (want - this.energy) * (1 - Math.exp(-TICK / tau));
    } else this.energy = 0;
    this.push(false);
  }
  // افتادن / زنجیرهٔ خراب: انرژی کم و پایین‌گذر یک لحظه بسته (حس «افت»)
  drop(keep) {
    this.energy *= keep;
    this.dropT = 1.2;
    this.push(true);
  }
  push(force) {
    const on = this.active(), e = this.energy, A = this.A;
    const k = on ? mixIntensity(this.base, e) : this.base;
    if (force || Math.abs(k - this.k) > 0.015) { this.k = k; this._set(k); }
    const tempo = on ? Math.round((1 + TEMPO_MAX * e) * 200) / 200 : 1;
    const open = !on ? 1 : this.dropT > 0 ? 0.2 : Math.round((0.5 + 0.5 * e) * 50) / 50;
    if ((tempo !== this.tempo || open !== this.open || force) && A.setDrive) {
      this.tempo = tempo;
      this.open = open;
      A.setDrive(tempo, open);
    }
  }
  // برای آزمون‌ها و اشکال‌یابی
  state() {
    const A = this.A, th = A.th;
    return { energy: this.energy, base: this.base, intensity: this.k, tempo: this.tempo, open: this.open, bpm: th ? Math.round(60 / (A.sd * 4)) : 0, baseBpm: th ? th.bpm : 0, lp: A._lpF || 0, layers: A.L ? { ...A.L } : null, running: !!(A.ctx && A.ctx.state === 'running') };
  }
}
