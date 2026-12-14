// Story (10 chapters) and side quests: step tracking, compass targets, NPC dialogue routing, boss spawning,
// chapter-card cutscenes, timed quests, boat race rings, rewards.
import * as THREE from 'three';
import { clamp } from '../core/util.js';
import { CHAPTERS, SIDE_QUESTS, DIALOGS, NPCS, ITEMS } from '../world/data.js';

const _v = new THREE.Vector3();
function fa(n) { return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]); }
const lines = (key) => (DIALOGS[key] || []).map((l) => (Array.isArray(l) ? { who: l[0] === 'Q' ? 'parrot' : l[0], text: l[1] } : l));

export class Quests {
  constructor(game) { this.name = 'quests'; this.game = game; this.timers = []; this.rings = []; this.raceT = 0; }
  get S() { return this.game.state; }
  // quest countdowns (delivery, timed treasure, Raha's race): several can run at once; the HUD shows the most urgent.
  // `timer` reads that one and `timer = {id, t}` starts or restarts one; `timer = null` drops them all.
  get timer() { let b = null; for (const t of this.timers) if (!b || t.t < b.t) b = t; return b; }
  set timer(v) { if (!v) { this.timers.length = 0; return; } this.clearTimer(v.id); this.timers.push(v); }
  clearTimer(id) { for (let i = this.timers.length - 1; i >= 0; i--) if (this.timers[i].id === id) this.timers.splice(i, 1); }
  hasTimer(id) { return this.timers.some((t) => t.id === id); }
  chapter() { return CHAPTERS[this.S.story.chapter - 1] || null; }
  step() { const c = this.chapter(); return c ? c.steps[this.S.story.step] || null : null; }
  init() {
    const el = document.createElement('div'); el.className = 'game-timer hidden'; this.game.uiRoot.appendChild(el); this.timerEl = el;
  }
  reset() { this.clearRace(); this.timer = null; }
  // a new game or a load makes every pending chapter-intro timer of the previous game stale
  cancel() { this.gen = (this.gen || 0) + 1; this.bossSpawned = null; this.nightHint = false; this.timer = null; this.despawnSide(); } // the boss comes back when the player returns
  later(ms, n) { const gen = this.gen || 0; setTimeout(() => { if ((this.gen || 0) === gen) this.chapterIntro(n); }, ms); }
  onStart(isNew) {
    if (isNew) { this.S.story.chapter = 1; this.S.story.step = 0; this.later(600, 1); }
    this.applyWorldFlags();
  }
  load() { this.clearRace(); this.timer = null; this.applyWorldFlags(); this.restoreSide(); }
  applyWorldFlags() {
    const g = this.game; const sec = g.world.islandById('secret');
    if (g.world.stormWall) g.world.stormWall.active = !this.S.story.flags.finished;
    if (sec) sec.revealed = this.S.story.chapter >= 10 || !!this.S.story.flags.finished;
    g.sys.treasure?.refreshMarks?.();
  }

