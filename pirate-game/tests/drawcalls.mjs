// Draw-call breakdown: which top-level groups contribute visible, in-frustum meshes (and shadow casters) at a spot.
// Usage: node tests/drawcalls.mjs [spot=port] [quality=medium]
import { createRequire } from 'node:module'; import path from 'node:path';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const SPOT = process.argv[2] || 'port', Q = process.argv[3] || 'medium';
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto('file://' + path.resolve(process.env.GAME_HTML || 'dist/pirate-treasure.html') + '?test=1');
while (!(await page.evaluate(() => window.__ready === true).catch(() => false))) await page.waitForTimeout(200);
const ev = (fn, a) => page.evaluate(fn, a);
await ev((Q) => { const g = window.__game; g.state.settings.quality = Q; g.renderer.setQuality(Q); g.actions.newGame({ name: 'تست' }); }, Q);
await page.waitForTimeout(1200);
await ev(() => { const g = window.__game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); } g.sys.progress?.skipTutorial?.(); g.ui.menus.close(); g.ui.dialog.close?.(); });
await ev((S) => { const g = window.__game;
  if (S === 'port') { g.player.setPos(-35, 2.7, 262, 0.25); g.cameraCtl.snapBehind(0.25, 0.22); }
  if (S === 'sea') g.boardShip(true);
  if (S === 'jungle') { g.boardShip(true); const s = g.ship; const j = g.world.islandById('jungle'); s.pos.x = j.x + 330; s.pos.z = j.z + 60; s.heading = -1.6; }
}, SPOT);
await page.waitForTimeout(2500);
const res = await ev(() => {
  const g = window.__game; const cam = g.camera; const T = g.THREE || null; void T;
  cam.updateMatrixWorld(); const m = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse);
  const Fr = g.camera.constructor; void Fr;
  // frustum from three via a mesh's frustumCulled path: reuse the renderer's internals by testing bounding spheres manually
  const planes = []; const e = m.elements;
  const P = (a, b, c, d) => { const l = Math.hypot(a, b, c); planes.push([a / l, b / l, c / l, d / l]); };
  P(e[3] - e[0], e[7] - e[4], e[11] - e[8], e[15] - e[12]); P(e[3] + e[0], e[7] + e[4], e[11] + e[8], e[15] + e[12]);
  P(e[3] + e[1], e[7] + e[5], e[11] + e[9], e[15] + e[13]); P(e[3] - e[1], e[7] - e[5], e[11] - e[9], e[15] - e[13]);
  P(e[3] - e[2], e[7] - e[6], e[11] - e[10], e[15] - e[14]); P(e[3] + e[2], e[7] + e[6], e[11] + e[10], e[15] + e[14]);
  const cats = {}; const key = (o) => { const chain = []; let p = o; while (p && p !== g.scene) { chain.push(p); p = p.parent; } const top = chain[chain.length - 1]; const sub = chain[chain.length - 2]; const nm = (x) => x ? (x.name || x.type) : ''; return (nm(top) + (top?.name === 'world' && sub ? '/' + nm(sub).split(':')[0] : '')).slice(0, 40); };
  const tmp = { x: 0, y: 0, z: 0 };
  g.scene.traverseVisible((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
    let inF = true;
    if (o.frustumCulled !== false && o.geometry) {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const bs = o.geometry.boundingSphere; o.updateWorldMatrix(true, false);
      const w = o.matrixWorld.elements; tmp.x = w[0] * bs.center.x + w[4] * bs.center.y + w[8] * bs.center.z + w[12]; tmp.y = w[1] * bs.center.x + w[5] * bs.center.y + w[9] * bs.center.z + w[13]; tmp.z = w[2] * bs.center.x + w[6] * bs.center.y + w[10] * bs.center.z + w[14];
      const sc = Math.max(Math.hypot(w[0], w[1], w[2]), Math.hypot(w[4], w[5], w[6]), Math.hypot(w[8], w[9], w[10])); const r = bs.radius * sc;
      for (const p of planes) if (p[0] * tmp.x + p[1] * tmp.y + p[2] * tmp.z + p[3] < -r) { inF = false; break; }
    }
    const k = key(o); const c = cats[k] || (cats[k] = { draw: 0, cast: 0, all: 0 }); c.all++; if (inF) c.draw += Array.isArray(o.material) ? o.material.length : 1; if (o.castShadow) c.cast++;
  });
  return Object.entries(cats).sort((a, b) => b[1].draw - a[1].draw).slice(0, 30);
});
for (const [k, v] of res) console.log(k.padEnd(42), JSON.stringify(v));
console.log('calls', await ev(() => { const i = window.__game.renderer.renderer.info; i.autoReset = false; i.reset(); window.__game.renderer.render(0); return i.render.calls; }));
console.log('errors', errors.slice(0, 3));
await browser.close();
