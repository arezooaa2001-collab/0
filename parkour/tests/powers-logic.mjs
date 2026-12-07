// آزمون بدون مرورگر «قدرت‌ها و تجهیزات» (۵.۰): نشانه‌های جادهٔ ستاره و اقتصاد، اثر تجهیزات روی Player،
// فیزیک بال‌پرواز / کوبش / جهش زنجیره‌ای روی Player بی‌سر (بدون افتادن از کف)، آزمون آشوب روی مرحله‌های واقعی،
// اینکه حل‌گر و رقبا قدرت ندارند، و اینکه وصلهٔ پیشنهادی کد مخفی (ui.js) تجهیزات تازه را هم کامل می‌کند.
// اجرا: node tests/powers-logic.mjs
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PhysicsWorld } from '../src/physics-world.js';
import { Player } from '../src/player.js';
import { Solver, generateValidLevel } from '../src/solver.js';
import { PHYS, SHOP_ITEMS, BOT_LOOKS } from '../src/config.js';
import { Character, LOOK_EXT } from '../src/character.js';
import { PowerKit, POW } from '../src/powers-phys.js';
import { installLookExt } from '../src/powers-look.js';
import * as D from '../src/powers-data.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const H = 1 / 120;
const IN = (o = {}) => ({ x: 0, z: 0, mag: 0, jump: false, jumpHeld: false, slide: false, slideHeld: false, focusHeld: false, ...o });
const fwd = (o = {}) => IN({ z: 1, mag: 1, ...o });

// ---------- جادهٔ ستاره ----------
const R = D.ROAD;
ok(R.every((m, i) => i === 0 || m.stars > R[i - 1].stars), 'road milestones ascend');
ok(new Set(R.map((m) => m.id)).size === R.length, 'road ids unique');
const gaps = R.map((m, i) => m.stars - (i ? R[i - 1].stars : 0));
ok(gaps.every((g) => g >= 7 && g <= 40), `milestone gaps 7..40 stars (${gaps.join(',')})`);
for (const p of D.POWERS) ok(R.filter((m) => m.power === p.id).length === 1, `power ${p.id} on the road exactly once`);
const parts = R.filter((m) => m.part).map((m) => m.part);
const optParts = [...D.HAIR_STYLES, ...D.HATS, ...D.GLASSES].filter((o) => o.part).map((o) => o.part);
ok(optParts.every((p) => parts.includes(p)) && parts.every((p) => optParts.includes(p) || p === 'wing:gold'), 'every locked creator part is a road reward');
ok(R[1].power === 'glide' && R[1].stars <= 20, 'first power arrives early (≤ 20 stars)');
{
  const data = { upgrades: { speed: 0, doubleJump: 0 }, owned: { grapple: false, focus: false } };
  let coins = 0;
  const add = (n) => { coins += n; };
  ok(D.pendingRoad(0, data).length === 0, 'no rewards at 0 stars');
  const p30 = D.pendingRoad(30, data);
  ok(p30.map((m) => m.id).join() === 'r1,r2,r3', 'rewards pending at 30 stars');
  for (const m of p30) D.claimRoad(data, m, add);
  ok(coins === 120 && D.powerUnlocked(data, 'glide') && !D.powerUnlocked(data, 'pound') && data.powers.coupons[0] === 40, 'claim: coins, power and coupon');
  ok(D.claimRoad(data, R[0], add) === null && coins === 120, 'a milestone is claimed only once');
  ok(D.pendingRoad(30, data).length === 0, 'nothing pending after claiming');
  data.powers.off.glide = true;
  ok(!D.powerOn(data, 'glide'), 'power toggle off');
  // همهٔ کالاها خریده شده → کوپن به سکه تبدیل می‌شود
  data.upgrades.doubleJump = 1; data.owned.grapple = true; data.owned.focus = true;
  const res = D.claimRoad(data, R.find((m) => m.coupon === 50), add);
  ok(res.kind === 'coins' && res.n === D.couponCoins(50) && data.powers.coupons.length === 1, 'coupon with nothing to buy becomes coins');
  // ذخیرهٔ خراب
  const bad = { powers: { claimed: 'x', coupons: [NaN, 40, 300], off: null } };
  const st = D.powersState(bad);
  ok(Array.isArray(st.claimed) && st.coupons.join() === '40' && typeof st.off === 'object', 'corrupt powers save sanitised');
}
ok(D.couponPrice(D.COUPON_ITEMS[0], 40) === 540 && D.couponPrice(D.COUPON_ITEMS[1], 50) === 400, 'coupon prices');

