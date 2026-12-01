// آزمون سازوکارهای مسیر (Node، بدون رندر): ریل، پد سرعت، فن هوا و دروازه روی مرحله‌های دست‌ساز —
// فیزیک بازیکن، اعتبارسنجی حل‌کننده (پرش پد باید با و بدون پد شدنی باشد)، رقبای فیزیکی و ساده،
// حداقل مرحلهٔ هر سگمنت، و اینکه با mechanics=false سازندهٔ مرحله دقیقاً همان مسیر نسخهٔ قبل را می‌سازد.
// اجرا: node tests/mech-physics.mjs
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { mkdtempSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PhysicsWorld } from '../src/physics-world.js';
import { Player } from '../src/player.js';
import { Solver, generateValidLevel } from '../src/solver.js';
import { generateLevel } from '../src/level.js';
import { MECH, railCurve } from '../src/mech-phys.js';
import { PHYS, BOT_LOOKS } from '../src/config.js';
import { BotManager } from '../src/bots.js';
import { BOT_PERSONAS } from '../src/chat-data.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// مولد مرحلهٔ پیش از سازوکارها (برای بررسی «پرچم خاموش = همان مسیر»)؛ اگر در تاریخچه نبود، HEAD
const REF_COMMIT = '7b9b65f';
let fails = 0;
const test = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n    ', e.message); }
};
const H = 1 / 120;
const IN = (x = 0, z = 0) => ({ x, z, mag: Math.hypot(x, z), jumpHeld: false, slide: false, slideHeld: false, focusHeld: false });

// ---------- مرحلهٔ دست‌ساز ----------
// plats: [{x, top, z, sx, sz, kind?, yaw?}]؛ سکوی اول شروع و آخری پایان است
function makeLevel(plats, extra = {}) {
  const L = {
    level: 50, mode: 'forward', seed: 1234, salt: 0, d: 0.4, theme: null, opts: {},
    platforms: [], hazards: [], coins: [], route: [], checkpoints: [], segments: [], grabs: [], powerups: [], shortcuts: [],
    rails: [], pads: [], fans: [], portals: [], start: null, finish: null, tower: null, boss: null,
    ...extra,
  };
  plats.forEach((q, i) => {
    const kind = i === 0 ? 'start' : i === plats.length - 1 ? 'finish' : q.kind || 'static';
    const sy = kind === 'start' || kind === 'finish' ? 2 : 0.9;
    L.platforms.push({ id: i, order: i, seg: 0, shape: 'box', kind, x: q.x, y: q.top - sy / 2, z: q.z, sx: q.sx || 4, sy, sz: q.sz || 4, top: q.top, yaw: q.yaw || 0 });
  });
  const tops = L.platforms.map((p) => p.top);
  L.killY = [Math.min(...tops, ...(L.fans || []).map((f) => f.y0)) - 9];
  const s = L.platforms[0], f = L.platforms[L.platforms.length - 1];
  L.start = { x: s.x, y: s.top, z: s.z - 3, yaw: s.yaw, plat: 0 };
  L.finish = { x: f.x, y: f.top, z: f.z, yaw: f.yaw, plat: f.id };
  let minY = Infinity, maxY = -Infinity;
  for (const p of L.platforms) { minY = Math.min(minY, p.top); maxY = Math.max(maxY, p.top); }
  L.bounds = { minY, maxY, center: { x: 0, z: 0 }, radius: 60, points: L.platforms.map((p) => ({ x: p.x, y: p.top, z: p.z })) };
  return L;
}
const a = (p, lx, lz) => ({ p, lx, lz });
const entry = (L, p) => -L.platforms[p].sz / 2 + 1;
const exit = (L, p) => L.platforms[p].sz / 2 - 0.5;
// مسیر: شروع → (ورودی‌ها) → پایان
function route(L, steps) {
  const R = L.route;
  R.push({ type: 'run', a: a(0, 0, -3), b: a(0, 0, exit(L, 0)), hard: 0.05 });
  for (const s of steps) R.push(s);
  const fin = L.platforms.length - 1;
  R.push({ type: 'jump', b: a(fin, 0, -L.platforms[fin].sz / 2 + 2), h: 1, hard: 0.3 }, { type: 'finish', p: fin });
  return L;
}
function world(L) {
  const pw = new PhysicsWorld(L);
  return { pw, ad: { pw, hazards: [], nearby: (p, r, o) => pw.nearby(p, r, o) } };
}
function player(ev = {}) {
  const pl = new Player(null, ev, { headless: true });
  pl.setAbilities({ speed: 0, jump: 0, doubleJump: 0, magnet: 0 }, { tricks: ['front', 'spin'], grapple: false, focus: false });
  return pl;
}
function sim(pl, ad, sec, inp, until) {
  for (let k = 0; k < sec / H; k++) {
    ad.pw.update(k * H);
    pl.step(H, typeof inp === 'function' ? inp(k) : inp, ad, k * H);
    if (until && until(k)) return k;
  }
  return -1;
}
const hs = (pl) => Math.hypot(pl.vel.x, pl.vel.z);
function bots(L, physics) {
  const course = { groundY: L.bounds.minY - 48, hazards: [], touchCrumble() {}, bouncePlat() {} };
  const mgr = new BotManager(L, course, BOT_PERSONAS, BOT_LOOKS, { physics, events: {} });
  mgr.reset();
  let t = 0;
  mgr.start();
  while (t < 90 && !mgr.bots.every((b) => b.finished)) { t += 1 / 60; mgr.update(1 / 60, t); }
  return mgr.bots.filter((b) => b.finished).length;
}

