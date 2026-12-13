// Model preview helper: bundle a standalone entry (e.g. tests/preview/animals.js), open it in headless Chromium
// (software WebGL) and save a screenshot. The page may set window.__ready = true when it is done drawing.
// Usage: node tests/preview.mjs <entry.js> <out.png> [query] [waitMs] [w] [h]
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(require('node:child_process').execSync('npm root -g').toString().trim() + '/playwright'); }

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const [,, entry, out, query = '', wait = '2500', w = '1280', h = '720'] = process.argv;
if (!entry || !out) { console.log('usage: node tests/preview.mjs <entry.js> <out.png> [query] [waitMs] [w] [h]'); process.exit(1); }
const res = await esbuild.build({ entryPoints: [path.resolve(entry)], bundle: true, format: 'iife', write: false, target: ['es2020'], nodePaths: [path.join(root, 'node_modules')], define: { __DEV__: 'true' } });
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const font = fs.readFileSync(path.join(root, 'node_modules/vazirmatn/fonts/webfonts/Vazirmatn[wght].woff2')).toString('base64');
const uiDir = path.join(root, 'src/ui');
const css = ['styles.css', ...fs.readdirSync(uiDir).filter((f) => f.endsWith('.css') && f !== 'styles.css').sort()].map((f) => fs.readFileSync(path.join(uiDir, f), 'utf8')).join('\n');
const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><style>@font-face{font-family:'Vazirmatn';src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900;}
html,body{margin:0;height:100%;overflow:hidden;background:#000;font-family:Vazirmatn,sans-serif}canvas{display:block}${css}</style></head><body><canvas id="game" style="position:fixed;inset:0;width:100%;height:100%"></canvas><div id="ui"></div><script>${js}</script></body></html>`;
fs.mkdirSync(path.join(root, 'tests/out'), { recursive: true });
const file = path.join(root, 'tests/out', 'preview-' + path.basename(entry, '.js') + '.html');
fs.writeFileSync(file, html);
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '')));
await page.goto('file://' + file + (query ? '?' + query : ''));
const t0 = Date.now();
while (Date.now() - t0 < +wait) { if (await page.evaluate(() => window.__ready === true).catch(() => false)) break; await page.waitForTimeout(100); }
await page.waitForTimeout(300);
await page.screenshot({ path: out });
console.log(logs.slice(0, 60).join('\n') || '(no console output)');
await browser.close();
