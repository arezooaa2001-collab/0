// Debug helper: open an HTML file (e.g. tests/out/preview-core.html or dist/pirate-treasure.html) with a query,
// wait for window.__ready, run a JS snippet file (its value is printed) and optionally screenshot.
// Usage: node tests/dbg.mjs <html> "<query>" <evalFile|-> [shot.png] [maxWaitMs]
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const [,, html, query = '', evalFile = '-', shot, wait = '40000'] = process.argv;
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 4).join(' | ')));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'log') console.log(m.type() + ':', m.text().slice(0, 400)); });
await page.goto('file://' + path.resolve(html) + (query ? '?' + query : ''));
const t0 = Date.now(); while (Date.now() - t0 < +wait) { if (await page.evaluate(() => window.__ready === true).catch(() => false)) break; await page.waitForTimeout(200); }
if (evalFile !== '-') { const r = await page.evaluate(fs.readFileSync(evalFile, 'utf8')); console.log(typeof r === 'string' ? r : JSON.stringify(r, null, 1)); }
if (shot) await page.screenshot({ path: shot });
await browser.close();