// ---------- مرحله‌ها ----------
// پد سرعت: باند ۹ متری با پد، شکاف gap، سکوی فرود بلند
function padLevel(gap) {
  const L = makeLevel([{ x: 0, top: 0, z: 0, sx: 16, sz: 14 }, { x: 0, top: 0, z: 13, sz: 9, sx: 3 }, { x: 0, top: 0, z: 17.5 + gap + 6, sz: 12, sx: 4 }, { x: 0, top: 0, z: 17.5 + gap + 12 + 10, sx: 16, sz: 16 }]);
  L.pads.push({ p: 1, lx: 0, lz: 1.1, ry: 0, w: 2, l: 1.8 });
  return route(L, [
    { type: 'jump', b: a(1, 0, entry(L, 1)), h: 1, hard: 0.3 },
    { type: 'run', a: a(1, 0, entry(L, 1)), b: a(1, 0, 2.2), hard: 0.05 },
    { type: 'jump', b: a(2, 0, entry(L, 2)), h: 1, hard: 0.3, pad: 0 },
    { type: 'run', a: a(2, 0, entry(L, 2)), b: a(2, 0, exit(L, 2)), hard: 0.05 },
  ]);
}
// ریل: از لبهٔ سکوی ۱ تا روی سکوی فرود، ۲٫۵ متر شیب پایین
function railLevel() {
  const L = makeLevel([{ x: 0, top: 0, z: 0, sx: 16, sz: 14 }, { x: 0, top: 0, z: 10, sz: 5 }, { x: 1.5, top: -2.95, z: 12.5 + 0.9 + 15 + 5 - 0.8, sz: 10, yaw: 0.2 }, { x: 4, top: -2.95, z: 50, sx: 16, sz: 16 }]);
  const S = { x: 0, y: 0.4, z: 13.4 }, E = { x: 1.5, y: -2.5, z: 13.4 + 15 }, C = { x: -0.5, y: -0.8, z: 13.4 + 7.5 };
  L.rails.push({ pts: railCurve(S, C, E, 11) });
  return route(L, [
    { type: 'jump', b: a(1, 0, entry(L, 1)), h: 1, hard: 0.3 },
    { type: 'run', a: a(1, 0, entry(L, 1)), b: a(1, 0, exit(L, 1)), hard: 0.05 },
    { type: 'rail', rail: 0, b: a(2, 0, 0), hard: 0.12 },
    { type: 'run', a: a(2, 0, 0), b: a(2, 0, exit(L, 2)), hard: 0.05 },
  ]);
}
// فن: ستون باد بین سکوی ۱ و سکوی ۶ متر بالاتر
function fanLevel() {
  const L = makeLevel([{ x: 0, top: 0, z: 0, sx: 16, sz: 14 }, { x: 0, top: 0, z: 10, sz: 5 }, { x: 0, top: 6, z: 12.5 + 2.6 + 1.8 + 0.4 + 2.25, sz: 4.5 }, { x: 0, top: 6, z: 32, sx: 16, sz: 16 }]);
  L.fans.push({ x: 0, z: 12.5 + 2.6, y0: -3, y1: 8.4, r: 1.8 });
  L.killY = [-12];
  return route(L, [
    { type: 'jump', b: a(1, 0, entry(L, 1)), h: 1, hard: 0.3 },
    { type: 'run', a: a(1, 0, entry(L, 1)), b: a(1, 0, exit(L, 1)), hard: 0.05 },
    { type: 'fan', fan: 0, b: a(2, 0, entry(L, 2)), hard: 0.15 },
    { type: 'run', a: a(2, 0, entry(L, 2)), b: a(2, 0, exit(L, 2)), hard: 0.05 },
  ]);
}
// دروازه: حلقهٔ روی سکوی ۱ (رو به +z) → حلقهٔ رو به +x روی سکویی ۲۰ متر دورتر و ۵ متر پایین‌تر
function portalLevel() {
  const L = makeLevel([{ x: 0, top: 0, z: 0, sx: 16, sz: 14 }, { x: 0, top: 0, z: 11, sz: 7 }, { x: 20, top: -5, z: 30, sz: 8, yaw: Math.PI / 2 }, { x: 35, top: -5, z: 30, sx: 16, sz: 16, yaw: Math.PI / 2 }]);
  L.portals.push({ a: { x: 0, y: 1.3, z: 13, yaw: 0 }, b: { x: 17.2, y: -3.7, z: 30, yaw: Math.PI / 2 }, r: MECH.portalR });
  return route(L, [
    { type: 'jump', b: a(1, 0, entry(L, 1)), h: 1, hard: 0.3 },
    { type: 'run', a: a(1, 0, entry(L, 1)), b: a(1, 0, -0.6), hard: 0.05 },
    { type: 'portal', portal: 0, b: a(2, 0, -1.2), hard: 0.05 },
    { type: 'run', a: a(2, 0, -1.2), b: a(2, 0, exit(L, 2)), hard: 0.05 },
  ]);
}

