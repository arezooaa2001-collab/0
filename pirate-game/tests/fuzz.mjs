// Monkey test: thousands of random player actions (walk, jump, dig, fish, board, sail, fire, menus, interiors,
// teleports, weather, time, save/load), checking game invariants after every step.
// Usage: node tests/fuzz.mjs [steps=400] [seed=1]     (GAME_HTML=... to test another build; exits 1 on violations)
import { createRequire } from 'node:module'; import path from 'node:path';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const STEPS = +(process.argv[2] || 400), SEED = +(process.argv[3] || 1);
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, hasTouch: true });
const errors = []; page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
await page.goto('file://' + path.resolve(process.env.GAME_HTML || 'dist/pirate-treasure.html') + '?test=1');
while (!(await page.evaluate(() => window.__ready === true).catch(() => false))) await page.waitForTimeout(200);
const res = await page.evaluate(async ({ STEPS, SEED }) => {
  const g = window.__game; let s = SEED >>> 0 || 1; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  g.actions.newGame({ name: 'آزمون' }); g.noRender = true;
  for (let i = 0; i < 40; i++) g.update(0.05);
  if (g.mode === 'cutscene') { g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; g.mode = 'foot'; g.touch.setMode('foot'); }
  g.sys.progress?.skipTutorial?.(); g.ui.menus.close(); g.ui.dialog.close?.();
  const I = g.input; const log = []; const bad = []; let lockT = 0; const err0 = g.errCount || 0;
  const interiors = window.__INTERIOR_IDS || ['tavern', 'captain', 'museum', 'temple', 'cave_skull', 'cave_rock', 'cave_waterfall', 'cave_crystal'];
  const isls = g.islands.filter((i) => !i.hidden);
  const acts = {
    walk: () => { I.joy.x = rnd() * 2 - 1; I.joy.y = rnd() * 2 - 1; },
    stop: () => { I.joy.x = I.joy.y = 0; },
    run: () => I.press('run'), jump: () => I.press('jump'), sword: () => I.press('sword'), dig: () => I.press('dig'), dance: () => I.press('dance'),
    interact: () => I.press('interact'), fish: () => I.press('fish'), dive: () => I.press('dive'), cam: () => I.press('cam'),
    sail: () => I.press('sail'), anchor: () => I.press('anchor'), fireL: () => I.press('fireLeft'), fireR: () => I.press('fireRight'), disembark: () => I.press('disembark'),
    steer: () => { I.joy.x = rnd() * 2 - 1; I.joy.y = rnd(); },
    board: () => { if (g.mode === 'foot' && !g.inInterior) g.boardShip(true); },
    toIsland: () => { if (g.inInterior || g.mode !== 'foot') return; const isl = pick(isls); const sp = g.world.landingSpot(isl, isl.x + isl.r * 2, isl.z); g.player.setPos(sp.x, sp.y, sp.z, rnd() * 6); },
    toSea: () => { if (g.mode !== 'ship') return; const a = rnd() * 6.28, d = 200 + rnd() * 1800; g.ship.pos.x = Math.sin(a) * d; g.ship.pos.z = Math.cos(a) * d; },
    enter: () => { if (g.mode === 'foot' && !g.inInterior && !g.locks) g.enterInterior(pick(interiors), { x: g.player.pos.x, y: g.player.pos.y, z: g.player.pos.z }); },
    exit: () => { if (g.inInterior && !g.locks) g.exitInterior(); },
    hour: () => { g.sky.hour = rnd() * 24; },
    weather: () => g.weather.set(pick(['sunny', 'cloudy', 'foggy', 'rainy', 'storm']), rnd() < 0.5),
    menu: () => { g.ui.menus.open(pick(['pause', 'settings', 'inventory', 'quests', 'achievements', 'guide', 'crew', 'market', 'shipyard', 'daily', 'saveload'])); },
    closeMenu: () => { g.ui.menus.close(); g.ui.dialog?.close?.(); g.ui.map?.close?.(); },
    map: () => g.ui.map?.open?.(),
    save: () => { if (g.mode !== 'cutscene') g.save('fuzz'); },
    load: () => { if (g.mode !== 'cutscene' && !g.locks) g.load('fuzz'); },
    enemy: () => { if (g.mode === 'ship') g.sys.combat?.spawnEnemy?.('pirate', g.ship.pos.x + 60, g.ship.pos.z + 40); },
    gold: () => g.addGold?.(Math.floor(rnd() * 500)),
    // fun pack 2: start every activity now and then, press its buttons, and let save/load/menus cut in
    balloon: () => { const b = F?.balloon; if (g.mode !== 'foot' || g.inInterior || !b?.pad || b.state !== 'idle') return; g.player.setPos(b.pad.x, b.pad.y + 0.3, b.pad.z, 0); b.board(); },
    burner: () => I.press(rnd() < 0.7 ? 'burner' : 'vent'), bLand: () => I.press('bLand'),
    horse: () => { const H = F?.horses; const S = H && pick(H.list); if (g.mode !== 'foot' || g.inInterior || !S || H.ride) return; g.player.setPos(S.h.x + 1, S.h.y, S.h.z, 0); H.mount(S); },
    hBtn: () => I.press(pick(['gallop', 'hJump', 'hOff'])),
    camp: () => { if (g.mode !== 'foot' || g.inInterior) return; g.sky.hour = 21; for (let k = 0; k < 8; k++) { const isl = pick(isls); const sp = g.world.landingSpot(isl, isl.x + (rnd() - 0.5) * 900, isl.z + (rnd() - 0.5) * 900); if (g.world.surfaceAt(sp.x, sp.z, sp.y) === 'sand' && sp.y > 0.3) { g.player.setPos(sp.x, sp.y, sp.z, rnd() * 6); g.update(0.02); F?.camp?.light(); return; } } },
    campBtn: () => I.press(pick(['cook', 'story', 'sing', 'sleep', 'campOff'])),
    shanty: () => { if (g.mode === 'ship') I.press('shanty'); }, lane: () => F?.shanty?.tap(Math.floor(rnd() * 3)), shantyQuit: () => I.press('shantyQuit'),
    whale: () => { if (g.mode === 'ship') F?.whales?.spawn(true); },
    storm2: () => { if (g.mode !== 'ship') return; const s = g.ship.pos; g.weather.set('storm', true); F?.hazards?.spawnSpout(s.x + 25, s.z + 10); F?.hazards?.spawnWhirl(s.x + 30, s.z - 25); },
    oyster: () => { const b = pick(F?.pearls?.beds || []); const o = b && pick(b.list); if (g.mode !== 'foot' || g.inInterior || !o) return; g.player.setPos(o.x - 1, o.y + 0.6, o.z, 0); g.player.state = 'dive'; I.press('interact'); },
    wake: () => { if (g.mode !== 'ship') return; const s = g.ship; s.anchored = false; s.sailTarget = 1; s.speed = 10; F?.wakeboard?.start(); },
    wBtn: () => I.press(pick(['bJump', 'boardOff', 'wakeboard'])),
    back: () => window.onAndroidBack?.(),
  };
  const F = g.sys.fun; const FUN_MODES = (F?.parts || []).map((p) => p.mode).filter(Boolean);
  const names = Object.keys(acts);
  const finite = (v) => v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
  for (let step = 0; step < STEPS; step++) {
    const a = pick(names); const pp = g.player.pos; log.push(step + ':' + a + '@' + g.mode + (g.inInterior ? '/' + g.interior?.id : '') + ' ' + g.player.state + (g.locks ? ' L' + g.locks : '') + ' [' + [pp.x, pp.y, pp.z].map((x) => Math.round(x * 10) / 10).join(',') + ']');
    try { await acts[a](); } catch (e) { bad.push({ step, a, err: 'action threw: ' + (e && e.message) }); }
    const n = 4 + Math.floor(rnd() * 12);
    for (let i = 0; i < n; i++) { const was = finite(g.player.pos); const st = g.player.state; g.update(0.016 + rnd() * 0.034); if (was && !finite(g.player.pos)) log.push('  -> NaN during update ' + i + ' of step (state before ' + st + ', after ' + g.player.state + ', vy ' + g.player.vy + ', mode ' + g.mode + ', interior ' + (g.interior?.id || '-') + ')'); }
    if (rnd() < 0.3) for (const k of ['run', 'jump', 'sword', 'dig', 'dance', 'interact', 'fish', 'dive', 'sail', 'anchor', 'fireLeft', 'fireRight', 'disembark', 'cam', 'burner', 'vent', 'bLand', 'gallop', 'hJump', 'hOff', 'cook', 'story', 'sing', 'sleep', 'campOff', 'shanty', 'shantyQuit', 'bJump', 'boardOff', 'wakeboard']) I.release(k);
    // let interior transitions (async fades) settle now and then
    if (rnd() < 0.15) { await new Promise((r) => setTimeout(r, 30)); g.update(0.016); } // (one frame so whatever the fade finished is seen by the game)
    // ---- invariants ----
    const p = g.player.pos, sp = g.ship.pos; const v = [];
    if ((g.errCount || 0) > err0) v.push('update threw (errCount ' + g.errCount + ')');
    if (!finite(p)) v.push('player pos not finite'); if (!finite(sp)) v.push('ship pos not finite');
    if (!['foot', 'ship', 'interior', 'cutscene', 'title', ...FUN_MODES].includes(g.mode)) v.push('bad mode ' + g.mode);
    // a fun feature notices on its next running frame that another mode took over: judge only while the game runs
    // (an async fade, e.g. boarding the ship, may finish while a menu is open and the simulation stands still)
    const running = !g.ui.menus?.isOpen?.() && !g.ui.map?.isOpen && !g.paused;
    if (running) {
      if (FUN_MODES.includes(g.mode) && F.custom?.mode !== g.mode) v.push('fun mode without its feature: ' + g.mode);
      if (F?.camp?.on && !['camp', 'shanty', 'cutscene'].includes(g.mode)) v.push('campfire left burning in mode ' + g.mode);
      if (F?.balloon && (F.balloon.state === 'fly' || F.balloon.state === 'board') && !['balloon', 'cutscene'].includes(g.mode)) v.push('balloon flying without its pilot, mode ' + g.mode);
      if (F?.horses?.ride && !['horse', 'cutscene'].includes(g.mode)) v.push('horse ridden without its rider, mode ' + g.mode);
      if (F?.shanty?.active && !['shanty', 'cutscene'].includes(g.mode)) v.push('shanty overlay left open, mode ' + g.mode);
      if (F?.wakeboard?.on && !['board', 'cutscene'].includes(g.mode)) v.push('wakeboard still towed, mode ' + g.mode);
    }
    if (g.mode === 'foot' && !g.inInterior && finite(p)) { const h = g.terrain.heightAt(p.x, p.z); const w = g.ocean.heightAt(p.x, p.z); if (p.y < Math.min(h, w) - 3 && g.player.state !== 'dive') v.push(`player below ground/sea: y ${p.y.toFixed(1)} ground ${h.toFixed(1)} sea ${w.toFixed(1)} state ${g.player.state}`); if (Math.hypot(p.x, p.z) > 2500) v.push('player out of world'); }
    if (finite(sp) && Math.hypot(sp.x, sp.z) > 2500) v.push('ship out of world');
    if (g.locks < 0) v.push('locks < 0: ' + g.locks);
    // locks are held across real-time fades (setTimeout), so judge them in real seconds, not steps
    if (g.locks > 0) { if (!lockT) lockT = performance.now(); else if (performance.now() - lockT > 15000) { v.push('locks stuck > 15 s: ' + g.locks); lockT = 0; } } else lockT = 0;
    if (!Number.isFinite(g.state.gold) || g.state.gold < 0) v.push('gold invalid ' + g.state.gold);
    if (g.ship.hp != null && !Number.isFinite(g.ship.hp)) v.push('ship hp NaN');
    if (v.length) {
      bad.push({ step, a, v, last: log.slice(-12) });
      // recover so the run keeps testing other things (and does not report the same broken state 25 times)
      if (!finite(p) || !finite(sp)) { if (g.inInterior) await g.exitInterior(true); g.player.vy = 0; g.player.state = 'ground'; g.resetToPort(); }
      if (g.locks < 0) g.locks = 0;
    }
    if (bad.length > 25) break;
  }
  g.noRender = false; for (const k of [...I.held]) I.release(k); I.joy.x = I.joy.y = 0;
  return { steps: log.length, bad, mode: g.mode, gold: g.state.gold };
}, { STEPS, SEED });
console.log(JSON.stringify({ steps: res.steps, mode: res.mode, violations: res.bad.length }));
for (const b of res.bad.slice(0, 25)) console.log(JSON.stringify(b));
const uniq = [...new Set(errors)]; console.log('errors', uniq.length); for (const e of uniq.slice(0, 20)) console.log('  ', e);
await browser.close();
process.exit(res.bad.length || uniq.length ? 1 : 0);
