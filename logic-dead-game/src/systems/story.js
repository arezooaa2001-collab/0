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
    this.pending = 1; const i = this.S.ep;
    try { ep.done?.(); } catch (e) { console.error(e); }
    const reward = G.econ.scaled(20 + i * 2); G.econ.add(reward);
    Audio.sfx('levelup'); G.ui.banner(`✅ قسمت ${fa(i + 1)} کامل شد: «${ep.t}»`, `جایزه: ${fmt(reward)} سکه`);
    G.magic.fx(G.player.pos.clone().setY(G.player.pos.y + 1), 0xffe066, 2);
    Events.emit('episodeDone', i + 1);
    setTimeout(() => { this.pending = 0; this.begin(i + 1, true); if (this.finished) { G.ui.banner('🏆 هر ۹۳ قسمت داستان تمام شد!', 'دنیا مال توئه: حالت آزاد، جادوها و ماموریت‌های فرعی منتظرتن.'); Events.emit('storyFinished'); } G.save?.auto(); }, 2600);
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
    if (!this.finished) { const ep = this.ep; html += `<div class="card wide"><div class="cardT">▶️ قسمت ${fa(S.ep + 1)}: ${esc(ep.t)}</div><small>فصل ${fa(ep.chapter)}: ${CHAPTERS[ep.chapter]}</small>${ep.obj.map((o, k) => `<div>${this.objDone(ep, S.prog, k) ? '✅' : '⬜'} ${esc(o.t)} ${(o.n || 1) > 1 ? `(${fa(Math.floor(S.prog[k]))}/${fa(o.n)})` : ''}</div>`).join('')}<div class="row"><button data-a="intro">🔁 دیدن دوباره داستان</button><button data-a="skip">⏭️ رد کردن با جادو</button>${ep.go ? '<button data-a="go">📍 تله‌پورت به مقصد</button>' : ''}</div></div>`; }
    html += '<h3>ماموریت‌های فرعی ⭐</h3><div class="cards">' + SIDE.map(sq => { const unlocked = this.finished || (this.ep && sq.chapter <= this.ep.chapter); const done = S.sideDone?.[sq.id]; return `<div class="card"><div class="cardT">${done ? '✅' : unlocked ? '⭐' : '🔒'} ${esc(sq.t)}</div><small>${esc(sq.obj.map(o => o.t).join(' • '))}</small>${!done && unlocked ? `<button data-side="${sq.id}">${S.sideActive === sq.id ? 'در حال انجام...' : 'شروع'}</button>` : ''}</div>`; }).join('') + '</div>';
    html += '<h3>همه قسمت‌ها</h3><div class="eplist">' + EPISODES.map((e, i) => `<div class="${i < S.ep ? 'done' : i === S.ep ? 'cur' : ''}">${i < S.ep ? '✅' : i === S.ep ? '▶️' : '🔒'} ${fa(i + 1)}. ${esc(e.t)}</div>`).join('') + '</div>';
    const p = G.ui.panel(`داستان: منطق کامل مرده، جادوی کامل فعال 📖 (${fa(Math.min(S.ep, this.total))}/${fa(this.total)})`, html, { wide: true });
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.a === 'intro') { G.ui.closeAll(); G.ui.storyDialog(`قسمت ${fa(S.ep + 1)}`, this.ep.t, this.ep.intro); }
      if (b.dataset.a === 'skip') { G.ui.closeAll(); this.skip(); }
      if (b.dataset.a === 'go') { G.ui.closeAll(); G.world.travel(G.pois[this.ep.go].dim, this.ep.go); }
      if (b.dataset.side) { G.ui.closeAll(); this.startSide(b.dataset.side); }
    };
  }
}
