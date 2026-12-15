// Bundles the game into ONE offline HTML file: esbuild (IIFE, minified) inlined into src/template.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
const dev = process.argv.includes('--dev');
const r = await build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', minify: !dev, sourcemap: false, write: false, target: ['es2020', 'chrome80', 'firefox78', 'safari15'], legalComments: 'none', charset: 'utf8', logLevel: 'warning' });
let js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const tpl = readFileSync('src/template.html', 'utf8');
const i = tpl.indexOf('/*__GAME__*/'); if (i < 0) throw new Error('placeholder missing');
const html = tpl.slice(0, i) + js + tpl.slice(i + '/*__GAME__*/'.length);
mkdirSync('dist', { recursive: true }); writeFileSync('dist/logic-dead-magic-activated.html', html);
console.log('built', (html.length / 1024 / 1024).toFixed(2), 'MB');
