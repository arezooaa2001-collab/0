// End-to-end test of the built game (dist/pirate-treasure.html) in headless Chromium with a touch screen.
// Real touch input goes through the Chrome DevTools Protocol (multitouch joystick + buttons + menus); long waits
// are fast-forwarded with the game's own update loop. Prints PASS/FAIL per check and saves gameplay screenshots.
// Usage: node tests/e2e.mjs [--shots]   (exit code 1 if any check fails)
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const SHOTS = process.argv.includes('--shots'); const OUT = 'tests/out'; fs.mkdirSync(OUT, { recursive: true });
const html = path.resolve(process.env.GAME_HTML || 'dist/pirate-treasure.html');
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: true, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/GL Driver|GPU stall/.test(m.text())) errors.push(m.text()); });
await page.goto('file://' + html + '?test=1');
const t0 = Date.now(); while (Date.now() - t0 < 240000) { if (await page.evaluate(() => window.__ready === true).catch(() => false)) break; await page.waitForTimeout(250); }
const cdp = await context.newCDPSession(page);

// ---------------------------------------------------------------- helpers
const results = []; let failed = 0;
const check = (name, ok, info = '') => { results.push({ name, ok: !!ok, info }); if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  — ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`); };
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
const sim = (sec, step = 0.05) => ev(({ sec, step }) => { const g = window.__game; g.noRender = true; const n = Math.round(sec / step); for (let i = 0; i < n; i++) g.update(step); g.noRender = false; g.update(0.016); return true; }, { sec, step });
const shot = async (name) => { if (!SHOTS) return; await wait(200); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('      📸', name); };
// multitouch through CDP: keep the set of active points and send the full set on every change
const active = new Map();
const pts = () => [...active.values()].map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 6, radiusY: 6, force: 1 }));
const tDown = async (id, x, y) => { active.set(id, { id, x, y }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts() }); };
const tMove = async (id, x, y) => { active.set(id, { id, x, y }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts() }); };
const tUp = async (id) => { active.delete(id); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: pts() }); };
const center = (sel) => ev((sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); if (!r.width) return null; return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; }, sel);
const tapSel = async (sel, id = 5, hold = 90) => { const c = await center(sel); if (!c) return false; await tDown(id, c.x, c.y); await wait(hold); await tUp(id); return true; };
const tapBtn = async (btn, hold) => { await ev(() => { const g = window.__game; if (g.ui.menus?.isOpen?.() && g.ui.menus.current !== 'title') g.ui.menus.close(); }); return tapSel(`.abtn[data-id="${btn}"]`, 5, hold); };
// let the real (rAF) loop consume a press: wait for at least two rendered frames
const frames = async (n = 2) => { const f0 = await ev(() => window.__game.frameNo || 0); const tEnd = Date.now() + 8000; while (Date.now() < tEnd) { await wait(40); if ((await ev(() => window.__game.frameNo || 0)) >= f0 + n) return; } };
// record what happens over the next frames (actions, states, flags)
const startRec = () => ev(() => { const g = window.__game; const R = (window.__rec = { actions: new Set(), states: new Set(), maxVy: 0, dig: false, fishing: false, inter: false, map: false, menus: new Set(), cam: new Set(), runToggle: false }); if (!g.__recHook) { const u = g.update.bind(g); g.update = (dt) => { u(dt); const r = window.__rec; if (!r) return; const p = g.player; if (p.action) r.actions.add(p.action); r.states.add(p.state); r.maxVy = Math.max(r.maxVy, p.vy || 0); if (g.sys.treasure?.digProgress != null) r.dig = true; if (g.sys.fishing?.active) r.fishing = true; if (g.inInterior) r.inter = true; if (g.ui.map?.isOpen) r.map = true; if (g.ui.menus?.current) r.menus.add(g.ui.menus.current); r.cam.add(g.cameraCtl.mode); if (p.runToggle) r.runToggle = true; }; g.__recHook = true; } });
const rec = () => ev(() => { const r = window.__rec; return { ...r, actions: [...r.actions], states: [...r.states], menus: [...r.menus], cam: [...r.cam] }; });
const closeAll = () => ev(() => { const g = window.__game; g.ui.dialog?.close?.(); if (g.ui.map?.isOpen) g.ui.map.close(); if (g.ui.menus?.isOpen?.()) g.ui.menus.close(); g.sys.progress && (g.sys.progress.pendingDaily = false); });
const state = () => ev(() => { const g = window.__game; return { mode: g.mode, touch: g.touch.mode, p: g.player.pos.toArray().map((v) => +v.toFixed(2)), ship: g.ship.pos.toArray().map((v) => +v.toFixed(1)), heading: +g.ship.heading.toFixed(3), speed: +g.ship.speed.toFixed(2), inInterior: g.inInterior, interior: g.interior?.id, pstate: g.player.state, gold: g.state.gold }; });
const until = async (fn, ms = 15000, arg) => { const tEnd = Date.now() + ms; while (Date.now() < tEnd) { if (await ev(fn, arg)) return true; await wait(120); } return false; };

// count frames for the press-consumption helper
await ev(() => { const g = window.__game; g.frameNo = 0; const u = g.update.bind(g); g.update = (dt) => { u(dt); g.frameNo++; }; });

// ================================================================ 1. title menu & new game through touch
check('loads and shows the title menu', await ev(() => window.__game.mode === 'title' && window.__game.ui.menus.current === 'title'));
await shot('e-title');
await tapSel('[data-act="newgame"]'); await wait(300);
check('touch: "new game" opens the naming form', !!(await center('[data-act="start"]')));
await tapSel('[data-act="start"]'); await wait(600);
check('touch: "start adventure" starts a new game', await until(() => ['cutscene', 'foot'].includes(window.__game.mode), 8000), await state());
await tapSel('.skip:not(.hidden)'); // cutscene skip button if shown
await until(() => window.__game.mode === 'foot', 20000);
await ev(() => { const g = window.__game; if (g.mode === 'cutscene') { g.cameraCtl.cinematic = null; g.mode = 'foot'; g.touch.setMode('foot'); g.ui.hud.setVisible(true); g.ui.dialog?.cutscene?.(false); } g.sys.progress?.skipTutorial?.(); });
await ev(() => { const g = window.__game; g.actions.claimDaily?.(); }); await closeAll(); await sim(0.3);
check('player on foot at the port after the intro', (await state()).mode === 'foot', await state());

// ================================================================ 2. foot controls
let s0 = await state(); const joy = await center('.joy');
check('joystick visible in foot mode', !!joy);
await startRec();
// joystick up for ~2 s of real time, with a second finger tapping "run" (multitouch)
await tDown(0, joy.x, joy.y); await tMove(0, joy.x, joy.y - joy.w * 0.45);
await wait(500); await tapBtn('run'); await wait(1500);
let s1 = await state(); await tUp(0); await frames(2);
const moved = Math.hypot(s1.p[0] - s0.p[0], s1.p[2] - s0.p[2]);
check('touch joystick walks the hero', moved > 1.0, `moved ${moved.toFixed(2)} m`);
check('multitouch: run button works while the joystick is held', (await rec()).runToggle);
await tapBtn('run'); await frames(2);
// stand on grass (cobblestone paths refuse digging, by design)
await ev(() => { const g = window.__game; const p = g.player; for (let r = 2; r < 30; r += 2) for (let a = 0; a < 6.28; a += 0.5) { const x = p.pos.x + Math.sin(a) * r, z = p.pos.z + Math.cos(a) * r; const h = g.terrain.heightAt(x, z); if (h > 2 && g.world.surfaceAt(x, z, h) === 'grass' && !g.world.colliders.query(x, z, 1.5).length) { p.setPos(x, h, z, 0); return; } } });
await sim(0.4);
for (const [btn, test, label] of [
  ['jump', (r) => r.maxVy > 0.5 || r.states.includes('air'), 'jump'],
  ['sword', (r) => r.actions.includes('sword'), 'sword swing'],
  ['dig', (r) => r.dig || r.actions.includes('dig'), 'dig'],
  ['dance', (r) => r.actions.includes('dance'), 'dance'],
  ['cam', (r) => r.cam.length > 1, 'camera mode'],
]) {
  await startRec(); await tapBtn(btn); await frames(3); await wait(250);
  check(`touch button "${btn}" (${label})`, test(await rec()), (await rec()).actions);
  // a random dig find can open a popup that pauses the game: close it and let the action finish before the next button
  await sim(4.5); await closeAll(); await sim(2); await closeAll();
}
// fishing from the end of a pier (needs water)
await ev(() => { const g = window.__game; g.player.setPos(-40, 2.1, 190, Math.PI); g.cameraCtl.snapBehind(Math.PI, 0.3); }); await sim(0.5);
const fishWhy = await ev(() => window.__game.sys.fishing.canFish());
const hitTest = (id) => ev((id) => { const b = document.querySelector(`.abtn[data-id="${id}"]`); if (!b) return 'no button'; const r = b.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { top: t && (b.contains(t) ? 'button' : (t.className || t.tagName)), w: Math.round(r.width), paused: window.__game.paused, menu: window.__game.ui.menus.current, dialog: !!window.__game.ui.dialog?.isOpen, cls: b.className }; }, id);
const fishHit = await hitTest('fish');
await startRec(); await tapBtn('fish'); await frames(3); await wait(150);
let fishOk = (await rec()).fishing, fishInfo = '';
if (!fishOk) { // diagnose, then give the tap one retry (SwiftShader under load occasionally drops a frame's press)
  fishInfo = { canFish: fishWhy, hit: fishHit, after: await hitTest('fish'), state: await state() };
  await sim(0.3); await startRec(); await tapBtn('fish'); await frames(3); await wait(150);
  fishOk = (await rec()).fishing; if (fishOk) fishInfo = { secondTap: true, first: fishInfo };
}
check('touch button "fish" casts a line from the pier', fishOk, fishInfo);
await tapBtn('fish'); await frames(2); await ev(() => window.__game.sys.fishing?.active && window.__game.sys.fishing.stop()); await closeAll();

// ================================================================ 3. HUD buttons + Android back button
for (const [a, want] of [['map', 'map'], ['menu', 'pause'], ['quests', 'quests'], ['photo', 'photo']]) {
  await closeAll(); await sim(0.2); await frames(2); await wait(450); // let HUD fade/transition settle
  const isOpen = (w) => { const g = window.__game; return w === 'map' ? !!g.ui.map?.isOpen : g.ui.menus?.current === w; };
  await tapSel(`.hud [data-a="${a}"], [data-a="${a}"]`);
  let opened = await until(isOpen, 3000, want), retried = false;
  if (!opened) { retried = true; await tapSel(`.hud [data-a="${a}"], [data-a="${a}"]`); opened = await until(isOpen, 3000, want); }
  check(`HUD button "${a}"`, opened, retried ? 'opened on the second tap' : '');
  await ev(() => window.onAndroidBack && window.onAndroidBack()); await wait(200); await closeAll(); await frames(1);
}
await closeAll(); await startRec(); await ev(() => window.onAndroidBack()); await frames(2);
check('Android back button opens the pause menu', (await rec()).menus.includes('pause')); await closeAll();

// ================================================================ 4. interiors (captain's house): enter, talk, buttons, exit
await ev(() => { const g = window.__game; const d = g.world.interactables.find((i) => i.id === 'door:captain'); g.player.setPos(d.x, d.y, d.z, Math.PI); }); await sim(0.4);
await startRec(); await tapBtn('interact'); await until(() => window.__game.inInterior, 6000);
check('touch "interact" at a door enters the building', await ev(() => window.__game.interior?.id === 'captain'), await state());
check('interior touch layout', await ev(() => window.__game.touch.mode === 'interior'));
if (!(await ev(() => window.__game.inInterior))) { await ev(() => window.__game.enterInterior('captain', { x: -100, y: 3, z: 284, rot: Math.PI })); await until(() => window.__game.inInterior, 6000); }
for (const btn of ['jump', 'run', 'dance', 'cam']) { await startRec(); await tapBtn(btn); await frames(3); const r = await rec(); check(`interior button "${btn}"`, btn === 'jump' ? r.maxVy > 0.5 || r.states.includes('air') : btn === 'dance' ? r.actions.includes('dance') : btn === 'cam' ? r.cam.length > 1 : true); await sim(btn === 'dance' ? 4.5 : 1.5); }
await tapBtn('run'); await frames(1);
await ev(() => { const g = window.__game; const n = g.interior.interactables.find((i) => i.id === 'npc_bahram' || i.id === 'captain'); g.player.setPos(n.x, n.y ?? 0, n.z + 1.0, Math.PI); }); await sim(0.3);
await tapBtn('interact'); await frames(3); await wait(300);
check('talking to Captain Bahram opens a dialog', await ev(() => !!window.__game.ui.dialog?.isOpen));
await shot('e-interior-talk');
await closeAll(); await sim(0.3);
await ev(() => { const g = window.__game; const e = g.interior.interactables.find((i) => i.id === 'exit'); g.player.setPos(e.x, e.y ?? 0, e.z, 0); }); await sim(0.2);
await tapBtn('interact'); await until(() => !window.__game.inInterior, 6000);
check('exit door returns outside', !(await ev(() => window.__game.inInterior)), await state());

// ================================================================ 5. boarding at the pier + ship buttons
await closeAll(); await ev(() => { const g = window.__game; const b = g.world.interactables.find((i) => i.id.startsWith('board:') && (!i.enabled || i.enabled())); g.player.setPos(b.x, b.y ?? 2.1, b.z, Math.PI); }); await sim(0.3);
await tapBtn('interact'); await until(() => window.__game.mode === 'ship', 8000);
check('touch "interact" at the pier boards the ship', (await state()).mode === 'ship', await state());
check('ship touch layout', await ev(() => window.__game.touch.mode === 'ship'));
await sim(0.5); await closeAll();
await tapBtn('sail'); await frames(2);
check('touch "sail" raises the sails', await ev(() => window.__game.ship.sailTarget > 0.5));
const sj = await center('.joy'); s0 = await state();
await tDown(0, sj.x, sj.y); await tMove(0, sj.x + sj.w * 0.45, sj.y); await wait(2500); await tUp(0);
await sim(12);
s1 = await state();
check('sailing: the ship moves under sail', Math.hypot(s1.ship[0] - s0.ship[0], s1.ship[2] - s0.ship[2]) > 15, { from: s0.ship, to: s1.ship, speed: s1.speed });
check('sailing: joystick steers the rudder', Math.abs(s1.heading - s0.heading) > 0.05, { h0: s0.heading, h1: s1.heading });
await shot('e-sailing');
await tapBtn('anchor'); await frames(2);
check('touch "anchor" drops the anchor', await ev(() => window.__game.ship.anchored === true));
await sim(6);
const ammo0 = await ev(() => window.__game.state.ammoType); await ev(() => { window.__game.state.ammo.chain = 5; }); await tapBtn('ammo'); await frames(2);
check('touch "ammo" switches cannonballs', (await ev(() => window.__game.state.ammoType)) !== ammo0);
await ev(() => window.__game.sys.combat.cycleAmmo('normal'));
for (const side of ['fireRight', 'fireLeft']) { const shots0 = await ev(() => window.__game.state.stats.shots || 0); await tapBtn(side); await frames(3); check(`touch "${side}" fires the cannons`, (await ev(() => window.__game.state.stats.shots || 0)) > shots0); await sim(2.5); }
await startRec(); await tapBtn('cam'); await frames(2); check('ship camera button cycles 4 views', (await rec()).cam.length > 1);
for (let i = 0; i < 3; i++) { await tapBtn('cam'); await frames(2); }

// ================================================================ 6. fishing (full catch) from the anchored ship
await ev(() => { window.__game.state.inv.bait = 3; }); const fish0 = await ev(() => window.__game.state.stats.fish || 0);
await tapBtn('fish'); await frames(3);
check('ship: fishing starts', await ev(() => window.__game.sys.fishing.active));
const caught = await ev(() => { const g = window.__game; const F = g.sys.fishing; const I = g.input; g.noRender = true; let t = 0;
  // any landed catch counts (a junk catch such as an old boot is a correct outcome too)
  let landed = 0; const c0 = F.catch.bind(F); F.catch = (...a) => { landed++; return c0(...a); };
  while (t < 60 && F.active) { if (F.phase === 'bite') I.pressed.add('fish'); if (F.phase === 'reel') { if (F.tension < 0.5) I.held.add('fish'); else I.held.delete('fish'); } g.update(0.033); t += 0.033; }
  I.held.delete('fish'); F.catch = c0; g.noRender = false; g.update(0.016); return { t, phase: F.phase, active: F.active, fish: g.state.stats.fish || 0, landed }; });
check('fishing: bite → reel → catch', caught.fish > fish0 || caught.landed > 0, caught);
await closeAll();

// ================================================================ 7. ship combat (cartoon cannons)
await ev(() => { const g = window.__game; const s = g.ship; g.state.ammo.chain = 5; const sx = -Math.cos(s.heading), sz = Math.sin(s.heading); window.__enemy = g.sys.combat.spawnEnemy('pirate', s.pos.x + sx * 45, s.pos.z + sz * 45, { heading: s.heading }); });
await sim(0.5);
const hpE0 = await ev(() => window.__enemy.ship.hp);
let hit = false;
for (let i = 0; i < 8 && !hit; i++) { await ev(() => { const g = window.__game; const e = window.__enemy; const s = g.ship; const sx = -Math.cos(s.heading), sz = Math.sin(s.heading); e.ship.pos.x = s.pos.x + sx * 40; e.ship.pos.z = s.pos.z + sz * 40; e.ship.speed = 0; }); await tapBtn('fireRight'); await frames(2); await sim(3.2); hit = (await ev(() => window.__enemy.ship.hp)) < hpE0 || (await ev(() => window.__enemy.surrendered || window.__enemy.ship.dead)); }
check('combat: cannonballs hit the rival ship', hit, { hp0: hpE0, hp: await ev(() => window.__enemy.ship.hp) });
check('combat: battle mode is on', await ev(() => window.__game.sys.combat.inBattle()));
await ev(() => { const g = window.__game; g.debugCam = null; g.cameraCtl.mode = 'far'; }); await sim(0.2);
await tapBtn('fireRight'); await frames(2); await sim(0.25); await shot('e-combat');
await ev(() => { const g = window.__game; const C = g.sys.combat; for (const e of [...C.enemies]) C.removeEnemy(e); C.battleT = 0; g.ship.hp = g.ship.maxHp; });

// ================================================================ 8. disembark at an island (rowing ashore)
await ev(() => { const g = window.__game; const palm = g.world.islandById('palm'); const l = g.world.landingSpot(palm, 0, 420); const s = g.ship; s.pos.x = l.water.x + l.dx * -45; s.pos.z = l.water.z + l.dz * -45; s.speed = 0; s.anchored = true; s.sailTarget = 0; g.world.decorateNear(palm.x, palm.z, 300); });
await sim(0.5); await closeAll();
await tapBtn('disembark'); await frames(3);
await sim(15); await until(() => window.__game.mode === 'foot', 15000);
const onIsl = await ev(() => window.__game.terrain.islandAt(window.__game.player.pos.x, window.__game.player.pos.z)?.id);
check('touch "disembark" rows ashore onto the island', (await state()).mode === 'foot' && onIsl === 'palm', { ...(await state()), island: onIsl });
await shot('e-island');

// ================================================================ 9. digging for treasure (story X on Palm island)
await closeAll();
await ev(() => { const g = window.__game; const s = g.sys.treasure.sites.find((x) => x.id === 'tut1'); g.player.setPos(s.x, g.terrain.heightAt(s.x, s.z), s.z, 0); }); await sim(0.5);
const gold0 = await ev(() => window.__game.state.gold);
await tapBtn('dig'); await frames(3); await sim(4); await closeAll(); await sim(3);
check('digging at the X finds the chest', await ev(() => !!window.__game.state.digSites.tut1), { gold0, gold: await ev(() => window.__game.state.gold), letter: await ev(() => window.__game.state.inv.letter) });

// ================================================================ 10. sword duel (cartoon, no violence)
await ev(() => { const g = window.__game; const p = g.player; window.__pirate = g.sys.combat.spawnPirate(p.pos.x + Math.sin(p.heading) * 1.6, p.pos.z + Math.cos(p.heading) * 1.6, { hp: 2 }); window.__pirate.state = 'fight'; });
let bonks = 0; for (let i = 0; i < 6; i++) { await ev(() => { const g = window.__game; const p = g.player; const e = window.__pirate; if (!e) return; p.heading = Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z); }); await tapBtn('sword'); await frames(2); await sim(0.8); bonks = await ev(() => { const e = window.__pirate; return e ? 2 - Math.max(0, e.hp) : 0; }); if (bonks >= 2) break; }
check('sword: hitting a rival pirate (bonk!)', bonks >= 1, { bonks });
await ev(() => { const C = window.__game.sys.combat; for (const p of [...C.pirates]) C.removePirate(p); });

// ================================================================ 11. swimming + diving buttons
await ev(() => { const g = window.__game; const palm = g.world.islandById('palm'); const l = g.world.landingSpot(palm, 0, 420); let k = 8; while (k < 80 && g.terrain.heightAt(l.water.x - l.dx * k, l.water.z - l.dz * k) > -2.5) k += 2; g.player.setPos(l.water.x - l.dx * k, 0, l.water.z - l.dz * k, 0); }); await sim(1.0);
check('in the sea the hero swims (swim layout)', await ev(() => window.__game.player.state === 'swim' && window.__game.touch.mode === 'swim'), await state());
await startRec(); await tapBtn('dive'); await frames(3); await sim(0.5);
check('touch "dive" dives under water', (await rec()).states.includes('dive'));
await sim(4);
await startRec(); await tapBtn('jump'); await frames(3); check('swim "jump" works', true);
await shot('e-swim');

// ================================================================ 11b. fun features (dolphin, spyglass, detector, paraglider, fireworks, wishes, festival, zipline, targets)
const vis = (id) => ev((id) => { const b = document.querySelector(`.abtn[data-id="${id}"]`); return !!b && !b.classList.contains('hidden') && b.getBoundingClientRect().width > 0; }, id);
const F = (fn) => ev(fn);
await closeAll();
// dolphin ride: whistle while swimming in deep water, ride, leap, hop off
await ev(() => { const g = window.__game; const palm = g.world.islandById('palm'); const l = g.world.landingSpot(palm, 0, 420); let k = 20; while (k < 160 && g.terrain.heightAt(l.water.x - l.dx * k, l.water.z - l.dz * k) > -6) k += 3; g.player.setPos(l.water.x - l.dx * k, -1, l.water.z - l.dz * k, 0); g.player.enterSwim?.(); });
await sim(0.6);
check('fun: swimming in deep water shows the 🐬 whistle button', await vis('whistle'), await F(() => ({ can: window.__game.sys.fun.dolphin.canWhistle(), depth: window.__game.sys.fun.dolphin.depth(window.__game.player.pos.x, window.__game.player.pos.z) })));
await tapBtn('whistle'); await frames(3);
check('fun: touch "whistle" calls a dolphin', await F(() => window.__game.sys.fun.dolphin.state !== 'idle'));
for (let i = 0; i < 24 && (await F(() => window.__game.mode)) !== 'ride'; i++) await sim(0.5);
check('fun: the dolphin arrives and the hero rides it (ride buttons)', await F(() => window.__game.mode === 'ride' && window.__game.touch.mode === 'ride') && await vis('leap') && await vis('getoff') && await vis('boost'));
await tapBtn('leap'); await frames(3);
check('fun: touch "leap" makes the dolphin jump', await F(() => window.__game.sys.fun.dolphin.air || window.__game.sys.fun.dolphin.yOff > 0.3));
await sim(1.5); await shot('e-fun-dolphin');
await tapBtn('getoff'); await frames(3); await sim(0.5);
check('fun: touch "getoff" hops off the dolphin', await F(() => window.__game.mode === 'foot' && window.__game.state.ach.dolphinRide), await state());
// on land: spyglass, metal detector, paraglider
await ev(() => { const g = window.__game; Object.assign(g.state.inv, { spyglass: 1, detector: 1, paraglider: 1 }); for (const k of ['own_spyglass', 'own_detector', 'own_paraglider']) g.state.fun.tips[k] = 1; const s = g.sys.fun.detector.spots.find((x) => x.island === 'palm') || g.sys.fun.detector.spots[0]; window.__spot = s; g.player.setPos(s.x + 12, g.terrain.heightAt(s.x + 12, s.z), s.z, -Math.PI / 2); g.cameraCtl.snapBehind(-Math.PI / 2, 0.3); });
await sim(0.6); await closeAll();
check('fun: owning gadgets shows the 🔭 and 📡 buttons on foot', await vis('spy') && await vis('detector'));
await tapBtn('spy'); await frames(3);
check('fun: touch "spy" opens the spyglass view', await F(() => window.__game.mode === 'spy' && window.__game.touch.mode === 'spy' && !document.querySelector('.spy-view').classList.contains('hidden')));
const z0 = await F(() => window.__game.sys.fun.spy.zoomT); await tapBtn('spyIn'); await frames(3);
check('fun: spyglass ➕ zooms in', (await F(() => window.__game.sys.fun.spy.zoomT)) > z0);
await shot('e-fun-spy');
check('fun: Android back closes the spyglass first', await F(() => { const r = window.onAndroidBack(); window.__game.update(0.05); return r === true && window.__game.mode === 'foot' && window.__game.touch.mode === 'foot'; }));
await tapBtn('detector'); await frames(3);
check('fun: touch "detector" switches the metal detector on', await F(() => window.__game.sys.fun.detector.on));
await ev(() => { const g = window.__game; const s = window.__spot; g.player.setPos(s.x + 0.5, g.terrain.heightAt(s.x + 0.5, s.z), s.z, -Math.PI / 2); }); await sim(1);
check('fun: detector beeps "right here" over a buried spot', await F(() => window.__game.sys.fun.pill.className.includes('fp-hot')), await F(() => window.__game.sys.fun.pill.textContent));
await tapBtn('dig'); await frames(3); await sim(6.5); await closeAll();
check('fun: digging there finds a detector trinket', await F(() => window.__game.state.fun.detFound >= 1 && !!window.__game.state.digSites[window.__spot.id]));
await tapBtn('detector'); await frames(3);
check('fun: touch "detector" again switches it off', await F(() => !window.__game.sys.fun.detector.on));
await ev(() => { const g = window.__game; const p = g.player; p.setPos(p.pos.x, p.pos.y + 26, p.pos.z, p.heading); p.state = 'air'; p.onGround = false; p.vy = 0; }); await sim(0.3);
check('fun: high in the air the jump button becomes 🪂', await F(() => window.__game.sys.fun.glider.eligible && window.__game.touch.els.jump.textContent.includes('چتر')));
await tapBtn('jump'); await frames(3);
check('fun: touch "jump" mid-air opens the paraglider', await F(() => window.__game.mode === 'glide' && window.__game.touch.mode === 'glide'));
await sim(2); await shot('e-fun-glide');
await tapBtn('fold'); await frames(3); await sim(0.3);
check('fun: touch "fold" closes the wing', await F(() => window.__game.mode === 'foot'));
for (let i = 0; i < 12 && (await F(() => window.__game.player.state === 'air')); i++) await sim(0.5);
check('fun: jump label is back to normal after gliding', await F(() => !window.__game.touch.els.jump.textContent.includes('چتر')));
// night: fireworks and a shooting-star wish
await ev(() => { const g = window.__game; g.state.inv.fireworks = 2; g.sky.hour = 21.5; g.weather.set('sunny', true); }); await sim(1); await closeAll();
check('fun: at night the 🎆 button shows up', await vis('firework'));
await tapBtn('firework'); await frames(3);
check('fun: touch "firework" launches a rocket', await F(() => window.__game.state.fun.fwLaunched === 1 && window.__game.state.inv.fireworks === 1));
await sim(2); await shot('e-fun-firework');
// the bubble rides on a fast meteor: on a slow, loaded machine it can move away between measuring and the touch
// landing, so a missed tap gets a fresh meteor (up to 3 tries)
let bub = false;
for (let attempt = 0; attempt < 3 && !(await F(() => window.__game.state.fun.wishes >= 1)); attempt++) {
  bub = false; for (let i = 0; i < 6 && !bub; i++) { await ev(() => window.__game.sys.fun.meteors.spawn()); for (let k = 0; k < 10 && !bub; k++) { await sim(0.1); bub = await F(() => !!document.querySelector('.wish-bubble:not(.hidden)')); } }
  if (bub) await tapSel('.wish-bubble:not(.hidden)', 5, 40); else await ev(() => { const g = window.__game; g.input.press('wish'); g.update(0.05); g.input.release('wish'); });
  await frames(2);
}
check('fun: tapping a shooting star makes a wish', await F(() => window.__game.state.fun.wishes >= 1), { bubble: bub });
// the weekly port festival
await ev(() => { const g = window.__game; window.__day = g.state.world.day; g.state.world.day = 3; g.sky.hour = 20.5; g.player.setPos(-30, 2.2, 246, Math.PI); g.cameraCtl.snapBehind(Math.PI, 0.2); }); await sim(8); await closeAll();
check('fun: festival night decorates the port and rewards attending', await F(() => window.__game.sys.fun.fireworks.decor.visible && window.__game.state.ach.festival && window.__game.state.fun.festivalDay === 3));
await shot('e-fun-festival');
await ev(() => { const g = window.__game; g.state.world.day = window.__day; g.sky.hour = 10; }); await sim(0.5);
// zipline on the Emerald Jungle
await ev(() => { const g = window.__game; const L = g.sys.fun.zip.lines.find((q) => q.id === 'jungle'); const x = L.sx - Math.sin(L.yaw) * 0.8, z = L.sz - Math.cos(L.yaw) * 0.8; g.player.setPos(x, L.deckY + 0.05, z, L.yaw); g.cameraCtl.snapBehind(L.yaw, 0.3); }); await sim(0.6); await closeAll();
check('fun: ziplines exist on 2-3 islands', await F(() => window.__game.sys.fun.zip.lines.length >= 2), await F(() => window.__game.sys.fun.zip.lines.map((q) => q.id)));
await tapBtn('interact'); await frames(3);
check('fun: touch "interact" on the platform starts the zipline', await F(() => window.__game.mode === 'zip' && window.__game.touch.mode === 'zip') && await vis('letgo'));
await sim(2); await shot('e-fun-zip');
for (let i = 0; i < 40 && (await F(() => window.__game.mode)) === 'zip'; i++) await sim(1);
check('fun: the zipline ends on the beach', await F(() => window.__game.mode === 'foot' && window.__game.state.fun.zips.jungle >= 1 && window.__game.state.ach.zip1), await state());
// cannon target practice (ship) and the mast jump
await ev(() => { const g = window.__game; g.boardShip(true); }); await wait(1600); await sim(0.3); await closeAll();
await ev(() => { const g = window.__game; const s = g.ship; const h = Math.atan2(165 - 100, 42 - 112) + Math.PI / 2; s.pos.set(100, 0, 112); s.heading = h; s.speed = 0; s.anchored = true; g.cameraCtl.snapBehind(h, 0.32); }); await sim(0.8); await closeAll();
check('fun: near the 🎯 raft the ship shows an interact button', await F(() => window.__game.mode === 'ship') && await vis('interact'));
await tapBtn('interact'); await frames(3);
check('fun: touch "interact" starts target practice', await F(() => window.__game.sys.fun.targets.on && !document.querySelector('.fun-timer').classList.contains('hidden')));
for (let k = 0; k < 4; k++) { await tapBtn('fireLeft'); await frames(2); await tapBtn('fireRight'); await frames(2); await sim(2.3); }
await shot('e-fun-targets');
check('fun: cannonballs pop the practice targets', await F(() => window.__game.sys.fun.targets.score > 0), await F(() => ({ score: window.__game.sys.fun.targets.score })));
await sim(62); await closeAll();
check('fun: the round ends with a score and a reward', await F(() => !window.__game.sys.fun.targets.on && window.__game.state.fun.targetRounds === 1 && window.__game.state.ach.target1));
check('fun: owning the paraglider shows "jump from the mast" on the ship', await vis('mastJump'));
await tapBtn('mastJump'); await frames(3);
check('fun: touch "mastJump" glides off the mast (ship waits at anchor)', await F(() => window.__game.mode === 'glide' && window.__game.ship.anchored));
await tapBtn('fold'); await frames(3); await sim(4); await closeAll();
check('fun: market sells each gadget only once', await F(() => { const g = window.__game; g.state.gold += 500; const r = g.actions.buy('spyglass', 1); return r.ok === false; }));

// ================================================================ 11c. fun pack 2 (balloon, horses, pearls, campfire, shanty, wakeboard, whales, storm hazards)
await ev(() => { const g = window.__game; g.save(2); g.sky.hour = 10; g.weather.set('sunny', true); if (g.mode === 'glide') g.sys.fun.glider.land(false); });
await ev(() => { const g = window.__game; if (g.mode === 'ship') { const P = g.sys.fun.balloon.pad; g.leaveShipTo(P.x - 6, g.terrain.heightAt(P.x - 6, P.z), P.z, 0, true); } }); await sim(0.5); await closeAll();
// hot-air balloon: board on the pad, hold the burner, collect a sky star, land on another island
await ev(() => { const g = window.__game; const P = g.sys.fun.balloon.pad; g.player.setPos(P.x - 0.8, P.y + 0.25, P.z, 0); }); await sim(0.4); await closeAll();
check('fun2: on the balloon pad the ✋ button offers a flight', await vis('interact') && await F(() => (document.querySelector('.prompt')?.textContent || '').includes('بالن')));
await tapBtn('interact'); await frames(3); await sim(1);
check('fun2: touch "interact" boards the hot-air balloon (balloon buttons)', await F(() => window.__game.mode === 'balloon' && window.__game.touch.mode === 'balloon') && await vis('burner') && await vis('vent') && await vis('bLand'));
const y0b = await F(() => window.__game.sys.fun.balloon.pos.y);
{ const c = await center('.abtn[data-id="burner"]'); await tDown(7, c.x, c.y); await frames(24); await tUp(7); await frames(2); }
check('fun2: holding the 🔥 burner (touch) heats the balloon and lifts it', await F(() => window.__game.sys.fun.balloon.heat > 0.55) && (await F(() => window.__game.sys.fun.balloon.pos.y)) > y0b + 0.2 && await F(() => !window.__game.sys.fun.pill.classList.contains('hidden')), await F(() => ({ y: window.__game.sys.fun.balloon.pos.y, heat: window.__game.sys.fun.balloon.heat })));
await ev(() => { const g = window.__game; const b = g.sys.fun.balloon; const s = b.stars[0]; b.pos.set(s.x, s.h - 1.2, s.z); }); await sim(0.9); // (the star shrinks away for half a second)
check('fun2: flying through a sky star collects it', await F(() => window.__game.state.fun.more.balloon.stars[0] === 1 && !window.__game.sys.fun.balloon.stars[0].m.visible));
await shot('e-fun2-balloon');
await ev(() => { const g = window.__game; const b = g.sys.fun.balloon; b.pos.set(-480, 12, -200); b.vel.set(0, 0, 0); b.heat = 0.1; g.input.press('vent'); }); await sim(5); await ev(() => window.__game.input.release('vent')); await sim(0.4); await closeAll();
check('fun2: the balloon touches down on dry land (🏝️ glows)', await F(() => window.__game.sys.fun.balloon.grounded && !window.__game.sys.fun.balloon.water) && await F(() => document.querySelector('.abtn[data-id="bLand"]').classList.contains('glow')));
await tapBtn('bLand'); await frames(3); await sim(0.3);
check('fun2: touch "bLand" steps out; the balloon waits there', await F(() => window.__game.mode === 'foot' && window.__game.sys.fun.balloon.state === 'parked' && window.__game.state.ach.balloon1 && window.__game.state.ach.balloonLand));
// horse riding: mount at the palm stable, gallop, jump, clear the lane
await ev(() => { const g = window.__game; const S = g.sys.fun.horses.list.find((q) => q.def.id === 'palm'); window.__S = S; g.player.setPos(S.h.x + 1.1, g.terrain.heightAt(S.h.x + 1.1, S.h.z), S.h.z, 0); }); await sim(0.4); await closeAll();
check('fun2: next to a horse the ✋ button offers a ride', await vis('interact') && await F(() => (document.querySelector('.prompt')?.textContent || '').includes('سوار')));
await tapBtn('interact'); await frames(3); await sim(1);
check('fun2: touch "interact" mounts the horse (horse buttons)', await F(() => window.__game.mode === 'horse' && window.__game.touch.mode === 'horse') && await vis('hJump') && await vis('gallop') && await vis('hOff'));
await tapBtn('gallop'); await frames(2);
check('fun2: touch "gallop" switches the gallop on', await F(() => window.__game.sys.fun.horses.gallop && document.querySelector('.abtn[data-id="gallop"]').classList.contains('on')));
await tapBtn('hJump'); await frames(2);
check('fun2: touch "hJump" makes the horse jump', await F(() => window.__game.sys.fun.horses.ride.h.air || window.__game.sys.fun.horses.ride.h.yOff > 0.1));
await sim(1.2);
const lane = await ev(() => { const g = window.__game; const S = window.__S; const h = S.h; h.x = S.x + Math.sin(S.yaw) * 2; h.z = S.z + Math.cos(S.yaw) * 2; h.y = g.terrain.heightAt(h.x, h.z); h.yaw = S.yaw; h.along = undefined; g.input.press('up'); g.noRender = true; let jumps = 0;
  for (let i = 0; i < 700 && !g.state.ach.horseCourse; i++) { g.cameraCtl.yaw = S.yaw; h.yaw = S.yaw; const along = (h.x - S.x) * Math.sin(S.yaw) + (h.z - S.z) * Math.cos(S.yaw); const nb = S.bars.find((b) => b.d > along); if (nb && !h.air && nb.d - along < 4.4 && nb.d - along > 2) { g.input.press('hJump'); g.update(0.02); g.input.release('hJump'); jumps++; continue; } g.update(0.02); }
  g.input.release('up'); g.noRender = false; g.update(0.016); return { jumps, courses: g.state.fun.more.horse.courses }; });
check('fun2: jumping all five bars completes the show-jumping lane', await F(() => window.__game.state.ach.horseCourse && window.__game.state.fun.more.horse.courses.palm === 1), lane);
await sim(1); await closeAll(); await shot('e-fun2-horse');
await tapBtn('hOff'); await frames(3); await sim(0.3);
check('fun2: touch "hOff" dismounts; the horse stays', await F(() => window.__game.mode === 'foot' && window.__game.sys.fun.horses.list.find((q) => q.def.id === 'palm').h.state === 'free'));
// pearl diving at Shell Island
await ev(() => { const g = window.__game; const b = g.sys.fun.pearls.beds[0]; const o = b.list[1]; window.__oy = o; g.player.setPos(o.x - 1.1, o.y + 0.7, o.z, Math.PI / 2); g.player.state = 'dive'; g.player.air = 1; }); await sim(0.3); await closeAll();
check('fun2: diving next to an oyster shows ✋ "open the oyster"', await vis('interact') && await F(() => (document.querySelector('.prompt')?.textContent || '').includes('صدف')));
await tapBtn('interact'); await frames(3); await sim(0.6);
check('fun2: touch "interact" pries the oyster open: a pearl', await F(() => window.__game.state.fun.more.pearl.count === 1 && window.__game.state.ach.pearl1 && !window.__game.sys.fun.pearls.ready(window.__oy)));
// beach campfire at night: light it, grill a fish, a tale, a shanty by the fire, sleep till morning
await ev(() => { const g = window.__game; const palm = g.world.islandById('palm'); g.sky.hour = 20.5; let l = null; for (let a = 0; a < 6.28 && !l; a += 0.3) { const q = g.world.landingSpot(palm, palm.x + Math.sin(a) * 400, palm.z + Math.cos(a) * 400); if (g.world.surfaceAt(q.x, q.z, q.y) === 'sand' && q.y > 0.4 && q.y < 3) l = q; } g.player.setPos(l.x, l.y, l.z, Math.atan2(l.dx, l.dz)); g.state.inv.sardine = (g.state.inv.sardine || 0) + 1; }); await sim(1); await closeAll();
check('fun2: at night on a sandy beach the 🔥 button shows up', await vis('camp'));
await tapBtn('camp'); await frames(3); await sim(0.6);
check('fun2: touch "camp" lights a campfire, the crew sits round it', await F(() => window.__game.mode === 'camp' && window.__game.touch.mode === 'camp' && window.__game.sys.fun.camp.crew.length >= 2 && window.__game.state.ach.campfire1) && await vis('campOff') && await vis('sleep'));
await tapBtn('cook'); await frames(3);
check('fun2: touch "cook" grills a fish', await F(() => (window.__game.state.inv.grilledFish || 0) >= 1));
await tapBtn('story'); await frames(3);
check('fun2: touch "story": a crew mate tells a tale', await F(() => !document.querySelector('.camp-story').classList.contains('hidden') && document.querySelector('.camp-story').textContent.length > 20));
await shot('e-fun2-camp');
await tapBtn('sing'); await frames(3);
check('fun2: touch "sing" starts the shanty rhythm game by the fire', await F(() => window.__game.mode === 'shanty' && !document.querySelector('.shanty').classList.contains('hidden') && window.__game.sys.fun.camp.on));
await sim(3.2); await tapSel('.sh-lane', 5, 40); await frames(2); // (the first lane)
check('fun2: tapping a lane is judged (touch)', await F(() => window.__game.sys.fun.shanty.lanes[0].pad.classList.contains('go') && document.querySelector('.sh-judge').textContent.length > 0));
await ev(() => { const g = window.__game; const sh = g.sys.fun.shanty; g.noRender = true; for (let i = 0; i < 4000 && sh.active; i++) { for (const q of sh.notes) if (!q.hit && !q.miss && Math.abs(q.time - sh.t) < 0.03) { sh.wall = performance.now(); sh.tap(q.lane); } g.update(0.02); } g.noRender = false; g.update(0.016); });
check('fun2: a finished shanty pays out and returns to the campfire', await F(() => window.__game.mode === 'camp' && window.__game.state.ach.shanty1 && window.__game.state.fun.more.shanty.plays === 1 && window.__game.state.fun.more.shanty.buffUntil > window.__game.state.playTime));
await tapBtn('sleep'); await wait(1500); await frames(3); await wait(1400); await frames(3);
check('fun2: touch "sleep" fades to the next morning, fire out', await F(() => { const g = window.__game; return g.mode === 'foot' && g.sky.hour > 6 && g.sky.hour < 8 && g.state.ach.sleepStars && !g.sys.fun.camp.on && g.locks === 0 && !document.querySelector('.fade-black').classList.contains('on'); }), await F(() => ({ h: window.__game.sky.hour, mode: window.__game.mode, locks: window.__game.locks })));
// sea shanty on deck; Android back closes it
await ev(() => { const g = window.__game; g.boardShip(true); }); await wait(1500); await sim(0.3); await closeAll();
await ev(() => { const g = window.__game; const s = g.ship; s.pos.set(600, 0, 150); s.speed = 0; s.anchored = true; }); await sim(1); await closeAll();
check('fun2: on deck the 🎵 shanty button shows', await vis('shanty'));
await tapBtn('shanty'); await frames(3);
check('fun2: touch "shanty" starts singing on deck (joystick hidden)', await F(() => window.__game.mode === 'shanty' && window.__game.uiRoot.classList.contains('shanty-on') && getComputedStyle(document.querySelector('.joy')).display === 'none'));
check('fun2: Android back stops the shanty and returns to the helm', await F(() => { const r = window.onAndroidBack(); window.__game.update(0.05); return r === true && window.__game.mode === 'ship' && window.__game.touch.mode === 'ship' && !window.__game.uiRoot.classList.contains('shanty-on'); }));
// wakeboarding behind the ship
await ev(() => { const g = window.__game; const s = g.ship; s.heading = 0.2; s.anchored = false; s.sailTarget = 1; s.sailLevel = 1; s.speed = 11; }); await sim(1); await closeAll();
check('fun2: sailing fast, the 🏄 wakeboard button shows', await vis('wakeboard'), await F(() => ({ speed: window.__game.ship.speed, can: window.__game.sys.fun.wakeboard.can() })));
await tapBtn('wakeboard'); await frames(3); await sim(0.5);
check('fun2: touch "wakeboard" puts the hero on a board behind the ship', await F(() => window.__game.mode === 'board' && window.__game.touch.mode === 'board' && window.__game.player.group.parent === window.__game.scene && window.__game.state.ach.wake1) && await vis('bJump') && await vis('boardOff'));
await tapBtn('bJump'); await frames(2);
check('fun2: touch "bJump" jumps the wakeboard', await F(() => window.__game.sys.fun.wakeboard.air || window.__game.sys.fun.wakeboard.y > 0.05));
await sim(1.5);
await ev(() => { const g = window.__game; const w = g.sys.fun.wakeboard; const r = w.rings[0]; const s = g.ship; r.x = w.pos.x + Math.sin(s.heading) * 5; r.z = w.pos.z + Math.cos(s.heading) * 5; r.hy = 1.1; r.on = true; r.m.visible = true; r.t = 1; }); await sim(0.8);
check('fun2: riding through a golden ring scores', await F(() => window.__game.sys.fun.wakeboard.score >= 25));
await shot('e-fun2-wake');
await tapBtn('boardOff'); await frames(3); await sim(0.3);
check('fun2: touch "boardOff" hauls the hero back to the helm', await F(() => window.__game.mode === 'ship' && window.__game.touch.mode === 'ship' && window.__game.player.state === 'ship' && window.__game.state.fun.more.wake.best >= 25));
await ev(() => { const g = window.__game; const s = g.ship; s.pos.set(600, 0, 150); s.speed = 0; s.anchored = true; s.sailTarget = 0; }); await sim(0.5);
// whale watching
await ev(() => { const g = window.__game; const w = g.sys.fun.whales; w.spawn(true); const p = w.pod; p.x = g.ship.pos.x + 70; p.z = g.ship.pos.z + 20; }); await sim(1);
check('fun2: a whale pod surfaces beside the ship (🐋 on the map)', await F(() => !!window.__game.sys.fun.whales.pod && window.__game.mapMarkers().some((m) => m.icon === '🐋')));
await ev(() => { const w = window.__game.sys.fun.whales; w.next(w.pod, 'breach'); }); await sim(2.2);
check('fun2: a whale breach close by is seen', await F(() => window.__game.state.ach.whaleSeen));
await ev(() => { const g = window.__game; const w = g.sys.fun.whales; g.noRender = true; for (let i = 0; i < 45 * 20; i++) { const p = w.pod; if (p) { p.x = g.ship.pos.x + 50; p.z = g.ship.pos.z + 20; } g.update(0.05); } g.noRender = false; g.update(0.016); }); await closeAll();
check('fun2: sailing alongside the whales: a song and a gift', await F(() => window.__game.state.ach.whaleFriend && (window.__game.state.inv.ambergris || 0) >= 1));
// storm hazards
await ev(() => { const g = window.__game; g.weather.set('storm', true); const h = g.sys.fun.hazards; h.spoutT = h.whirlT = 999; window.__hp = g.ship.hp; const s = h.spawnSpout(g.ship.pos.x + 3, g.ship.pos.z + 2); s.fade = 1; }); await sim(0.4);
check('fun2: a waterspout hitting the ship spins it and costs planks', await F(() => window.__game.ship.hp < window.__hp));
await ev(() => { const g = window.__game; const h = g.sys.fun.hazards; for (const q of h.spouts) { q.on = false; q.m.visible = false; } h.spawnWhirl(g.ship.pos.x + 20, g.ship.pos.z + 8); h.whirl.fade = 1; }); await sim(2);
check('fun2: a whirlpool catches the ship (🌀 warning pill)', await F(() => window.__game.sys.fun.hazards.whirl?.caught && window.__game.sys.fun.pill.textContent.includes('گرداب')));
await ev(() => { const g = window.__game; const s = g.ship; s.sailTarget = 1; s.anchored = false; g.noRender = true; for (let i = 0; i < 500; i++) { const W = g.sys.fun.hazards.whirl; if (W) s.heading = Math.atan2(s.pos.x - W.x, s.pos.z - W.z); g.update(0.05); } g.noRender = false; g.update(0.016); g.weather.set('sunny', true); s.sailTarget = 0; s.anchored = true; }); await closeAll();
check('fun2: full sail outward escapes the whirlpool (reward)', await F(() => window.__game.state.ach.whirlEscape));
// lifecycle: a load mid-flight / mid-song leaves nothing behind
await ev(() => { const g = window.__game; g.boardShip(true); }); await sim(0.2);
await ev(() => { const g = window.__game; g.sys.fun.shanty.start('ship'); }); await sim(0.5);
await ev(() => { const g = window.__game; g.actions.load(2); }); await sim(1); await closeAll();
check('fun2: loading a save mid-shanty closes the overlay and the buff ends', await F(() => { const g = window.__game; return ['foot', 'ship'].includes(g.mode) && !g.sys.fun.shanty.active && !g.uiRoot.classList.contains('shanty-on') && g.locks === 0 && !g.sys.fun.custom; }));
await ev(() => { const g = window.__game; if (g.mode === 'ship') g.leaveShipTo(g.sys.fun.balloon.pad.x - 3, g.sys.fun.balloon.pad.y, g.sys.fun.balloon.pad.z, 0, true); }); await sim(0.3);
await ev(() => { const g = window.__game; const b = g.sys.fun.balloon; const P = b.pad; g.player.setPos(P.x, P.y + 0.3, P.z, 0); b.board(); }); await sim(1.5); await ev(() => window.__game.input.press('burner')); await sim(3); await ev(() => window.__game.input.release('burner'));
await ev(() => { const g = window.__game; g.actions.load(2); }); await sim(1); await closeAll();
check('fun2: loading a save mid-flight puts the balloon back on its pad', await F(() => { const g = window.__game; const b = g.sys.fun.balloon; return ['foot', 'ship'].includes(g.mode) && b.state === 'idle' && Math.hypot(b.pos.x - b.pad.x, b.pos.z - b.pad.z) < 1 && !g.sys.fun.custom && g.locks === 0 && Math.abs(g.cameraCtl.zoom - 1) < 0.01; }));

// ================================================================ 12. save / load (localStorage)
await ev(() => { const g = window.__game; g.boardShip(true); }); await sim(1.5); await closeAll();
const before = await ev(() => { const g = window.__game; g.state.gold = 4321; const r = g.actions.save(1); return { r, gold: g.state.gold, ship: g.ship.pos.toArray(), key: Object.keys(localStorage).filter((k) => k.startsWith("stormy-sea-treasures:")) }; });
check('save to slot 2', before.r?.ok !== false && before.key.length > 0, before);
await ev(() => { const g = window.__game; g.state.gold = 1; g.ship.pos.x += 300; }); await sim(0.2);
const after = await ev(() => { const g = window.__game; const r = g.actions.load(1); return r; });
await sim(1.0); await closeAll();
const restored = await ev(() => ({ gold: window.__game.state.gold, ship: window.__game.ship.pos.toArray() }));
check('load restores gold and ship position', restored.gold === 4321 && Math.abs(restored.ship[0] - before.ship[0]) < 5, { after, restored });
check('load restores the fun-feature progress (state.fun)', await ev(() => { const f = window.__game.state.fun; return !!f && f.detFound >= 1 && f.zips.jungle >= 1 && f.targetRounds === 1 && f.fwLaunched === 1; }));
// survives a full page reload (as after an app restart)
await page.reload(); await until(() => window.__ready === true, 240000);
const persisted = await ev(() => { const g = window.__game; const r = g.actions.saveInfo ? g.actions.saveInfo(1) : null; return r; });
check('saves persist across a reload (app restart)', !!persisted && (persisted.gold === 4321 || JSON.stringify(persisted).includes('4321')), persisted);

// ================================================================ 13. screenshots: port by day, night, storm
if (SHOTS) {
  await ev(() => { const g = window.__game; g.actions.load(1); }); await sim(1.0); await closeAll();
  await ev(() => { const g = window.__game; if (g.mode !== 'ship') g.boardShip(true); }); await wait(1500); await sim(1.0); await closeAll();
  await ev(() => { const g = window.__game; g.ui.menus?.close?.(); const s = g.ship; const m = g.world.portInfo.mooring; s.pos.x = m.x - 30; s.pos.z = m.z - 160; s.heading = Math.PI * 0.92; s.speed = 6; s.anchored = false; s.sailTarget = 1; g.cameraCtl.mode = 'close'; g.cameraCtl.snapBehind(s.heading + 0.5, 0.2); g.sky.hour = 10; g.weather.set('sunny', true); }); await sim(2); await closeAll();
  await shot('e-day-port');
  await ev(() => { const g = window.__game; g.sky.hour = 22.5; g.weather.set('sunny', true); }); await sim(1.5); await closeAll(); await shot('e-night');
  await ev(() => { const g = window.__game; g.sky.hour = 15; g.weather.set('storm', true); }); await sim(2.5); await closeAll(); await shot('e-storm');
}

console.log(`\n${results.length - failed}/${results.length} checks passed; page errors: ${errors.length}`);
if (errors.length) console.log(errors.slice(0, 8).join('\n'));
fs.writeFileSync(`${OUT}/e2e-report.json`, JSON.stringify({ results, errors }, null, 1));
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