// ---------- پد سرعت ----------
await test('speed pad: boost along the arrows, kept on the ground for a moment', () => {
  const L = padLevel(3.5), { ad } = world(L), ev = [];
  const pl = player({ onSpeedPad: (i) => ev.push(i) });
  pl.spawn({ x: 0, y: 0, z: 11 }, 0);
  pl.grounded = true; pl.groundCol = ad.pw.colliders[1];
  pl.vel.set(0, 0, PHYS.baseSpeed);
  sim(pl, ad, 0.6, IN(0, 1), () => pl.padT > 0);
  assert.equal(ev.length, 1, 'onSpeedPad once');
  assert.ok(hs(pl) >= PHYS.baseSpeed + MECH.padAdd - 0.01, `speed ${hs(pl)}`);
  sim(pl, ad, 0.25, IN(0, 0));
  assert.ok(pl.grounded && hs(pl) > PHYS.baseSpeed * 1.5, `still fast without input: ${hs(pl).toFixed(1)}`);
  assert.ok(Math.abs(pl.vel.x) < 0.5 && pl.vel.z > 0, 'direction = pad direction');
});
await test('speed pad: no boost walking backwards over it; boost follows a rotated platform', () => {
  const L = padLevel(3.5), { ad } = world(L);
  const pl = player();
  pl.spawn({ x: 0, y: 0, z: 15.5 }, Math.PI);
  pl.grounded = true; pl.groundCol = ad.pw.colliders[1];
  pl.vel.set(0, 0, -PHYS.baseSpeed);
  sim(pl, ad, 0.5, IN(0, -1));
  assert.ok(pl.padT <= 0 && hs(pl) <= PHYS.baseSpeed + 0.01, 'backwards: no boost');
  L.platforms[1].yaw = 0.6;
  const W2 = world(L), pl2 = player();
  const c = W2.pw.colliders[1], fx = Math.sin(0.6), fz = Math.cos(0.6);
  pl2.spawn({ x: c.cx + fx * -0.5, y: 0, z: c.cz + fz * -0.5 }, 0.6);
  pl2.grounded = true; pl2.groundCol = c;
  pl2.vel.set(fx * 7, 0, fz * 7);
  sim(pl2, W2.ad, 0.15, IN(fx, fz), () => pl2.padT > 0);
  const d = (pl2.vel.x * fx + pl2.vel.z * fz) / hs(pl2);
  assert.ok(pl2.padT > 0 && d > 0.99, `rotated pad boosts along its arrows (${d.toFixed(3)})`);
});
await test('speed pad: solver validates with AND without the pad', () => {
  const ok = new Solver(padLevel(3.6)).run();
  assert.ok(ok.ok, `reachable gap: ${ok.fails}`);
  // شکافی که فقط با پد رد می‌شود باید رد شود (بدون پد شدنی نیست)
  const far = padLevel(7.5);
  const S = new Solver(far), r = S.run();
  assert.ok(!r.ok && r.fails.includes(3), 'pad-only gap rejected');
  assert.ok(S.trial(3, 1).ok, 'but the pad jump itself works with the pad');
});