// ---------- اقتصاد ----------
// همان برآورد tests/progression-logic.mjs: پاداش × رتبهٔ میانگین + سکه‌های مسیر + حرکت نمایشی
const race = (lv) => Math.round((10 + 1.25 * lv) * 1.6 + 35 * (1 + Math.floor(lv / 40)) + 10);
for (const it of D.GEAR) {
  const prices = Array.from({ length: it.max }, (_, l) => it.price(l));
  const total = prices.reduce((s, x) => s + x, 0);
  console.log(`  ${it.icon} ${it.id}: ${prices.join(' / ')} (total ${total}) · first level ≈ ${(prices[0] / race(5)).toFixed(1)} races at lv5, last ≈ ${(prices[it.max - 1] / race(60)).toFixed(1)} races at lv60`);
  ok(prices[0] <= race(5) * 2.5, `${it.id}: first level affordable within ~2 races`);
  ok(prices.every((p, i) => !i || p > prices[i - 1]), `${it.id}: prices rise`);
}
const roadCoins = R.reduce((s, m) => s + (m.coins || 0), 0);
console.log(`  road: ${R.length} milestones to ${R[R.length - 1].stars} ⭐, ${roadCoins} coins, 2 coupons, 3 powers, 4 cosmetic parts`);
ok(roadCoins < 8000, 'road coins do not flood the economy');

// ---------- تجهیزات روی Player ----------
function player(u = {}, owned = {}) {
  const pl = new Player(null, {}, { headless: true });
  pl.setAbilities({ speed: 0, jump: 0, doubleJump: 0, magnet: 0, ...u }, { tricks: ['front'], grapple: false, focus: false, ...owned });
  return pl;
}
{
  const p0 = player(), p5 = player({ armor: 5, hookRange: 5, grip: 5 });
  ok(p0.armorK === 1 && p0.hookRange === 16 && p0.wallRunT === PHYS.wallRunTime, 'no gear = old physics constants');
  ok(Math.abs(p5.armorK - 0.6) < 1e-9 && Math.abs(p5.hookRange - 24) < 1e-9 && Math.abs(p5.wallRunT - PHYS.wallRunTime * 1.4) < 1e-9, 'max gear: −40% stun, +50% hook, +40% wallrun');
  const e = D.gearEffect({ armor: 2, hookRange: 1, grip: 3 });
  ok(Math.abs(e.armorK - 0.84) < 1e-9 && Math.abs(e.hookMul - 1.1) < 1e-9 && Math.abs(e.gripMul - 1.24) < 1e-9, 'gearEffect formula');
  p0.knock({ x: 3, y: 5, z: 0, clone() { return this; } });
  p5.knock({ x: 3, y: 5, z: 0, clone() { return this; } });
  ok(Math.abs(p0.knockT - 0.7) < 1e-9 && Math.abs(p5.knockT - 0.42) < 1e-9, `knock time shorter with armour (${p5.knockT.toFixed(2)}s)`);
  ok(D.gearLocked(SHOP_ITEMS.find((x) => x.id === 'hookRange'), { owned: { grapple: false } }) && !D.gearLocked(SHOP_ITEMS.find((x) => x.id === 'hookRange'), { owned: { grapple: true } }), 'hook range needs the grapple');
  ok(D.shoeTier(0) === 0 && D.shoeTier(2) === 1 && D.shoeTier(5) === 2 && D.shoeTier(9) === 4 && D.shoeTier(10) === 5, 'shoe tiers from speed level');
}