  // ---------- progression ----------
  advance() {
    const g = this.game; const S = this.S; const c = this.chapter(); if (!c) return;
    S.story.step++; g.audio.play('questComplete'); g.addXP(40);
    if (S.story.step >= c.steps.length) {
      g.ui.hud?.banner?.(`✅ فصل ${fa(c.id)} تمام شد!`, c.title); g.addXP(150); g.addGold(100 + c.id * 40);
      S.story.chapter++; S.story.step = 0; this.applyWorldFlags(); g.save('auto');
      if (S.story.chapter <= CHAPTERS.length) this.later(3500, S.story.chapter);
      else { S.story.flags.finished = true; g.sys.progress?.check?.(); }
    } else { const st = this.step(); g.ui.hud?.toast?.('🧭 ' + st.text, 'info'); this.onStepStart(st); }
    g.sys.progress?.check?.();
  }
  onStepStart(st) {
    const g = this.game; if (!st) return;
    if (st.type === 'collect' && st.item === 'mapPiece') this.ensureMapSources();
    if (st.type === 'boss') g.say(st.boss === 'octopus' ? 'شنیدم یک اختاپوس غول‌پیکر بامزه اون طرف‌هاست! 🐙' : st.boss === 'ghost' ? 'کشتی ارواح فقط شب‌ها پیداش می‌شه! 👻 صبر کن تا شب بشه' : 'ریش‌قرمز! با گلوله‌ی زنجیری سرعتش رو کم کن! ⛓️', 5);
    if (st.type === 'reach' && st.island === 'secret') { const sec = g.world.islandById('secret'); sec.revealed = true; }
  }
  chapterIntro(n) {
    const g = this.game; const c = CHAPTERS[n - 1]; if (!c) return;
    const st = c.steps[0]; const tgt = this.targetOf(st);
    const d = g.ui.dialog;
    if (g.mode === 'title' || g.mode === 'loading' || n !== this.S.story.chapter) return;
    if (g.mode === 'cutscene' || g.locks || g.ui.menus?.isOpen?.() || g.ui.dialog?.isOpen) { this.later(1500, n); return; }
    // cinematic: rise above the player, then look toward the first objective
    const p = (g.mode === 'ship' ? g.ship.pos : g.player.pos).clone();
    const look = tgt ? new THREE.Vector3(tgt.x, 6, tgt.z) : p.clone().add(new THREE.Vector3(0, 2, 40));
    const dir = look.clone().sub(p).setY(0).normalize();
    const a = p.clone().add(new THREE.Vector3(-dir.x * 12, 6, -dir.z * 12)), b = p.clone().add(new THREE.Vector3(-dir.x * 30, 30, -dir.z * 30));
    const prevMode = g.mode; g.mode = 'cutscene'; g.touch.setMode('none'); g.ui.hud?.setVisible?.(false);
    const end = () => { if (g.mode !== 'cutscene') return; g.mode = prevMode; g.touch.setMode(prevMode === 'ship' ? 'ship' : g.inInterior ? 'interior' : 'foot'); g.ui.hud?.setVisible?.(true); d?.cutscene?.(false); g.cameraCtl.cinematic = null; this.onStepStart(st); };
    d?.cutscene?.(true, () => end());
    d?.chapterCard?.(c.id, c.title, c.intro, 4.2);
    g.audio.play('hornBoss');
    g.cameraCtl.play([{ from: a, to: b, lookFrom: p.clone().add(new THREE.Vector3(0, 2, 0)), lookTo: look, dur: 4.5 }, { from: b, to: b.clone().add(dir.clone().multiplyScalar(15)), lookFrom: look, lookTo: look, dur: 1.5 }], end);
  }

