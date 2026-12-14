// Performance probe: CPU-side cost per frame (update vs render submit), per-system update time, draw calls,
// triangles, shader programs and island decoration build times, at a few spots in the world.
// GPU time under SwiftShader is not representative of phones; draw calls / JS time are.
// Usage: node tests/perf.mjs [quality=medium]
import { createRequire } from 'node:module'; import path from 'node:path';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const Q = process.argv[2] || 'medium';
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const t0 = Date.now();
await page.goto('file://' + path.resolve(process.env.GAME_HTML || 'dist/pirate-treasure.html') + '?test=1');
while (!(await page.evaluate(() => window.__ready === true).catch(() => false))) await page.waitForTimeout(200);
console.log('load', ((Date.now() - t0) / 1000).toFixed(1) + 's');
const ev = (fn, a) => page.evaluate(fn, a);
await ev((Q) => { const g = window.__game; g.state.settings.quality = Q; g.renderer.setQuality(Q); g.actions.newGame({ name: 'تست' }); }, Q);
await page.waitForTimeout(1500);
await ev(() => { const g = window.__game; if (g.mode === 'cutscene' && g.ui.dialog?.onSkip) g.ui.dialog.onSkip(); g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); } g.sys.progress?.skipTutorial?.(); g.actions.claimDaily?.(); g.ui.menus.close(); g.ui.dialog.close?.(); });
// instrument
await ev(() => {
  const g = window.__game; const T = (window.__t = { sys: {}, upd: 0, ren: 0, n: 0, decor: [] });
  for (const s of g.systemList) { const u = s.update?.bind(s); if (!u) continue; const k = s.constructor.name; s.update = (dt) => { const a = performance.now(); u(dt); T.sys[k] = (T.sys[k] || 0) + performance.now() - a; }; }
  for (const k of ['world', 'ocean', 'sky', 'weather', 'particles', 'market']) { const o = g[k]; if (!o?.update) continue; const u = o.update.bind(o); o.update = (...a) => { const s = performance.now(); u(...a); T.sys[k] = (T.sys[k] || 0) + performance.now() - s; }; }
  { const u = g.ui.hud.update.bind(g.ui.hud); g.ui.hud.update = (...a) => { const s = performance.now(); u(...a); T.sys.hud = (T.sys.hud || 0) + performance.now() - s; }; }
  { const u = g.cameraCtl.update.bind(g.cameraCtl); g.cameraCtl.update = (...a) => { const s = performance.now(); u(...a); T.sys.camera = (T.sys.camera || 0) + performance.now() - s; }; }
  { const u = g.ship.sync.bind(g.ship); g.ship.sync = (...a) => { const s = performance.now(); u(...a); T.sys.shipSync = (T.sys.shipSync || 0) + performance.now() - s; }; }
  { const u = g.updateAudio.bind(g); g.updateAudio = (...a) => { const s = performance.now(); u(...a); T.sys.audio = (T.sys.audio || 0) + performance.now() - s; }; }
  const R = g.renderer; const r = R.render.bind(R); const info = R.renderer.info; info.autoReset = false;
  R.render = (dt) => { info.reset(); const s = performance.now(); r(dt); T.ren += performance.now() - s; T.calls = info.render.calls; T.tris = info.render.triangles; };
  const upd = g.update.bind(g); g.update = (dt) => { const s = performance.now(); upd(dt); T.upd += performance.now() - s; T.n++; };
  const df = g.world.decorFn; g.world.decorFn = (isl) => { const s = performance.now(); df(isl); T.decor.push([isl.id, Math.round(performance.now() - s)]); };
});
const spots = {
  port: () => { const g = window.__game; g.player.setPos(-35, 2.7, 262, 0.25); g.cameraCtl.snapBehind(0.25, 0.22); },
  pier: () => { const g = window.__game; g.player.setPos(-40, 2.1, 190, Math.PI); g.cameraCtl.snapBehind(Math.PI, 0.25); },
  sea: () => { const g = window.__game; g.boardShip(true); },
  seaFar: () => { const g = window.__game; const s = g.ship; s.pos.x = 300; s.pos.z = -500; s.heading = 2; s.speed = 8; s.sailTarget = 1; },
  jungle: () => { const g = window.__game; const s = g.ship; const j = g.world.islandById('jungle'); s.pos.x = j.x + 330; s.pos.z = j.z + 60; s.heading = -1.6; s.speed = 6; },
};
const out = {};
for (const [name, fn] of Object.entries(spots)) {
  await ev(fn); await page.waitForTimeout(name === 'sea' ? 2500 : 600);
  await ev(() => { const T = window.__t; T.sys = {}; T.upd = 0; T.ren = 0; T.n = 0; });
  await page.waitForTimeout(4000);
  out[name] = await ev(() => { const g = window.__game; const T = window.__t; const i = g.renderer.renderer.info; const n = Math.max(1, T.n);
    const sys = Object.fromEntries(Object.entries(T.sys).map(([k, v]) => [k, +(v / n).toFixed(2)]).sort((a, b) => b[1] - a[1]).slice(0, 9));
    let objs = 0, meshes = 0; g.scene.traverseVisible((o) => { objs++; if (o.isMesh) meshes++; });
    return { frames: n, updMs: +(T.upd / n - T.ren / n).toFixed(2), renderMs: +(T.ren / n).toFixed(1), calls: T.calls, tris: T.tris, programs: i.programs.length, geos: i.memory.geometries, tex: i.memory.textures, visObjs: objs, visMeshes: meshes, sys, q: g.renderer.qualityKey };
  });
  console.log(name, JSON.stringify(out[name]));
}
console.log('decor', JSON.stringify(await ev(() => window.__t.decor)));
// cost of decorating every remaining island right now (memory + time)
console.log('decorAll', JSON.stringify(await ev(() => { const g = window.__game; const i = g.renderer.renderer.info; const m0 = performance.memory?.usedJSHeapSize || 0; const g0 = i.memory.geometries; const s = performance.now(); g.world.decorateNear(0, 0, 1e9); const ms = performance.now() - s; let tris = 0, meshes = 0; g.scene.traverse((o) => { if (o.isMesh && o.geometry) { meshes++; const ix = o.geometry.index; tris += (ix ? ix.count : (o.geometry.attributes.position?.count || 0)) / 3 * (o.isInstancedMesh ? o.count : 1); } }); return { ms: Math.round(ms), heapMB: Math.round(((performance.memory?.usedJSHeapSize || 0) - m0) / 1e6), geos: [g0, i.memory.geometries], sceneMeshes: meshes, sceneTrisM: +(tris / 1e6).toFixed(2), decorated: g.world.decorated.size, islands: g.islands.length }; })));
console.log('errors', errors.slice(0, 5));
await browser.close();
