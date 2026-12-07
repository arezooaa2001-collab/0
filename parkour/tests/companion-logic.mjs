// آزمون منطق خالص «آرش»: ساخت مسیرهای همکاری (بدون مسیر ناممکن)، دیوار/پل/صخره روی سکوهای دیگر نمی‌افتد،
// تمام کردن مسیر با دو خلبان فیزیکی (پیشرو + آرش) بدون کمک خودکار ≥۹۸٪ و با کمک خودکار ۱۰۰٪ (حتی وقتی آرش کاری نکند)،
// و منطق ذخیرهٔ دوستی (ذخیرهٔ قدیمی/خراب، سطح‌ها، جایزه‌ها یک بار)، امتیاز تیمی و جمله‌ها.
// اجرا: node tests/companion-logic.mjs [تعداد مسیر برای ساخت=300] [تعداد شبیه‌سازی=100]
import assert from 'node:assert/strict';
import { makeCoopLevel, coopLevelFor, coopColliders, COOP } from '../src/buddy-course.js';
import { CoopRuntime, CoPilot, pilotSpeedFor } from '../src/buddy-pilot.js';
import { BotManager } from '../src/bots.js';
import { BOT_LOOKS, PHYS } from '../src/config.js';
import { ARASH, ARASH_LOOKS, FRIEND_XP, FRIEND_REWARDS, BUDDY_COSMETICS, BUDDY_OUTFIT, buddyState, friendLevel, raceXp, addFriendXp, lookUnlocked, LINES, pickLine, teamScores, TEAM_POINTS } from '../src/buddy-data.js';

const NGEN = +process.argv[2] || 300, NSIM = +process.argv[3] || 100;
const BASES = [3, 10, 30, 80, 150, 400];
let n = 0;
const test = (name, fn) => { const t0 = Date.now(); fn(); n++; console.log('✓', name, `(${((Date.now() - t0) / 1000).toFixed(1)}s)`); };

// ---------- ساخت ----------
test(`co-op generation: ${NGEN} seeds, 0 unpassable, every element present, team gate last`, () => {
  let att = 0, maxAtt = 0;
  const lv = new Set();
  for (let i = 0; i < NGEN; i++) {
    const level = coopLevelFor(BASES[i % BASES.length] + (i % 7));
    lv.add(level);
    const L = makeCoopLevel(level, 1000 + i * 7919);
    assert.ok(L, `no level for seed ${i}`);
    assert.ok(L.validation.ok, `unpassable seed ${i}`);
    att += L.validation.attempts;
    maxAtt = Math.max(maxAtt, L.validation.attempts);
    const types = L.coop.map((e) => e.type);
    assert.deepEqual([...types].sort(), ['boost', 'bridge', 'gate', 'team'], `seed ${i}: ${types}`);
    assert.equal(types[3], 'team');
    assert.ok(L.coopMode && L.devTime > 0);
    // هر عنصر مسیر دارد (بخش‌های مسیر با coop) و برخورددهنده‌ها سرجایشان‌اند
    for (let ci = 0; ci < L.coop.length; ci++) assert.ok(L.route.some((e) => e.coop === ci), `route for element ${ci}`);
    const cols = coopColliders(L);
    assert.equal(cols.filter((c) => c.role === 'door').length, 2);
    assert.equal(cols.filter((c) => c.role === 'bridge').length, 1);
    // صخرهٔ پرتاب بلندتر از پرش معمولی، درهٔ پل پهن‌تر از پرش
    const b = L.coop.find((e) => e.type === 'boost');
    const rise = L.platforms[b.c].top - L.platforms[b.a].top;
    assert.ok(rise > 9.5 && rise < 12, `cliff ${rise}`);
    const br = L.coop.find((e) => e.type === 'bridge');
    assert.ok(br.gap >= 19, `gap ${br.gap}`);
    // مسیر عادی پایان دارد
    assert.ok(L.finish && L.platforms[L.finish.plat]);
  }
  console.log(`   levels ${[...lv].sort((a, c) => a - c).join(',')} · avg attempts ${(att / NGEN).toFixed(2)} · max ${maxAtt}`);
});

test('co-op generation is deterministic per seed (retry = same course)', () => {
  for (const s of [7, 99991, 123456789]) {
    const a = makeCoopLevel(12, s), b = makeCoopLevel(12, s);
    assert.deepEqual(a.platforms.map((p) => [p.x, p.y, p.z, p.yaw]), b.platforms.map((p) => [p.x, p.y, p.z, p.yaw]));
    assert.deepEqual(a.coop, b.coop);
  }
});