  // ---------- events ----------
  onEvent(type, a) {
    const g = this.game; const st = this.step();
    for (const s of g.systemList || []) if (s.onGameEvent) s.onGameEvent(type, a); // town life, people, sea traffic
    if (st) {
      if (st.type === 'board' && type === 'board') this.advance();
      else if (st.type === 'land' && type === 'land' && a === st.island) this.advance();
      else if (st.type === 'dig' && type === 'dig' && a === st.spot) this.advance();
      else if (st.type === 'upgrade' && type === 'upgrade') this.advance();
      else if (st.type === 'defeat' && type === 'defeat' && a === 'pirate') { this.S.story.flags.defeats = (this.S.story.flags.defeats || 0) + 1; g.toast(`⚔️ ${fa(this.S.story.flags.defeats)} از ${fa(st.count)}`); if (this.S.story.flags.defeats >= st.count) { this.S.story.flags.defeats = 0; this.advance(); } }
      else if (st.type === 'boss' && type === 'defeat' && a === st.boss) { this.bossSpawned = null; const dlg = { redbeard: 'redbeard_defeat', octopus: 'octopus_defeat', ghost: 'ghost_defeat' }[a]; g.ui.dialog?.show?.(lines(dlg)); this.advance(); }
      else if (st.type === 'interact' && type === 'interact' && a === st.obj) this.advance();
      else if (st.type === 'enter' && type === 'enter' && (a === st.interior || a === 'cave_' + st.interior)) { const dl = st.interior === 'temple' ? 'temple_enter' : 'crystal_enter'; g.ui.dialog?.show?.(lines(dl)); this.advance(); }
      else if (st.type === 'puzzle' && type === 'puzzle' && a === st.puzzle) { g.ui.dialog?.show?.(lines(st.puzzle === 'sunTiles' ? 'temple_solved' : 'crystal_solved')); this.advance(); }
      else if (st.type === 'dive' && type === 'dive' && a === st.obj) { g.ui.dialog?.show?.(lines('bluegem_found')); this.advance(); }
      else if (st.type === 'collect' && type === 'mapPiece' && a >= st.count) { g.ui.dialog?.show?.(lines('map_complete')); this.advance(); }
    }
    // side quests
    if (type === 'fish') this.sideProgress('fishKian');
    if (type === 'dig' && this.S.side.timed?.state === 'active' && a === 'timed_spot') this.completeSide('timed');
    if (type === 'photo') this.onPhoto(a);
  }
  onItem(id) {
    const st = this.step(); if (!st) return;
    if (st.type === 'pickup' && st.item === id) this.advance();
    if (id === 'banana' && this.S.story.chapter === 2 && (this.S.inv.banana || 0) >= 3 && !this.S.story.flags.bananaHint) { this.S.story.flags.bananaHint = true; this.game.say('سه تا موز داری! ببرشون برای شاه میمون‌ها 🍌👑', 4); }
  }
  // map piece sources for chapter 2: monkey king (bananas), a bottle near the port, a dig on turtle island
  ensureMapSources() {
    const g = this.game; const T = g.sys.treasure; if (!T) return; const S = this.S;
    if (!S.story.flags.ch2bottle) { S.story.flags.ch2bottle = true; const r = () => Math.random(); T.spawnBottle(r); const b = T.bottles[T.bottles.length - 1]; b.x = 60; b.z = 80; }
    if (!T.sites.find((s) => s.id === 'turtlePiece')) {
      const isl = g.world.islandById('turtle'); const l = g.world.landingSpot(isl, 0, 420);
      T.addSite({ id: 'turtlePiece', x: l.x + l.dx * 7, z: l.z + l.dz * 7, y: g.terrain.heightAt(l.x + l.dx * 7, l.z + l.dz * 7), kind: 'story', table: 'small', items: {}, gold: 20, island: 'turtle', marked: () => this.S.story.chapter === 2, onDig: () => T.addMapPiece() });
      T.refreshMarks();
    }
  }

