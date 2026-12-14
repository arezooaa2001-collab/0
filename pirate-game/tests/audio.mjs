// Audio robustness test: music must keep playing through main-thread stalls (shader compiles, island streaming)
// and the music mood must not flap. Counts oscillator/buffer starts scheduled in the past ("late" = audible
// glitch/burst) and the longest gap between scheduled music events.
// Usage: node tests/audio.mjs   (exits 1 on failure)
import { createRequire } from 'node:module'; import path from 'node:path';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => {
  // record every scheduled source start relative to the context clock at call time
  const rec = (window.__aud = { starts: [], late: 0, calls: 0 });
  const patch = (proto) => { const st = proto.start; proto.start = function (when = 0, ...rest) { const c = this.context; rec.calls++; if (c && c.state === 'running') { const now = c.currentTime; if (when > 0 && when < now - 0.02) rec.late++; rec.starts.push(Math.max(when, now)); if (rec.starts.length > 20000) rec.starts.splice(0, 10000); } return st.call(this, when, ...rest); }; };
  patch(AudioScheduledSourceNode.prototype);
});
await page.goto('file://' + path.resolve(process.env.GAME_HTML || 'dist/pirate-treasure.html') + '?test=1');
while (!(await page.evaluate(() => window.__ready === true).catch(() => false))) await page.waitForTimeout(200);
await page.mouse.click(640, 600); // user gesture → unlock audio
const ev = (fn, a) => page.evaluate(fn, a);
await ev(() => { const g = window.__game; g.audio.unlock(); g.actions.newGame({ name: 'تست' }); });
await page.waitForTimeout(2500);
const ok = await ev(() => window.__game.audio.ready);
let failed = 0; const check = (n, c, info = '') => { if (!c) failed++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? '  — ' + JSON.stringify(info) : ''}`); };
check('audio context running', ok);
// stall the main thread like a heavy frame would, several times
const stall = (ms) => ev((ms) => { const t = performance.now(); while (performance.now() - t < ms) { /* busy */ } }, ms);
await ev(() => { window.__aud.late = 0; window.__aud.starts = []; });
const t0 = await ev(() => window.__game.audio.ctx.currentTime);
for (const ms of [250, 450, 400, 300]) { await stall(ms); await page.waitForTimeout(700); }
const r = await ev((t0) => { const s = window.__aud.starts.filter((x) => x > t0 + 0.3).sort((a, b) => a - b); let gap = 0; for (let i = 1; i < s.length; i++) gap = Math.max(gap, s[i] - s[i - 1]); return { late: window.__aud.late, n: s.length, gap: +gap.toFixed(2), mode: window.__game.audio._mode }; }, t0);
check('no sounds scheduled in the past during 250–450 ms stalls', r.late === 0, r);
check('music keeps going (no gap > 0.8 s between scheduled events)', r.n > 20 && r.gap < 0.8, r);
// mood must not flap: hover the ship right at the port-music boundary, toggling in/out every 0.6 s
const flips = await ev(async () => {
  const g = window.__game; g.boardShip(true); const s = g.ship; const P = g.world.islandById('port');
  let changes = 0; const orig = g.audio.setMusic.bind(g.audio); g.audio.setMusic = (m) => { changes++; orig(m); };
  for (let i = 0; i < 20; i++) { const rr = P.r * (i % 2 ? 1.3 : 1.42); s.pos.x = P.x; s.pos.z = P.z - rr; g.pickMusic(0.6); }
  g.audio.setMusic = orig; return changes;
});
check('music mood does not flap at a boundary', flips <= 1, { flips });
check('no page errors', errors.length === 0, errors.slice(0, 3));
await browser.close();
process.exit(failed ? 1 : 0);
