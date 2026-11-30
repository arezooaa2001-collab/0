// آزمون مدل سازندهٔ مرحله: ۳۰ سند تصادفی ← docToLevel ← Solver، PhysicsWorld و BotManager (بدون رندر)
// به‌علاوهٔ پاک‌سازی کدهای خراب/بدخواه و رفت‌وبرگشت کد اشتراک. اجرا: node tests/editor-levels.mjs
import { KINDS, PALETTE, MAX_ITEMS, sanitizeDoc, newDoc, docToLevel, validateLevel, levelIssues, suggestPlacement, isRoute } from '../src/editor-doc.js';
import { PhysicsWorld } from '../src/physics-world.js';
import { packData, unpackData } from '../src/codes.js';
import { mulberry32 } from '../src/util.js';
import { BOT_LOOKS } from '../src/config.js';
import { BOT_PERSONAS } from '../src/chat.js';

let BotManager = null;
try { ({ BotManager } = await import('../src/bots.js')); } catch (e) { console.log('BotManager could not be imported headless:', e.message); }

const t0 = Date.now();
let failed = 0;
const fail = (msg) => { failed++; console.log('FAIL', msg); };
const finite = (...v) => v.every((x) => typeof x === 'number' && Number.isFinite(x));

// سند تصادفی: هر قطعه با جای‌گذاری هوشمند بعد از یک قطعهٔ تصادفی، با کمی لرزش
function randomDoc(seed, wild) {
  const rng = mulberry32(seed);
  let doc = newDoc(`تصادفی ${seed}`);
  const n = 4 + Math.floor(rng() * (wild ? 40 : 18));
  for (let k = 0; k < n; k++) {
    const kind = PALETTE[Math.floor(rng() * PALETTE.length)];
    const L = docToLevel(doc);
    const refs = doc.items.map((_, i) => i).filter((i) => i < doc.items.length - 1);
    const ref = rng() < 0.7 ? doc.items.length - 2 : refs[Math.floor(rng() * refs.length)];
    const s = suggestPlacement(doc, L, ref, kind);
    for (const o of KINDS[kind].opts) if (rng() < 0.5) s.item[o.k] = Math.floor(rng() * o.vals.length);
    if (wild) { s.item.x += (rng() - 0.5) * 12; s.item.z += (rng() - 0.5) * 12; s.item.y += (rng() - 0.5) * 6; s.item.r = Math.floor(rng() * 24); }
    else if (rng() < 0.3) { s.item.x += (rng() - 0.5) * 2; s.item.y += (rng() - 0.5); }
    doc.items.splice(s.at, 0, s.item);
    if (s.finish) doc.items[doc.items.length - 1] = s.finish;
  }
  doc.theme = ['sunset', 'neon', 'frozen', 'space', 'forest'][seed % 5];
  doc.d = Math.round(rng() * 100) / 100;
  return sanitizeDoc(doc);
}

function checkLevel(L, tag) {
  const P = L.platforms;
  P.forEach((p, i) => {
    if (p.id !== i) fail(`${tag}: platform id ${p.id} != ${i}`);
    if (!finite(p.x, p.y, p.z, p.top, p.yaw, p.sy, p.order, p.seg)) fail(`${tag}: platform ${i} not finite`);
    if (i && p.order <= P[i - 1].order) fail(`${tag}: order not increasing at ${i}`);
    if (p.shape === 'cyl' ? !finite(p.r) : !finite(p.sx, p.sz)) fail(`${tag}: platform ${i} size`);
  });
  const okA = (a) => a && a.p >= 0 && a.p < P.length && finite(a.lx, a.lz);
  L.route.forEach((e, i) => {
    if (e.b && !okA(e.b)) fail(`${tag}: route ${i} bad b`);
    if (e.a && !okA(e.a)) fail(`${tag}: route ${i} bad a`);
    if (e.grab !== undefined && !(e.grab >= 0 && e.grab < L.grabs.length)) fail(`${tag}: route ${i} bad grab`);
    if ((e.type === 'checkpoint' || e.type === 'finish' || e.type === 'ride') && !(e.p >= 0 && e.p < P.length)) fail(`${tag}: route ${i} bad p`);
  });
  const last = L.route[L.route.length - 1];
  if (!last || last.type !== 'finish' || last.p !== L.finish.plat) fail(`${tag}: route must end at finish`);
  if (L.start.plat !== 0 || P[0].kind !== 'start') fail(`${tag}: start`);
  if (L.killY.length !== P.length || !L.killY.every((y) => finite(y))) fail(`${tag}: killY`);
  for (const h of L.hazards) if (!(h.p >= 0 && h.p < P.length) || !finite(h.lz)) fail(`${tag}: hazard`);
  for (const c of L.checkpoints) if (!L.route.some((e) => e.b && e.b.p === c)) fail(`${tag}: checkpoint ${c} not on route`);
  if (!finite(L.bounds.minY, L.bounds.maxY, L.bounds.radius, L.level, L.d, L.seed)) fail(`${tag}: bounds/meta`);
}