  // ---------- NPC talk routing ----------
  // returns true if the quest system handled the conversation
  talk(npc) {
    const g = this.game; const st = this.step(); const D = g.ui.dialog; if (!D) return false;
    // story talk step
    if (st && st.type === 'talk' && st.npc === npc) {
      const key = st.dialog; const extra = key === 'bahram_intro' ? lines('bahram_intro2') : [];
      D.show([...lines(key), ...extra], { onDone: () => { if (key === 'ending') this.finishGame(); else this.advance(); } });
      return true;
    }
    if (npc === 'monkeyKing' && this.S.story.chapter === 2) {
      if (this.S.story.flags.monkeyPiece) return false;
      if ((this.S.inv.banana || 0) >= 3) { D.show(lines('monkeyKing_give'), { onDone: () => { g.removeItem('banana', 3); this.S.story.flags.monkeyPiece = true; g.sys.treasure?.addMapPiece(); } }); }
      else D.show(lines('monkeyKing_ask'));
      return true;
    }
    // side quest offers / turn-ins
    const sq = SIDE_QUESTS.filter((q) => q.giver === npc);
    for (const q of sq) {
      const s = this.S.side[q.id];
      if (s?.state === 'active' && this.canTurnIn(q)) { D.show([{ who: npc, text: 'عالیه! کارت حرف نداره ناخدا! این هم پاداشت 🎁' }], { onDone: () => this.completeSide(q.id) }); return true; }
      if (s?.state === 'active') { D.show([{ who: npc, text: `هنوز منتظرم: ${q.desc}` }]); return true; }
      if (!s || (s.state === 'done' && q.repeat && Date.now() - (s.at || 0) > 90000)) {
        if (this.S.story.chapter < 2 && q.id !== 'fishKian') continue;
        D.show([{ who: npc, text: `${q.icon} ${q.name}: ${q.desc}` }], { choices: [{ text: 'قبول می‌کنم! 👍', onPick: () => this.acceptSide(q.id) }, { text: 'بعداً', onPick: () => {} }] });
        return true;
      }
    }
    return false;
  }
  canTurnIn(q) {
    const S = this.S; const s = S.side[q.id];
    if (q.canTurnIn) return !!q.canTurnIn(s, this.game); // data-driven quests (game/people.js)
    if (q.id === 'fishKian') return (s.progress || 0) >= 3;
    if (q.id === 'fruit') return (S.inv.fruit || 0) >= 5;
    if (q.id === 'lostCat') return !!s.found;
    if (q.id === 'rescue') return !!s.rescued && this.game.location().port === 'port';
    if (q.id === 'photo') return Object.keys(S.story.flags.photos || {}).length >= 5;
    if (q.id === 'lighthouse') return !!s.lit;
    return false;
  }
  acceptSide(id) {
    const g = this.game; const q = SIDE_QUESTS.find((x) => x.id === id); this.S.side[id] = { state: 'active', progress: 0, at: Date.now() }; this.S.tracked = id;
    g.audio.play('questComplete'); g.toast(`📜 مأموریت جدید: ${q.name}`, 'gold');
    if (q.onAccept && q.onAccept(this.S.side[id], g) === false) { delete this.S.side[id]; if (this.S.tracked === id) this.S.tracked = null; return; }
    if (id === 'delivery') { if (!g.addItem('cargoCrate', 1)) { delete this.S.side[id]; return; } this.timer = { id, t: 8 * 60 }; }
    if (id === 'timed') { this.timer = { id, t: 6 * 60 }; this.makeTimedSpot(); }
    if (id === 'race') this.startRace();
    if (id === 'lostCat') this.spawnLostCat();
    if (id === 'rescue') this.spawnCastaway();
  }
  completeSide(id) {
    const g = this.game; const q = SIDE_QUESTS.find((x) => x.id === id); const s = this.S.side[id]; if (!s || s.state !== 'active') return;
    s.state = 'done'; s.at = Date.now(); if (this.S.tracked === id) this.S.tracked = null; this.clearTimer(id);
    let reward = q.reward;
    if (q.onComplete) reward = q.onComplete(s, g) ?? reward;
    if (id === 'fishKian') { for (const f of ['sardine', 'mackerel', 'snapper', 'tuna', 'salmon', 'clownfish', 'puffer', 'squid', 'lobster', 'swordfish']) { let n = 3 - (s.paid || 0); while (n > 0 && (this.S.inv[f] || 0) > 0) { g.removeItem(f, 1); s.paid = (s.paid || 0) + 1; n--; } } }
    if (id === 'fruit') g.removeItem('fruit', 5);
    if (id === 'delivery') g.removeItem('cargoCrate', 1);
    if (id === 'race') { reward = s.medal === 'gold' ? 300 : s.medal === 'silver' ? 180 : 100; if (s.medal === 'gold') g.sys.progress?.unlock('raceGold'); }
    if (id === 'timed') reward = 0;
    g.addGold(reward); g.addXP(q.xp); g.audio.play('questComplete'); g.ui.hud?.banner?.(`✅ ${q.name}`, reward ? `${fa(reward)} سکه پاداش` : 'آفرین!');
    g.particles.confetti?.(_v.copy(g.player.group.getWorldPosition(_v)).setY(g.player.pos.y + 3), 1.2);
  }
  sideProgress(id) { const s = this.S.side[id]; if (s?.state === 'active') { s.progress = (s.progress || 0) + 1; this.game.toast(`🐟 ${fa(Math.min(3, s.progress))} از ۳ ماهی برای کیان`); } }
  failSide(id, msg) { this.clearTimer(id); const s = this.S.side[id]; if (!s) return; SIDE_QUESTS.find((x) => x.id === id)?.onFail?.(s, this.game); delete this.S.side[id]; if (this.S.tracked === id) this.S.tracked = null; if (id === 'delivery') this.game.removeItem('cargoCrate', 1); if (id === 'timed') this.dropSite('timed_spot'); this.game.toast(msg || 'وقت تمام شد! ⏰ دوباره امتحان کن', 'red'); this.game.audio.play('error'); }

