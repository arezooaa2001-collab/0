// «آواز ملوانی» — a three-lane rhythm game: on deck (🎵) or by a beach campfire the crew strikes up a sea shanty.
// Notes slide down three lanes; tap the lane (or ← ↓ →) as a note reaches the line and the hero sings that note
// of the melody over the crew's stomps and claps. Stars by accuracy; a happy crew sails faster for a few minutes.
import { clamp } from '../../core/util.js';
import { el, fa } from './util.js';
import { moreOf } from './more-data.js';

// melodies: [beat, semitone above the song's root]; lanes follow the melody's contour (low / middle / high)
const SONGS = [
  { id: 'yoho', name: 'یو هو هو!', bpm: 92, root: 62, bass: [0, 7, 5, 0, 4, 7, 5, 0], split: [3, 6],
    mel: [[0, 0], [1, 2], [2, 4], [3, 5], [4, 7], [6, 7], [8, 9], [9, 7], [10, 5], [11, 4], [12, 2], [14, 0], [16, 4], [17, 5], [18, 7], [19, 9], [20, 7], [22, 4], [24, 5], [25, 4], [26, 2], [27, 4], [28, 0], [30, 0]] },
  { id: 'wind', name: 'باد شمال', bpm: 104, root: 57, bass: [0, 5, 7, 0, 3, 5, 7, 0], split: [4, 8],
    mel: [[0, 7], [1, 7], [1.5, 5], [2, 3], [3, 0], [4, 3], [5, 5], [5.5, 7], [6, 8], [8, 10], [9, 8], [10, 7], [10.5, 5], [11, 3], [12, 5], [14, 7], [16, 0], [16.5, 3], [17, 5], [18, 7], [19, 10], [20, 8], [21, 7], [22, 5], [24, 3], [25, 5], [26, 7], [26.5, 5], [27, 3], [28, 0], [29, 3], [30, 0]] },
  { id: 'fisher', name: 'ماهی‌گیر شاد', bpm: 118, root: 60, bass: [0, 5, 7, 0, 0, 5, 7, 0], split: [4, 8],
    mel: [[0, 0], [0.5, 4], [1, 7], [2, 9], [2.5, 7], [3, 4], [4, 5], [4.5, 7], [5, 9], [6, 12], [7, 9], [8, 7], [8.5, 5], [9, 4], [9.5, 2], [10, 0], [11, 4], [12, 7], [12.5, 9], [13, 7], [14, 4], [15, 0], [16, 12], [16.5, 11], [17, 9], [17.5, 7], [18, 5], [19, 7], [20, 9], [20.5, 7], [21, 5], [21.5, 4], [22, 2], [23, 4], [24, 0], [24.5, 2], [25, 4], [26, 7], [27, 4], [28, 0], [29, 0], [30, 0]] },
];
const LEAD = 1.7, PERFECT = 0.07, GOOD = 0.16, COUNT_IN = 4; // seconds of note travel, hit windows, beats of count-in
const LANE_ICONS = ['🥁', '🎻', '🎺'];

