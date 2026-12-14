// Build: bundle the game with esbuild and inline JS, CSS and the Vazirmatn font into one offline HTML file.
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const dev = process.argv.includes('--dev');
const result = await esbuild.build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true, format: 'iife', minify: !dev, sourcemap: false, write: false,
  target: ['es2020'], legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"', __DEV__: String(dev) },
});
let js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const uiDir = path.join(root, 'src/ui');
const css = ['styles.css', ...fs.readdirSync(uiDir).filter((f) => f.endsWith('.css') && f !== 'styles.css').sort()].map((f) => fs.readFileSync(path.join(uiDir, f), 'utf8')).join('\n');
const font = fs.readFileSync(path.join(root, 'node_modules/vazirmatn/fonts/webfonts/Vazirmatn[wght].woff2')).toString('base64');
const fontLicense = 'Vazirmatn font © Saber Rastikerdar, SIL Open Font License 1.1';
let html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
html = html.replace('/*__FONT__*/', `@font-face{font-family:'Vazirmatn';src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900;font-style:normal;font-display:block;}`)
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => js)
  .replace('__LICENSE__', fontLicense);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const outArg = process.argv.find((a) => a.startsWith('--out='));
const out = outArg ? path.resolve(outArg.slice(6)) : path.join(root, 'dist/pirate-treasure.html');
fs.writeFileSync(out, html);
console.log('built', out, (html.length / 1024 / 1024).toFixed(2) + ' MB');
