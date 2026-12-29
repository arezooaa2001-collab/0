// One stay in one world: engine, game, Claude, friends, sound and screen brought together,
// the frame loop, pausing, and the watch over speed.
import { Engine } from './gfx/engine.js';
import { Game } from './game/main.js';
import { Wish } from './wish/dsl.js';
import { Mind } from './wish/claude.js';
import { Stage } from './game/stage.js';
import { crew } from './game/cast.js';
import { Net } from './net/net.js';
import { envById } from './world/envs.js';
import { Hud } from './ui/hud.js';
import { pauseBox, overBox, shotBox } from './ui/boxes.js';
import { toast } from './ui/sheets.js';
import { icon } from './ui/icons.js';
import { T, t, num } from './ui/text.js';
import { RNG, el, clamp, store, hashStr } from './core/util.js';

const SOFT = /swiftshader|llvmpipe|software|basic render/i, WEAK = /intel(?!.*arc)|mali-(4|t|g[1357][0-9]\b)|adreno \(tm\) [345]|powervr|apple gpu.*a(9|10|11)/i;
export class Play {
  constructor(app) { this.app = app; this.holds = new Set(); this.E = null; this.paused = false; this.loop = this.loop.bind(this); document.addEventListener('visibilitychange', () => { this.last = performance.now(); this.g?.net?.sleep?.(document.hidden); }); addEventListener('keydown', e => { if (e.key !== 'Escape' || !this.g || !this.paused || performance.now() - this.pausedAt < 250 || document.querySelector('dialog')) return; e.preventDefault(); this.resume(); }); addEventListener('resize', () => { if (!this.E) return; this.E.resize(); if (this.paused && this.g?.w) try { this.E.render(); } catch { /* next frame draws again */ } }); }
  // ── picture quality ──
  auto() { const gl = this.E.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'), s = x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : '', touch = matchMedia('(pointer: coarse)').matches, mem = navigator.deviceMemory ?? 8, cpu = navigator.hardwareConcurrency ?? 8; this.gpu = s; let q = SOFT.test(s) ? 0 : touch ? (mem <= 3 || cpu <= 4 ? 0 : 1) : WEAK.test(s) ? 1 : 2; const k = store.get('fit', null); if (k && k.gpu === s) q = Math.min(q, k.q); return q; }
  engine() {
    const old = this.E, want = this.app.set.q; if (!old) this.make(); const q = want < 0 ? this.auto() : want; if (this.level === q) return; if (this.level !== undefined) { this.E.renderer.dispose(); this.E.renderer.forceContextLoss?.(); const c = document.getElementById('view'), n = c.cloneNode(); c.replaceWith(n); this.make(); } this.level = q; this.E.init(q);
  }
  make() { this.E = new Engine(document.getElementById('view')); this.E.onLost = () => { if (this.g) { toast(t('lost'), 6000); this.leave(); } this.level = undefined; this.E = null; const c = document.getElementById('view'); c.replaceWith(c.cloneNode()); }; }
  // lower or raise the resolution so that it stays smooth; too slow for long: remember a lower level
  govern(dt) {
    const G = this.gv ??= { n: 0, s: 0, slow: 0 }; if (dt > .25) return; G.n++; G.s += dt; if (G.n < 40) return; const ms = G.s / G.n * 1000, E = this.E; G.n = G.s = 0; this.ms = ms; const lo = [.5, .55, .6, .6][this.level], hi = 1; if (this.t < 4) return; if (ms > 23) E.setScale(Math.max(lo, E.scale - (ms > 34 ? .15 : .08))); else if (ms < 17.4 && E.scale < hi) { if ((G.up = (G.up ?? 0) + 1) > 3) { G.up = 0; E.setScale(Math.min(hi, E.scale + .06)); } } else G.up = 0;
    if (ms > 38 && E.scale <= lo + .01) { if (++G.slow > 8 && this.level > 0 && this.app.set.q < 0) { store.set('fit', { gpu: this.gpu, q: this.level - 1 }); G.slow = -999; } } else G.slow = Math.max(0, G.slow - 1);
  }

  // ── going in ──
  async enter(id, tick) {
    const app = this.app, S = app.set, env = envById(id), step = async k => { if (this.stop) throw new Error('left'); tick(k); await Promise.race([new Promise(requestAnimationFrame), new Promise(r => setTimeout(r, 70))]); if (this.stop) throw new Error('left'); }; this.stop = false; this.id = id; await step(.02); this.engine(); const inp = app.inp; inp.on = false; inp.release();
    const g = this.g = new Game(this.E, inp, S, { base: 'assets/', audio: app.sound, fa: T.fa }); this.net = null; await Promise.race([app.known, new Promise(r => setTimeout(r, 2500))]); const me = app.me, name = me.name || t('player'), room = await Promise.race([app.got.room, new Promise(r => setTimeout(() => r(null), 3000))]); let net = null;
    if (room) { net = new Net(room, { name, av: me.av, color: app.color }); const ok = await Promise.race([net.open(env).catch(() => false), new Promise(r => setTimeout(() => r(false), 4000))]); if (!ok) { net.close(); net = null; } }
    const host = !net || net.host, n = this.level === 0 ? Math.min(5, S.crew) : S.crew, bots = host ? crew(n, new RNG((Math.random() * 1e9) | 0), T.fa) : []; this.cast = bots; const mind = this.mind = new Mind(g, { ask: app.cap.sample ?? null, fa: T.fa }), early = []; const keep = mind.on('plan', q => early.push(q)); this.wireMind();
    // the others can think of something while the world is being built, right after the click on "enter"
    mind.before = `WORLD: ${env.en}. ${env.den}\nWave 1 begins in a moment. It brings a tsunami; the towers save people from it.\nEverybody starts together at the same place.`; const ask = () => { if (this.g !== g || !host || !bots.length || !mind.live) return; this.direct(`${JSON.stringify(name)}, a real person, has just entered the world together with the AI players. The game starts now.`, 13, { me: name, abs: true }); }; if (app.wait) app.got.sample.then(f => { if (this.g === g) { mind.ask = f; ask(); } }); else ask();
    try { await g.enter(env, { tick: step, seed: hashStr(env.id), diff: { dmg: [1, 1.35, 1.8][S.hard] ?? 1 }, lives: 3, id: net?.id ?? 'me', name, av: me.av, color: app.color, bots }); if (this.stop) throw new Error('left'); new Wish(g); } catch (e) { this.net = net; this.drop(); throw e; }
    this.net = net; keep(); this.stage = new Stage(g, mind, this.cast, { fa: T.fa, pace: [.65, 1, 1.5][S.pace] ?? 1 }); for (const q of early) this.stage.add(q); this.t = 0; this.paused = false; this.holds.clear(); g.hold = 1; if (net) { net.attach(g); if (net.host && !g.bots.length) for (const b of this.cast = crew(n, new RNG((Math.random() * 1e9) | 0), T.fa)) g.addBot(b, true); } this.hud = new Hud(this); this.wire(); app.sound?.prepare(['shot', 'step', 'jump', 'land', 'boom', 'hurt', 'roar', 'splash']);
  }
  wire() { const g = this.g, app = this.app; app.inp.listen = a => this.heard(a); g.on('gameover', () => this.finish()); g.on('wished', W => { if (!W.ai) this.mind.heard(W.name, `(wished) ${W.text}`); }); }
  wireMind() {
    const m = this.mind, app = this.app; m.on('wish', J => { this.hud?.mine(J); if (J.state !== 'thinking') { this.wait = 0; app.wishbox.think(0); } else app.wishbox.think(1); }); m.on('step', J => { if (J.n > J.quick) this.wait = 0; }); m.on('dead', c => toast(t('aiOff')[c] ?? t('aiOff').other, 6000));
    m.on('trouble', (c, why, tag) => { if (m.dead || c === 'refused') return; const s = t('aiBusy')[why ?? c] ?? t('aiBusy').other; if (tag === 'wish' || !this.told || performance.now() - this.told > 60000) { this.told = performance.now(); toast(s, 5000); } });
  }
  go() { this.last = performance.now(); this.app.inp.on = true; document.activeElement?.blur?.(); this.app.inp.lock(); this.app.wishbox.show(true); cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(this.loop); if (this.net?.mute) toast(t('muted'), 8000); else if (!this.mind.live && !this.app.wait) toast(t('aiOff')[this.mind.dead] ?? t('aiOff').other, 5000); }
  // the language was changed in the middle of a game
  words() { const g = this.g; if (!g) return; g.fa = this.mind.fa = this.stage.fa = T.fa; const box = this.box; this.hud.build(); if (this.paused && box) { this.box = pauseBox(this); this.hud.root.append(this.box); } }
  loop(now) {
    const g = this.g; if (!g || g.gone) return; this.raf = requestAnimationFrame(this.loop); const dt = Math.min(.1, Math.max(0, (now - this.last) / 1000)); this.last = now; if (document.hidden || !this.E) return; if (this.paused && this.alone) { this.app.sound?.update(dt, null, null); return; } if (this.shy) { if (now < this.shy) return; this.shy = 0; }
    this.t += dt; this.wait = Math.max(0, (this.wait ?? 0) - dt); g.hold = !this.alone ? 1 : g.photo ? .02 : this.holds.size && this.app.set.hold ? .035 : this.wait > 0 ? .3 : 1; this.govern(dt);
    try { g.frame(dt); if (g.gone || !g.w) return; this.stage.update(Math.min(dt, .05) * g.sl); this.hud.update(dt); this.bad = 0; } catch (e) { console.error('frame', e); if (++this.bad > 40) { toast(t('lost'), 5000); this.leave(); } }
  }
  get alone() { return !this.net?.others(); }

  // ── what the player does outside the world ──
  heard(a) {
    const w = this.app.wishbox; if (a === 'unlocked') { if (!this.paused && !this.holds.size && !this.g.photo && !this.g.over) this.pause(); return; } if (this.paused) { if (a === 'pause') this.resume(); return; } if (this.g.photo) { if (a === 'pause' || a === 'photo') this.photo(false); return; } if (/^e[1-3]$/.test(a) && this.g.waves.offer && this.hud.pk) { this.app.inp.edge.delete(a); this.pick(this.g.waves.offer[+a[1] - 1]); return; }
    if (a === 'wish') w.open(); else if (a === 'chat') this.hud.chat(); else if (a === 'pause') this.pause(); else if (a === 'photo') this.photo(true); else if (a === 'map') this.hud.zoomMap = { 70: 170, 170: 410 }[this.hud.zoomMap ?? 70] ?? 70;
  }
  // writing: alone the world nearly stops, among friends a short shield
  hold(on, who) {
    if (!this.g) return null; if (on) this.holds.add(who); else this.holds.delete(who); const any = this.holds.size > 0, inp = this.app.inp, g = this.g, S = this.app.set; if (any) { inp.on = false; inp.free(); } else if (!this.paused && !g.over) { document.activeElement?.blur?.(); inp.on = true; inp.lock(); }
    if (!on || who !== 'wish') return null; const said = this.mind.live || this.app.wait ? '' : t('noai') + ' '; if (this.alone) return said + (S.hold ? t('slowed') : '') || null; if (S.hold && this.t > (this.shield ?? 0)) { this.shield = this.t + 40; g.me.mod('god', 1, 12); g.w.fx.magic(g.me.chest(), [5, 3.4, .6], 1.6); return said + t('shielded'); } return said || null;
  }
  async wish(s) { const g = this.g; if (!g || g.over) return; this.wait = 7; const J = await this.mind.wish(s); if (this.g === g) this.wait = 0; return J; }
  talk(s) { const g = this.g; g.say(g.me, s, 'me'); this.mind.heard(g.me.name, s); if (this.mind.live) this.mind.reply(this.mates(), s); }
  // the AI players who are here now, no matter whose machine moves them
  mates() { const g = this.g; return g?.w ? [...g.people.values()].filter(p => p.bot && p.kind !== 'me').map(p => ({ ...p.bot, id: p.id, name: p.name })) : this.cast; }
  pick(k) { const g = this.g; if (!g.waves.offer || g.waves.picked) return; g.waves.pick(k); this.direct(`wave ${g.wave} is survived, a short rest, wave ${g.wave + 1} comes next and must be worse. ${JSON.stringify(g.me.name)} has just taken a new power.`, 7); }
  // Claude plans the next minutes of the others; only after something the player did
  direct(why, first, o = {}) { const g = this.g; if (!(this.net?.host ?? true) || !this.mind.live || this.planning) return; const L = this.g?.waves ? this.mates() : this.cast; if (!L.length) return; this.planning = true; this.mind.direct(L, why, { dur: 150, wishes: [4, 6, 9][this.app.set.pace] ?? 6, says: 11, first, ...o }).catch(e => console.warn('direct', e)).finally(() => { if (this.g === g || !this.g) this.planning = false; }); }
  speak(text) { if (this.app.set.voice && this.app.cap.tts) this.app.cap.tts.speak(text.slice(0, 400)).catch(() => {}); }

  pause() { if (this.paused || !this.g || this.g.over) return; this.hud.unchat(); this.app.wishbox.close(true); this.holds.clear(); this.paused = true; this.pausedAt = performance.now(); const inp = this.app.inp; inp.on = false; inp.free(); this.app.wishbox.show(false); this.box = pauseBox(this); this.hud.root.append(this.box); this.app.sound?.ui('open'); }
  // the game waits while the button finds its place
  arrange() { const w = this.app.wishbox, b = this.box; if (!b) return; b.hidden = true; const end = () => { w.done = null; w.show(false); b.hidden = false; bar.remove(); }, bar = el('div', { class: 'photo', dir: T.l.dir }, el('button', { class: 'btn main', type: 'button', text: t('done'), onclick: () => w.setPin(true) })); this.hud.root.append(bar); w.arrange(end); }
  resume() { if (!this.paused) return; const w = this.app.wishbox; if (w.done) { w.setPin(true); return; } this.paused = false; this.box?.remove(); this.box = null; w.show(true); this.last = performance.now(); document.activeElement?.blur?.(); this.app.inp.on = true; this.app.inp.lock(); this.app.sound?.ui('close'); }
  photo(on) {
    const g = this.g, h = this.hud, app = this.app; if (on) { if (this.paused) this.resume(); g.photo = true; h.photo(true); app.wishbox.show(false); const b = (ic, k, c, fn) => { const q = el('button', { type: 'button', class: c, 'aria-label': t(k), title: t(k), onclick: fn }, icon(ic)); q.addEventListener('pointerdown', e => e.stopPropagation()); return q; }; this.pb = el('div', { class: 'photo', dir: T.l.dir }, el('div', { class: 'note', text: t('photoHint') }), el('div', { class: 'row' }, b('close', 'close', 'sq', () => this.photo(false)), b('camera', 'shot', 'snap', () => this.snap()), el('span', { style: { width: '46px' } }))); h.root.append(this.pb); app.inp.lock(); if (app.inp.mode !== 'touch') { this.pb.querySelector('.note').textContent = t('photoKeys'); this.pb.querySelector('.row').hidden = !app.inp.noLock; this.pc = e => { if (e.button === 0 && app.inp.locked) this.snap(); }; document.getElementById('world').addEventListener('mousedown', this.pc); } const ear = app.inp.listen; app.inp.listen = a => { if (a === 'wish') this.snap(); else if (a === 'unlocked') this.photo(false); else ear(a); }; this.ear = ear; }
    else if (g.photo) { g.photo = false; h.photo(false); this.pb?.remove(); document.getElementById('world').removeEventListener('mousedown', this.pc); app.wishbox.show(true); if (this.ear) app.inp.listen = this.ear; this.ear = null; g.pl.reset(g.me); if (app.inp.mode !== 'touch' && !app.inp.locked && !app.inp.noLock) this.pause(); }
  }
  snap() { const c = this.E.canvas; this.app.sound?.ui('shutter'); try { this.E.render(); c.toBlob(b => { if (!b) return; this.photo(false); if (!this.paused) this.pause(); shotBox(this, b); }, 'image/jpeg', .93); } catch (e) { console.warn('photo', e); } }

  // ── the end ──
  async finish() { const g = this.g; if (!g) return; const inp = this.app.inp; this.app.wishbox.show(false); inp.on = false; inp.free(); this.mind.stop(); const r = { s: Math.round(g.me.score), w: g.wave, t: g.t, kills: g.stats.kills, wishes: g.stats.wishes, tsunamis: g.stats.tsunamis, found: g.stats.found, why: this.hud.why(g.me.last) }; Object.assign(r, this.app.record(this.id, r)); r.ranks = this.app.ranks(this.id); this.hud.over.replaceChildren(); this.box = overBox(this, r); this.hud.root.append(this.box); this.app.sound?.ui(r.fresh ? 'win' : 'lose', .7); this.hud.perks(null); }
  again() { const id = this.id; this.leave(true); this.app.enter(id); }
  drop() { cancelAnimationFrame(this.raf); this.planning = false; this.mind?.stop(); this.stage?.dispose(); this.hud?.dispose(); this.net?.close(); try { this.g?.leave(); } catch (e) { console.error('leave', e); } this.g = this.stage = this.hud = this.net = this.mind = null; this.box = null; this.paused = false; this.holds.clear(); this.gv = null; const inp = this.app.inp; inp.listen = () => {}; inp.on = false; inp.free(); }
  leave(quiet) { if (!this.g) return; const g = this.g; if (g.w && !g.over && g.me.score > 0) this.app.record(this.id, { s: Math.round(g.me.score), w: g.wave, t: g.t }); this.app.wishbox.show(false); this.drop(); if (!quiet) this.app.home(); }
}
