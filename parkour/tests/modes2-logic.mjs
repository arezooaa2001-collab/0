// آزمون منطق حالت‌های ۵.۰ (بدون مرورگر):
// ۱) شهر ناپدیدشونده: صدها مسیر در مرحله‌ها و بذرهای مختلف؛ هر کدام با شبیه‌سازی پیوستهٔ ریزش (حل‌کنندهٔ تازه،
//    مستقل از خود prepareVanish) باید رد شدنی باشد — ۰ مسیر ردنشدنی. مهلت‌ها ≥ مهلت پایه و پایه بین ۰٫۶ و ۱٫۲.
// ۲) تمرین: همهٔ تمرین‌ها × سه سختی × چند بذر با حل‌کننده معتبرند (بدون پل اضطراری) و فقط همان سگمنت را دارند.
// ۳) فرار از زامبی‌ها: دویدن با سرعت خوب نجات پیدا می‌کند (با فاصلهٔ کم) و دویدن کند گیر می‌افتد.
// اجرا: node tests/modes2-logic.mjs [--quick]
import { generateValidLevel } from '../src/solver.js';
import {
  makeVanishLevel, vanishDelay, VanishSolver, VANISH_SEGS, VANISH_SEG_COUNT,
  RoutePath, HordeChase, HORDE, HORDE_SEGS,
  DRILLS, DRILL_DIFF, drillAvailable, drillGenOpts, practiceSafe,
} from '../src/modes2-logic.js';
import { mulberry32 } from '../src/util.js';

const quick = process.argv.includes('--quick');
const FLAGS = { moves: true, shortcuts: true, powerups: true, boss: true, mechanics: true };
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); };

// ---------- ۱. شهر ناپدیدشونده ----------
{
  const levels = quick ? [6, 40, 150, 600] : [6, 10, 20, 35, 50, 75, 100, 150, 200, 300, 450, 600, 800, 1000];
  const salts = quick ? 3 : 8;
  let n = 0, bad = [], fixes = 0, vanishPlats = 0, noVanish = 0, graceBad = 0, segBad = 0, fresh = 0;
  const t0 = Date.now();
  for (const level of levels) {
    for (let k = 0; k < salts; k++) {
      for (const grapple of [false, true]) {
        const salt = (level * 2654435761 + k * 40503 + (grapple ? 7 : 0)) >>> 0;
        const L = makeVanishLevel(level, salt, { abilities: { grapple }, flags: FLAGS });
        n++;
        const V = L.vanish;
        fixes += V.fixes;
        if (!V.ok || !L.validation.ok) bad.push(`${level}/${salt}${V.ok ? '' : ' chain'}${L.validation.ok ? '' : ' base'}`);
        if (L.segments.length !== VANISH_SEG_COUNT || L.segments.some((s) => !VANISH_SEGS.includes(s))) segBad++;
        const vp = L.platforms.filter((p) => p.vanish);
        vanishPlats += vp.length;
        if (!vp.length) noVanish++;
        const d = vanishDelay(level);
        if (d < 0.6 - 1e-9 || d > 1.2 + 1e-9 || vp.some((p) => !(p.vanishGrace >= d))) graceBad++;
        // اثبات مستقل: حل‌کنندهٔ تازه، کل مسیر پشت سر هم، هر سکو سر وقت می‌ریزد
        const S = new VanishSolver(L, { grapple });
        const r = S.chain((p) => (p.vanish ? p.vanishGrace : undefined));
        if (r.ok) fresh++;
        else bad.push(`${level}/${salt} fresh-chain fails at ${r.fails.join(',')}`);
      }
    }
  }
  ok(!bad.length, `vanishing city: ${n} courses, ${fresh} proven passable with platforms falling on time (fresh solver), 0 unpassable${bad.length ? ' — ' + bad.slice(0, 6).join(' | ') : ''} (${((Date.now() - t0) / n).toFixed(0)} ms/course)`);
  ok(segBad === 0, `vanishing city: always ${VANISH_SEG_COUNT} segments from the no-waiting list`);
  ok(noVanish <= n * 0.02, `vanishing city: platforms really vanish (avg ${(vanishPlats / n).toFixed(1)} per course, ${noVanish} courses without), fail-safe hardenings ${fixes}`);
  ok(graceBad === 0, `vanishing city: base delay ${vanishDelay(1).toFixed(2)}s (level 1) → ${vanishDelay(1000).toFixed(2)}s (level 1000), every grace ≥ base delay`);
}