  // delivery turn-in at port2 merchant, rescue drop-off at port
  onNpcArrive(npc) {
    if (npc === 'shirin' && this.S.side.delivery?.state === 'active') { this.game.ui.dialog?.show?.([{ who: 'shirin', text: 'وای! بار رسید؛ درست سر وقت! ممنونم ناخدا 📦' }], { onDone: () => this.completeSide('delivery') }); return true; }
    return false;
  }
  // timed treasure
  makeTimedSpot() {
    const g = this.game; const T = g.sys.treasure; const opts = ['palm', 'flower', 'cactus', 'turtle', 'twins']; const isl = g.world.islandById(opts[Math.floor(Math.random() * opts.length)]);
    const l = g.world.landingSpot(isl, isl.x + 200, isl.z + 50); const x = l.x + l.dx * 12, z = l.z + l.dz * 12;
    this.dropSite('timed_spot'); delete this.S.digSites.timed_spot;
    T.addSite({ id: 'timed_spot', x, z, y: g.terrain.heightAt(x, z), kind: 'map', table: 'medium', gold: 200, island: isl.id }); T.refreshMarks();
    g.say(`ترانه روی ${isl.name} ضربدر زده! ⏳ عجله کن!`, 4);
  }
  // boat race: rings around the port
  startRace() {
    const g = this.game; this.clearRace(); const P = g.world.islandById('port'); const R = P.r + 150; const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.PI; let x = P.x + Math.sin(a) * R, z = P.z + Math.cos(a) * R;
      for (let k = 0; k < 10 && g.terrain.heightAt(x, z) > -4; k++) { x += Math.sin(a) * 25; z += Math.cos(a) * 25; }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(9, 0.8, 10, 32), new THREE.MeshStandardMaterial({ color: i === 0 ? 0xffd23a : 0xff5a8a, emissive: i === 0 ? 0x8a6a00 : 0x8a1e40, emissiveIntensity: 0.8 }));
      ring.position.set(x, 5, z); ring.rotation.y = a + Math.PI / 2; g.scene.add(ring); this.rings.push({ mesh: ring, x, z, done: false });
    }
    this.raceIdx = 0; this.raceT = 0; this.racing = true; this.highlightRing();
    g.toast('🏁 مسابقه شروع شد! از حلقه‌ی زرد رد شو', 'gold');
  }
  highlightRing() { this.rings.forEach((r, i) => { r.mesh.material.color.setHex(i === this.raceIdx ? 0xffd23a : r.done ? 0x6be38b : 0xff5a8a); r.mesh.material.emissive.setHex(i === this.raceIdx ? 0x8a6a00 : 0x401020); r.mesh.visible = !r.done; }); }
  clearRace() { for (const r of this.rings) this.game.scene.remove(r.mesh); this.rings = []; this.racing = false; }
  updateRace(dt) {
    if (!this.racing) return; const g = this.game; this.raceT += dt; const p = g.mode === 'ship' ? g.ship.pos : g.player.pos;
    for (const r of this.rings) { r.mesh.rotation.z += dt * 0.6; r.mesh.position.y = 5 + Math.sin(g.time * 2 + r.x) * 0.4; }
    const r = this.rings[this.raceIdx]; if (!r) return;
    if (Math.hypot(p.x - r.x, p.z - r.z) < 14) {
      r.done = true; this.raceIdx++; g.audio.play('coin'); g.particles.sparkle(_v.set(r.x, 5, r.z), 30, 0xffe28a);
      if (this.raceIdx >= this.rings.length) {
        const t = this.raceT; const s = this.S.side.race; s.medal = t < 90 ? 'gold' : t < 130 ? 'silver' : 'bronze';
        g.ui.hud?.banner?.(`🏁 زمان: ${fa(Math.round(t))} ثانیه`, s.medal === 'gold' ? '🥇 مدال طلا!' : s.medal === 'silver' ? '🥈 مدال نقره' : '🥉 مدال برنز');
        this.clearRace(); this.completeSide('race');
      } else this.highlightRing();
    }
    if (this.raceT > 240) { this.clearRace(); this.failSide('race', 'مسابقه خیلی طول کشید! دوباره امتحان کن 🏁'); }
  }
  // lost cat on flower island
  spawnLostCat() {
    const g = this.game; this.despawnLostCat(); const isl = g.world.islandById('flower'); const l = g.world.landingSpot(isl, isl.x - 300, isl.z);
    const x = isl.x + (l.x - isl.x) * 0.4, z = isl.z + (l.z - isl.z) * 0.4;
    const A = g.opts.animals; let m = null;
    if (A?.Cat) {
      // one cat model for the whole session (world updaters cannot be removed), animated only while it is in the scene
      if (!this.catModel) { const c = this.catModel = new A.Cat(); g.world.onUpdate((dt) => { if (c.group.parent) c.update(dt); }); }
      m = this.catModel; m.group.position.set(x, g.terrain.heightAt(x, z), z); g.scene.add(m.group); m.setState?.('sit');
    }
    const it = g.world.addInteract({ id: 'lostCat', x, z, y: g.terrain.heightAt(x, z), r: 2.5, label: 'برداشتن گربه‌ی خاله گلی', icon: '🐱', use: () => { const q = this.S.side.lostCat; if (q) q.found = true; this.despawnLostCat(); g.audio.play('click'); g.say('میو! گربه پیدا شد! ببرش پیش خاله گلی 🐱', 4); } });
    this.lostCat = { m, it }; this.lostCatPos = { x, z };
  }
  despawnLostCat() { const L = this.lostCat; if (!L) return; if (L.m) this.game.scene.remove(L.m.group); this.game.world.removeInteract(L.it); this.lostCat = null; }
  spawnCastaway() {
    const g = this.game; this.despawnCastaway(); const isl = g.world.islandById('lonely'); const x = isl.x + 4, z = isl.z + 3; const y = g.terrain.heightAt(x, z);
    const npc = g.sys.npcs?.spawnExtra?.('castaway', { skin: 0xd99a6c, hair: 0x2b1a0e, hat: 'straw', shirt: 0xffffff, stripes: 0x2f80c8, pants: 0x8a6d3b }, x, y, z, 'wave');
    const it = g.world.addInteract({ id: 'castaway', x, z, y, r: 3, label: 'سوار کردن ملوان', icon: '🛟', use: () => { const q = this.S.side.rescue; if (q) q.rescued = true; this.despawnCastaway(); g.say('ملوان سوار شد! برگردیم بندر مرجان ⚓', 4); } });
    this.castaway = { npc, it }; this.castawayPos = { x, z };
  }
  despawnCastaway() { const C = this.castaway; if (!C) return; C.npc?.remove?.(); this.game.world.removeInteract(C.it); this.castaway = null; }
  // side-quest props live only in the scene, not in the save: clear them on load / new game, rebuild them after a load
  despawnSide() {
    this.clearRace(); this.despawnLostCat(); this.despawnCastaway();
    this.dropSite('timed_spot'); this.dropSite('turtlePiece');
  }
  // a quest dig spot goes together with its X on the sand (a scene object of its own, which refreshMarks no longer sees)
  dropSite(id) {
    const T = this.game.sys.treasure; if (!T?.sites) return;
    for (const s of T.sites) if (s.id === id && s.mark) { s.mark.parent?.remove(s.mark); s.mark = null; }
    T.sites = T.sites.filter((x) => x.id !== id); T.refreshMarks?.();
  }
  restoreSide() {
    const S = this.S; const s = S.side || {}; const st = this.step();
    if (st?.type === 'collect' && st.item === 'mapPiece') this.ensureMapSources(); // chapter 2: the turtle island dig spot
    if (s.lostCat?.state === 'active' && !s.lostCat.found) this.spawnLostCat();
    if (s.rescue?.state === 'active' && !s.rescue.rescued) this.spawnCastaway();
    if (s.delivery?.state === 'active') this.timer = { id: 'delivery', t: 8 * 60 }; // the remaining time is not saved: start it again
    if (s.timed?.state === 'active') { this.timer = { id: 'timed', t: 6 * 60 }; this.makeTimedSpot(); }
    if (s.race?.state === 'active') { delete s.race; if (S.tracked === 'race') S.tracked = null; } // a race cannot resume: Kian offers it again
  }
  // photo quest bookkeeping
  onPhoto(subjects) {
    const f = this.S.story.flags; f.photos = f.photos || {}; let n = 0;
    for (const s of subjects || []) if (!f.photos[s]) { f.photos[s] = Date.now(); n++; this.game.toast(`📸 عکس ${({ whale: 'نهنگ', dolphin: 'دلفین', penguin: 'پنگوئن', goldTurtle: 'لاک‌پشت طلایی', rainbowFish: 'ماهی رنگین‌کمان', monkey: 'میمون', crab: 'خرچنگ', turtle: 'لاک‌پشت' })[s] || s} ثبت شد!`, 'gold'); }
    if (n) this.game.sys.progress?.check?.();
  }

  // ---------- targets for the compass ----------
  targetOf(st) {
    const g = this.game; if (!st || !st.target) return null; const T = st.target;
    if (T.npc) { const p = g.sys.npcs?.posOf?.(T.npc); return p ? { x: p.x, z: p.z } : null; }
    if (T.ship) return { x: g.ship.pos.x, z: g.ship.pos.z };
    if (T.island) { const i = g.world.islandById(T.island); if (!i) return null; return { x: i.x + (T.offset?.[0] || 0), z: i.z + (T.offset?.[1] || 0) }; }
    if (T.spot) { const s = g.sys.treasure?.sites.find((x) => x.id === T.spot); return s ? { x: s.x, z: s.z } : null; }
    if (T.obj) { const o = g.world.objects?.[T.obj]; return o ? { x: o.x, z: o.z } : null; }
    if (T.enemies) { const e = g.sys.combat?.enemies.find((x) => !x.surrendered); return e ? { x: e.ship.pos.x, z: e.ship.pos.z } : null; }
    if (T.loot) { const l = g.sys.combat?.loots[0]; return l ? { x: l.x, z: l.z } : null; }
    return null;
  }
  target() {
    const st = this.step(); const g = this.game; const S = this.S;
    if (S.tracked && S.side[S.tracked]?.state === 'active') {
      const id = S.tracked; const q = SIDE_QUESTS.find((x) => x.id === id);
      let p = null; if (q?.target) p = q.target(S.side[id], g);
      if (id === 'delivery') p = g.world.islandById('port2'); if (id === 'race' && this.rings[this.raceIdx]) p = this.rings[this.raceIdx];
      if (id === 'lostCat') p = S.side.lostCat.found ? g.sys.npcs?.posOf?.('goli') : this.lostCatPos;
      if (id === 'rescue') p = S.side.rescue.rescued ? g.world.islandById('port') : this.castawayPos;
      if (id === 'timed') { const s = g.sys.treasure?.sites.find((x) => x.id === 'timed_spot'); p = s; }
      if (id === 'lighthouse') p = g.world.objects?.lighthouse;
      if (p) return { title: q.name, x: p.x, z: p.z };
    }
    if (!st) return null;
    if (st.type === 'collect' && st.item === 'mapPiece') {
      const f = S.story.flags; const T = g.sys.treasure;
      if (!f.monkeyPiece) { const i = g.world.islandById('monkey'); return { title: st.text + ` (${fa(S.mapPieces.length)}/۳)`, x: i.x, z: i.z }; }
      const tp = T?.sites.find((s) => s.id === 'turtlePiece'); if (tp && !T.isDone('turtlePiece')) return { title: st.text + ` (${fa(S.mapPieces.length)}/۳)`, x: tp.x, z: tp.z };
      const b = T?.bottles[0]; if (b) return { title: 'بطری شناور را پیدا کن 🍾', x: b.x, z: b.z };
    }
    const t = this.targetOf(st); return t ? { title: st.text, x: t.x, z: t.z } : { title: st.text, x: null, z: null };
  }
  markers() { const t = this.target(); return t && t.x !== null ? [{ x: t.x, z: t.z, icon: '⭐', label: t.title }] : []; }
  questInfo() {
    const c = this.chapter(); const S = this.S;
    return {
      chapter: c ? { num: c.id, title: c.title, desc: c.intro, steps: c.steps.map((s, i) => ({ text: s.text, done: i < S.story.step })) } : { num: 10, title: 'افسانه‌ی ابدی', desc: 'داستان تمام شد! حالا دریا مال توست 🌊', steps: [] },
      side: SIDE_QUESTS.filter((q) => !q.hide?.(S)).map((q) => ({ id: q.id, title: q.name, desc: q.desc, icon: q.icon, state: S.side[q.id]?.state || 'available', progress: q.progressOf ? q.progressOf(S.side[q.id]) : S.side[q.id]?.progress || 0, goal: q.goal || (q.id === 'fishKian' ? 3 : q.id === 'photo' ? 5 : q.id === 'fruit' ? 5 : 1), reward: q.reward, giver: NPCS[q.giver]?.name })),
    };
  }

  // ---------- boss triggers ----------
  updateBoss() {
    const g = this.game; const st = this.step(); if (!st || st.type !== 'boss' || this.bossSpawned) return;
    const t = this.targetOf(st); if (!t) return; const p = g.mode === 'ship' ? g.ship.pos : g.player.pos;
    if (Math.hypot(p.x - t.x, p.z - t.z) > 420 || g.mode !== 'ship') return;
    if (st.night && g.sky.night < 0.5) { if (!this.nightHint) { this.nightHint = true; g.say('کشتی ارواح فقط شب‌ها میاد! 🌙 می‌تونی توی کافه استراحت کنی تا شب بشه', 5); } return; }
    this.bossSpawned = st.boss;
    if (st.boss === 'octopus') { g.sys.bosses?.spawnOctopus?.(t.x, t.z); g.ui.dialog?.show?.(lines('octopus_appear')); return; }
    const e = g.sys.combat.spawnEnemy(st.boss, t.x + 120, t.z + 60, { aggro: true }); e.lootItem = st.boss === 'redbeard' ? 'redGem' : 'stormCompass';
    g.ui.dialog?.show?.(lines(st.boss === 'redbeard' ? 'redbeard_taunt' : 'ghost_appear')); g.audio.play('hornBoss');
  }
  finishGame() {
    const g = this.game; this.S.story.flags.finished = true; this.applyWorldFlags(); g.sys.progress?.check?.();
    g.ui.hud?.banner?.('👑 افسانه‌ی ابدی!', 'تو تاج ناخدای طوفان را پیدا کردی!'); g.particles.fireworks?.(_v.copy(g.player.pos).setY(g.player.pos.y + 8)); g.audio.play('levelUp'); g.addXP(1000);
    this.S.story.chapter = CHAPTERS.length + 1; g.save('auto');
  }

  update(dt) {
    const g = this.game; if (g.mode === 'title') return; const S = this.S;
    const st = this.step();
    if (st && st.type === 'reach' && g.mode === 'ship') { const t = this.targetOf(st); if (t && Math.hypot(g.ship.pos.x - t.x, g.ship.pos.z - t.z) < (g.world.islandById(st.island)?.r || 100) + 130) this.advance(); }
    if (st && st.type === 'collect' && (S.mapPieces?.length || 0) >= st.count) this.onEvent('mapPiece', S.mapPieces.length);
    this.updateBoss(); this.updateRace(dt);
    if (S.side.rescue?.state === 'active' && S.side.rescue.rescued && g.location().port === 'port') { S.side.rescue.rescued = false; this.completeSide('rescue'); }
    if (this.timers.length) {
      for (const tm of this.timers) tm.t -= dt;
      for (let i = this.timers.length - 1; i >= 0; i--) if (this.timers[i].t <= 0) { const id = this.timers[i].id; this.timers.splice(i, 1); this.failSide(id); }
    }
    const top = this.timer;
    if (top) {
      const t = Math.max(0, top.t); const txt = `⏳ ${fa(Math.floor(t / 60))}:${fa(String(Math.floor(t % 60)).padStart(2, '0'))}${this.timers.length > 1 ? ' ·' + fa(this.timers.length) : ''}`;
      if (this.timerEl.classList.contains('hidden')) this.timerEl.classList.remove('hidden');
      this.timerEl.classList.toggle('low', t < 45); if (txt !== this.timerTxt) { this.timerTxt = txt; this.timerEl.textContent = txt; }
    } else if (!this.timerEl.classList.contains('hidden')) this.timerEl.classList.add('hidden');
    void clamp; void ITEMS;
  }
  save(S) { void S; }
}
export { lines as dialogLines };
