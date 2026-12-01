// آزمون منطق خالص «مسابقهٔ آیتمی»: توازن قرعهٔ آیتم بر اساس جایگاه، جای جعبه‌ها، مقصد امن «دریچهٔ میان‌بُر» و هوش رقبا
// اجرا: node tests/items-logic.mjs
import assert from 'node:assert/strict';
import { generateLevel } from '../src/level.js';
import { mulberry32 } from '../src/util.js';
import { PERSONA_KIND } from '../src/social-data.js';
import { ITEMS, ITEM_BY_ID, TUNE, rankFrac, itemWeights, rollItem, placeBoxes, portalTarget, safePlat, STYLE, reactDelay, botWants, LINES } from '../src/items-data.js';

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('✓', name); };
const STRONG = new Set(['pepper', 'portal', 'thunder']);

test('item data: at least 8 original items with full fields', () => {
  assert.ok(ITEMS.length >= 8, `items: ${ITEMS.length}`);
  assert.equal(new Set(ITEMS.map((i) => i.id)).size, ITEMS.length);
  for (const it of ITEMS) {
    assert.ok(it.icon && it.name && it.desc && /^#[0-9a-f]{6}$/i.test(it.color) && it.power > 0, it.id);
    assert.ok(it.w.length === 2 && it.w.every((x) => x >= 0), it.id);
    assert.equal(ITEM_BY_ID[it.id], it);
  }
});

test('rank fraction', () => {
  assert.equal(rankFrac(1, 7), 0);
  assert.equal(rankFrac(7, 7), 1);
  assert.equal(rankFrac(4, 7), 0.5);
  assert.equal(rankFrac(1, 1), 0.5);
});

// توزیع قرعه در هر جایگاه
const dist = (f, opts = {}, N = 40000) => {
  const rng = mulberry32(1234 + Math.round(f * 1000));
  const c = Object.fromEntries(ITEMS.map((i) => [i.id, 0]));
  for (let k = 0; k < N; k++) c[rollItem(f, rng, opts)]++;
  for (const id in c) c[id] /= N;
  return c;
};
const power = (d) => ITEMS.reduce((s, it) => s + d[it.id] * it.power, 0);
const strong = (d) => [...STRONG].reduce((s, id) => s + d[id], 0);

test('comeback: leaders get weaker items, trailing racers stronger', () => {
  const fs = [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1];
  const ds = fs.map((f) => dist(f));
  const pw = ds.map(power);
  console.log('   power by rank 1..7:', pw.map((x) => x.toFixed(2)).join(' '), ' strong share:', ds.map((d) => (strong(d) * 100).toFixed(0) + '%').join(' '));
  for (let i = 1; i < pw.length; i++) assert.ok(pw[i] > pw[i - 1], `power rises with rank: ${pw.join(',')}`);
  assert.equal(ds[0].portal + ds[0].thunder, 0, 'leader never gets portal or thunder');
  assert.ok(strong(ds[0]) < 0.05, `leader strong share ${strong(ds[0])}`);
  assert.ok(strong(ds[6]) > 0.3, `last place strong share ${strong(ds[6])}`);
  assert.ok(ds[0].honey + ds[0].bubble > 0.4, 'leader mostly gets defensive items');
  // هر آیتمی در جایی قابل گرفتن است و هیچ آیتمی بیش از ۳۵٪ نیست
  for (const it of ITEMS) {
    assert.ok(ds.some((d) => d[it.id] > 0.02), `${it.id} reachable`);
    assert.ok(ds.every((d) => d[it.id] < 0.35), `${it.id} never dominates`);
  }
  assert.equal(ds[2].thunder, 0, 'thunder only for the back half');
});

test('roll options: solo race and thunder cooldown', () => {
  const solo = dist(0.5, { solo: true }, 5000);
  for (const id of ['rocket', 'freeze', 'shock', 'ink', 'heist', 'thunder']) assert.equal(solo[id], 0, id);
  assert.equal(dist(1, { thunderCd: true }, 5000).thunder, 0);
  const w = itemWeights(0.5);
  assert.equal(w.length, ITEMS.length);
});

// چند مسیر از هر سه حالت و سختی‌های مختلف
const levels = [];
for (const mode of ['forward', 'down', 'up']) for (const lv of [3, 6, 12, 25, 40, 60, 100, 180, 300, 600]) for (const salt of [1, 7]) levels.push(generateLevel(lv, mode, salt * 97 + lv, { lengthMul: 1.2 }));

test('item boxes sit on safe platforms, inside them, away from start and finish', () => {
  let rows = 0, boxes = 0, few = 0;
  for (const L of levels) {
    const B = placeBoxes(L);
    const r = new Set(B.map((b) => b.idx)).size;
    rows += r; boxes += B.length;
    if (r < 2) few++;
    for (const b of B) {
      const p = L.platforms[b.p];
      assert.ok(safePlat(L, p, undefined, 1.9), `L${L.level} ${L.mode} box on ${p.kind}`);
      assert.ok(b.idx >= 2 && b.idx < L.route.length - 5, 'not at start/finish');
      // مختصات محلی داخل سکو
      const dx = b.x - p.x, dz = b.z - p.z, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      const lx = c * dx - s * dz, lz = s * dx + c * dz;
      assert.ok(Math.abs(lx) <= p.sx / 2 && Math.abs(lz) <= p.sz / 2, 'inside the platform');
      assert.ok(Math.abs(b.y - (p.top + 1.1)) < 1e-6, 'floating above the top');
    }
  }
  console.log(`   ${levels.length} courses: ${(rows / levels.length).toFixed(1)} rows, ${(boxes / levels.length).toFixed(1)} boxes per course; ${few} with fewer than 2 rows`);
  assert.ok(rows / levels.length >= 4, 'enough rows');
  assert.ok(few <= levels.length * 0.1, 'almost every course has 2+ rows');
});

test('portal: always forward, onto a safe platform, never past the next flag or near the finish', () => {
  let tried = 0, found = 0, skip = 0;
  for (const L of levels) {
    const R = L.route;
    for (let from = 0; from < R.length; from++) {
      tried++;
      const t = portalTarget(L, from);
      if (!t) continue;
      found++;
      skip += t.idx - from;
      assert.ok(t.idx > from && t.idx - from <= TUNE.portalSkip[1], `forward ${from}→${t.idx}`);
      assert.ok(t.idx <= R.length - 1 - TUNE.portalEndGap, 'not near the finish');
      const p = L.platforms[t.p];
      assert.ok(safePlat(L, p) && p.kind !== 'finish', `safe ${p.kind}`);
      for (let k = from + 1; k < t.idx; k++) assert.notEqual(R[k].type, 'checkpoint', 'does not skip a checkpoint');
      if (R[t.idx].type === 'checkpoint') assert.equal(R[t.idx].p, t.p);
      else assert.equal(R[t.idx].b.p, t.p);
    }
  }
  console.log(`   portal target found from ${(found / tried * 100).toFixed(0)}% of route entries, avg skip ${(skip / found).toFixed(1)} entries`);
  assert.ok(found / tried > 0.5, 'usable most of the course');
});

test('bot AI: styles per persona and sensible item use', () => {
  for (const id of Object.keys(PERSONA_KIND)) assert.ok(STYLE[PERSONA_KIND[id]], id);
  const rng = mulberry32(5);
  for (const st of ['aggressive', 'cautious', 'random']) for (let i = 0; i < 200; i++) { const d = reactDelay(st, rng); assert.ok(d > 0.2 && d < 4.5, `${st} ${d}`); }
  const base = { ahead: Infinity, behind: Infinity, near6: 0, near10: 0, safe: true, held: 1, rocketIn: false };
  const S = (o) => ({ ...base, ...o });
  assert.ok(botWants('rocket', 'aggressive', S({ ahead: 30 })));
  assert.ok(!botWants('rocket', 'aggressive', S({ ahead: 120 })));
  assert.ok(botWants('bubble', 'cautious', S({})), 'cautious shields right away');
  assert.ok(!botWants('bubble', 'aggressive', S({})) && botWants('bubble', 'aggressive', S({ rocketIn: true })), 'aggressive keeps the shield for an incoming rocket');
  assert.ok(!botWants('honey', 'cautious', S({ behind: 30 })) && botWants('honey', 'cautious', S({ behind: 8 })));
  assert.ok(!botWants('honey', 'random', S({ behind: 5, safe: false })), 'honey only on the ground');
  assert.ok(!botWants('pepper', 'random', S({ safe: false })) && botWants('pepper', 'random', S({})), 'speed only on the ground (planned jumps stay valid)');
  assert.ok(!botWants('portal', 'random', S({ safe: false })));
  assert.ok(!botWants('shock', 'random', S({})) && botWants('shock', 'random', S({ near6: 1 })));
  assert.ok(!botWants('freeze', 'cautious', S({ near10: 1 })) && botWants('freeze', 'cautious', S({ near10: 1, held: 7 })) && botWants('freeze', 'aggressive', S({ near10: 1 })));
  assert.ok(botWants('ink', 'random', S({ ahead: 20 })) && !botWants('ink', 'random', S({ ahead: 80 })));
  assert.ok(botWants('heist', 'random', S({ behind: 10 })));
  assert.ok(botWants('honey', 'cautious', S({ held: 15 })), 'held too long: use it anyway');
  for (const it of ITEMS) assert.equal(typeof botWants(it.id, 'random', S({ ahead: 10, behind: 10, near6: 2, near10: 2 })), 'boolean');
});

test('chat lines for every mood', () => {
  for (const k of ['hitPlayer', 'gotHit', 'blocked']) for (const m of ['cocky', 'friendly', 'funny']) assert.ok(LINES[k][m] && LINES[k][m].length, `${k}.${m}`);
});

test('tuning sanity: effects are short, slowdowns mild', () => {
  assert.ok(TUNE.rocketStun <= 1.5 && TUNE.shockStun <= 1 && TUNE.thunderStun <= 1);
  for (const k of ['honeySlow', 'freezeSlow', 'inkSlow', 'thunderSlow']) assert.ok(TUNE[k] >= 0.4 && TUNE[k] < 1, k);
  assert.ok(TUNE.grace >= 1.5, 'grace time after a hit');
  assert.ok(TUNE.honeyTime * (1 - TUNE.honeySlow) < 1.5 && TUNE.freezeTime * (1 - TUNE.freezeSlow) < 1.5, 'time lost per hit stays small');
});

console.log(`\n${n} tests passed`);