// ---------- مرحلهٔ دست‌ساز ----------
function makeLevel(plats) {
  const L = {
    level: 50, mode: 'forward', seed: 1234, salt: 0, d: 0.4, theme: null, opts: {},
    platforms: [], hazards: [], coins: [], route: [], checkpoints: [], segments: [], grabs: [], powerups: [], shortcuts: [],
    rails: [], pads: [], fans: [], portals: [], start: null, finish: null, tower: null, boss: null,
  };
  plats.forEach((q, i) => {
    const sy = q.sy || 0.9;
    L.platforms.push({ id: i, order: i, seg: 0, shape: 'box', kind: q.kind || 'static', x: q.x || 0, y: q.top - sy / 2, z: q.z || 0, sx: q.sx || 4, sy, sz: q.sz || 4, top: q.top, yaw: 0 });
  });
  const tops = L.platforms.map((p) => p.top);
  L.bounds = { minY: Math.min(...tops), maxY: Math.max(...tops), center: { x: 0, z: 0 }, radius: 60, points: [] };
  L.killY = [Math.min(...tops) - 9];
  return L;
}
function world(L) {
  const pw = new PhysicsWorld(L);
  return { pw, hazards: [], nearby: (p, r, o) => pw.nearby(p, r, o) };
}
// شبیه‌سازی؛ inp(k, pl) ورودی هر گام؛ until(k) توقف
function sim(pl, ad, sec, inp, until) {
  for (let k = 0; k < sec / H; k++) {
    ad.pw.update(k * H);
    pl.step(H, typeof inp === 'function' ? inp(k, pl) : inp, ad, k * H);
    if (until && until(k, pl)) return k;
  }
  return -1;
}
function kitPlayer(on = { glide: true, pound: true, chain: true }, u = {}) {
  const pl = player({ doubleJump: 0, ...u });
  const kit = new PowerKit(on);
  const ev = [];
  kit.cb = (n, a) => ev.push([n, a]);
  pl.powers = kit;
  return { pl, kit, ev };
}
const at = (pl, x, y, z) => { pl.spawn({ x, y, z }, 0); pl.grounded = false; pl.groundCol = null; pl.fallStartY = y; };
// بیرون انداختن از سکوی بلند و فشار تازهٔ پرش در هوا
function airPress(k) { return k === 30 ? IN({ jump: true, jumpHeld: true }) : IN({ jumpHeld: k > 30 }); }

// ---------- بال‌پرواز ----------
{
  const L = makeLevel([{ top: 0, sx: 30, sz: 30 }]);
  const ad = world(L);
  const { pl, kit, ev } = kitPlayer();
  at(pl, 0, 12, 0);
  let maxV = 0;
  sim(pl, ad, 1.6, (k) => { if (k > 100) maxV = Math.max(maxV, -pl.vel.y); return airPress(k); });
  ok(kit.gliding && ev.some((e) => e[0] === 'glide' && e[1]), 'glide starts on a fresh press while falling');
  ok(maxV < POW.glideFall + 0.6, `glide descent ≈ ${POW.glideFall} m/s (max ${maxV.toFixed(2)})`);
  const land = sim(pl, ad, 12, IN({ jumpHeld: true }), (k, p) => p.grounded);
  ok(land > 0 && pl.grounded && Math.abs(pl.pos.y - 0) < 1e-6 && pl.hardT <= 0, 'glide lands on the floor without a hard landing');
  ok(!kit.gliding, 'glide ends on landing');
  // نگه داشتن پرش از روی زمین → بدون بال (فقط فشار تازه در هوا)
  const q = kitPlayer();
  at(q.pl, 0, 0.02, 0);
  sim(q.pl, ad, 0.05, IN());
  sim(q.pl, ad, 1.6, (k) => (k === 0 ? IN({ jump: true, jumpHeld: true }) : IN({ jumpHeld: true })), () => false);
  ok(!q.ev.some((e) => e[0] === 'glide'), 'holding jump from the ground does not glide');
  // بدون قدرت: همان سقوط معمولی
  const z = kitPlayer({ glide: false });
  at(z.pl, 0, 25, 0);
  let vmax = 0;
  sim(z.pl, ad, 2.2, (k) => { vmax = Math.max(vmax, -z.pl.vel.y); return airPress(k); });
  ok(vmax > 20, 'glide off = normal fall');
  // سقف زمان بال
  const m = kitPlayer();
  at(m.pl, 0, 80, 0);
  let tEnd = -1;
  sim(m.pl, ad, 8, (k) => airPress(k), (k) => { if (k > 31 && !m.kit.gliding && tEnd < 0) tEnd = k * H; return tEnd > 0; });
  ok(tEnd > POW.glideMax && tEnd < POW.glideMax + 1.2, `glide time capped (${tEnd.toFixed(2)}s)`);
}

