// Scenario driver: open the built game, run steps (JS in page) and take screenshots.
// Usage: [DPR=2] node tests/play.mjs <scenario.js> [w] [h]
// scenario.js exports default async ({ page, ev, shot, sim, wait }) => {...}
import { createRequire } from 'node:module'; import path from 'node:path';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const [,, scen, w = '1280', h = '720'] = process.argv;
const html = path.resolve(process.env.GAME_HTML || 'dist/pirate-treasure.html');
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, hasTouch: true, deviceScaleFactor: +(process.env.DPR || 1) });
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(1, 4).join(' | ')); });
page.on('console', (m) => { const t = m.text(); if (t.includes('GL Driver') || t.includes('GPU stall')) return; if (m.type() === 'error' || m.type() === 'warning' || m.type() === 'log') console.log(m.type() + ':', t.slice(0, 500)); if (m.type() === 'error') errors.push(t); });
await page.goto('file://' + html + '?test=1');
const t0 = Date.now(); while (Date.now() - t0 < 240000) { if (await page.evaluate(() => window.__ready === true).catch(() => false)) break; await page.waitForTimeout(250); }
console.log('ready in', ((Date.now() - t0) / 1000).toFixed(1), 's');
const ev = (fn, arg) => page.evaluate(fn, arg);
// simulate N seconds of game time quickly (no rendering), then render one frame
const sim = (sec, step = 0.05) => page.evaluate(({ sec, step }) => { const g = window.__game; g.noRender = true; const n = Math.round(sec / step); for (let i = 0; i < n; i++) g.update(step); g.noRender = false; g.update(0.016); return true; }, { sec, step });
const shot = async (name) => { await page.waitForTimeout(150); await page.screenshot({ path: `tests/out/${name}.png` }); console.log('shot', name); };
const wait = (ms) => page.waitForTimeout(ms);
const mod = await import(path.resolve(scen));
try { await mod.default({ page, ev, shot, sim, wait }); } catch (e) { console.log('SCENARIO ERROR', e.message); errors.push('scenario: ' + e.message); }
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 10)));
await browser.close();