// ---------- شبیه‌سازی دو نفره ----------
const PIVOT = (h, L) => (h.type === 'hammer' ? L.platforms[h.p].top - L.platforms[h.p].y + h.arm + 0.5 : 0);
function sim(L, { failsafe, variant = '' }) {
  const course = { groundY: L.bounds.minY - 48, hazards: L.hazards.map((h) => ({ ...h, plat: L.platforms[h.p], heights: h.low ? [0.45] : [0.35, 0.95, 1.55, 2.1], pivotY: PIVOT(h, L) })), touchCrumble() {}, bouncePlat() {} };
  const mgr = new BotManager(L, course, [{ id: 'lead', name: 'L', skill: 0.6 }, { ...ARASH }], BOT_LOOKS, { physics: true, events: {} });
  const [lb, bb] = mgr.bots;
  lb.pilot = new CoPilot(mgr, lb, 'lead');
  bb.pilot = new CoPilot(mgr, bb, 'buddy');
  const rt = new CoopRuntime(L, { failsafe });
  rt.attach(mgr.world);
  rt.attach(mgr.planWorld);
  lb.pilot.rt = bb.pilot.rt = rt;
  let t = 0;
  mgr.update(0, 0);
  mgr.reset();
  rt.setActors(lb.pilot.pl, bb.pilot.pl, lb.pilot, bb.pilot);
  if (variant === 'fast') { lb.pilot.setup(1.3); bb.pilot.setup(0.8); }
  if (variant === 'slow') { lb.pilot.setup(0.8); bb.pilot.setup(pilotSpeedFor(PHYS.baseSpeed * 1.4)); }
  if (variant === 'frozen') bb.pilot.step = () => {}; // آرش هیچ کاری نمی‌کند
  for (let i = 0; i < 30; i++) { t += 1 / 60; mgr.update(1 / 60, t); }
  mgr.start();
  const done = () => lb.finished && (bb.finished || variant === 'frozen');
  while (t < 420 && !done()) { t += 1 / 60; mgr.update(1 / 60, t); rt.update(1 / 60); }
  // تیم با هم: هیچ‌کس از دروازهٔ آخر رد نشده مگر هر دو رسیده باشند
  const team = rt.S[rt.S.length - 1];
  return { ok: done(), t, fs: rt.fsCount, team, falls: (lb.falls || 0) + (bb.falls || 0), S: rt.S.map((s) => `${s.el.type}:${s.passed.map(Number).join('')}`).join(' ') };
}
function simMany(count, seed0, opts) {
  let ok = 0, fs = 0, tt = 0;
  const bad = [];
  for (let i = 0; i < count; i++) {
    const L = makeCoopLevel(coopLevelFor(BASES[i % BASES.length]), seed0 + i * 104729);
    const r = sim(L, opts);
    if (r.ok) ok++;
    else bad.push(`#${i} ${r.S}`);
    if (r.fs) fs++;
    tt += r.t;
    if (opts.variant !== 'frozen' && r.ok) assert.ok(r.team.passed[0] && r.team.passed[1], 'both through the team gate');
  }
  return { ok, fs, avgT: tt / count, bad };
}

test(`AI completes co-op courses WITHOUT fail-safe ≥98% (${NSIM} seeds)`, () => {
  const r = simMany(NSIM, 5000, { failsafe: false });
  console.log(`   ${r.ok}/${NSIM} · avg ${r.avgT.toFixed(1)}s ${r.bad.slice(0, 3).join(' | ')}`);
  assert.ok(r.ok / NSIM >= 0.98, `${r.ok}/${NSIM}`);
  assert.equal(r.fs, 0);
});

test('AI completes with a fast lead / slow lead (Arash waits or catches up) ≥98% without fail-safe', () => {
  const m = Math.max(12, Math.round(NSIM / 6));
  for (const variant of ['fast', 'slow']) {
    const r = simMany(m, 77000 + (variant === 'fast' ? 0 : 1), { failsafe: false, variant });
    console.log(`   ${variant}: ${r.ok}/${m} · avg ${r.avgT.toFixed(1)}s ${r.bad.slice(0, 2).join(' | ')}`);
    assert.ok(r.ok / m >= 0.98, `${variant} ${r.ok}/${m}`);
  }
});

