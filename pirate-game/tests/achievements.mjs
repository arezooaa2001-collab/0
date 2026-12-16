// Static check: every achievement in data.js has code that can unlock it (comments stripped, so a check that
// was commented out by accident is caught). Usage: node tests/achievements.mjs
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const data = fs.readFileSync(path.join(root, 'src/world/data.js'), 'utf8');
const listIds = (src, name) => { const at = src.indexOf(`export const ${name}`); if (at < 0) return []; const sec = src.slice(at); return [...sec.slice(0, sec.indexOf('];')).matchAll(/id: '([a-zA-Z0-9]+)'/g)].map((m) => m[1]); };
// the main list plus both fun packs' achievements (appended to ACHIEVEMENTS at start-up)
const fun = path.join(root, 'src/game/fun/data.js'), more = path.join(root, 'src/game/fun/more-data.js');
const ids = [...listIds(data, 'ACHIEVEMENTS'), ...(fs.existsSync(fun) ? listIds(fs.readFileSync(fun, 'utf8'), 'FUN_ACHIEVEMENTS') : []), ...(fs.existsSync(more) ? listIds(fs.readFileSync(more, 'utf8'), 'MORE_ACHIEVEMENTS') : [])];
const files = []; const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
walk(path.join(root, 'src'));
const code = files.map((f) => fs.readFileSync(f, 'utf8').split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n')).join('\n');
const missing = ids.filter((id) => !new RegExp(`(\\bc|unlock\\??\\.?|\\bach)\\(\\s*'${id}'`).test(code));
console.log(`${ids.length} achievements; without an unlock path: ${missing.join(', ') || 'none'}`);
process.exit(missing.length ? 1 : 0);