// ---------- کوبش ----------
{
  const L = makeLevel([{ top: 0, sx: 30, sz: 30 }, { x: 40, top: 0, sx: 6, sz: 6, kind: 'bounce' }, { x: -40, top: 0, sx: 6, sz: 6, kind: 'crumble' }, { x: 80, top: 0, sy: 0.12, sx: 3, sz: 3 }]);
  const ad = world(L);
  const { pl, kit, ev } = kitPlayer();
  at(pl, 0, 14, 0);
  pl.vel.set(0, 0, 5);
  sim(pl, ad, 0.15, IN());
  sim(pl, ad, 0.02, IN({ slide: true }));
  ok(kit.pounding && ev.some((e) => e[0] === 'pound'), 'slide in the air starts the pound');
  const t = sim(pl, ad, 3, IN(), (k, p) => p.grounded);
  ok(t > 0 && t * H < 0.75 && Math.abs(pl.pos.y) < 1e-6, `pound slams down fast (${(t * H).toFixed(2)}s) and stands on the floor`);
  ok(ev.some((e) => e[0] === 'poundLand') && pl.hardT <= 0 && pl.stumbleT <= 0, 'pound landing: event, no stun');
  ok(Math.abs(pl.vel.x) + Math.abs(pl.vel.z) < 1, 'pound drops straight down');
  // نزدیک زمین: سُر = آماده شدن برای غلت، نه کوبش
  const n = kitPlayer();
  at(n.pl, 0, 1.6, 0);
  n.pl.airT = 0.5;
  sim(n.pl, ad, 0.02, IN({ slide: true }));
  ok(!n.kit.pounding, 'slide close to the ground stays a roll buffer (no pound)');
  // سقوط تند از بلندی: سُر = غلت پیش از فرود (عادت بازیکن‌ها)، نه کوبش
  const f = kitPlayer();
  at(f.pl, 0, 6.5, 0);
  f.pl.vel.set(0, 0, 6);
  sim(f.pl, ad, 0.4, IN());
  const cl = f.kit.clearance(f.pl);
  const vy0 = f.pl.vel.y;
  sim(f.pl, ad, 0.02, IN({ slide: true }));
  let rolled = false;
  sim(f.pl, ad, 2, IN(), (k, p) => (rolled = rolled || !!p.roll) && p.grounded);
  ok(vy0 < -POW.poundMaxFall && !f.kit.pounding && !f.ev.some((e) => e[0] === 'pound') && rolled && f.pl.hardT <= 0 && cl > POW.poundClear, `fast fall (vy ${vy0.toFixed(1)}, ${cl.toFixed(1)} m up): slide is the usual roll, not a pound`);
  // فنر: بلندتر
  const apex = (pound) => {
    const b = kitPlayer();
    at(b.pl, 40, 12, 0);
    sim(b.pl, ad, 0.15, IN());
    if (pound) sim(b.pl, ad, 0.02, IN({ slide: true }));
    sim(b.pl, ad, 3, IN(), (k, p) => p.vel.y > 5);
    let top = -1;
    sim(b.pl, ad, 3, IN(), (k, p) => { top = Math.max(top, p.pos.y); return p.vel.y < 0; });
    return top;
  };
  const a0 = apex(false), a1 = apex(true);
  ok(a1 > a0 * 1.4, `pound on a bounce pad bounces higher (${a0.toFixed(1)} → ${a1.toFixed(1)} m)`);
  // سکوی ترک‌خورده: رویداد شکستن + جهش خودکار؛ بازیکن با سکو نمی‌افتد
  const c = kitPlayer();
  c.kit.cb = (nm, arg) => { c.ev.push([nm, arg]); if (nm === 'crumble') arg.p._fallen = true; };
  at(c.pl, -40, 10, 0);
  sim(c.pl, ad, 0.15, IN());
  sim(c.pl, ad, 0.02, IN({ slide: true }));
  sim(c.pl, ad, 3, IN(), (k, p) => p.grounded);
  ok(c.ev.some((e) => e[0] === 'crumble' && e[1].kind === 'crumble'), 'pound breaks the crumble platform');
  let up = false;
  sim(c.pl, ad, 0.3, IN(), (k, p) => (up = p.vel.y > 5));
  ok(up, 'auto-hop off the shattering platform');
  // سکوی نازک با سرعت کوبش: از آن رد نمی‌شود
  const th = kitPlayer();
  at(th.pl, 80, 30, 0);
  sim(th.pl, ad, 0.15, IN());
  sim(th.pl, ad, 0.02, IN({ slide: true }));
  sim(th.pl, ad, 3, IN(), (k, p) => p.grounded || p.pos.y < -1);
  ok(th.pl.grounded && Math.abs(th.pl.pos.y) < 1e-6, 'pound at full speed lands on a 12 cm platform (no tunnelling)');
  // پرش دوبل وسط کوبش آن را لغو می‌کند
  const dj = kitPlayer(undefined, { doubleJump: 1 });
  at(dj.pl, 0, 20, 0);
  sim(dj.pl, ad, 0.15, IN());
  sim(dj.pl, ad, 0.02, IN({ slide: true }));
  sim(dj.pl, ad, 0.15, IN());
  dj.pl.jumpBuf = PHYS.jumpBuffer;
  sim(dj.pl, ad, 0.05, IN({ jumpHeld: true }));
  ok(!dj.kit.pounding && dj.pl.vel.y > 0, 'double jump cancels the pound');
}

