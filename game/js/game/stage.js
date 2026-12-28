// Runs the show around the AI players: who says what, who wishes for what and when. Claude's
// ideas come first; between them the players use wishes they know by heart, so it is never quiet.
import { STOCK, CHAT } from '../wish/stock.js';
import { clamp } from '../core/util.js';

const rnd = Math.random, any = L => L[rnd() * L.length | 0];
export class Stage {
  constructor(g, mind, cast, o = {}) {
    this.g = g; this.mind = mind; this.cast = cast; this.fa = o.fa ?? true; this.pace = o.pace ?? 1; this.plan = []; this.used = []; this.t = 0; this.next = 17 + rnd() * 6; this.talkT = 3.5; this.said = new Map(); this.off = []; this.typing = new Map();
    const on = (k, f) => this.off.push(g.on(k, f)); this.off.push(mind.on('plan', q => this.add(q)));
    on('event', e => { if (e.k === 'tsunami') this.chatter('tsunami', 2, .8); else if (['dinos', 'spino'].includes(e.k)) this.chatter('dinos', 1, 2.5); }); on('died', p => { if (p.brain && rnd() < .5) this.chatter('died', 1, 1.2, p); }); on('rest', () => this.chatter('wave', 2, 2)); on('topped', p => this.chatter('top', 1, .4, p)); on('wished', W => { if (rnd() < (this.mind.live ? .25 : .6)) this.chatter('wished', 1, 2 + rnd() * 2, null, W.by); });
  }
  dispose() { for (const f of this.off) f(); this.off.length = 0; this.g = null; }
  bots() { return this.g.bots.map(b => b.p); }
  add(q) { if (!this.g) return; this.plan.push({ ...q, t: q.abs ? Math.max(this.t + .5, q.t) : this.t + (q.now ? q.t : Math.max(q.t, 1.5)) }); this.plan.sort((a, b) => a.t - b.t); if (this.plan.length > 60) this.plan.length = 60; }
  chatter(k, n = 1, d = 1, who = null, not = null) { if (!this.g?.host) return; const last = this.said.get(k) ?? -99; if (this.t - last < 14) return; this.said.set(k, this.t); let P = who ? [who] : this.bots().filter(p => p.alive && p.id !== not); const L = [...CHAT[k]]; for (let i = 0; i < n && P.length && L.length; i++) { const p = any(P); P = P.filter(q => q !== p); const m = L.splice(rnd() * L.length | 0, 1)[0]; this.plan.push({ id: p.id, t: this.t + d + i * (1.4 + rnd() * 2), say: this.word(p, m), weak: true }); } this.plan.sort((a, b) => a.t - b.t); }
  word(p, m) { return this.fa && !p.bot?.lang ? m[0] : m[1]; }
  // seconds between wishes of the others: shorter from wave to wave
  gap() { const g = this.g, n = g.wave; return clamp(31 - n * 1.7, 13, 30) * (g.waves.state === 'rest' ? 1.25 : 1) * (.75 + rnd() * .5) / this.pace; }
  update(dt) {
    const g = this.g; if (!g || !g.w) return; this.t += dt; if (g.over) return; if (g.mods.time !== undefined && dt === 0) return; for (const [id, t] of this.typing) if (t < this.t) this.typing.delete(id);
    if (g.host && this.t > this.talkT) { this.talkT = 1e9; this.chatter('start', 3, .5); }
    while (this.plan.length && this.plan[0].t <= this.t) { const q = this.plan.shift(), p = g.person(q.id) ?? (q.weak ? null : any(this.bots())); if (!p) continue; if (!p.alive && q.wish && (q.wait ?? 0) < 4) { q.wait = (q.wait ?? 0) + 1; q.t = this.t + 3; this.plan.push(q); this.plan.sort((a, b) => a.t - b.t); continue; } if (q.say) g.say(p, q.say, 'bot'); if (q.lines?.length) { if (q.wish) this.type(p, q); else this.run(p, q); } }
    // answers to one's own chat come from one's own Claude; everything else is up to the host
    if (g.host && this.t > this.next) { const soon = this.plan.some(q => q.wish && q.t < this.t + 9); if (soon) { this.next = this.t + 9; return; } this.next = this.t + this.gap(); if (g.mods.peace || g.waves.state === 'intro') return; const P = this.bots().filter(p => p.alive); if (!P.length) return; const p = any(P), S = this.stock(); if (S) this.type(p, { wish: this.word(p, [S.fa, S.en]), lines: S.L }); }
  }
  // the kind of wish that suits the moment, not one of the last twenty
  stock() { const g = this.g, n = g.wave, r = rnd(), k = r < .5 + Math.min(.2, n * .03) ? 'h' : r < .78 ? 'f' : r < .9 ? 's' : 'g'; let L = STOCK.filter(s => s.k === k && !this.used.includes(s) && this.fits(s)); if (!L.length) L = STOCK.filter(s => !this.used.includes(s) && this.fits(s)); const S = any(L); if (S) { this.used.push(S); if (this.used.length > 22) this.used.shift(); } return S; }
  fits(s) { const g = this.g, w = g.w, t = JSON.stringify(s.L), wet = w.env.under; if (wet && /"liquid"|"water"|"weather"|"rain"|"upside"/.test(t)) return false; if ((w.env.cave || w.env.under) && /"sky"|aurora|"ufo"|"tornado"|heli/.test(t)) return false; if (g.ev.has('tsunami') && /"water"|"liquid"|tsunami/.test(t)) return false; if (g.wave < 2 && /collapse|"size":1\.(25|7)|"mech"|blackhole/.test(t)) return false; return true; }
  // they need a moment to type: the others see it coming
  type(p, q) { const d = clamp(.8 + q.wish.length * .035, 1.2, 3.6); this.typing.set(p.id, this.t + d); this.g.emit('typing', p, d); this.g.net?.cast('ty', { p: p.id, d }); this.g.after(d, () => { if (this.g && this.g.person(p.id)) this.run(p, q); }); }
  run(p, q) {
    const g = this.g, W = g.wish; if (!g.w || g.over) return; const w = g.nid(), text = q.wish ?? '', H = { w, by: p.id, name: p.name, text: text.slice(0, 600), o: [p.p.x, p.p.y, p.p.z, p.yaw].map(v => Math.round(v * 100) / 100), ai: 1, quiet: text ? 0 : 1 }; W.begin(H); g.net?.cast('w', H); if (text) { g.emit('wished', { w, by: p.id, name: p.name, text, color: p.color, ai: true }); p.av?.emote?.(rnd() < .5 ? 'cheer' : 'wave'); this.mind.heard(p.name, `(wished) ${text}`); }
    for (const raw of q.lines) { const r = W.line(w, raw); if (r) g.net?.cast('wl', { w, i: r.i, a: r.a }); }
  }
}
