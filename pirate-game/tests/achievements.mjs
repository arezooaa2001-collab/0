// Static check: every achievement in data.js has code that can unlock it (comments stripped, so a check that
// was commented out by accident is caught). Usage: node tests/achievements.mjs
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const data = fs.readFileSync(path.join(root, 'src/world/data.js'), 'utf8');
const sec = data.slice(data.indexOf('export const ACHIEVEMENTS')); const ids = [...sec.slice(0, sec.indexOf('];')).matchAll(/id: '([a-zA-Z0-9]+)'/g)].map((m) => m[1]);
const files = []; const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
walk(path.join(root, 'src'));
const code = files.map((f) => fs.readFileSync(f, 'utf8').split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n')).join('\n');
const missing = ids.filter((id) => !new RegExp(`(\\bc|unlock\\??\\.?)\\(\\s*'${id}'`).test(code));
console.log(`${ids.length} achievements; without an unlock path: ${missing.join(', ') || 'none'}`);
process.exit(missing.length ? 1 : 0);