// ---------- جهش زنجیره‌ای ----------
{
  const L = makeLevel([{ top: 0, sx: 200, sz: 200 }]);
  const ad = world(L);
  const { pl, kit, ev } = kitPlayer();
  at(pl, 0, 0.02, -90);
  sim(pl, ad, 0.1, fwd());
  const v0 = [];
  // هر بار درست پیش از فرود پرش (بافر پرش)
  for (let i = 0; i < 4; i++) {
    pl.jumpBuf = PHYS.jumpBuffer;
    sim(pl, ad, 0.02, fwd({ jumpHeld: true }));
    v0.push(pl.vel.y);
    sim(pl, ad, 3, fwd({ jumpHeld: true }), (k, p) => p.vel.y < 0 && p.pos.y < 0.6);
    pl.jumpBuf = PHYS.jumpBuffer;
    sim(pl, ad, 1, fwd({ jumpHeld: true }), (k, p) => p.vel.y > 0 && p.airT === 0);
  }
  const chains = ev.filter((e) => e[0] === 'chain').map((e) => e[1]);
  ok(chains.slice(0, 3).join() === '1,2,3' && kit.chain === 3, `timed hops chain 1→2→3 (${chains.join(',')})`);
  ok(pl.boostT > 0.4, 'chain gives a speed burst');
  // پرش دیر → زنجیره صفر
  sim(pl, ad, 3, fwd(), (k, p) => p.grounded);
  sim(pl, ad, 0.4, fwd());
  pl.jumpBuf = PHYS.jumpBuffer;
  sim(pl, ad, 0.02, fwd({ jumpHeld: true }));
  ok(kit.chain === 0, 'late jump resets the chain');
  const plain = player();
  at(plain, 0, 0.02, 0);
  sim(plain, ad, 0.05, IN());
  plain.jumpBuf = PHYS.jumpBuffer;
  sim(plain, ad, 0.02, IN({ jumpHeld: true }));
  ok(Math.abs(v0[0] - plain.vel.y) < 0.3 && v0[3] > v0[0] * 1.08, `chain jump higher than a normal jump (${v0.map((v) => v.toFixed(1)).join(' → ')})`);
}

