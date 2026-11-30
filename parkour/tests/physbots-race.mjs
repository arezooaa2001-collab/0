// آزمون رقبای فیزیکی بدون رندر: چند مرحله از هر حالت، شش رقیب با فیزیک واقعی تا خط پایان.
// اجرا: node tests/physbots-race.mjs [تعداد مرحله برای هر حالت]
import { generateValidLevel } from '../src/solver.js';
import { BotManager } from '../src/bots.js';
import { BOT_PERSONAS } from '../src/chat-data.js';
import { BOT_LOOKS } from '../src/config.js';

const N = +(process.argv[2] || 12);
// همان محاسبهٔ course.js برای ارتفاع محور چکش
const PIVOT = (h, L) => (h.type === 'hammer' ? L.platforms[h.p].top - L.platforms[h.p].y + h.arm + 0.5 : 0);
const t0 = Date.now();
let races = 0, finishes = 0, bots = 0, falls = 0, assists = 0, stuck = 0, slow = 0;
const worst = [];
for (const mode of ['forward', 'down', 'up']) {
  for (let k = 0; k < N; k++) {
    const lv = Math.max(1, Math.round(Math.pow(k / Math.max(1, N - 1), 1.6) * 999) + 1);
    const L = generateValidLevel(lv, mode, (lv * 2246822519 + k) >>> 0, {});
    const groundY = L.bounds ? L.bounds.minY - 48 : -50;
    const course = {
      groundY,
      hazards: L.hazards.map((h) => ({ ...h, plat: L.platforms[h.p], heights: h.low ? [0.45] : [0.35, 0.95, 1.55, 2.1], pivotY: PIVOT(h, L) })),
      touchCrumble() {}, bouncePlat() {},
    };
    let assistN = 0, stuckN = 0;
    const mgr = new BotManager(L, course, BOT_PERSONAS, BOT_LOOKS, { physics: true, events: {} });
    for (const b of mgr.bots) {
      const sa = b.pilot.startAssist.bind(b.pilot);
      b.pilot.startAssist = (...a) => { assistN++; return sa(...a); };
      const die = b.pilot.die.bind(b.pilot);
      b.pilot.die = (z, s) => { if (s) stuckN++; return die(z, s); };
    }
    // مسیر مرجع حل‌کننده (برای مقایسه با زمان رقبا)
    mgr.update(0, 0);
    mgr.reset();
    let t = 0;
    for (let i = 0; i < 60; i++) { t += 1 / 60; mgr.update(1 / 60, t); }
    mgr.start();
    const limit = Math.max(120, (L.devTime || 60) * 4);
    while (t < limit + 1 && !mgr.bots.every((b) => b.finished)) { t += 1 / 60; mgr.update(1 / 60, t); }
    races++;
    const fin = mgr.bots.filter((b) => b.finished).length;
    finishes += fin;
    bots += mgr.bots.length;
    const f = mgr.bots.reduce((a, b) => a + (b.falls || 0), 0);
    falls += f;
    assists += assistN;
    stuck += stuckN;
    const best = Math.min(...mgr.bots.filter((b) => b.finished).map((b) => b.finishTime), 1e9);
    const ratio = best / (L.devTime || 60);
    if (ratio > 2.2) slow++;
    worst.push({ mode, lv, fin, falls: f, assists: assistN, stuck: stuckN, ratio: +ratio.toFixed(2) });
    console.log(`${mode.padEnd(8)} lv${String(lv).padStart(4)}  finished ${fin}/6  falls ${f}  assists ${assistN}  stuck ${stuckN}  best/dev ${ratio.toFixed(2)}`);
  }
}
worst.sort((a, b) => a.fin - b.fin || b.assists - a.assists);
console.log(`\nraces=${races} finishRate=${((finishes / bots) * 100).toFixed(1)}% fallsPerBotRace=${(falls / bots).toFixed(2)} assistsPerRace=${(assists / races).toFixed(2)} stuckPerRace=${(stuck / races).toFixed(2)} slowRaces=${slow} time=${((Date.now() - t0) / 1000).toFixed(0)}s`);
console.log('worst:', JSON.stringify(worst.slice(0, 5)));
process.exit(finishes / bots < 0.9 ? 1 : 0);
