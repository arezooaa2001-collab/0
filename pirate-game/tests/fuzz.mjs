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
  };
  const names = Object.keys(acts);
  const finite = (v) => v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
  for (let step = 0; step < STEPS; step++) {
    const a = pick(names); const pp = g.player.pos; log.push(step + ':' + a + '@' + g.mode + (g.inInterior ? '/' + g.interior?.id : '') + ' ' + g.player.state + (g.locks ? ' L' + g.locks : '') + ' [' + [pp.x, pp.y, pp.z].map((x) => Math.round(x * 10) / 10).join(',') + ']');
    try { await acts[a](); } catch (e) { bad.push({ step, a, err: 'action threw: ' + (e && e.message) }); }
    const n = 4 + Math.floor(rnd() * 12);
    for (let i = 0; i < n; i++) { const was = finite(g.player.pos); const st = g.player.state; g.update(0.016 + rnd() * 0.034); if (was && !finite(g.player.pos)) log.push('  -> NaN during update ' + i + ' of step (state before ' + st + ', after ' + g.player.state + ', vy ' + g.player.vy + ', mode ' + g.mode + ', interior ' + (g.interior?.id || '-') + ')'); }
    if (rnd() < 0.3) for (const k of ['run', 'jump', 'sword', 'dig', 'dance', 'interact', 'fish', 'dive', 'sail', 'anchor', 'fireLeft', 'fireRight', 'disembark', 'cam']) I.release(k);
    // let interior transitions (async fades) settle now and then
    if (rnd() < 0.15) await new Promise((r) => setTimeout(r, 30));
    // ---- invariants ----
    const p = g.player.pos, sp = g.ship.pos; const v = [];
    if ((g.errCount || 0) > err0) v.push('update threw (errCount ' + g.errCount + ')');
    if (!finite(p)) v.push('player pos not finite'); if (!finite(sp)) v.push('ship pos not finite');
    if (!['foot', 'ship', 'interior', 'cutscene', 'title'].includes(g.mode)) v.push('bad mode ' + g.mode);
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