// ---------- آزمون آشوب روی مرحله‌های واقعی: بدون افتادن از کف و بدون NaN ----------
{
  let steps = 0, through = 0, nan = 0, pounds = 0, glides = 0, chains = 0;
  const levels = [3, 17, 42, 77, 120, 260, 480, 700, 910];
  const modes = ['forward', 'down', 'up'];
  let li = 0;
  for (const lv of levels) {
    const mode = modes[li++ % 3];
    const L = generateValidLevel(lv, mode, lv * 31, { abilities: { grapple: true } });
    const ad = world(L);
    ad.hazards = [];
    const { pl, kit } = kitPlayer(undefined, { doubleJump: 1 });
    kit.cb = (n, a) => { if (n === 'pound') pounds++; if (n === 'glide' && a) glides++; if (n === 'chain') chains++; if (n === 'crumble') a.p._fallen = true; };
    pl.setAbilities({ speed: 4, jump: 3, doubleJump: 1, magnet: 0 }, { tricks: ['front', 'spin'], grapple: true, focus: true });
    let seed = lv * 7919;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    const pts = L.route.filter((e) => e.b).map((e) => e.b);
    for (let run = 0; run < 6; run++) {
      const p0 = L.platforms[(pts[Math.floor(rnd() * pts.length)] || { p: 0 }).p];
      pl.spawn({ x: p0.x, y: p0.top, z: p0.z }, p0.yaw);
      kit.reset();
      let held = false, dir = rnd() * 6.28;
      for (let k = 0; k < 900; k++) {
        if (k % 40 === 0) dir += (rnd() - 0.5) * 2;
        const press = rnd() < 0.04, slide = rnd() < 0.02;
        if (press) held = true;
        else if (rnd() < 0.03) held = false;
        if (press) pl.jumpBuf = PHYS.jumpBuffer;
        const inp = IN({ x: Math.sin(dir), z: Math.cos(dir), mag: 1, jump: press, jumpHeld: held, slide, slideHeld: slide });
        // سکوی زیر پا پیش از گام
        const P = pl.pos, beforeY = P.y;
        let under = null;
        for (const c of ad.pw.colliders) if (c.solid && !c.wall && c.shape === 'box' && c.top <= beforeY + 0.01 && beforeY - c.top < 0.5 && pl.supports(c, P.x, P.z, -0.15) && (!under || c.top > under.top)) under = c;
        ad.pw.update(k * H);
        pl.step(H, inp, ad, k * H);
        steps++;
        if (!Number.isFinite(P.x + P.y + P.z + pl.vel.x + pl.vel.y + pl.vel.z)) { nan++; break; }
        if (under && under.solid && !under.dynamic && pl.supports(under, P.x, P.z, -0.15) && P.y < under.top - 0.35 && P.y > under.bottom - 0.5) through++;
        if (P.y < L.bounds.minY - 30) break;
      }
    }
  }
  ok(nan === 0, `no NaN in ${steps} random steps`);
  ok(through === 0, `never fell through a static floor (${pounds} pounds, ${glides} glides, ${chains} chain hops)`);
  ok(pounds > 20 && glides > 20, 'fuzz really used the powers');
}

// ---------- حل‌گر و رقبا قدرت ندارند ----------
{
  const L = generateValidLevel(33, 'forward', 5, {});
  const s = new Solver(L);
  ok(!s.pl.powers && s.pl.armorK === 1 && s.pl.hookRange === 16 && s.pl.wallRunT === PHYS.wallRunTime, 'solver player: no powers, default gear');
  let bad = 0;
  for (let lv = 1; lv <= 60; lv += 3) for (const mode of ['forward', 'down', 'up']) { const r = generateValidLevel(lv, mode, lv, {}); if (!r.validation.ok) bad++; }
  ok(bad === 0, 'sample of 60 generated levels validates (full run: tests/validate-all.mjs)');
  const src = readFileSync(join(ROOT, 'src/physbots.js'), 'utf8') + readFileSync(join(ROOT, 'src/solver.js'), 'utf8') + readFileSync(join(ROOT, 'src/bots.js'), 'utf8');
  ok(!/\.powers\b/.test(src), 'rivals/solver never attach powers');
}