// ---------- ریل ----------
await test('rail: landing starts a grind, speed builds on the slope, pose flag', () => {
  const L = railLevel(), { ad, pw } = world(L), ev = [];
  const pl = player({ onGrind: (on, i, how) => ev.push([on, how]) });
  const R = pw.mech.rails[0], p = R.pts[2];
  pl.spawn({ x: p[0], y: p[1] + 1.2, z: p[2] }, 0);
  pl.vel.set(0, -1, PHYS.baseSpeed);
  pl.grounded = false;
  sim(pl, ad, 0.5, IN(), () => pl.grind);
  assert.ok(pl.grind && ev[0][0] === true, 'grind started');
  const v0 = pl.grind.v;
  sim(pl, ad, 0.5, IN());
  assert.ok(pl.grind && pl.grind.v > v0 + 1, `speed builds ${v0.toFixed(1)} → ${pl.grind.v.toFixed(1)}`);
  assert.ok(pl.busy && !pl.grounded, 'busy while grinding');
  pl.char = { root: { position: { set() {} }, rotation: { set() {} } }, update() {} };
  pl.headless = false;
  pl.updateVisual(1 / 60);
  assert.ok(pl.pose.grind, 'pose.grind');
});
await test('rail: jump off any time, land back on it, end launches forward', () => {
  const L = railLevel(), { ad, pw } = world(L), ev = [];
  const pl = player({ onGrind: (on, i, how) => ev.push([on, how]) });
  const R = pw.mech.rails[0], p = R.pts[1];
  pl.spawn({ x: p[0], y: p[1] + 0.3, z: p[2] }, 0);
  pl.vel.set(0, -1, PHYS.baseSpeed);
  sim(pl, ad, 0.3, IN(), () => pl.grind);
  pl.jumpBuf = 0.15;
  sim(pl, ad, H * 2, { ...IN(), jumpHeld: true });
  assert.ok(!pl.grind && pl.vel.y > 7 && ev.some((e) => e[1] === 'jump'), `jumped off (vy ${pl.vel.y.toFixed(1)})`);
  // تا railCd تمام نشده دوباره نمی‌گیرد، بعد روی همان ریل فرود می‌آید
  sim(pl, ad, 1.5, { ...IN(), jumpHeld: true }, () => pl.grind);
  assert.ok(pl.grind, 'landed back on the rail');
  sim(pl, ad, 4, IN(), () => !pl.grind);
  const end = ev[ev.length - 1];
  assert.ok(!pl.grind && end[1] === 'end' && pl.vel.y > MECH.railLaunchUp - 0.5 && hs(pl) > 9, `end launch (vy ${pl.vel.y.toFixed(1)}, v ${hs(pl).toFixed(1)})`);
  sim(pl, ad, 2, IN(0, 1), () => pl.grounded);
  assert.ok(pl.grounded && pl.groundCol.id === 2, 'lands on the landing platform');
});
await test('rail: no grab while rising fast or when far to the side; tricks on the rail reward flow', () => {
  const L = railLevel(), { ad, pw } = world(L);
  const R = pw.mech.rails[0], p = R.pts[3];
  const up = player();
  up.spawn({ x: p[0], y: p[1] - 0.2, z: p[2] }, 0);
  up.vel.set(0, 9, 6); up.grounded = false;
  sim(up, ad, 0.12, IN());
  assert.ok(!up.grind, 'rising through the rail does not snap');
  const side = player();
  side.spawn({ x: p[0] + 1.2, y: p[1] + 0.3, z: p[2] }, 0);
  side.vel.set(0, -1, 6); side.grounded = false;
  sim(side, ad, 0.3, IN());
  assert.ok(!side.grind, '1.2 m to the side does not snap');
  const ev = [];
  const tr = player({ onTrickLand: (good, combo) => ev.push([good, combo]) });
  const q = R.pts[1];
  tr.spawn({ x: q[0], y: q[1] + 0.2, z: q[2] }, 0);
  tr.vel.set(0, -1, 7.4); tr.grounded = false;
  sim(tr, ad, 0.3, IN(), () => tr.grind);
  sim(tr, ad, 0.1, IN());
  tr.trickBuf = 0.25;
  sim(tr, ad, 0.7, IN());
  assert.ok(ev.length === 1 && ev[0][0] === true && tr.flow > 0.1, `rail trick counted (${JSON.stringify(ev)}, flow ${tr.flow.toFixed(2)})`);
});
await test('rail: solver validates; rivals (physics + simple) finish', () => {
  const L = railLevel();
  const r = new Solver(L).run();
  assert.ok(r.ok, `fails ${r.fails}`);
  assert.equal(bots(railLevel(), true), 6, 'physics rivals');
  assert.equal(bots(railLevel(), false), 6, 'simple rivals');
});

