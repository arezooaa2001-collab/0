// معیار فاز ۱: «۰ بخش غیرقابل‌رد در ۳۰۰۰ مرحله». اجرا: node tests/validate-all.mjs
import { generateValidLevel } from '../src/solver.js';
const t0 = Date.now();
let bad = 0, n = 0, att = 0, bridged = 0;
for (const mode of ['forward', 'down', 'up']) {
  for (let lv = 1; lv <= 1000; lv++) {
    const L = generateValidLevel(lv, mode, (lv * 2654435761) >>> 0, {});
    n++;
    att += L.validation.attempts;
    if (L.validation.bridged) bridged++;
    if (!L.validation.ok) { bad++; console.log('UNPASSABLE', mode, lv, L.validation.fails.map((i) => L.route[i].type).join(',')); }
  }
  console.log(mode, 'done', ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
console.log(`levels=${n} unpassable=${bad} bridged=${bridged} avgAttempts=${(att / n).toFixed(2)} time=${((Date.now() - t0) / 1000).toFixed(0)}s`);
process.exit(bad ? 1 : 0);
