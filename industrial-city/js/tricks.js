import { G, clamp, faNum } from './core.js';
import { Audio } from './audio.js';
import { emit } from './particles.js';

// ---------------------------------------------------------------------------------------------
// Tricks and combos: every stunt (flips, air spins, double jumps, wall runs, dashes, launches,
// drifts, wheelies, smashing props...) adds points to a running combo. Each new trick raises the
// multiplier; land and stay still too long and the combo is banked as coins. Landing in the middle
// of a spin, or crashing the car hard, loses it.
// ---------------------------------------------------------------------------------------------
// one-off tricks: label, points
export const TRICKS = {
  flip: ['ملق', 100], back: ['پشتک', 120], spin: ['چرخش ۳۶۰', 150], spin2: ['چرخش ۷۲۰', 380], spin3: ['چرخش ۱۰۸۰', 700],
  djump: ['پرش دوبل', 60], pound: ['کوبش زمین', 80], grapple: ['قلاب', 70], walljump: ['پرش از دیوار', 160], wallrun: ['دیوارروی', 120],
  dash: ['داش هوایی', 80], gdash: ['داش', 40], slide: ['سُر خوردن', 60], bounce: ['ترامپولین', 60], pad: ['سکوی سرعت', 40],
  cannon: ['توپ آدم‌پران', 220], geyser: ['آبفشان', 90], updraft: ['جریان هوا', 50], zip: ['زیپ‌لاین', 100], tele: ['تله‌پورت', 60],
  slideRide: ['سرسرهٔ غول', 90], tornado: ['سواری با گردباد', 600], ufo: ['پرتو بشقاب‌پرنده', 400], nitro: ['نیترو', 60], smash: ['خراب‌کاری', 30],
  goal: ['گل!', 300], kick: ['شوت', 40], vault: ['بالا رفتن', 70], bigair: ['پرش بلند', 0], drift: ['دریفت', 0], wheelie: ['تک‌چرخ', 0],
  glide: ['پرواز با بال', 0], wallhold: ['دیوارروی', 0], surf: ['موج‌سواری', 0], airtime: ['پرواز ماشین', 0],
};
// a held trick earns this many points a second
const RATE = { drift: 80, wheelie: 70, glide: 35, wallhold: 60, surf: 25, airtime: 90 };
const GRACE = 1.5;          // seconds on the ground before a combo is banked
const ach = (id) => G.game && G.game.achieve && G.game.achieve(id);
const $ = (id) => document.getElementById(id);

