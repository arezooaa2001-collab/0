// آزمون منطق «سینما» (بدون مرورگر): آب‌وهوای اثرگذار و موسیقی پویا.
// - هوای هر مرحله قطعی است (همان بذر و محیط = همان هوا) و مرحله‌های اول صاف‌اند؛
// - env خنثی دقیقاً همان فیزیک ۴.۰ است و چیدمان مسیرها با 46144cd یکی است؛
// - حل‌کننده (فیزیک واقعی بازیکن) با بدترین حالت هر هوا مسیر را می‌رود، وگرنه fail-safe اثر را نصف/خاموش می‌کند؛
// - رقبای فیزیکی با هوا هنوز تا خط پایان می‌رسند (≥ ۹۷٪)؛
// - تندبادها پیش از رسیدن هشدار دارند؛ شدت موسیقی پایان مسیر کف است، نه جمع.
// اجرا: node tests/cinema-logic.mjs [--all]   (--all: همان ۳۰۰۰ مرحلهٔ validate-all با هوای خودشان)
import { execSync } from 'node:child_process';
import { mkdtempSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateLevel } from '../src/level.js';
import { generateValidLevel, Solver } from '../src/solver.js';
import { BotManager } from '../src/bots.js';
import { BOT_PERSONAS } from '../src/chat-data.js';
import { BOT_LOOKS } from '../src/config.js';
import { CALM } from '../src/player.js';
import { WX, WX_KINDS, weatherFor, climate, windPlan, gustAt, gustSoon, GUST, validateWeather, calmEnv, setEnv, windAt, worstEnv, solverPasses, weatherBonus } from '../src/cinema-wx.js';
import { mixIntensity, TEMPO_MAX } from '../src/cinema-music.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REF_COMMIT = '46144cd';
const ALL = process.argv.includes('--all');
let fails = 0;
const check = (ok, msg) => { console.log(ok ? 'ok  ' : 'FAIL', msg); if (!ok) fails++; };
const t0 = Date.now();
const PHYS = ['rain', 'snow', 'wind', 'storm'];
// جهت‌های بدترین باد: تندباد از هر دو طرف، باد ملایم برف فقط از سمت خودش
const signsOf = (L, kind) => { const p = windPlan(L, kind); return WX[kind].gust ? [1, -1] : [p ? p.dsign : 1]; };

// ---------- ۱. هوای قطعی ----------
{
  const count = {}, byClimate = {};
  let same = true, early = true, space = true, n = 0;
  for (const mode of ['forward', 'down', 'up']) for (let lv = 1; lv <= 1000; lv += 9) {
    const salt = (lv * 2654435761) >>> 0;
    const L = generateLevel(lv, mode, salt, {});
    const k = weatherFor(L);
    n++;
    count[k] = (count[k] || 0) + 1;
    const c = climate(L.theme) || 'none';
    (byClimate[c] = byClimate[c] || {})[k] = (byClimate[c][k] || 0) + 1;
    if (weatherFor(generateLevel(lv, mode, salt, {})) !== k || weatherFor({ ...L }) !== k) same = false;
    if (lv < 6 && k !== 'clear') early = false;
    if (!climate(L.theme) && k !== 'clear') space = false;
  }
  check(same, `weather is deterministic from seed + theme (${n} levels)`);
  check(early && space, 'levels 1–5 and space/planet themes are always clear');
  check(WX_KINDS.every((k) => k === 'clear' || count[k] > 0), `every weather appears: ${JSON.stringify(count)}`);
  console.log('      by climate:', JSON.stringify(byClimate));
  // دو مرحلهٔ یکسان با محیط متفاوت هوای جدا دارند؛ همان مرحله در کد مسیر همان هوا
  const L = generateLevel(300, 'forward', 99, {});
  check(weatherFor(L) === weatherFor(JSON.parse(JSON.stringify({ seed: L.seed, level: L.level, theme: L.theme }))), 'course code (seed, level, theme) is enough to rebuild the weather');
}

// ---------- ۲. env خنثی = فیزیک ۴.۰ ----------
{
  let same = true;
  for (const mode of ['forward', 'down', 'up']) for (const lv of [12, 140, 480, 930]) {
    const L = generateValidLevel(lv, mode, lv * 7 + 3, {});
    const a = new Solver(L, L.opts.abilities || {}).run();
    const s = new Solver(L, L.opts.abilities || {});
    s.pl.env = setEnv(calmEnv(), 'clear');
    const b = s.run();
    if (a.ok !== b.ok || a.devTime !== b.devTime || JSON.stringify(a.fails) !== JSON.stringify(b.fails)) same = false;
  }
  check(same && CALM.accel === 1 && CALM.windX === 0 && Object.isFrozen(CALM), 'neutral env gives bit-identical solver runs');
}

