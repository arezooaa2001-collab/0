// Story campaign driver: 93 episodes + side quests, event-driven objectives, waypoints, log
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { EPISODES, SIDE, CHAPTERS } from '../data/episodes.js';
import { fa, esc } from '../core/util.js';
import { fmt } from '../core/bignum.js';

function match(m, p) {
  if (m === undefined || m === null) return true;
  if (m === 'pre') return !!(p && p.pre);
  if (p === m) return true;
  if (p && typeof p === 'object') return p.id === m || p.kind === m || p.name === m;
  return false;
}

export class Story {
  constructor() {
    this.total = EPISODES.length; this.t = 0; this.pending = 0;
    Events.on('*', (name, p) => this.onEvent(name, p));
  }
  get S() { return G.S.story; }
  get ep() { return EPISODES[this.S.ep]; }
  get finished() { return this.S.ep >= this.total; }
  start() { if (!this.finished && this.S.prog.length !== this.ep.obj.length) this.begin(this.S.ep, true); G.ui.updateStory?.(); }
  begin(i, intro) {
    const S = this.S; S.ep = i; if (this.finished) { G.ui.updateStory?.(); return; }
    const ep = this.ep; S.prog = ep.obj.map(() => 0);
    if (ep.start && !(S.started ||= {})[i]) { S.started[i] = 1; try { ep.start(); } catch (e) { console.error(e); } }
    if (intro && G.S.settings.storyIntros !== false) G.ui.storyDialog(`قسمت ${fa(i + 1)} از ${fa(this.total)} • ${CHAPTERS[ep.chapter]}`, ep.t, ep.intro);
    G.ui.updateStory?.();
  }
  objDone(ep, prog, k) { return prog[k] >= (ep.obj[k].n || 1); }
  apply(ep, prog, name, p) {
    let changed = false;
    ep.obj.forEach((o, k) => {
      if (this.objDone(ep, prog, k) || !o.e || o.e !== name || !match(o.m, p)) return;
      prog[k] = Math.min(o.n || 1, prog[k] + (o.sum ? Math.max(1, Number(p) || 1) : 1)); changed = true;
    });
    return changed;
  }
  onEvent(name, p) {
    if (!G.S || !G.S.story || name === 'money' || name === 'spend') return;
    if (!this.finished && this.apply(this.ep, this.S.prog, name, p)) { G.ui.updateStory?.(); this.checkDone(); }
    const sq = this.side(); if (sq && this.apply(sq, this.S.sideProg, name, p)) { G.ui.updateStory?.(); this.checkSide(); }
  }
  poll(ep, prog) {
    let ch = false;
    ep.obj.forEach((o, k) => {
      if (this.objDone(ep, prog, k)) return;
      if (o.c) { let ok = false; try { ok = o.c(); } catch (e) { } if (ok) { prog[k] = o.n || 1; ch = true; } }
      if (o.go) { const q = G.pois[o.go]; if (q && G.dim.id === q.dim && Math.hypot(G.player.pos.x - q.x, G.player.pos.z - q.z) < 70 * Math.max(1, Math.sqrt(G.player.scale))) { prog[k] = 1; ch = true; } }
    });
    return ch;
  }
  update(dt) {
    this.t += dt; if (this.t < 0.5) return; this.t = 0;
    if (!this.finished && !this.pending && this.poll(this.ep, this.S.prog)) { G.ui.updateStory?.(); this.checkDone(); }
    const sq = this.side(); if (sq && this.poll(sq, this.S.sideProg)) { G.ui.updateStory?.(); this.checkSide(); }
  }
  checkDone() {
    const ep = this.ep; if (this.pending || !ep.obj.every((o, k) => this.objDone(ep, this.S.prog, k))) return;
    this.pending = 1; const i = this.S.ep; (this.S.doneEps ||= {})[i] = 1; this.S.max = Math.max(this.S.max || 0, i + 1);
    try { ep.done?.(); } catch (e) { console.error(e); }
    const reward = G.econ.scaled(20 + i * 2); G.econ.add(reward);
    Audio.sfx('levelup'); G.ui.banner(`✅ قسمت ${fa(i + 1)} کامل شد: «${ep.t}»`, `جایزه: ${fmt(reward)} سکه`);
    G.magic.fx(G.player.pos.clone().setY(G.player.pos.y + 1), 0xffe066, 2);
    Events.emit('episodeDone', i + 1);
    setTimeout(() => { this.pending = 0; let nx = i + 1; if (this.S.replay) { this.S.replay = false; nx = this.firstOpen(); } this.begin(nx, true); if (this.finished) { G.ui.banner('🏆 هر ۹۳ قسمت داستان تمام شد!', 'دنیا مال توئه: حالت آزاد، جادوها و ماموریت‌های فرعی منتظرتن.'); Events.emit('storyFinished'); } G.save?.auto(); }, 2600);
  }
  isDone(i) { const S = this.S; return !!(S.doneEps?.[i]) || (!S.doneEps && i < S.ep); }
  firstOpen() { for (let i = 0; i < this.total; i++) if (!this.isDone(i)) return i; return this.total; }
  /** play any episode directly (forward or replay). Earlier world changes are applied so the episode makes sense. */
  jump(i) {
    i = Math.max(0, Math.min(this.total - 1, i | 0)); const S = this.S;
    if (!S.doneEps) { S.doneEps = {}; for (let k = 0; k < S.ep; k++) S.doneEps[k] = 1; }
    const toast = G.ui.toast; G.ui.toast = () => { };
    try {
      for (let k = 0; k < i; k++) {
        const e = EPISODES[k];
        if (e.start && !(S.started ||= {})[k]) { S.started[k] = 1; try { e.start(); } catch (err) { } try { e.done?.(); } catch (err) { } }
        for (const o of e.obj) { if (o.e === 'restaurantBuilt') G.S.flags.restaurantBuilt = true; if (o.e === 'hotelBuilt') G.S.flags.hotelBuilt = true; }
      }
      if (G.S.flags.magicLock && !EPISODES[i].start?.toString().includes('lock')) { G.S.flags.magicLock = false; G.ui.refreshMagicBtn?.(); }
    } finally { G.ui.toast = toast; }
    S.replay = this.isDone(i); S.max = Math.max(S.max || 0, i);
    if (S.started) delete S.started[i];
    this.pending = 0; G.chars.sync?.(); this.begin(i, true); G.save?.auto();
    const ep = EPISODES[i]; if (ep.go && G.pois[ep.go] && G.pois[ep.go].dim !== G.dim.id) G.ui.toast('📍 مقصد این قسمت در دنیای دیگه‌ست: از دفتر داستان «تله‌پورت به مقصد» رو بزن', 6);
  }
  skip() { if (this.finished) return; this.S.prog = this.ep.obj.map(o => o.n || 1); G.ui.toast('✨ این قسمت با جادو رد شد'); this.checkDone(); }
  // ----- side quests
  side() { const id = this.S.sideActive; return id ? SIDE.find(s => s.id === id) : null; }
  startSide(id) { const sq = SIDE.find(s => s.id === id); if (!sq) return; this.S.sideActive = id; this.S.sideProg = sq.obj.map(() => 0); try { sq.start?.(); } catch (e) { } G.ui.storyDialog('ماموریت فرعی ⭐', sq.t, sq.intro); G.ui.updateStory?.(); }
  checkSide() { const sq = this.side(); if (!sq || !sq.obj.every((o, k) => this.objDone(sq, this.S.sideProg, k))) return; (this.S.sideDone ||= {})[sq.id] = 1; this.S.sideActive = null; const r = G.econ.scaled(15); G.econ.add(r); Audio.sfx('success'); G.ui.banner('⭐ ماموریت فرعی کامل شد: «' + sq.t + '»', 'جایزه: ' + fmt(r)); G.ui.updateStory?.(); }
  // ----- HUD helpers
  hud() {
    const L = [];
    if (!this.finished) { const ep = this.ep; L.push({ head: `قسمت ${fa(this.S.ep + 1)}/${fa(this.total)}: ${ep.t}` }); ep.obj.forEach((o, k) => L.push({ t: o.t, done: this.objDone(ep, this.S.prog, k), p: this.S.prog[k], n: o.n || 1 })); }
    else L.push({ head: '🏆 داستان اصلی تمام شد — حالت آزاد' });
    const sq = this.side(); if (sq) { L.push({ head: '⭐ ' + sq.t }); sq.obj.forEach((o, k) => L.push({ t: o.t, done: this.objDone(sq, this.S.sideProg, k), p: this.S.sideProg[k], n: o.n || 1 })); }
    return L;
  }
  waypoint() {
    const pick = (ep, prog) => { if (!ep) return null; for (let k = 0; k < ep.obj.length; k++) if (ep.obj[k].go && !this.objDone(ep, prog, k)) return ep.obj[k].go; return ep.go || null; };
    const id = (!this.finished && pick(this.ep, this.S.prog)) || pick(this.side(), this.S.sideProg || []);
    const q = id && G.pois[id]; if (!q || q.dim !== G.dim.id) return null; return { ...q, v: new THREE.Vector3(q.x, q.y, q.z) };
  }
  openLog() {
    const S = this.S; let html = '';
    if (this.finished) html += '<div class="card wide"><div class="cardT">🏆 داستان اصلی تمام شد</div><small>هر قسمتی رو از فهرست پایین دوباره بازی کن.</small></div>';
    if (!this.finished) { const ep = this.ep; html += `<div class="card wide"><div class="cardT">▶️ قسمت ${fa(S.ep + 1)}: ${esc(ep.t)}</div><small>فصل ${fa(ep.chapter)}: ${CHAPTERS[ep.chapter]}</small>${ep.obj.map((o, k) => `<div>${this.objDone(ep, S.prog, k) ? '✅' : '⬜'} ${esc(o.t)} ${(o.n || 1) > 1 ? `(${fa(Math.floor(S.prog[k]))}/${fa(o.n)})` : ''}</div>`).join('')}<div class="row"><button data-a="intro">🔁 دیدن دوباره داستان</button><button data-a="skip">⏭️ رد کردن با جادو</button>${ep.go ? '<button data-a="go">📍 تله‌پورت به مقصد</button>' : ''}</div></div>`; }
    html += '<h3>📚 همه قسمت‌ها: هر قسمتی رو که بخوای بزن تا همون رو بازی کنی</h3>';
    for (let c = 1; c < CHAPTERS.length; c++) {
      const eps = EPISODES.map((e, i) => [e, i]).filter(([e]) => e.chapter === c); if (!eps.length) continue;
      html += `<div class="chap"><b>فصل ${fa(c)}: ${esc(CHAPTERS[c])}</b><div class="eplist">` + eps.map(([e, i]) => { const st = i === S.ep && !this.finished ? 'cur' : this.isDone(i) ? 'done' : ''; return `<button class="ep ${st}" data-ep="${i}">${st === 'cur' ? '▶️' : st === 'done' ? '✅' : '🎬'} ${fa(i + 1)}. ${esc(e.t)}</button>`; }).join('') + '</div></div>';
    }
    html += '<h3>ماموریت‌های فرعی ⭐ (همه باز)</h3><div class="cards">' + SIDE.map(sq => { const done = S.sideDone?.[sq.id]; return `<div class="card"><div class="cardT">${done ? '✅' : '⭐'} ${esc(sq.t)}</div><small>${esc(sq.obj.map(o => o.t).join(' • '))}</small><button data-side="${sq.id}">${S.sideActive === sq.id ? 'در حال انجام...' : done ? 'دوباره بازی کن' : 'شروع'}</button></div>`; }).join('') + '</div>';
    const p = G.ui.panel(`داستان: منطق کامل مرده، جادوی کامل فعال 📖 (${fa(EPISODES.filter((e, i) => this.isDone(i)).length)}/${fa(this.total)} انجام‌شده)`, html, { wide: true });
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.a === 'intro') { G.ui.closeAll(); G.ui.storyDialog(`قسمت ${fa(S.ep + 1)}`, this.ep.t, this.ep.intro); }
      if (b.dataset.a === 'skip') { G.ui.closeAll(); this.skip(); }
      if (b.dataset.a === 'go') { G.ui.closeAll(); G.world.travel(G.pois[this.ep.go].dim, this.ep.go); }
      if (b.dataset.side) { G.ui.closeAll(); this.startSide(b.dataset.side); }
      if (b.dataset.ep) { G.ui.closeAll(); this.jump(+b.dataset.ep); }
    };
  }
}