// موانع به همان شکلی که Course برای ربات‌ها و بازیکن می‌سازد
function stubCourse(L, pw) {
  const hazards = L.hazards.map((h) => {
    const p = L.platforms[h.p], topOff = p.top - p.y;
    const H = { ...h, plat: p, topOff, col: h._col };
    if (h.type === 'laser') H.heights = h.low ? [0.45] : [0.35, 0.95, 1.55, 2.1];
    if (h.type === 'hammer') H.pivotY = topOff + h.arm + 0.5;
    return H;
  });
  pw.hazards = hazards;
  return { hazards, groundY: pw.groundY, pw, colliders: pw.colliders, bouncePlat() {}, touchCrumble() {}, nearby: (p, r, o) => pw.nearby(p, r, o) };
}
function runBots(L, physics, simSec) {
  const pw = new PhysicsWorld(L);
  const course = stubCourse(L, pw);
  const bm = new BotManager(L, course, BOT_PERSONAS, BOT_LOOKS, { scarf: false, events: {}, physics });
  bm.reset();
  bm.start();
  const dt = 1 / 30;
  let t = 0;
  for (; t < simSec && !bm.bots.every((b) => b.finished); t += dt) { pw.update(t); bm.update(dt, t); }
  return { finished: bm.bots.filter((b) => b.finished).length, total: bm.bots.length, t };
}

// ---------- ۳۰ سند تصادفی ----------
const stats = { valid: 0, botsDone: 0, botsTotal: 0, phys: 0, physTotal: 0 };
for (let s = 1; s <= 30; s++) {
  const wild = s % 6 === 0;
  const doc = randomDoc(s * 7919, wild);
  const tag = `doc#${s}${wild ? '(wild)' : ''}`;
  try {
    const L = docToLevel(doc);
    checkLevel(L, tag);
    const res = validateLevel(L);
    const issues = levelIssues(L, res.fails);
    if (res.ok && !L.editor.issues.length) stats.valid++;
    if (!finite(res.devTime)) fail(`${tag}: devTime`);
    if (!issues.every((x) => typeof x.msg === 'string' && x.items.every((i) => i >= 0 && i < doc.items.length))) fail(`${tag}: issue mapping`);
    new PhysicsWorld(docToLevel(doc));
    if (BotManager) {
      // رقبای مسیری روی هر سند؛ رقبای فیزیکی روی سندهای قابل رد شدن (کندتر)
      const r = runBots(docToLevel(doc), false, 400);
      stats.botsDone += r.finished; stats.botsTotal += r.total;
      if (!wild && r.finished < r.total) fail(`${tag}: only ${r.finished}/${r.total} route bots finished in ${r.t.toFixed(0)}s`);
      if (res.ok && s % 3 === 0) {
        const q = runBots(docToLevel(doc), true, 300);
        stats.phys += q.finished; stats.physTotal += q.total;
        if (!q.finished) fail(`${tag}: no physics bot finished`);
      }
    }
    console.log(`${tag}: items=${doc.items.length} plats=${L.platforms.length} route=${L.route.length} grabs=${L.grabs.length} hazards=${L.hazards.length} ok=${res.ok} fails=${res.fails.length} dev=${res.devTime.toFixed(1)}s`);
  } catch (e) {
    fail(`${tag}: exception ${e.stack}`);
  }
}

// ---------- کدهای خراب و بدخواه ----------
const evil = [
  null, 5, 'x', {}, { items: 'no' }, { items: [] },
  { items: [{ k: '__proto__', x: 1 }, { k: 'constructor' }, { k: 'toString' }, null, 7, 'box'] },
  { name: '<img src=x onerror=alert(1)>‮', theme: 'nope', d: 'hard', items: [{ k: 'box', x: 1e308, y: -1e308, z: NaN, s: 1e9, r: 1e9 }, { k: 'laser', x: Infinity }, { k: 'finish' }, { k: 'finish' }, { k: 'start' }, { k: 'start', x: 5 }] },
  { items: Array.from({ length: 5000 }, (_, i) => ({ k: 'box', x: i, z: i * 4 })) },
];
for (const [i, raw] of evil.entries()) {
  try {
    const d = sanitizeDoc(raw);
    if (!d) continue;
    if (d.items.length > MAX_ITEMS) fail(`evil#${i}: ${d.items.length} items`);
    if (d.items[0].k !== 'start' || d.items[d.items.length - 1].k !== 'finish' || d.items.filter((x) => x.k === 'start' || x.k === 'finish').length !== 2) fail(`evil#${i}: start/finish`);
    if (/[<>‮]/.test(d.name)) fail(`evil#${i}: name not cleaned`);
    for (const it of d.items) if (!Object.prototype.hasOwnProperty.call(KINDS, it.k) || !finite(it.x, it.y, it.z)) fail(`evil#${i}: item`);
    const L = docToLevel(d);
    checkLevel(L, `evil#${i}`);
    validateLevel(L);
  } catch (e) { fail(`evil#${i}: exception ${e.message}`); }
}

// ---------- رفت‌وبرگشت کد ----------
const doc = randomDoc(4242, false);
const code = await packData('OUJL', doc);
const back = sanitizeDoc(await unpackData('OUJL', code));
if (JSON.stringify(back) !== JSON.stringify(doc)) fail('code round-trip mismatch');
if (await unpackData('OUJL', code.slice(0, -5) + '@@@@@')) fail('corrupt code accepted');
if (!isRoute('box') || isRoute('laser')) fail('isRoute');

console.log(`random docs: valid=${stats.valid}/30 · route bots finished ${stats.botsDone}/${stats.botsTotal} · physics bots finished ${stats.phys}/${stats.physTotal} · code ${code.length} chars · ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log(failed ? `FAILED (${failed})` : 'PASS');
process.exit(failed ? 1 : 0);
