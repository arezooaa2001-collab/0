// Builds release/shahr-bi-payan.html: one self-contained file (game code + Vazirmatn font inlined) that runs
// offline from disk, inside the Android app, or on any static host. Run after `npm run build`.
// Vazirmatn font: SIL Open Font License 1.1 (https://github.com/rastikerdar/vazirmatn).
import fs from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
let html = fs.readFileSync(root + 'index.html', 'utf8');
const js = fs.readFileSync(root + 'dist/game.js', 'utf8')
  .replace(/<\/script/gi, '<\\/script') // never close the inline tag early
  .replace(/<!--/g, '<\\x21--'); // only appears inside template strings of UI markup
const fonts = fs.readFileSync(root + 'assets/vazirmatn.css', 'utf8');
html = html.replace(/<link rel="preconnect"[^\n]*\n/, '').replace(/<link href="https:\/\/fonts\.googleapis\.com[^\n]*\n/, `<style>${fonts}</style>\n`);
const tag = '<script type="module" src="dist/game.js"></script>';
if (!html.includes(tag)) throw new Error('module script tag not found in index.html');
html = html.replace(tag, () => `<script type="module">${js}</script>`);
fs.mkdirSync(root + 'release', { recursive: true });
fs.writeFileSync(root + 'release/shahr-bi-payan.html', html);
console.log('release/shahr-bi-payan.html', (html.length / 1024 / 1024).toFixed(2), 'MB');
