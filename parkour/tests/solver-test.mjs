// اجرا: node tests/solver-test.mjs [تعداد مرحله در هر حالت] [شروع]
import { generateLevel } from '../src/level.js';
import { Solver, generateValidLevel } from '../src/solver.js';
const N = +(process.argv[2] || 40), START = +(process.argv[3] || 1);
const levels = [];
for (let i = 0; i < N; i++) levels.push(Math.min(1000, START + Math.round((i * (1000 - START)) / Math.max(1, N - 1))));
const t0 = Date.now();
const failTypes = {};
let raw = 0, fixed = 0, total = 0, attemptsSum = 0;
for (const mode of ['forward', 'down', 'up']) {
  for (const lv of levels) {
    for (const grapple of [false, true]) {
      total++;
      const L = generateLevel(lv, mode, lv * 7 + 3, { abilities: { grapple } });
      const r = new Solver(L, { grapple }).run();
      if (!r.ok) {
        raw++;
        for (const i of r.fails) {
          const e = L.route[i];
          const key = e.type + ':' + L.platforms[e.b.p].kind + (L.platforms[e.b.p].ledge ? '/ledge' : '');
          failTypes[key] = (failTypes[key] || 0) + 1;
        }
      }
      const V = generateValidLevel(lv, mode, lv * 7 + 3, { abilities: { grapple } });
      attemptsSum += V.validation.attempts;
      if (!V.validation.ok) { fixed++; console.log('UNFIXED', mode, lv, grapple, V.validation.fails.map((i) => V.route[i].type)); }
    }
  }
}
console.log(`levels=${total} rawFail=${raw} unfixedAfterRetry=${fixed} avgAttempts=${(attemptsSum / total).toFixed(2)} time=${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log('fail types:', JSON.stringify(failTypes));