// ---------- فن هوا ----------
await test('updraft: lifts to a capped rise speed, floats near the top, normal air control', () => {
  const L = fanLevel(), { ad, pw } = world(L), ev = [];
  const pl = player({ onFan: (on) => ev.push(on) });
  const f = pw.mech.fans[0];
  pl.spawn({ x: f.x, y: f.y0 + 0.5, z: f.z }, 0);
  pl.vel.set(0, -4, 0); pl.grounded = false;
  let maxVy = -99;
  sim(pl, ad, 1.0, IN(), () => { maxVy = Math.max(maxVy, pl.vel.y); });
  assert.ok(ev[0] === true && pl.inFan === 0, 'entered the column');
  assert.ok(maxVy <= MECH.fanRise + 1e-6 && maxVy > MECH.fanRise - 0.5, `rise capped at ${MECH.fanRise} (${maxVy.toFixed(2)})`);
  sim(pl, ad, 2.5, IN());
  assert.ok(pl.pos.y > f.y1 - 2.2 && pl.pos.y < f.y1 + 0.2 && Math.abs(pl.vel.y) < 4, `hovering near the top (${pl.pos.y.toFixed(2)} / ${f.y1})`);
  const x0 = pl.pos.x;
  sim(pl, ad, 0.25, IN(1, 0));
  assert.ok(pl.vel.x > PHYS.baseSpeed * 0.7 && pl.pos.x > x0 + 0.8, `air control (${pl.vel.x.toFixed(1)} m/s)`);
  sim(pl, ad, 0.4, IN(1, 0));
  assert.ok(pl.inFan === -1 && ev[ev.length - 1] === false, 'leaves the column');
});
await test('updraft: solver validates the climb; rivals finish', () => {
  const r = new Solver(fanLevel()).run();
  assert.ok(r.ok, `fails ${r.fails}`);
  // بدون ستون باد سکوی بالا دست‌یافتنی نیست
  const no = fanLevel();
  no.fans = [];
  assert.ok(!new Solver(no).run().ok, 'unreachable without the fan');
  assert.equal(bots(fanLevel(), true), 6, 'physics rivals');
  assert.equal(bots(fanLevel(), false), 6, 'simple rivals');
});

