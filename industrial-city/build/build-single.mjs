// Builds dist/sanatshahr.html: the whole game (three.js, game code, Vazirmatn font) in one
// file that works offline, opened straight from disk or inside the Android WebView.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const mods = path.join(here, 'node_modules');
const outDir = path.join(root, 'dist');
fs.mkdirSync(outDir, { recursive: true });

// 1. bundle every module (and three.js) into one classic script
const res = await build({
  entryPoints: [path.join(root, 'js/main.js')], bundle: true, format: 'iife', minify: true,
  target: 'es2020', write: false, legalComments: 'none', nodePaths: [mods], logLevel: 'warning',
});
let js = res.outputFiles[0].text;
js = js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

// 2. embed the Persian font (Arabic-script and Latin subsets, four weights)
let fontCss = '';
for (const w of [400, 600, 800, 900]) {
  const css = fs.readFileSync(path.join(mods, '@fontsource/vazirmatn', `${w}.css`), 'utf8');
  for (const block of css.split('/*').slice(1)) {
    const name = block.slice(0, block.indexOf('*/')).trim();
    if (!/-(arabic|latin)-\d+-normal$/.test(name)) continue;
    const range = (block.match(/unicode-range:([^;]+);/) || [])[1];
    const file = fs.readFileSync(path.join(mods, '@fontsource/vazirmatn/files', `${name}.woff2`)).toString('base64');
    fontCss += `@font-face{font-family:'Vazirmatn';font-style:normal;font-display:swap;font-weight:${w};src:url(data:font/woff2;base64,${file}) format('woff2');unicode-range:${range.trim()}}\n`;
  }
}

// 3. stitch it into the page
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const cut = (re, label) => { if (!re.test(html)) throw new Error('index.html changed: ' + label); html = html.replace(re, ''); };
cut(/<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">\n?/, 'preconnect');
cut(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>\n?/, 'font link');
cut(/<script type="importmap">[\s\S]*?<\/script>\n?/, 'import map');
html = html.replace('</head>', () => `<style>\n${fontCss}</style>\n</head>`);
html = html.replace("'اتصال به اینترنت را بررسی کن'", "'دوباره باز کن'");
const tag = '<script type="module" src="js/main.js"></script>';
if (!html.includes(tag)) throw new Error('index.html changed: module tag');
html = html.replace(tag, () => `<script>\n${js}\n</script>`);
const out = path.join(outDir, 'sanatshahr.html');
fs.writeFileSync(out, html);
console.log('wrote', path.relative(root, out), (fs.statSync(out).size / 1024 / 1024).toFixed(2), 'MB');
