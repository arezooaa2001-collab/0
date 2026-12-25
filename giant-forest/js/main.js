'use strict';
/* ---------- start-up, input, the main loop, goals and saving ---------- */
{
  const canvas = $('view'), KEY = 'giant-forest-save-v1'; let R, last = 0, pr = 1, slow = 0, fast = 0, auto = true, lamps = [], saveT = 0, started = false;
  G.touch = matchMedia('(pointer:coarse)').matches; G.gear = new Set(); G.playT = 0; G.focus = { x: BASE.x, z: BASE.z };
  G.addWood = (n, quiet) => { G.wood += n; G.stats.wood += n; if (!quiet) UI.float({ x: Player.pos.x, y: Player.pos.y + 2.1, z: Player.pos.z }, `+${fa(n)}`, 'wood'); };
  G.addCoins = n => { G.coins = Math.max(0, G.coins + n); if (n > 0) G.stats.coins += n; };

  /* ----- goals lead a new player through the game ----- */
  const has = f => Build.list.some(f), GOALS = [
    ['سه تا درخت ببُر و چوبشان را بردار', () => G.stats.trees >= 3, () => `${fa(Math.min(3, G.stats.trees))} از ۳`, 10], ['یک «دکه‌ی میوه» بساز تا سکه در بیاوری', () => has(s => s.d.cat === 'money'), null, 10], ['با یکی از آدم‌های اردوگاه حرف بزن', () => G.taste > 0 || G.stats.hired > 0, null, 15], ['یک پناهگاه بساز: چهار دیوار و سقف، یا کلبه', () => has(s => s.id === 'hut') || Build.list.filter(s => s.id === 'wall' || s.id === 'door').length >= 4, null, 30], ['توی پناهگاهت قایم شو', () => Player.hidden && Player.cover >= .66, null, 20], ['اولین شب را دوام بیاور', () => G.day >= 2, null, 50], ['تبر آهنی بخر', () => G.axe > 0, null, 30], ['درآمدت را به ۵۰ سکه در ده ثانیه برسان', () => Build.income().c >= 50, () => `${fa(Build.income().c)} از ۵۰`, 120], ['قفس غول‌گیر بساز و غول را زیرش بکشان', () => G.won, null, 0]];
  G.goalText = () => { const g = GOALS[G.quest]; return g ? `<b>هدف:</b> ${g[0]}${g[2] ? ` (${g[2]()})` : ''}` : ''; };
  function goals() { const g = GOALS[G.quest]; if (g && g[1]()) { G.quest++; if (g[3]) { G.addCoins(g[3]); Snd.win(); UI.toast(`آفرین! ${fa(g[3])} سکه جایزه گرفتی`, 'coin'); } } }

  /* ----- saving: this browser, plus the player's private place in the artifact's store when it is there ----- */
  let db = null, uid = null, cloudT = 0; const state = () => ({ v: 1, at: Date.now(), wood: G.wood, coins: G.coins, axe: G.axe, gear: [...G.gear], day: G.day, time: +G.time.toFixed(4), quest: G.quest, taste: G.taste, won: !!G.won, store: G.store, stats: G.stats, x: +Player.pos.x.toFixed(1), z: +Player.pos.z.toFixed(1), cut: [...World.cut].slice(-1500), built: Build.list.map(s => [s.id, +s.x.toFixed(2), +s.z.toFixed(2), +s.r.toFixed(3), s.hp]), folk: People.list.filter(p => !p.extra).map(p => [p.id, p.friend, p.hist.slice(-12)]) });
  G.save = () => { if (!started || G.mode === 'title') return; const s = state(); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { } if (db && uid && Date.now() - cloudT > 30000) { cloudT = Date.now(); db.doc(`data/users/${uid}/save`).set({ json: JSON.stringify(s) }).catch(() => { }); } };
  const valid = s => s && s.v === 1 && Number.isFinite(s.wood); let best = null; const consider = s => { if (valid(s) && (!best || s.at > best.at)) { best = s; $('btnContinue').hidden = false; $('btnStart').classList.remove('sun'); $('btnStart').className = 'wood'; $('btnStart').textContent = 'بازی از اول'; } };
  function load(s) {
    reset(); Object.assign(G, { wood: s.wood | 0, coins: s.coins | 0, axe: clamp(s.axe | 0, 0, 2), day: s.day || 1, time: s.time || .06, quest: s.quest | 0, taste: s.taste | 0, won: s.won }); Object.assign(G.stats, s.stats); if (s.won && !G.stats.caught) G.stats.caught = 1; G.store = {}; for (const id in s.store || {}) if (Build.DEFS[id]?.make && Array.isArray(s.store[id])) G.store[id] = s.store[id].map(h => clamp(+h || 1, 1, Build.DEFS[id].hp)); G.gear = new Set(s.gear); for (const k of s.cut || []) World.cut.add(k); World.trees.clear(); for (const [id, x, z, r, hp] of s.built || []) if (Build.DEFS[id]?.make) Build.add(id, x, z, r, { hp, quick: 1 }); for (const [id, f, h] of s.folk || []) { const p = People.find(id); if (p) { p.friend = f; p.hist = Array.isArray(h) ? h : []; } } Player.pos.set(s.x, groundY(s.x, s.z), s.z);
  }
  function reset() { Fell.clear(); Build.clear(); World.cut.clear(); World.trees.clear(); World.touch(); World.touchDecor(); if (People.list.some(p => p.extra)) People.endHunt(); for (const p of People.list) { p.restore(); p.hist = []; p.friend = 50; p.hi = 0; } Object.assign(G, { wood: 0, coins: 10, axe: 0, day: 1, time: .06, quest: 0, taste: 0, won: false, slot: 'axe', lantern: false, store: {}, gear: new Set(), playT: 0, stats: { trees: 0, wood: 0, coins: 0, hired: 0, hits: 0 } }); Player.form = 'human'; Player.act = null; Player.refresh(); Player.pos.set(START.x, groundY(START.x, START.z), START.z); Player.stam = 1; Giant.act = null; Giant.setState('roam'); if (Giant.crate) { scene.remove(Giant.crate); Giant.crate = null; } }
  async function cloud() { try { const u = window.claude?.use; if (!u) return; const [d, us] = await Promise.all([window.claude.use('db'), window.claude.use('user')]); if (!d || !us) return; uid = await us.id(); if (!uid) return; db = d; const snap = await db.doc(`data/users/${uid}/save`).get(); if (snap.exists && !started) consider(JSON.parse(snap.data().json)); } catch { } }

  /* ----- into the game ----- */
  function enter(fresh) {
    G.mode = 'play'; G.playT = fresh ? 0 : 30; Giant.plan(); started = true; $('title').hidden = true; UI.hud(true); UI.hotbar(); Giant.lookX = Giant.lookY = Giant.eyeX = Giant.eyeY = undefined; if (G.won) { cageAt(); } else { Giant.setState('roam'); Giant.far(260); } Player.look(fresh ? 2.15 : Player.yaw, -.03); Player.camD = undefined; World.setTime(G.time); if (fresh) { UI.title('صبح روز بعد...', 'تبرت را بردار؛ غول آزاد است!', 3.4); setTimeout(() => { if (G.mode === 'play') G.save(); }, 4000); } else UI.toast('خوش برگشتی!', 'ok');
  }
  function begin(film) { Snd.init(); reset(); $('title').hidden = true; if (film) Intro.start(() => enter(true)); else enter(true); }
  G.relock = () => { if (!G.touch && G.mode !== 'title' && G.mode !== 'intro') try { const q = canvas.requestPointerLock?.(); q?.catch?.(() => { }); } catch { } };

  /* ----- winning ----- */
  function cageAt() { const s = Build.list.find(b => b.id === 'cage'); if (!s) return; s.g.userData.drop.position.y = .1; s.g.userData.cake.visible = false; Giant.pos.set(s.x, s.y, s.z); Giant.setState('caged'); Giant.act = 'sleep'; }
  G.winCage = s => { Giant.setState('caged'); Giant.meter = 0; Giant.speed = 0; Giant.act = 'cheer'; Giant.pos.set(s.x, s.y, s.z + .1); G.won = true; const d = s.g.userData.drop; let v = 0; const id = setInterval(() => { if (G.menu && G.menu !== 'chat') return; v += .5; d.position.y = Math.max(.1, d.position.y - v * .033 * 1.6); if (d.position.y <= .1) { clearInterval(id); Snd.metal(s); Snd.thud(s, 1.2); G.shake = 1; Fx.dust({ x: s.x, y: s.y, z: s.z }, 6, 46, '#e8dcb8', 2.4, 9); Fx.stars({ x: s.x, y: s.y + 7, z: s.z }, 26, .5); UI.title('گرفتیمش!', 'غول دوباره توی قفس است', 3, true); setTimeout(() => { if (!G.won || !Build.list.includes(s)) return; const prize = G.stats.caught ? 100 : 500; G.stats.caught = (G.stats.caught || 0) + 1; s.g.userData.cake.visible = false; Giant.act = 'dance'; Snd.win(); G.addCoins(prize); UI.win(prize); G.save(); }, 3200); } }, 33); };
  G.onTreeDown = c => { const L = c.T.H * c.t.s, dx = Giant.pos.x - c.t.x, dz = Giant.pos.z - c.t.z, f = dx * c.dir.x + dz * c.dir.z, q = Math.abs(dx * c.dir.z - dz * c.dir.x); if (c.who !== 'giant' && f > 0 && f < L + 1 && q < 2.8 && G.mode === 'play') Giant.stun(8, 'درخت افتاد روی سر غول!'); };
  G.onBuilt = (d, had) => { if (d.cat === 'money' && !had) UI.toast(`${d.name} هر ده ثانیه ${fa(d.ic)} سکه می‌آورد`, 'coin'); G.save(); }; G.onHired = () => { };

  G.setQuality = (q, byHand) => { if (byHand) auto = false; World.setQuality(q); R.shadowMap.enabled = q > 0; pr = Math.min(devicePixelRatio || 1, q === 0 ? .8 : q === 1 ? 1.35 : 2); size(); R.shadowMap.needsUpdate = true; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); };
  /* cartoon monsters (the default) or frightening ones; remembered on this device */
  const LOOK = 'giant-forest-look';
  G.setScary = (v, byHand) => {
    v = !!v; $('lookNote').hidden = !v; const change = v !== !!G.scary; G.scary = v; document.querySelectorAll('.look [data-look]').forEach(b => { const on = (b.dataset.look === '1') === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); if (byHand) { Snd.init(); Snd.ui(); try { localStorage.setItem(LOOK, v ? 'scary' : 'cartoon'); } catch { } }
    if (!change || !Giant.body) return; Giant.init(); Player.dress(); for (const p of People.list) if (p.mon) p.dress(); if (byHand) { Snd.roar(Giant.pos, .8); }
  };
  /* when the giant comes: any hour, only at night, only at noon */
  const WHEN = 'giant-forest-when';
  G.setWhen = (v, byHand) => {
    if (!['any', 'night', 'noon'].includes(v)) v = 'any'; const change = v !== G.when; G.when = v; document.querySelectorAll('#menu [data-when]').forEach(b => { const on = b.dataset.when === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    if (byHand) { Snd.init(); Snd.ui(); try { localStorage.setItem(WHEN, v); } catch { } } if (change) Giant.plan();
  };
  G.freeGiant = () => { G.won = false; G.quest = GOALS.length - 1; Giant.setState('roam'); Giant.act = null; Giant.far(200); Snd.roar(Giant.pos); UI.toast('غول دوباره آزاد شد!', 'no'); };
  G.command = c => {
    Snd.ui(); if (c === 'resume') UI.close(); if (c === 'help') UI.open('help'); if (c === 'sound') { Snd.mute(!G.sound); UI.pause(); } if (c === 'full') { const e = document.documentElement; try { (document.fullscreenElement ? document.exitFullscreen() : e.requestFullscreen()).catch(() => UI.toast('این‌جا تمام‌صفحه نمی‌شود')); } catch { UI.toast('این‌جا تمام‌صفحه نمی‌شود'); } }
    if (c === 'film') { if (G.mode !== 'play') return UI.toast('اول دوباره آدم شو'); G.save(); UI.close(true); const at = Player.pos.clone(), time = G.time; Intro.start(() => { Player.pos.copy(at); G.time = time; G.mode = 'play'; UI.hud(true); World.setTime(time); if (G.won) cageAt(); else Giant.far(230); }); }
    if (c === 'restart') { if (!G.sure) { G.sure = true; UI.pause(); G.sure = true; return; } G.sure = false; UI.close(true); begin(true); } if (c === 'giveup') { UI.close(true); Hunt.finish(false); } if (c === 'human') UI.fade(() => Hunt.rebirth()); if (c === 'again') UI.fade(() => { People.endHunt(); UI.close(true); Player.form = 'monster'; Player.refresh(); Hunt.start(); });
    if (c === 'onward') { UI.close(true); UI.toast('جنگل حالا امن است؛ هرچه دوست داری بساز!', 'ok'); } if (c === 'release') { UI.close(true); const s = Build.list.filter(b => b.id === 'cage').sort((a, b) => dist2(a, Giant.pos) - dist2(b, Giant.pos))[0]; if (s) { s.sure = G.t + 5; Build.pick(s); } if (G.won) G.freeGiant(); }
  };

  /* ----- keyboard, mouse, touch ----- */
  const down = new Set(), live = () => (G.mode === 'play' || G.mode === 'monster') && (!G.menu); const axis = () => { if (G.touch && stickId !== null) return; In.x = (down.has('KeyD') || down.has('ArrowRight') ? 1 : 0) - (down.has('KeyA') || down.has('ArrowLeft') ? 1 : 0); In.y = (down.has('KeyW') || down.has('ArrowUp') ? 1 : 0) - (down.has('KeyS') || down.has('ArrowDown') ? 1 : 0); In.run = down.has('ShiftLeft') || down.has('ShiftRight'); };
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') { if (e.key === 'Escape') UI.close(); return; } if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; } down.add(e.code); axis(); if (G.mode === 'intro' && (e.code === 'Space' || e.code === 'Escape' || e.code === 'Enter')) return Intro.end(); if (!['play', 'monster'].includes(G.mode)) return;
    const c = e.code; if (c === 'Escape' || c === 'KeyP') { if (Build.ghost) Build.cancel(); else if (G.menu) UI.close(); else UI.open('pause'); return; } if (G.menu && !['KeyB', 'KeyI', 'Tab'].includes(c)) return; if (c === 'Space') { In.jump = true; e.preventDefault(); } if (c === 'KeyC' || c === 'ControlLeft') In.crouch = !In.crouch; if (c === 'KeyF') In.fire = true;
    if (G.mode === 'play') { if (c === 'KeyE' && Player.near) { e.preventDefault(); UI.chat(Player.near); } if (c === 'KeyB') UI.open('build'); if (c === 'KeyI' || c === 'Tab') { e.preventDefault(); UI.open('bag'); } if (c === 'KeyR') Build.turn(); if (c === 'KeyX' && !Build.ghost) { if (Player.thing) Build.pick(Player.thing); else UI.toast('نزدیک چیزی که ساخته‌ای بایست تا برداری‌اش'); } if (c === 'KeyM' && !Build.ghost && Player.thing) Build.move(Player.thing); if (c === 'KeyV') Player.first = !Player.first; if (c === 'KeyH') UI.open('help'); if (c === 'Digit1') UI.select('axe'); if (c === 'Digit2') UI.select('hammer'); if (c === 'Digit3') UI.select('lantern'); } else { if (c === 'Digit1') UI.select('claw'); if (c === 'Digit2') UI.select('gun'); }
  });
  addEventListener('keyup', e => { down.delete(e.code); axis(); if (e.code === 'KeyF') In.fire = false; }); addEventListener('blur', () => { down.clear(); axis(); In.fire = false; });
  let drag = null, stickId = null, lookId = null, lx = 0, ly = 0; const sens = () => 1 / Math.min(innerWidth, innerHeight) * 1.05;
  canvas.addEventListener('mousedown', e => { if (G.touch || !live()) return; if (document.pointerLockElement !== canvas) { drag = { m: 0 }; G.relock(); if (e.button === 0 && Build.ghost) return; return; } if (e.button === 0) In.fire = true; else if (Build.ghost) Build.turn(); });
  addEventListener('mousemove', e => { if (!live()) return; if (document.pointerLockElement === canvas) { In.dx += clamp(e.movementX, -220, 220) * .00105; In.dy += clamp(e.movementY, -220, 220) * .00105; } else if (drag) { drag.m += Math.abs(e.movementX) + Math.abs(e.movementY); In.dx += e.movementX * sens(); In.dy += e.movementY * sens(); } });
  addEventListener('mouseup', () => { if (drag && drag.m < 6 && document.pointerLockElement !== canvas && live()) { In.fire = true; setTimeout(() => { In.fire = false; }, 90); } else In.fire = false; drag = null; }); canvas.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('wheel', e => { if (Build.ghost && live()) { if (Math.abs(e.deltaY) > 4) Build.turn(); } }, { passive: true });
  const knob = $('stick').firstElementChild; addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' && !G.touch) return; if (!G.touch) { G.touch = true; document.body.classList.add('touch'); } if (e.target.closest('button,input,#chat,.sheet')) return; if (!live()) return; const s = $('stick').getBoundingClientRect(), cx = s.left + s.width / 2, cy = s.top + s.height / 2;
    if (stickId === null && Math.hypot(e.clientX - cx, e.clientY - cy) < s.width * .95) { stickId = e.pointerId; stick(e); } else if (lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; }
  });
  function stick(e) { const s = $('stick').getBoundingClientRect(), r = s.width * .42; let x = (e.clientX - s.left - s.width / 2) / r, y = (e.clientY - s.top - s.height / 2) / r; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } knob.style.transform = `translate(${x * r}px,${y * r}px)`; In.x = Math.abs(x) < .12 ? 0 : x; In.y = Math.abs(y) < .12 ? 0 : -y; }
  addEventListener('pointermove', e => { if (e.pointerId === stickId) stick(e); else if (e.pointerId === lookId) { In.dx += (e.clientX - lx) * sens(); In.dy += (e.clientY - ly) * sens(); lx = e.clientX; ly = e.clientY; } });
  const lift = e => { if (e.pointerId === stickId) { stickId = null; In.x = In.y = 0; knob.style.transform = ''; } if (e.pointerId === lookId) lookId = null; }; addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
  const pf = $('pFire'); let fid = null; pf.addEventListener('pointerdown', e => { e.preventDefault(); fid = e.pointerId; lx = e.clientX; ly = e.clientY; if (lookId === null) lookId = e.pointerId; if (Player.near && !Player.target && G.mode === 'play' && !Build.ghost && G.slot === 'axe') { UI.chat(Player.near); return; } In.fire = true; }); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (e.pointerId === fid) { fid = null; In.fire = false; } });
  $('pJump').addEventListener('pointerdown', () => { In.jump = true; }); $('pCrouch').addEventListener('click', () => { In.crouch = !In.crouch; }); document.addEventListener('touchmove', e => { if (!e.target.closest('#pBody,#cLog,#cQuick')) e.preventDefault(); }, { passive: false }); document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('visibilitychange', () => { if (document.hidden) { G.save(); if (live()) UI.open('pause'); } }); addEventListener('pagehide', () => G.save());

  /* ----- drawing ----- */
  function size() { R.setPixelRatio(pr); R.setSize(innerWidth, innerHeight, false); G.cam.aspect = innerWidth / innerHeight; G.cam.updateProjectionMatrix(); }
  /** two spare point lights go to whatever glows closest */
  function lights() { const P = G.mode === 'intro' || G.mode === 'title' ? G.cam.position : Player.pos, k = G.night, src = [{ x: CAMP.x, y: groundY(0, 0) + 1.6, z: CAMP.z, p: 60 }]; for (const s of Build.list) if (s.d.light) src.push({ x: s.x, y: s.y + 1.1, z: s.z, p: 36 }); else if (s.id === 'hut' || s.id === 'market') src.push({ x: s.x, y: s.y + 2.2, z: s.z, p: s.id === 'hut' ? 5 : 22 }); src.sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z)); lamps.forEach((l, i) => { if (i === 0) { const on = G.slot === 'lantern' && G.lantern && G.mode === 'play'; l.intensity = on ? 34 * (.25 + k) : 0; l.position.set(P.x + Math.sin(Player.yaw) * .6, P.y + 1.5, P.z + Math.cos(Player.yaw) * .6); return; } const s = src[i - 1]; l.intensity = s ? s.p * (.12 + k) * (1 + Math.sin(G.t * 12 + i) * .08) : 0; if (s) l.position.set(s.x, s.y, s.z); }); }
  function adapt(dt) { if (!auto || G.t < 6 || G.mode === 'fade') return; if (dt > .03) { slow += dt; fast = 0; } else { slow = Math.max(0, slow - dt * .7); fast += dt; } if (slow > 2.2) { slow = 0; if (pr > .75) { pr = Math.max(.7, pr * .82); size(); } else if (G.quality > 0) { G.setQuality(G.quality - 1); } } }

  function step(dt) {
    G.t += dt; U.time.value = G.t; U.cut.value = U.duck.value = 0; const m = G.mode, frozen = G.menu && G.menu !== 'chat'; 
    if (m === 'title') { Intro.poster(dt); World.update(G.focus.x, G.focus.z, dt); }
    else if (m === 'intro') { Intro.update(dt); World.update(G.focus.x, G.focus.z, dt); Fell.update(dt); Fx.update(dt * (Intro.SHOTS ? 1 : 1)); }
    else if (m === 'fade') { Fx.update(dt); }
    else if (!frozen) {
      G.playT += dt; if (m === 'play' && G.menu !== 'chat') { G.time += dt / 430; if (G.time >= 1) { G.time -= 1; G.day++; UI.title(`روز ${fa(G.day)}`, 'یک شبِ دیگر هم دوام آوردی!'); G.save(); } }
      World.setTime(G.time); if (m === 'caught') Hunt.step(dt); else if (m !== 'end') Player.update(dt); People.update(dt); Giant.update(dt); if (m === 'monster') Hunt.update(dt); Build.update(dt); G.focus.x = Player.pos.x; G.focus.z = Player.pos.z; Fell.update(dt); Fx.update(dt); if (m !== 'caught') Player.camera(dt); World.update(G.focus.x, G.focus.z, dt); if (m === 'play') { goals(); if ((saveT += dt) > 15) { saveT = 0; G.save(); } }
    } else World.update(G.focus.x, G.focus.z, 0);
    lights(); UI.frame(dt); Snd.ambient(dt, G.night > .5, m === 'play' ? (Giant.state === 'chase' ? 1 : Giant.meter > .35 ? .7 : 0) : 0);
  }
  function loop(now) { requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; const dt = clamp(raw, .001, .05); adapt(raw); step(dt); R.render(scene, G.cam); }
  G.step = step; G.draw = () => R.render(scene, G.cam);

  /* ----- boot in small slices so the bar moves ----- */
  async function boot() {
    try { G.scary = localStorage.getItem(LOOK) === 'scary'; G.when = localStorage.getItem(WHEN) || 'any'; } catch { }
    if (G.touch) document.body.classList.add('touch'); const bar = $('loadbar').firstElementChild, tick = p => { bar.style.width = p + '%'; return new Promise(r => setTimeout(r, 16)); };
    try { R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { $('loadmsg').textContent = 'مرورگرت گرافیک سه‌بعدی را روشن نکرده است. با مرورگر دیگری امتحان کن.'; return; }
    G.renderer = R; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; G.cam = new THREE.PerspectiveCamera(60, 1, .08, 1100); await tick(20); World.init(); await tick(50); Fx.init(); Player.init(); await tick(62); People.init(); await tick(76); Giant.init(); await document.fonts?.load?.('40px Lalezar', 'خطر').catch(() => { }); Intro.build(); await tick(90);
    lamps = [0, 1, 2].map(() => { const l = new THREE.PointLight('#ffb45a', 0, 26, 1.4); scene.add(l); return l; }); pr = Math.min(devicePixelRatio || 1, G.touch ? 1.35 : 1.6); G.setQuality(1); addEventListener('resize', size); World.setTime(.655); UI.init(); step(.016); R.compile(scene, G.cam); await tick(100);
    $('loadmsg').textContent = `${fa(World.count() / 1000)} هزار درخت، یک غول، و تو با یک تبر!`; $('loadbar').hidden = true; $('menu').hidden = false; G.setScary(G.scary); G.setWhen(G.when); try { consider(JSON.parse(localStorage.getItem(KEY))); } catch { }
    $('btnStart').onclick = () => begin(true); $('btnContinue').onclick = () => { Snd.init(); $('title').hidden = true; Intro.wreck(); load(best); enter(false); G.relock(); }; $('btnHelp').onclick = () => { Snd.init(); UI.open('help'); }; $('btnSound').onclick = e => { Snd.init(); Snd.mute(!G.sound); e.currentTarget.textContent = 'صدا: ' + (G.sound ? 'روشن' : 'خاموش'); e.currentTarget.setAttribute('aria-pressed', G.sound); }; $('btnSkip').onclick = () => Intro.end(); addEventListener('pointerdown', () => Snd.init(), { once: true });
    AI.init(); cloud(); const hot = window.claude?.hot; hot?.snapshot?.(() => started ? { save: state() } : {}); const back = d => { if (!started) consider(d?.save); }; hot?.ready ? hot.ready(back) : back(hot?.data); last = performance.now(); requestAnimationFrame(loop);
  }
  if (window.THREE) boot();
}
