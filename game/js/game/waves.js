// The rhythm: a wave of trouble, a short rest with a reward, then a worse wave. The host plans it.
import { EV } from '../world/events.js';
import { FOES } from '../ent/creature.js';
import { offer, take, PERKS } from './perks.js';
import { clamp, lerp } from '../core/util.js';

const rnd = Math.random;
export class Waves {
  constructor(g) { this.g = g; this.n = 0; this.state = 'intro'; this.t = 0; this.dur = 10; this.plan = []; this.last = []; this.foeT = 6; this.offer = null; }
  get left() { return Math.max(0, this.dur - this.t); }
  tell() { this.g.net?.cast('wv', { n: this.n, s: this.state, t: Math.round(this.t * 10) / 10, d: this.dur }); }
  sync(m) { const ch = m.s !== this.state || m.n !== this.n; this.n = m.n; this.t = m.t; this.dur = m.d; if (ch) this.go(m.s, m.d, true); }
  go(s, dur, quiet) {
    const g = this.g; this.state = s; if (!quiet) { this.t = 0; this.dur = dur; }
    if (s === 'wave') { this.offer = null; g.emit('wave', this.n); g.snd('wave', null, .9); if (g.host) this.make(); }
    else if (s === 'rest') { g.stats.waves = this.n; g.score(g.me, 100 + this.n * 50); g.snd('win', null, .9); if (g.host) { g.crea.dismiss(); g.items.stock2?.(); for (const T of g.w.towers) T.repair(); for (const b of g.bots) { if (rnd() < .9) take(g, b.p, Object.keys(PERKS)[rnd() * 12 | 0]); } } else for (const T of g.w.towers) T.repair(); if (!g.over) { this.offer = offer(g); this.picked = false; } g.emit('rest', this.n, this.offer); }
    if (!quiet) this.tell();
  }
  pick(k) { if (this.picked || !this.offer?.includes(k)) return; this.picked = true; take(this.g, this.g.me, k); this.offer = null; this.g.snd('perk', null, .9); this.g.emit('perk', k); if (this.g.host && !this.g.net?.others?.()) this.t = Math.max(this.t, this.dur - 5); }
  // what will happen in this wave and when
  make() {
    const g = this.g, n = this.n, H = g.env.haz ?? {}, D = this.dur, P = this.plan = [], cnt = Math.min(11, 3 + Math.floor(n * .9)); const main = n === 1 ? ['tsunami'] : n === 2 ? ['dinos'] : rnd() < .35 + n * .03 ? ['tsunami', 'dinos'] : [this.lastMain === 'tsunami' ? 'dinos' : 'tsunami']; this.lastMain = main[0];
    const own = () => { const ks = Object.keys(H).filter(k => EV[k] && !main.includes(k) && !this.last.includes(k) && !(n < 2 && EV[k].big)), W = ks.reduce((s, k) => s + H[k], 0); let r = rnd() * W; for (const k of ks) { r -= H[k]; if (r <= 0) { this.last.push(k); if (this.last.length > 3) this.last.shift(); return k; } } return ks[0]; };
    for (let i = 0; i < cnt; i++) { const t = 5 + (D - 24) * i / cnt + rnd() * 4; const k = own(); if (k) P.push({ t, k }); } main.forEach((k, i) => P.push({ t: k === 'tsunami' ? lerp(.30, .48, rnd()) * D : (n === 2 ? 14 : lerp(.12, .7, rnd()) * D + i * 6), k })); P.sort((a, b) => a.t - b.t); this.foeT = 7;
  }
  update(dt) {
    const g = this.g; this.t += dt; if (!g.host) return; this.tt = (this.tt ?? 0) - dt; if (this.tt <= 0) { this.tt = 3; this.tell(); } if (g.mods.peace) { if (this.state === 'wave') this.t -= dt; return; }
    if (this.state === 'intro' && this.t > this.dur) { this.n = 1; this.go('wave', 100); return; }
    if (this.state === 'wave') {
      while (this.plan.length && this.plan[0].t <= this.t) { const q = this.plan.shift(), big = g.ev.list.filter(e => e.d.big).length; if (EV[q.k].big && big > (this.n > 4 ? 1 : 0) || g.ev.busy > 2 + this.n * .25) { q.t = this.t + 6; if (q.t < this.dur - 14) { this.plan.push(q); this.plan.sort((a, b) => a.t - b.t); } continue; } g.ev.launch(q.k); }
      if ((this.foeT -= dt) <= 0) { this.foeT = clamp(17 - this.n * .8, 7, 17) * (.7 + rnd() * .6); const cap = Math.min(14, 3 + this.n * 1.2); if (g.crea.foes < cap && g.env.foe?.length) { const k = g.env.foe[rnd() * g.env.foe.length | 0], d = FOES[k]; const o = { near: g.focus(), lv: this.n, hp: 1 + this.n * .10, dmg: 1 + this.n * .05, sp: 1 + Math.min(.25, this.n * .018), ttl: 70 }; if (d.big) { if (this.n > 1) g.crea.spawn(k, o); } else g.crea.pack(k, 1 + (rnd() * (1.4 + this.n * .3) | 0), o); } }
      if (this.t > this.dur && !g.ev.list.some(e => e.d.high && !e.d.soft)) { g.ev.stop(); this.go('rest', 24); }
      return;
    }
    if (this.state === 'rest' && this.t > this.dur) { if (this.offer && !this.picked) this.pick(this.offer[rnd() * this.offer.length | 0]); this.n++; this.go('wave', Math.min(165, 95 + this.n * 9)); }
  }
}