// ---------- ۳. چیدمان همان 46144cd ----------
{
  let dir = null;
  try {
    dir = mkdtempSync(join(tmpdir(), 'cinema-ref-'));
    execSync(`git archive ${REF_COMMIT} src | tar -x -C "${dir}"`, { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], shell: '/bin/bash' });
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
    const ref = await import(join(dir, 'src', 'solver.js'));
    const refLevel = await import(join(dir, 'src', 'level.js'));
    const skip = (k, v) => (k === 'col' || k === '_col' || k === '_fallen' || k === 'theme' ? undefined : v);
    const sig = (L) => JSON.stringify([L.platforms, L.route, L.coins, L.hazards, L.grabs, L.powerups, L.shortcuts, L.rails, L.pads, L.fans, L.portals, L.killY, L.segments, L.seed, L.bounds, L.devTime, L.validation && L.validation.attempts], skip);
    let raw = 0, valid = 0, diff = [];
    for (const mode of ['forward', 'down', 'up']) for (let k = 0; k < 100; k++) {
      const lv = 1 + ((k * 101) % 1000), salt = (lv * 2246822519 + k) >>> 0;
      if (sig(generateLevel(lv, mode, salt, {})) !== sig(refLevel.generateLevel(lv, mode, salt, {}))) diff.push(`raw ${mode} ${lv}`);
      raw++;
      if (k % 3 === 0) {
        if (sig(generateValidLevel(lv, mode, salt, {})) !== sig(ref.generateValidLevel(lv, mode, salt, {}))) diff.push(`valid ${mode} ${lv}`);
        valid++;
      }
    }
    check(!diff.length, `${raw} raw + ${valid} validated courses identical to ${REF_COMMIT} ${diff.slice(0, 5).join(', ')}`);
  } catch (e) {
    check(false, `layout identity check could not run: ${e.message}`);
  } finally {
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
}

// ---------- ۴. حل‌کننده با هر هوا روی مرحله‌های زیاد ----------
{
  const N = ALL ? 120 : 40;
  const stats = {};
  let tSolve = Date.now(), broken = 0;
  for (const kind of PHYS) stats[kind] = { full: 0, half: 0, off: 0 };
  for (let i = 0; i < N; i++) {
    const mode = ['forward', 'down', 'up'][i % 3], lv = 6 + ((i * 197) % 995);
    const L = generateValidLevel(lv, mode, (lv * 40503 + i) >>> 0, {});
    for (const kind of PHYS) {
      const k = validateWeather(L, kind);
      stats[kind][k >= 1 ? 'full' : k > 0 ? 'half' : 'off']++;
      // چیزی که بازی واقعاً اعمال می‌کند باید رد شدنی باشد (با هر جهت تندباد)
      if (k > 0) {
        const signs = signsOf(L, kind);
        if (!signs.every((sg) => solverPasses(L, worstEnv(L, kind, k, sg)))) broken++;
      }
    }
  }
  check(broken === 0, `applied weather strength always solvable (${N} levels × ${PHYS.length} weathers, ${((Date.now() - tSolve) / 1000).toFixed(0)}s)`);
  for (const kind of PHYS) {
    const s = stats[kind];
    check(s.full / N >= 0.75, `${kind}: full strength on ${s.full}/${N}, halved ${s.half}, visual-only ${s.off}`);
  }
}