// ---------- ظاهر: مو، کلاه، عینک و کفش تازه ----------
{
  installLookExt();
  const base = { ...BOT_LOOKS[0] };
  const plain = new Character(base);
  const n0 = plain.body.geometry.attributes.position.count, g0 = plain.glow.geometry.attributes.position.count;
  for (const hs of D.HAIR_STYLES) for (const hat of ['none', 'band', 'crown']) {
    const ch = new Character({ ...base, hairStyle: hs.id, hat });
    ok(ch.body.geometry.attributes.position.count < 9000, `hair ${hs.id} + hat ${hat}: vertex budget`);
    ch.dispose();
  }
  const g = new Character({ ...base, glasses: 'shades', shoeTier: 5 });
  ok(g.body.geometry.attributes.position.count > n0 && g.glow.geometry.attributes.position.count > g0, 'glasses and shoe tier add geometry');
  ok(new Character({ ...base, glasses: 'visor' }).glow.geometry !== new Character({ ...base, glasses: 'round' }).glow.geometry, 'glasses are part of the geometry key');
  ok(LOOK_EXT.key({ ...base }) === '', 'rival looks keep their old cache key');
  const L = D.cleanLook({ skin: 'red', hairStyle: 'nope', hat: 'crown', glasses: 'visor', shirt: '#ABCDEF', on: 1 }, { skin: '#111111', hair: '#222222', shirt: '#333333', pants: '#444444', shoes: '#555555', accent: '#666666' });
  ok(L.skin === '#111111' && L.shirt === '#abcdef' && L.hairStyle === 'short' && L.hat === 'crown' && L.on === true, 'cleanLook sanitises colours and options');
  ok(D.optionLocked(D.HATS.find((x) => x.id === 'crown'), { powers: { claimed: [] } }) && !D.optionLocked(D.HATS.find((x) => x.id === 'crown'), { powers: { claimed: ['r11'] } }), 'crown locked until its milestone');
  let s = 1;
  const rng = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const looks = Array.from({ length: 40 }, () => D.randomLook(rng, { powers: { claimed: [] } }));
  ok(looks.every((l) => !D.optionLocked(D.HAIR_STYLES.find((x) => x.id === l.hairStyle), { powers: { claimed: [] } }) && l.hat !== 'crown' && l.glasses !== 'visor'), 'random look uses only unlocked options');
  ok(new Set(looks.map((l) => l.shirt + l.hairStyle)).size > 20, 'random looks vary');
  ok(D.SKINS.length >= 8 && D.HAIR_STYLES.length >= 6, '8+ skin tones, 6+ hairstyles');
}

// ---------- کد مخفی با وصلهٔ پیشنهادی ui.js ----------
{
  const ui = readFileSync(join(ROOT, 'src/ui.js'), 'utf8');
  const OLD = "if (it.id === 'speed' || it.id === 'jump') d.upgrades[it.id] = it.max;";
  const NEW = "if (it.id === 'speed' || it.id === 'jump' || it.gear) d.upgrades[it.id] = it.max;";
  const patched = ui.includes(NEW) ? ui : ui.replace(OLD, NEW);
  ok(patched.includes(NEW) && patched.includes('0x6733d49c'), 'secret-code patch applies next to the hash check');
  const line = patched.split('\n').find((l) => l.includes(NEW));
  const run = new Function('SHOP_ITEMS', 'd', line.trim());
  const d = { upgrades: { speed: 0, jump: 0, doubleJump: 0, magnet: 0 } };
  run(SHOP_ITEMS, d);
  ok(d.upgrades.speed === 10 && d.upgrades.jump === 10 && D.GEAR.every((it) => d.upgrades[it.id] === it.max) && !d.upgrades.doubleJump && !d.upgrades.magnet, `code 100 maxes speed, jump and all gear (${JSON.stringify(d.upgrades)})`);
}

console.log(fails ? `✗ ${fails} of ${checks} powers checks failed` : `✓ all ${checks} powers checks passed`);
process.exit(fails ? 1 : 0);