export class Tricks {
  constructor(UI, game) {
    this.UI = UI; this.game = game; this.C = null; this.live = false;
    this.el = { box: $('combo'), pts: $('cbPts'), mul: $('cbMul'), list: $('cbList'), bar: $('cbBar'), cash: $('cbCash') };
    this.drawT = 0; this.cashT = 0;
  }
  // the combo now (started if needed)
  cur() {
    if (!this.C) this.C = { pts: 0, n: 0, names: [], t: 0, hold: {} };
    return this.C;
  }
  // a one-off trick (by id, or a custom label with points)
  add(id, pts, label) {
    if (G.state !== 'play') return;
    const T = TRICKS[id]; label = label || (T && T[0]) || id; pts = pts ?? (T ? T[1] : 50);
    const C = this.cur();
    C.pts += pts; C.n++; C.t = 0;
    const last = C.names[C.names.length - 1];
    if (last && last.l === label) last.k++; else C.names.push({ l: label, k: 1 });
    if (C.names.length > 6) C.names.shift();
    this.pop = 1; this.draw(true);
    if (this.mul() >= 10) ach('combo10x');
  }
  // a trick held over time: earns points every second it is kept up; counts once for the multiplier
  hold(id, dt, k = 1) {
    if (G.state !== 'play') return;
    const C = this.cur(), h = C.hold[id] || (C.hold[id] = { t: 0, counted: false });
    h.t += dt; C.t = 0;
    C.pts += RATE[id] * dt * k;
    if (!h.counted && h.t > 0.35) { h.counted = true; C.n++; C.names.push({ l: TRICKS[id][0], k: 1 }); if (C.names.length > 6) C.names.shift(); this.pop = 1; }
    this.live = true;
  }
  mul() { return this.C ? Math.min(12, Math.max(1, this.C.n)) : 1; }
  score() { return this.C ? Math.round(this.C.pts * this.mul()) : 0; }
  // the attractions report through Progress.bump: some of them are tricks
  event(key) {
    const map = { bounce: 'bounce', pad: 'pad', cannon: 'cannon', geyser: 'geyser', updraft: 'updraft', zip: 'zip', tele: 'tele', slide: 'slideRide' };
    if (map[key]) this.add(map[key]);
  }
  // a fall at the wrong moment: the combo is lost
  bail(why) {
    const C = this.C; if (!C || C.pts < 1) { this.C = null; return; }
    this.C = null; this.live = false;
    Audio.play('deny'); this.game.shake && this.game.shake(0.35);
    const e = this.el; if (!e.box) return;
    e.box.classList.remove('hidden', 'bank'); e.box.classList.add('fail');
    e.pts.textContent = why || 'افتادی!'; e.mul.textContent = ''; e.list.textContent = 'کامبو از دست رفت';
    e.bar.style.width = '0%'; this.cashT = 1.6;
    G.save.stats.bails = (G.save.stats.bails || 0) + 1;
  }
  // turn the combo into coins
  bank() {
    const C = this.C; this.C = null; this.live = false;
    if (!C) return;
    const sc = Math.round(C.pts * Math.min(12, Math.max(1, C.n)));
    if (sc < 60) { this.hide(); return; }
    const coins = clamp(Math.round(sc / 25), 1, 400);
    const p = G.player;
    this.UI.addMoney(coins, p ? p.pos : null);
    Audio.play(sc > 3000 ? 'big' : 'coin');
    if (p && sc > 1500) emit.confetti(p.pos.x, p.pos.y + 2, p.pos.z);
    const st = G.save.stats;
    st.combos = (st.combos || 0) + 1; st.comboCoins = (st.comboCoins || 0) + coins;
    if (sc > (st.bestCombo || 0)) { st.bestCombo = sc; if (sc > 2000) this.UI.toast('رکورد تازهٔ کامبو: ' + faNum(sc) + ' امتیاز!', 'good', 'کامبو', 3000); }
    if (sc >= 500) ach('combo1'); if (sc >= 5000) ach('combo5k'); if (sc >= 20000) ach('combo20k');
    this.game.prog && this.game.prog.bump('combo', 1);
    if (sc >= 2000) this.game.prog && this.game.prog.bump('bigcombo', 1);
    const e = this.el; if (!e.box) return;
    e.box.classList.remove('hidden', 'fail'); e.box.classList.add('bank');
    e.pts.textContent = faNum(sc); e.mul.textContent = '';
    e.list.textContent = '+' + faNum(coins) + ' سکه';
    e.bar.style.width = '0%'; this.cashT = 1.8;
  }
  hide() { const e = this.el; if (e.box) e.box.classList.add('hidden'); }
  // the player's state each frame: in the air, on a wall, gliding... keeps the combo alive
  update(dt, p) {
    const D = p.drive;
    const active = this.live || (!D && (!p.grounded || p.glide || p.grap || p.wallrun || p.dash || p.slide || p.spin)) || (D && (D.air || Math.abs(D.speed) > 4 && this.carLive));
    this.live = false; this.carLive = false;
    if (this.C) {
      if (active && !p.perch && !p.seated) this.C.t = 0;
      else { this.C.t += dt; if (this.C.t > (D ? 2 : GRACE)) this.bank(); }
    }
    // long airtime on foot: a big-air bonus at the landing
    if (!D) {
      if (!p.grounded && !p.perch && !p.glide && !p.grap && !(p.jet && p.jet.on > 0.2)) this.air = (this.air || 0) + dt;
      else if (this.air) {
        if (p.grounded && this.air > 1.3) this.add('bigair', Math.round((this.air - 1) * 90), 'پرش بلند ' + faNum(this.air.toFixed(1)) + ' ثانیه');
        this.air = 0;
      }
    }
    if (this.cashT > 0) { this.cashT -= dt; if (this.cashT <= 0) { this.hide(); this.el.box && this.el.box.classList.remove('bank', 'fail'); } }
    if ((this.drawT += dt) > 0.1) { this.drawT = 0; if (this.C) this.draw(); }
  }
  draw(pop) {
    const e = this.el, C = this.C; if (!e.box || !C) return;
    e.box.classList.remove('hidden', 'bank', 'fail');
    e.pts.textContent = faNum(Math.round(C.pts));
    e.mul.textContent = '×' + faNum(this.mul());
    e.list.textContent = C.names.map((q) => q.l + (q.k > 1 ? ' ×' + faNum(q.k) : '')).join(' + ');
    const lim = G.player && G.player.drive ? 2 : GRACE;
    e.bar.style.width = (100 * clamp(1 - C.t / lim, 0, 1)).toFixed(0) + '%';
    if (pop) { e.box.classList.remove('pop'); void e.box.offsetWidth; e.box.classList.add('pop'); }
  }
  reset() { this.C = null; this.air = 0; this.hide(); }
}