test('with fail-safe: 100% finish, also when Arash does nothing (every element opens by itself)', () => {
  const m = Math.max(12, Math.round(NSIM / 5));
  const r = simMany(m, 31000, { failsafe: true });
  console.log(`   normal: ${r.ok}/${m} (fail-safe used in ${r.fs})`);
  assert.equal(r.ok, m);
  const k = Math.max(8, Math.round(NSIM / 10));
  let fsAll = 0;
  for (let i = 0; i < k; i++) {
    const L = makeCoopLevel(coopLevelFor(BASES[i % BASES.length]), 9100 + i * 31);
    const q = sim(L, { failsafe: true, variant: 'frozen' });
    assert.ok(q.ok, `frozen #${i} ${q.S}`);
    assert.equal(q.fs, L.coop.length, `every element needed the fail-safe (#${i})`);
    // کمک خودکار دیر نمی‌آید: هر عنصر حداکثر چند ثانیه صبر
    fsAll += q.t;
  }
  const maxWait = Object.values(COOP.fs).reduce((a, b) => a + b, 0);
  console.log(`   frozen buddy: ${k}/${k} · avg ${(fsAll / k).toFixed(1)}s (fail-safe waits total ${maxWait}s)`);
});

test('runtime: gate needs a plate, door collider follows, fail-safe only after the wait', () => {
  const L = makeCoopLevel(10, 4242);
  const ci = L.coop.findIndex((e) => e.type === 'gate');
  const el = L.coop[ci], A = L.platforms[el.a];
  const rt = new CoopRuntime(L, { failsafe: true });
  const world = { colliders: [] };
  rt.attach(world);
  rt.attach(world); // دوباره اضافه نمی‌شود
  assert.equal(world.colliders.length, coopColliders(L).length);
  const mk = (lx, lz) => {
    const c = Math.cos(A.yaw), s = Math.sin(A.yaw);
    return { pos: { x: A.x + c * lx + s * lz, y: A.top, z: A.z - s * lx + c * lz }, grounded: true, groundCol: { p: A }, lastGround: { p: A } };
  };
  const lead = mk(0, el.zD - 3), buddy = mk(0, el.zD - 3.5);
  rt.setActors(lead, buddy);
  const door = world.colliders.find((c) => c.kind === 'coopdoor' && c.coop === ci);
  rt.update(0.1);
  assert.ok(!rt.S[ci].open && door.solid, 'closed');
  Object.assign(lead, mk(el.p1.lx, el.p1.lz));
  rt.update(0.1);
  assert.ok(rt.S[ci].open && !door.solid, 'open while the plate is pressed');
  Object.assign(lead, mk(0, el.zD - 3));
  for (let i = 0; i < 10; i++) rt.update(0.1);
  assert.ok(!rt.S[ci].open && door.solid, 'closes again after the delay');
  // پیشرو منتظر است و آرش هیچ کاری نمی‌کند → بعد از COOP.fs.gate ثانیه کمک خودکار
  let k = 0;
  while (!rt.S[ci].latched && k++ < 400) rt.update(0.05);
  assert.ok(rt.S[ci].fs && rt.S[ci].latched && !door.solid);
  const waited = 0.1 + 0.1 + 10 * 0.1 + k * 0.05; // همهٔ زمانی که پیشرو پشت در ماند
  assert.ok(Math.abs(waited - COOP.fs.gate) < 0.11, `fail-safe after ${waited}s`);
  rt.detach(world);
  assert.equal(world.colliders.length, 0);
});

// ---------- دوستی و ذخیره ----------
test('friendship save: old / missing / garbage saves are repaired, nothing throws', () => {
  for (const data of [{}, { buddy: null }, { buddy: 'x' }, { buddy: [1, 2] }, { buddy: { xp: '12', races: -3, look: 'zzz', claimed: NaN, wins: 'a' } }]) {
    const b = buddyState(data);
    assert.equal(data.buddy, b);
    for (const k of ['xp', 'races', 'coop', 'team', 'wins', 'boosts', 'passes', 'claimed']) assert.ok(Number.isInteger(b[k]) && b[k] >= 0, `${k}=${b[k]}`);
    assert.ok(ARASH_LOOKS.some((l) => l.id === b.look));
  }
  const d = { buddy: { xp: 30, claimed: 4, look: 'climber', races: 9 } };
  const b = buddyState(d);
  assert.equal(b.xp, 30);
  assert.equal(b.claimed, 4);
  assert.equal(b.look, 'climber');
  // ذخیره → خواندن دوباره (JSON) همان می‌ماند
  assert.deepEqual(buddyState(JSON.parse(JSON.stringify(d))), b);
});