export class Shanty {
  constructor(fun) {
    this.fun = fun; this.g = fun.game; this.key = 'shanty'; this.mode = 'shanty'; this.btns = ['shanty'];
    this.active = false; this.from = null; this.t = 0; this.notes = []; this.pool = []; this.free = []; this.wall = 0; this.buffShip = null; this.applied = 0; this.base = 1;
  }
  get D() { return moreOf(this.fun).shanty; }
  // (shares its place with the ship's ✋ button, which shows only next to something to use)
  wants(mode, id) { const g = this.g; return id === 'shanty' && mode === 'ship' && !this.active && !g.locks && !g.sys.combat?.inBattle?.() && !g.sys.fishing?.active && !g.shipInteract?.(); }
  build() {
    if (this.root) return; const g = this.g;
    const r = this.root = el('div', 'shanty hidden');
    r.innerHTML = '<div class="sh-head"><b class="sh-title"></b><span class="sh-score"></span><span class="sh-combo"></span></div><div class="sh-lanes"><div class="sh-line"></div><div class="sh-hint"></div></div><div class="sh-judge"></div><div class="sh-count"></div><div class="sh-prog"><i></i></div>';
    this.lanesEl = r.querySelector('.sh-lanes'); this.titleEl = r.querySelector('.sh-title'); this.scoreEl = r.querySelector('.sh-score'); this.comboEl = r.querySelector('.sh-combo');
    this.judgeEl = r.querySelector('.sh-judge'); this.countEl = r.querySelector('.sh-count'); this.progEl = r.querySelector('.sh-prog i'); this.hintEl = r.querySelector('.sh-hint');
    this.lanes = [0, 1, 2].map((i) => {
      const L = el('div', 'sh-lane'); L.style.left = (i * 33.333) + '%'; const pad = el('div', 'sh-pad', LANE_ICONS[i]); L.appendChild(pad); this.lanesEl.appendChild(L);
      L.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.tap(i); });
      return { L, pad };
    });
    for (let i = 0; i < 14; i++) { const n = el('div', 'sh-note hidden'); this.lanesEl.appendChild(n); this.pool.push(n); }
    this.fun.layer.appendChild(r); void g;
  }
  // returns false when it can't start now
  start(from) {
    const g = this.g; if (this.active) return false;
    if (from === 'ship' && (g.mode !== 'ship' || g.sys.combat?.inBattle?.() || g.locks)) { g.toast('الان وقت آواز نیست! 💣', 'red'); g.audio.play('error'); return false; }
    if (from === 'ship') g.sys.fishing?.cancel?.(); // put the rod away first
    this.build(); const D = this.D;
    // the first song not yet sung with three stars (then round and round)
    const song = SONGS.find((s) => (D.songs[s.id] || 0) < 3) || SONGS[D.plays % SONGS.length];
    this.song = song; this.from = from; this.active = true; this.beat = 60 / song.bpm; this.t = -COUNT_IN * this.beat; this.nextBeat = -COUNT_IN; this.wall = performance.now();
    this.notes = song.mel.map(([b, p]) => ({ time: b * this.beat, lane: p < song.split[0] ? 0 : p < song.split[1] ? 1 : 2, pitch: Math.pow(2, p / 12), hit: 0, miss: false, el: null }));
    this.end = (song.mel[song.mel.length - 1][0] + 2) * this.beat; this.score = 0; this.combo = 0; this.best = 0; this.hits = 0; this.pts = 0; this.countShown = null;
    if (from === 'ship') { const s = g.ship; s.anchored = true; s.sailTarget = 0; }
    this.fun.enterMode(this, 'shanty'); g.uiRoot.classList.add('shanty-on');
    this.root.classList.remove('hidden'); this.titleEl.textContent = '🎵 ' + song.name; this.judgeEl.textContent = ''; this.drawHead(); this.progEl.style.width = '0%';
    for (const n of this.pool) n.classList.add('hidden'); this.free = [...this.pool];
    g.audio.play('bell', { vol: 0.6 });
    // how to play: inside the lanes during the count-in (a parrot tip would cover the pads on small phones)
    this.hintEl.textContent = this.fun.touchy() ? 'وقتی دایره‌ها به خط طلایی رسیدند، روی ستون خودشان بزن! 🎵' : 'وقتی دایره‌ها به خط طلایی رسیدند، کلید ← ↓ → ستون خودشان را بزن! 🎵'; this.hintEl.classList.remove('hidden');
    return true;
  }
  // close the overlay; `done` = finished the song (rewards), otherwise quit early
  stop(done) {
    const g = this.g; if (!this.active) return; this.active = false; g.uiRoot.classList.remove('shanty-on'); this.root?.classList.add('hidden');
    const from = this.from; this.from = null;
    if (done) this.reward();
    if (from === 'camp') { const c = this.fun.camp; if (c?.on) c.resume(); else if (g.mode === this.mode) this.fun.exitMode('foot'); }
    else if (g.mode === this.mode) this.fun.exitMode('ship');
  }
  abort(force) {
    const g = this.g; if (!this.active) return; const from = this.from;
    this.active = false; this.from = null; g.uiRoot.classList.remove('shanty-on'); this.root?.classList.add('hidden');
    if (from === 'camp' && !force) this.fun.camp?.out(true); // another mode took over: the camp is over too
  }
  reset() { this.abort(true); this.unbuff(); }
  load() { this.abort(true); this.unbuff(); }
  onBack() { if (this.active) { this.stop(false); return true; } return false; }
  markers() { return []; }

  // real-time tap (pointer) or key: judged against the song clock at the moment of the tap
  tap(lane) {
    if (!this.active || this.g.mode !== this.mode) return; const g = this.g;
    const now = this.t + Math.min(0.05, (performance.now() - this.wall) / 1000);
    let best = null, bd = 1e9; for (const n of this.notes) { if (n.hit || n.miss || n.lane !== lane) continue; const d = Math.abs(n.time - now); if (d < bd) { bd = d; best = n; } if (n.time > now + GOOD) break; }
    const L = this.lanes[lane]; L.pad.classList.remove('go'); void L.pad.offsetWidth; L.pad.classList.add('go');
    if (!best || bd > GOOD) { this.combo = 0; this.judge('😬', 'bad'); g.audio.play('funBonk', { vol: 0.35 }); this.drawHead(); return; }
    const perfect = bd <= PERFECT; best.hit = perfect ? 2 : 1; this.hits++; this.combo++; this.best = Math.max(this.best, this.combo);
    const p = perfect ? 100 : 60; this.pts += p; this.score += p + Math.min(50, this.combo * 2);
    g.audio.play('shantyNote', { pitch: best.pitch, vol: 0.9 }); g.vibrate(8);
    if (best.el) best.el.classList.add('hit');
    this.judge(perfect ? 'عالی!' : 'خوب', perfect ? 'perfect' : 'good'); this.drawHead();
  }
  judge(text, cls) { const j = this.judgeEl; j.textContent = text; j.className = 'sh-judge ' + cls; void j.offsetWidth; j.classList.add('go'); }
  drawHead() { this.scoreEl.textContent = '⭐ ' + fa(this.score); this.comboEl.textContent = this.combo > 2 ? `×${fa(this.combo)}` : ''; }

  update(dt, blocked) {
    const g = this.g;
    this.buff(); // the happy-crew speed bonus (kept in the save)
    if (g.mode === 'ship' && !blocked && g.input.pressed.has('shanty') && !this.active) this.start('ship');
    if (!this.active || g.mode !== this.mode) return;
    if (blocked) { this.wall = performance.now(); return; }
    const I = g.input; this.t += dt; this.wall = performance.now();
    if (this.from === 'ship' && g.sys.combat?.inBattle?.()) { g.toast('💣 دشمن! آواز بمونه برای بعد.', 'red'); this.stop(false); return; }
    // keys
    if (I.pressed.has('left')) this.tap(0); if (I.pressed.has('down') || I.pressed.has('up')) this.tap(1); if (I.pressed.has('right')) this.tap(2);
    if (I.pressed.has('shantyQuit')) { this.stop(false); return; }
    // the crew's beat: stomp on 1 & 3, clap on 2 & 4, a bass note each bar; count-in shows 4-3-2-1
    while (this.t >= this.nextBeat * this.beat && this.nextBeat * this.beat < this.end) {
      const b = this.nextBeat; this.nextBeat++;
      if (b < 0) { this.countEl.textContent = fa(-b); this.countEl.classList.remove('go'); void this.countEl.offsetWidth; this.countEl.classList.add('go'); g.audio.play('shantyClap', { vol: 0.7 }); continue; }
      if (b === 0) this.countEl.textContent = ''; if (b === 2) this.hintEl.classList.add('hidden');
      g.audio.play(b % 2 ? 'shantyClap' : 'shantyStomp', { vol: b % 2 ? 0.6 : 0.85 });
      if (b % 4 === 0) { const root = this.song.bass[Math.floor(b / 4) % this.song.bass.length]; g.audio.play('shantyBass', { pitch: Math.pow(2, root / 12), vol: 0.8 }); }
    }
    // notes: misses and positions
    const H = this.lanesEl.clientHeight || 300; const line = H * 0.84;
    for (const n of this.notes) {
      if (!n.hit && !n.miss && this.t - n.time > GOOD) { n.miss = true; this.combo = 0; this.judge('از دست رفت', 'miss'); this.drawHead(); if (n.el) n.el.classList.add('miss'); }
      const ahead = n.time - this.t;
      if (ahead > LEAD || ahead < -0.35 || (n.hit && ahead < -0.12)) { if (n.el) { n.el.classList.add('hidden'); this.free.push(n.el); n.el = null; } continue; }
      if (!n.el) { n.el = this.free.pop() || null; if (!n.el) continue; n.el.className = 'sh-note'; n.el.textContent = '🎵'; n.el.style.left = (n.lane * 33.333 + 16.666) + '%'; }
      n.el.style.transform = `translate3d(-50%, ${(line - (ahead / LEAD) * line).toFixed(1)}px, 0)`;
    }
    this.progEl.style.width = clamp(this.t / this.end, 0, 1) * 100 + '%';
    // everybody sings: the hero dances at the helm / sways by the fire, the crew cheers along
    const p = g.player;
    if (this.from === 'ship') { p.char.play('dance'); p.char.update(dt, 0); g.sys.crew?.cheer?.(0.3); }
    else { p.char.play('sit'); p.char.update(dt, 0); p.char.spine.rotation.z = Math.sin(this.t * Math.PI * 2 / (this.beat * 2)) * 0.12; for (const c of this.fun.camp?.crew || []) c.talk = 0.3; }
    if (this.t >= this.end) this.stop(true);
  }
  reward() {
    const g = this.g; const D = this.D; const n = this.notes.length; const acc = this.pts / (n * 100);
    const stars = acc >= 0.85 ? 3 : acc >= 0.6 ? 2 : acc >= 0.35 ? 1 : 0; const prev = D.songs[this.song.id] || 0;
    D.plays++; D.songs[this.song.id] = Math.max(prev, stars);
    const gold = 15 + stars * 15 + (stars === 3 && prev < 3 ? 60 : 0); g.addGold(gold); g.addXP?.(10 + stars * 20);
    for (const c of g.state.crew || []) g.sys.combat?.crewXp?.(c, stars);
    this.fun.ach('shanty1'); if (stars === 3) this.fun.ach('shantyStar');
    g.ui.hud?.banner?.(`🎵 ${this.song.name}  ${'⭐'.repeat(stars) || '—'}`, `دقت ${fa(Math.round(acc * 100))}٪ · بهترین زنجیره ${fa(this.best)} · +${fa(gold)} سکه`);
    g.audio.play(stars >= 2 ? 'cheer' : 'coin'); g.sys.crew?.cheer?.(4);
    if (stars >= 1) { const min = stars + 1; D.buffUntil = g.state.playTime + min * 60; g.toast(`⛵ خدمه سرحالن! تا ${fa(min)} دقیقه کشتی تندتر می‌ره`, 'gold'); }
  }
  // +12% top speed while the crew is happy; re-applied if something else resets the ship's multiplier
  buff() {
    const g = this.g; const ship = g.ship; if (!ship) return; const on = g.state.playTime < this.D.buffUntil && g.mode !== 'title';
    if (on) { if (ship !== this.buffShip || ship.speedMul !== this.applied) { this.base = ship.speedMul || 1; this.applied = this.base * 1.12; ship.speedMul = this.applied; this.buffShip = ship; } }
    else this.unbuff();
  }
  unbuff() { const s = this.buffShip; if (!s) return; if (s.speedMul === this.applied) s.speedMul = this.base; this.buffShip = null; }
  // keep the ship camera while singing on deck (the hero stays at the helm)
  camCtx(dt, ctx) {
    const g = this.g; if (!this.active || this.from !== 'ship' || g.mode !== this.mode) return false;
    g.mode = 'ship'; const c = g.cameraCtx(); g.mode = this.mode; Object.assign(ctx, c); return false;
  }
  save(S) { if (this.active && this.from === 'ship' && S.pos) S.pos.mode = 'ship'; }
}