// ---------- دروازه ----------
await test('portal: teleports, keeps speed rotated to the exit direction', () => {
  const L = portalLevel(), { ad } = world(L), ev = [];
  const pl = player({ onPortal: (i) => ev.push(i) });
  pl.spawn({ x: 0.4, y: 0, z: 11.5 }, 0);
  pl.grounded = true; pl.groundCol = ad.pw.colliders[1];
  pl.vel.set(0, 0, PHYS.baseSpeed);
  sim(pl, ad, 0.4, IN(0, 1), () => pl.tpN > 0);
  assert.equal(ev.length, 1, 'one teleport');
  const b = L.portals[0].b;
  assert.ok(Math.hypot(pl.pos.x - b.x, pl.pos.z - (b.z - 0.4)) < 0.6, `exits at ring b keeping the side offset (${pl.pos.x.toFixed(2)}, ${pl.pos.z.toFixed(2)})`);
  assert.ok(Math.abs(hs(pl) - PHYS.baseSpeed) < 0.3 && pl.vel.x > PHYS.baseSpeed * 0.98, `speed kept and rotated (${pl.vel.x.toFixed(2)}, ${pl.vel.z.toFixed(2)})`);
  assert.ok(Math.abs(pl.yaw - Math.PI / 2) < 0.05, 'yaw rotated');
  sim(pl, ad, 0.5, IN(1, 0), () => pl.grounded);
  assert.ok(pl.grounded && pl.groundCol.id === 2, 'lands on the exit platform');
});
await test('portal: no teleport backwards or outside the ring', () => {
  const L = portalLevel(), { ad } = world(L);
  const back = player();
  back.spawn({ x: 0, y: 0, z: 14 }, Math.PI);
  back.grounded = true; back.groundCol = ad.pw.colliders[1];
  back.vel.set(0, 0, -PHYS.baseSpeed);
  sim(back, ad, 0.4, IN(0, -1));
  assert.equal(back.tpN, 0, 'backwards through the ring');
  const out = player();
  out.spawn({ x: 1.45, y: 0, z: 11.5 }, 0);
  out.grounded = true; out.groundCol = ad.pw.colliders[1];
  out.vel.set(0, 0, PHYS.baseSpeed);
  sim(out, ad, 0.4, IN(0, 1));
  assert.equal(out.tpN, 0, 'outside the ring radius');
});
await test('portal: solver validates; rivals finish', () => {
  const r = new Solver(portalLevel()).run();
  assert.ok(r.ok, `fails ${r.fails}`);
  assert.equal(bots(portalLevel(), true), 6, 'physics rivals');
  assert.equal(bots(portalLevel(), false), 6, 'simple rivals');
});
await test('speed pad: rivals finish (both kinds)', () => {
  assert.equal(bots(padLevel(3.6), true), 6, 'physics rivals');
  assert.equal(bots(padLevel(3.6), false), 6, 'simple rivals');
});