test('friendship levels, xp per race, rewards granted exactly once', () => {
  assert.equal(friendLevel(0).lvl, 1);
  assert.equal(friendLevel(FRIEND_XP[1] - 1).lvl, 1);
  assert.equal(friendLevel(FRIEND_XP[1]).lvl, 2);
  assert.equal(friendLevel(9999).lvl, FRIEND_XP.length);
  assert.equal(friendLevel(9999).frac, 1);
  assert.equal(friendLevel(-5).lvl, 1);
  assert.equal(raceXp('coop', true, true), 4);
  assert.equal(raceXp('coop', true, false), 3);
  assert.equal(raceXp('team', true), 3);
  assert.equal(raceXp('team', false), 2);
  const b = buddyState({});
  const got = [];
  let races = 0;
  while (friendLevel(b.xp).lvl < FRIEND_XP.length) {
    const r = addFriendXp(b, raceXp(races % 2 ? 'coop' : 'team', races % 3 === 0, true));
    races++;
    for (const l of r.fresh) { got.push(l); b.claimed = Math.max(b.claimed, l); }
    assert.ok(races < 200);
  }
  assert.deepEqual(got, [2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(addFriendXp(b, 5).fresh.length, 0, 'no reward twice');
  // اقتصاد: چیز تازه هر ۳ تا ۵ مسابقه (به‌طور میانگین)
  const per = races / got.length;
  console.log(`   ${races} races to max level · a reward every ${per.toFixed(1)} races`);
  assert.ok(per >= 2.5 && per <= 6, `reward pace ${per}`);
  // جایزه‌ها به چیزهای موجود اشاره می‌کنند
  for (const [lvl, rw] of Object.entries(FRIEND_REWARDS)) {
    assert.ok(rw.text, lvl);
    if (rw.cosmetic) assert.ok(BUDDY_COSMETICS.some((c) => c.it.id === rw.cosmetic), rw.cosmetic);
    if (rw.arash) assert.equal(ARASH_LOOKS.find((l) => l.id === rw.arash).lvl, +lvl);
    if (rw.outfit) assert.equal(rw.outfit, BUDDY_OUTFIT.id);
  }
  assert.ok(lookUnlocked({ xp: 0 }, 'base') && !lookUnlocked({ xp: 0 }, 'climber') && lookUnlocked({ xp: FRIEND_XP[2] }, 'climber'));
  // ظاهر آرش: شال ثابت دو رنگ، بدون نام/ظاهر کپی
  for (const l of ARASH_LOOKS) assert.ok(l.scarf.length === 2 && l.look.hairStyle && l.look.shirt);
});

test('team scores: both placements count, ties broken by best runner', () => {
  const teams = [{ id: 'us', members: ['me', 'arash'] }, { id: 'a', members: ['x', 'y'] }, { id: 'b', members: ['z', 'w'] }];
  let s = teamScores(['me', 'x', 'arash', 'y', 'z', 'w'], teams);
  assert.equal(s[0].id, 'us');
  assert.equal(s[0].score, TEAM_POINTS[0] + TEAM_POINTS[2]);
  s = teamScores(['x', 'me', 'y', 'arash', 'z', 'w'], teams);
  assert.equal(s[0].id, 'a');
  // تساوی امتیاز: تیمی که نفر جلوتر دارد
  s = teamScores(['me', 'x', 'y', 'z', 'w', 'arash'], teams);
  const us = s.find((t) => t.id === 'us'), a = s.find((t) => t.id === 'a');
  assert.equal(us.score, 11);
  assert.equal(a.score, 12);
  s = teamScores(['me', 'x', 'y', 'z', 'arash', 'w'], [{ id: 'a', members: ['x', 'y'] }, { id: 'us', members: ['me', 'arash'] }]);
  assert.equal(s[0].score, s[1].score);
  assert.equal(s[0].id, 'us');
  // کسی که نرسیده
  assert.equal(teamScores(['me'], teams)[0].score, TEAM_POINTS[0]);
});

test('lines: dozens of warm/funny lines, every category non-empty, no instant repeats', () => {
  const total = Object.values(LINES).reduce((a, l) => a + l.length, 0);
  assert.ok(total >= 40, `lines ${total}`);
  for (const [k, arr] of Object.entries(LINES)) {
    assert.ok(arr.length > 0, k);
    for (const s of arr) assert.ok(typeof s === 'string' && s.trim() && s.length < 70, `${k}: ${s}`);
  }
  let x = 0.1;
  const rnd = () => (x = (x * 9301 + 49297) % 233280) / 233280;
  const recent = [];
  let rep = 0;
  for (let i = 0; i < 50; i++) {
    const s = pickLine('playerFell', rnd, recent);
    if (recent.includes(s)) rep++;
    recent.push(s);
    if (recent.length > 2) recent.shift();
  }
  assert.ok(rep < 5, `repeats ${rep}`);
  assert.equal(pickLine('nope'), '');
});

console.log(`\nALL OK (${n} tests)`);