// ---------- ۵. همان ۳۰۰۰ مرحلهٔ validate-all با هوای خودشان ----------
if (ALL) {
  let n = 0, bad = 0, withWx = 0, down = 0;
  const count = {};
  for (const mode of ['forward', 'down', 'up']) {
    for (let lv = 1; lv <= 1000; lv++) {
      const L = generateValidLevel(lv, mode, (lv * 2654435761) >>> 0, {});
      n++;
      if (!L.validation.ok) bad++;
      const kind = weatherFor(L);
      count[kind] = (count[kind] || 0) + 1;
      if (kind === 'clear') continue;
      withWx++;
      const k = validateWeather(L, kind);
      if (k < 1) down++;
      if (k > 0 && WX[kind] && (WX[kind].accel || WX[kind].topSpeed || WX[kind].gust || WX[kind].drift)) {
        const signs = signsOf(L, kind);
        if (!signs.every((sg) => solverPasses(L, worstEnv(L, kind, k, sg)))) bad++;
      }
    }
    console.log(`      ${mode} done ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  check(bad === 0, `validate-all with weather: levels=${n} unpassable=${bad} weathered=${withWx} downgraded=${down} ${JSON.stringify(count)}`);
}

// ---------- ۶. رقبای فیزیکی با هوا ----------
{
  const N = ALL ? 6 : 2;
  const PIVOT = (h, L) => (h.type === 'hammer' ? L.platforms[h.p].top - L.platforms[h.p].y + h.arm + 0.5 : 0);
  let bots = 0, fin = 0, races = 0;
  const per = {};
  for (const mode of ['forward', 'down', 'up']) for (let i = 0; i < N; i++) {
    const kind = PHYS[(races) % PHYS.length];
    const lv = Math.max(6, Math.round(Math.pow(i / Math.max(1, N - 1), 1.6) * 999) + 1);
    const L = generateValidLevel(lv, mode, (lv * 2246822519 + i) >>> 0, {});
    const plan = windPlan(L, kind), k = validateWeather(L, kind, plan);
    const env = setEnv(calmEnv(), kind, k);
    const course = {
      groundY: L.bounds ? L.bounds.minY - 48 : -50,
      hazards: L.hazards.map((h) => ({ ...h, plat: L.platforms[h.p], heights: h.low ? [0.45] : [0.35, 0.95, 1.55, 2.1], pivotY: PIVOT(h, L) })),
      touchCrumble() {}, bouncePlat() {},
    };
    const mgr = new BotManager(L, course, BOT_PERSONAS, BOT_LOOKS, { physics: true, events: {} });
    mgr.planner.env = env;
    for (const b of mgr.bots) b.pilot.pl.env = env;
    mgr.update(0, 0);
    mgr.reset();
    let t = 0;
    for (let s = 0; s < 60; s++) { t += 1 / 60; mgr.update(1 / 60, t); }
    mgr.start();
    const start = t, limit = Math.max(120, (L.devTime || 60) * 4);
    while (t < limit + 1 && !mgr.bots.every((b) => b.finished)) { windAt(env, kind, k, plan, t - start); t += 1 / 60; mgr.update(1 / 60, t); }
    const f = mgr.bots.filter((b) => b.finished).length;
    races++; bots += mgr.bots.length; fin += f;
    const p = (per[kind] = per[kind] || { fin: 0, bots: 0 });
    p.fin += f; p.bots += mgr.bots.length;
    console.log(`      ${mode.padEnd(8)} lv${String(lv).padStart(4)} ${kind.padEnd(5)} k=${k} finished ${f}/${mgr.bots.length}`);
  }
  check(fin / bots >= 0.97, `physics rivals finish with weather: ${((fin / bots) * 100).toFixed(1)}% of ${bots} (${races} races) ${JSON.stringify(per)}`);
}

// ---------- ۷. تندبادها و پاداش ----------
{
  const L = generateValidLevel(400, 'forward', 1234, {});
  const plan = windPlan(L, 'wind'), plan2 = windPlan(L, 'wind');
  check(JSON.stringify(plan) === JSON.stringify(plan2) && plan.list.length > 50, `gust plan deterministic (${plan.list.length} gusts over the race)`);
  let warned = true, range = true, calmGap = true;
  for (const g of plan.list.slice(0, 40)) {
    // در هر لحظهٔ پنجرهٔ هشدار (۱ تا ۰ ثانیه قبل) هشدار هست و باد هنوز صفر است
    for (let d = GUST.warn - 0.05; d > 0.02; d -= 0.1) {
      const s = gustSoon(plan, g.t - d);
      if (!s || s.t !== g.t) warned = false;
      if (Math.abs(gustAt(plan, g.t - d)) > 1e-9) calmGap = false;
    }
    const peak = gustAt(plan, g.t + GUST.up + 0.5);
    if (Math.abs(Math.abs(peak) - 1) > 1e-9 || Math.sign(peak) !== g.s) range = false;
  }
  check(warned && calmGap, 'every gust is announced ≥ 1 s ahead while the air is still calm');
  check(range, 'gusts reach full strength in their own direction');
  const env = calmEnv();
  const s = windAt(env, 'wind', 1, plan, plan.list[0].t + 1);
  check(Math.abs(Math.hypot(env.windX, env.windZ) - Math.abs(s)) < 1e-9 && Math.abs(s) <= WX.wind.gust + 1e-9 && Math.abs(env.windX * plan.axis.z - env.windZ * plan.axis.x) < 1e-9, `wind blows along the cross-course axis, ≤ ${WX.wind.gust} m/s`);
  check(weatherBonus('storm', 1) > weatherBonus('rain', 1) && weatherBonus('rain', 0.5) === weatherBonus('rain', 1) / 2 && weatherBonus('wind', 0) === 0 && weatherBonus('clear', 1) === 0, 'harsher weather pays more; halved/visual-only pay half/nothing');
}

// ---------- ۸. موسیقی پویا ----------
{
  check(Math.abs(mixIntensity(0.5, 0) - 0.2) < 1e-9 && Math.abs(mixIntensity(0.5, 1) - 1) < 1e-9, 'energy sweeps normal racing music from sparse to full');
  let mono = true, cap = true;
  for (const b of [0.5, 0.6, 0.7, 0.85, 0.9, 1]) {
    for (let e = 0; e < 1; e += 0.05) if (mixIntensity(b, e + 0.05) < mixIntensity(b, e) - 1e-12) mono = false;
    for (let e = 0; e <= 1; e += 0.25) { const x = mixIntensity(b, e); if (x > 1 + 1e-12 || (b >= 0.85 && x < b - 1e-12)) cap = false; }
  }
  check(mono, 'more energy never means less music');
  check(cap, 'finish line / overspeed / boss intensity is a floor and never exceeds 1 (no doubling)');
  check(TEMPO_MAX === 0.18, 'tempo range is +0..+18%');
}

console.log(`\n${fails ? `${fails} FAILED` : 'all cinema logic checks passed'} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
process.exit(fails ? 1 : 0);
