// Run one exported page function against the built game and print its JSON result.
// Usage: node tests/probe.mjs path/to/fn.mjs   (the module default-exports a function evaluated in the page)
import { createRequire } from 'node:module'; import path from 'node:path';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto('file://' + path.resolve(process.env.GAME_HTML || 'dist/pirate-treasure.html') + '?test=1');
while (!(await page.evaluate(() => window.__ready === true).catch(() => false))) await page.waitForTimeout(200);
const fn = (await import(path.resolve(process.argv[2]))).default;
console.log(JSON.stringify(await page.evaluate(fn), null, 0));
await browser.close();