// ---------- سازندهٔ مرحله ----------
await test('generator: minimum levels, every mode, flag off removes them', () => {
  const MIN = { speedpad: 8, rail: 12, updraft: 18, portal: 25 };
  const seen = {};
  for (const mode of ['forward', 'down', 'up']) for (let lv = 1; lv <= 1000; lv += 3) {
    const L = generateLevel(lv, mode, lv * 13 + 1, {});
    for (const id of L.segments) if (MIN[id]) { assert.ok(lv >= MIN[id], `${id} at level ${lv}`); seen[`${id}/${mode}`] = (seen[`${id}/${mode}`] || 0) + 1; }
    assert.equal(L.rails.length + L.pads.length + L.fans.length + L.portals.length > 0, L.segments.some((s) => MIN[s]));
    const off = generateLevel(lv, mode, lv * 13 + 1, { flags: { mechanics: false } });
    assert.ok(!off.segments.some((s) => MIN[s]) && !off.rails.length && !off.pads.length && !off.fans.length && !off.portals.length, `flag off at ${lv}`);
  }
  for (const id of Object.keys(MIN)) for (const mode of ['forward', 'down', 'up']) assert.ok(seen[`${id}/${mode}`] > 3, `${id} appears in ${mode} (${seen[`${id}/${mode}`] || 0})`);
  console.log('      segment counts:', JSON.stringify(seen));
});
await test('generator: mechanics levels validate (sequence of all four, every mode)', () => {
  for (const mode of ['forward', 'down', 'up']) for (const lv of [30, 150, 600, 1000]) {
    const L = generateValidLevel(lv, mode, lv + 5, { sequence: ['speedpad', 'rail', 'hop', 'updraft', 'portal', 'rail'] });
    assert.ok(L.validation.ok && !L.validation.bridged, `${mode} ${lv}: ${L.validation.fails}`);
  }
});

// ---------- پرچم خاموش = دقیقاً همان مسیر قبلی ----------
await test('mechanics=false generates exactly the pre-mechanics courses', async () => {
  let dir = null;
  try {
    dir = mkdtempSync(join(tmpdir(), 'mech-ref-'));
    let rev = REF_COMMIT;
    try { execSync(`git cat-file -e ${rev}^{commit}`, { cwd: ROOT, stdio: 'ignore' }); } catch (e) { rev = 'HEAD'; }
    execSync(`git archive ${rev} src | tar -x -C "${dir}"`, { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], shell: '/bin/bash' });
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
    const refLevel = await import(join(dir, 'src', 'level.js'));
    const refSolver = await import(join(dir, 'src', 'solver.js'));
    const skip = (k, v) => (k === 'col' || k === '_col' || k === '_fallen' ? undefined : v);
    const sig = (L) => JSON.stringify([L.platforms, L.route, L.coins, L.hazards, L.grabs, L.powerups, L.shortcuts, L.shortcutChains, L.killY, L.segments, L.seed, L.bounds, L.devTime, L.validation && L.validation.attempts], skip);
    let n = 0;
    for (const mode of ['forward', 'down', 'up']) for (let k = 0; k < 100; k++) {
      const lv = 1 + ((k * 101) % 1000), salt = (lv * 2654435761 + k) >>> 0;
      const opts = k % 3 === 0 ? { flags: { mechanics: false, moves: false } } : { flags: { mechanics: false }, abilities: { grapple: k % 2 === 0 } };
      assert.equal(sig(generateLevel(lv, mode, salt, opts)), sig(refLevel.generateLevel(lv, mode, salt, opts)), `generateLevel ${mode} ${lv}`);
      if (k % 4 === 0) { assert.equal(sig(generateValidLevel(lv, mode, salt, opts)), sig(refSolver.generateValidLevel(lv, mode, salt, opts)), `generateValidLevel ${mode} ${lv}`); n++; }
    }
    console.log(`      300 raw + ${n} validated levels identical to ${rev}`);
  } finally {
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