// ---------- ۲. تمرین ----------
{
  let n = 0, bad = [], segBad = [], safeBad = 0;
  const t0 = Date.now();
  const salts = quick ? [11] : [11, 2024, 90001];
  for (const d of DRILLS) {
    for (const df of DRILL_DIFF) {
      for (const salt of salts) {
        const L = generateValidLevel(1, 'forward', salt, { abilities: { grapple: true }, flags: FLAGS, ...drillGenOpts(d, df.id) });
        n++;
        if (!L.validation.ok || L.validation.bridged) bad.push(`${d.id}/${df.id}/${salt}`);
        if (L.segments.join() !== d.seq.join()) segBad.push(`${d.id}: ${L.segments.join()}`);
        const safe = practiceSafe(L);
        if (!safe[L.start.plat] || safe.length !== L.platforms.length) safeBad++;
      }
    }
  }
  ok(!bad.length, `practice drills: ${DRILLS.length} drills × ${DRILL_DIFF.length} difficulties × ${salts.length} seeds = ${n} courses all valid without bridging${bad.length ? ' — ' + bad.join(' ') : ''} (${((Date.now() - t0) / n).toFixed(0)} ms/course)`);
  ok(!segBad.length, `practice drills: each course repeats only its own segment(s)${segBad.length ? ' — ' + segBad.slice(0, 4).join(' | ') : ''}`);
  ok(safeBad === 0, 'practice drills: the start is a safe respawn platform');
  const own = DRILLS.filter((d) => drillAvailable(d, {}, {})).length;
  ok(own === DRILLS.length - 1 && !drillAvailable(DRILLS.find((d) => d.id === 'grapple'), {}, {}) && drillAvailable(DRILLS.find((d) => d.id === 'grapple'), { grapple: true }, {}), `practice drills: grapple drill only with the grapple (${own}/${DRILLS.length} without it)`);
  const noMech = DRILLS.filter((d) => drillAvailable(d, { grapple: true }, { mechanics: false })).length;
  const noMoves = DRILLS.filter((d) => drillAvailable(d, { grapple: true }, { moves: false })).length;
  ok(noMech === DRILLS.length - 4 && noMoves === DRILLS.length - 5, `practice drills: lab switches hide mechanics (${DRILLS.length - noMech}) and new-moves (${DRILLS.length - noMoves}) drills`);
}

// ---------- ۳. فرار از زامبی‌ها ----------
{
  const courses = [];
  const levels = quick ? [10, 100, 400] : [5, 20, 50, 100, 200, 400, 600];
  for (const level of levels) for (let k = 0; k < (quick ? 3 : 6); k++) {
    const L = generateValidLevel(level, 'forward', (level * 7919 + k * 104729) >>> 0, { abilities: { grapple: k % 2 === 0 }, flags: FLAGS, only: HORDE_SEGS, lengthMul: 0.9, noShortcuts: true, noBoss: true });
    courses.push({ L, path: new RoutePath(L) });
  }
  // بازیکن با «ضریب سرعت» P نسبت به زمان سازنده (۱٫۴ = مدال طلا، ۱٫۸ = نقره) و نوسان ±۲۵٪ در هر بخش
  const run = (P) => {
    let esc = 0, n = 0;
    const gaps = [];
    for (const { L, path } of courses) {
      for (let trial = 0; trial < 3; trial++) {
        const H = new HordeChase(L, path);
        const rng = mulberry32(trial * 31 + L.seed);
        const T = H.Tk, m = T.length - 1, PT = new Float64Array(m + 1);
        for (let i = 0; i < m; i++) PT[i + 1] = PT[i] + (T[i + 1] - T[i]) * P * (0.75 + rng() * 0.5);
        let t = 0, j = 0, caught = false, minGap = 1e9;
        const dt = 1 / 30;
        for (;;) {
          t += dt;
          if (t >= PT[m]) break;
          while (j < m - 1 && PT[j + 1] <= t) j++;
          const d = PT[j + 1] - PT[j];
          const ps = H.Sk[j] + (H.Sk[j + 1] - H.Sk[j]) * (d > 0 ? (t - PT[j]) / d : 1);
          const gap = ps - H.step(dt, ps);
          if (t > HORDE.delay) minGap = Math.min(minGap, gap);
          if (gap < HORDE.catch) { caught = true; break; }
        }
        n++;
        if (!caught) esc++;
        gaps.push(minGap);
      }
    }
    gaps.sort((a, b) => a - b);
    return { rate: esc / n, med: gaps[Math.floor(gaps.length / 2)], n };
  };
  const gold = run(1.4), silver = run(1.8), slow = run(2.6);
  ok(gold.rate >= 0.97, `zombies: gold-pace runs (1.4× builder time) escape ${(gold.rate * 100).toFixed(0)}% (closest gap median ${gold.med.toFixed(1)} m)`);
  ok(silver.rate >= 0.85 && silver.med < 6, `zombies: silver-pace runs (1.8×) escape narrowly ${(silver.rate * 100).toFixed(0)}% (closest gap median ${silver.med.toFixed(1)} m)`);
  ok(slow.rate <= 0.05, `zombies: slow runs (2.6×) are caught ${(100 - slow.rate * 100).toFixed(0)}%`);
  // سقوط: گروه حداکثر ۱۶ متر پشت پرچم و یک ثانیه مکث
  const { L, path } = courses[courses.length - 1];
  const H = new HordeChase(L, path);
  for (let i = 0; i < 600; i++) H.step(1 / 30, H.s + 10);
  const s0 = H.s, want = Math.max(s0 - 16, HORDE.start - 2);
  H.pushBack(s0 - 16, 1);
  const s1 = H.s;
  for (let i = 0; i < 25; i++) H.step(1 / 30, s1 + 40);
  const back = H.s;
  H.pushBack(s0 + 50, 0); // جلوتر از جای فعلی: جابه‌جا نمی‌شود
  ok(s0 > 20 && Math.abs(s1 - want) < 1e-6 && back === s1 && H.s === s1 && Math.abs(H.tauAt(H.sAt(5)) - 5) < 0.05, `zombies: a fall pushes the horde back (${s0.toFixed(1)} → ${s1.toFixed(1)} m), it pauses 1 s, never moves forward; timeline invertible`);
}

console.log(fails ? `\n✗ ${fails} modes2 logic checks FAILED` : '\n✓ modes2 logic passed');
process.exit(fails ? 1 : 0);
