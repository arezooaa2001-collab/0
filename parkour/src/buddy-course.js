// مسیرهای «همکاری» با آرش: سگمنت‌های دونفره (فقط در حالت 🧩 همکاری؛ مسابقهٔ معمولی دست نمی‌خورد)
// ─ coboost: سکوی پرتاب پای دیوار بلند؛ آرش قلاب دست می‌گیرد و تو را بالا می‌فرستد، بعد خودش بالا می‌آید
// ─ cogate: دیوار و دروازه با دو صفحهٔ فشاری (یکی این طرف، یکی آن طرف)؛ نوبتی نگه می‌دارید
// ─ cobridge: نوبت توست؛ روی نشانه بایست تا آرش از روی دستت به آن طرف دره بپرد و پل متحرک را برایت پایین بیاورد
// ─ coteam: دروازهٔ آخر فقط با ایستادن هر دو روی دو صفحه باز می‌شود (با هم به خط پایان می‌رسید)
// حل‌گر (CoopSolver) هر عنصر را همان‌طور که هوش مصنوعی تضمین می‌کند «انجام‌شده» می‌گیرد: پرتاب شبیه‌سازی می‌شود،
// دروازه‌ها باز و پل پایین فرض می‌شوند (در حل‌گر اصلاً برخورددهنده ندارند).
import { generateLevel } from './level.js';
import { Solver } from './solver.js';
import { PHYS } from './config.js';
import { mulberry32, clamp } from './util.js';

export const COOP = {
  wallH: 11, // ارتفاع دیوار بالای سکو (بالاتر از هر پرش ممکن با همهٔ ارتقاها)
  wallExt: 10, // دیوار چقدر از دو طرف سکو بیرون می‌زند
  wallT: 0.25, // نصف ضخامت دیوار
  doorW: 1.45, // نصف پهنای دروازه
  plateR: 1.0,
  spotR: 1.4,
  rise: 1.7, // اوج پرتاب بالای لبهٔ صخره
  closeDelay: 0.6,
  fs: { boost: 8, gate: 10, bridge: 12, team: 10 }, // ثانیه‌های صبر پیش از «تضمین» (fail-safe)
};

const H = 1 / 60;
const run = (c, p, ax, az, bx, bz, extra) => c.L.route.push({ type: 'run', a: c.anchor(p, ax, az), b: c.anchor(p, bx, bz), hard: 0.05, ...extra });
function plaza(c, len, wid) {
  const from = c.pos();
  const A = c.placeAhead(c.gapFor(0, 0.5), 0, len, wid, 0, { th: 1.4 });
  c.routeJump(A, { lz: -A.sz / 2 + 1.2 });
  c.coinArc(from, { x: A.x, y: A.top, z: A.z }, 2);
  return A;
}
const list = (L) => L.coop || (L.coop = []);

// سازنده‌های سگمنت (از حلقهٔ generateLevel با opts.ext صدا زده می‌شوند)
export const EXT = {
  coboost(c) {
    const co = list(c.L), ci = co.length;
    const A = plaza(c, 9, 8);
    const spot = { lx: c.rng.range(-1.5, 1.5), lz: A.sz / 2 - 1.6 };
    run(c, A, 0, -A.sz / 2 + 1.2, spot.lx, spot.lz, { coop: ci, stage: 'spot' });
    c.exitOf(A);
    const h = c.rng.range(10.4, 11.2);
    const C = c.placeAhead(0, h, 7, 7, 0, { th: h + 1.6 });
    const land = { lx: clamp(spot.lx, -2, 2), lz: -C.sz / 2 + 2.2 };
    c.L.route.push({ type: 'jump', b: c.anchor(C, land.lx, land.lz), h: 1, hard: 0.2, coop: ci, boost: ci });
    run(c, C, land.lx, land.lz, 0, c.exitZ(C));
    c.coinsOn(C, 2);
    c.exitOf(C);
    co.push({ type: 'boost', a: A.id, c: C.id, spot, land });
  },
  cogate(c) {
    const co = list(c.L), ci = co.length;
    const A = plaza(c, 18, 9);
    const side = c.rng.sign();
    run(c, A, 0, -A.sz / 2 + 1.2, 0, c.exitZ(A), { coop: ci });
    c.coinsOn(A, 3);
    c.exitOf(A);
    co.push({ type: 'gate', a: A.id, zD: -2.6, p1: { lx: side * 2.4, lz: -6 }, p2: { lx: -side * 2.4, lz: 1.6 } });
  },
  cobridge(c) {
    const co = list(c.L), ci = co.length;
    const A = plaza(c, 9, 8);
    const spot = { lx: 0, lz: A.sz / 2 - 1.3 };
    run(c, A, 0, -A.sz / 2 + 1.2, spot.lx, spot.lz, { coop: ci, stage: 'spot' });
    c.exitOf(A);
    const gap = c.rng.range(20, 22);
    const B = c.placeAhead(gap, 0, 9, 8, 0, { th: 1.4 });
    c.L.route.push({ type: 'run', a: c.anchor(A, 0, c.exitZ(A)), b: c.anchor(B, 0, c.entryZ(B)), hard: 0.05, coop: ci, bridge: ci });
    run(c, B, 0, c.entryZ(B), 0, c.exitZ(B));
    c.coinsOn(B, 2);
    c.exitOf(B);
    co.push({ type: 'bridge', a: A.id, b: B.id, spot, plate: { lx: c.rng.range(-2.2, 2.2), lz: -B.sz / 2 + 2.4 }, gap });
  },
  coteam(c) {
    const co = list(c.L), ci = co.length;
    const A = plaza(c, 11, 9);
    run(c, A, 0, -A.sz / 2 + 1.2, 0, c.exitZ(A), { coop: ci });
    c.exitOf(A);
    co.push({ type: 'team', a: A.id, zD: 2.4, plates: [{ lx: -2.3, lz: -1.6 }, { lx: 2.3, lz: -1.6 }] });
  },
};

// ---------- هندسه ----------
export function toLocal(p, x, z, out) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = x - p.x, dz = z - p.z;
  out.x = c * dx - s * dz;
  out.z = s * dx + c * dz;
  return out;
}
export function toWorld(p, lx, lz, out) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  out.x = p.x + c * lx + s * lz;
  out.z = p.z - s * lx + c * lz;
  out.y = p.top;
  return out;
}
function box(p, lx, lz, hx, hz, bottom, top, kind, ci, owner = null) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return {
    id: -3, p: owner, shape: 'box', hx, hy: (top - bottom) / 2, hz, r: 0,
    cx: p.x + c * lx + s * lz, cy: (top + bottom) / 2, cz: p.z - s * lx + c * lz, yaw: p.yaw, cos: c, sin: s,
    top, bottom, solid: true, dynamic: false, dx: 0, dy: 0, dz: 0, dyaw: 0, kind, wall: false, hidden: false,
    bound: Math.hypot(hx, hz), _init: true, coop: ci,
  };
}
// دیوار و دروازهٔ یک عنصر: [چپ، راست، در]
function gateBoxes(L, el, ci) {
  const A = L.platforms[el.a], hw = A.sx / 2, dw = COOP.doorW, ext = COOP.wallExt;
  const b = A.top - 14, t = A.top + COOP.wallH, hx = (hw + ext - dw) / 2, cx = (hw + ext + dw) / 2;
  return [box(A, -cx, el.zD, hx, COOP.wallT, b, t, 'coopwall', ci), box(A, cx, el.zD, hx, COOP.wallT, b, t, 'coopwall', ci), box(A, 0, el.zD, dw, COOP.wallT, b, t, 'coopdoor', ci)];
}
function bridgeBox(L, el, ci) {
  const A = L.platforms[el.a];
  // از لبهٔ A تا لبهٔ B، کمی روی هر دو؛ p = A تا پیشرفت و ارتفاع مرگ همان سکوی A بماند
  return box(A, 0, A.sz / 2 + el.gap / 2, 1.25, el.gap / 2 + 0.5, A.top - 0.6, A.top, 'coopbridge', ci, A);
}
// برخورددهنده‌های تازه برای یک دنیای فیزیکی: [{ ci, role: 'wall'|'door'|'bridge', col }]
export function coopColliders(L) {
  const out = [];
  (L.coop || []).forEach((el, ci) => {
    if (el.type === 'gate' || el.type === 'team') {
      const [l, r, d] = gateBoxes(L, el, ci);
      out.push({ ci, role: 'wall', col: l }, { ci, role: 'wall', col: r }, { ci, role: 'door', col: d });
    } else if (el.type === 'bridge') out.push({ ci, role: 'bridge', col: bridgeBox(L, el, ci) });
  });
  return out;
}

// ---------- پرتاب ----------
// سرعت عمودی پرتاب از جای فعلی تا اوج بالای لبه
export function boostStart(pl, el, L) {
  const C = L.platforms[el.c];
  const G = PHYS.gravity * (pl.mods ? pl.mods.gravity : 1);
  const tw = toWorld(C, el.land.lx, el.land.lz, {});
  pl.vel.set(0, Math.sqrt(2 * G * Math.max(2, C.top - pl.pos.y + COOP.rise)), 0);
  pl.grounded = false;
  pl.groundCol = null;
  pl.cutDone = true;
  pl.usedDouble = true;
  pl.coyote = 0;
  return { el, tx: tw.x, tz: tw.z, top: C.top, C, t: 0, done: false, lp: { x: 0, z: 0 } };
}
// هدایت در هوا: سرعت افقی طوری که درست روی لبه فرود بیاید، و تا از لبه بالاتر نرفته به دیوار نخورد
export function boostGuide(pl, f, h) {
  f.t += h;
  if (pl.grounded || f.t > 3.2) { f.done = true; return; }
  const P = pl.pos, V = pl.vel;
  const G = PHYS.gravity * (pl.mods ? pl.mods.gravity : 1);
  const up = V.y > 0 ? V.y / G : 0;
  const apex = P.y + (V.y > 0 ? (V.y * V.y) / (2 * G) : 0);
  if (apex < f.top + 0.05) { f.done = true; return; }
  const rem = Math.max(0.08, up + Math.sqrt((2 * Math.max(0, apex - f.top)) / (G * PHYS.fallMult)));
  let vx = (f.tx - P.x) / rem, vz = (f.tz - P.z) / rem;
  const C = f.C, c = Math.cos(C.yaw), s = Math.sin(C.yaw);
  const lz = toLocal(C, P.x, P.z, f.lp).z, face = -C.sz / 2 - PHYS.radius - 0.25;
  if (P.y < f.top + 0.4 && lz <= face + 0.02) {
    const vlx = c * vx - s * vz;
    let vlz = s * vx + c * vz;
    vlz = Math.min(vlz, Math.max(0, (face - lz) / Math.max(h, 1 / 60)));
    vx = c * vlx + s * vlz;
    vz = -s * vlx + c * vlz;
  }
  V.x = vx;
  V.z = vz;
}

// ---------- حل‌گر ----------
export class CoopSolver extends Solver {
  simulate(i, curPlat, t0) {
    const e = this.L.route[i];
    if (e.boost === undefined) return super.simulate(i, curPlat, t0);
    const L = this.L, el = L.coop[e.boost], A = L.platforms[el.a], pl = this.pl;
    this.pw.update(0);
    const w = toWorld(A, el.spot.lx, el.spot.lz, {});
    pl.reset();
    pl.pos.set(w.x, A.top, w.z);
    pl.lastGround = A.col;
    const f = boostStart(pl, el, L);
    const inp = { x: 0, z: 0, mag: 0, jumpHeld: false, slide: false, slideHeld: false, focusHeld: false };
    for (let k = 0; k < 4 / H; k++) {
      boostGuide(pl, f, H);
      pl.step(H, inp, this.adapter, k * H);
      if (pl.grounded && pl.groundCol && pl.groundCol.p && pl.groundCol.p.id === el.c) return { ok: true, time: k * H };
      if (pl.pos.y < A.top - 6) break;
    }
    return { ok: false };
  }
}

// آیا دیوارها، پل یا صخره از سکوی دیگری رد می‌شوند؟ (در مسیرهای پیچ‌دار نادر است؛ آن وقت بذر دیگر)
function overlaps(L) {
  const tmp = { x: 0, z: 0 };
  const ownOf = (el) => new Set([el.a, el.b, el.c].filter((x) => x !== undefined));
  for (const { ci, col } of coopColliders(L)) {
    const own = ownOf(L.coop[ci]);
    for (const p of L.platforms) {
      if (own.has(p.id)) continue;
      const rr = p.shape === 'cyl' ? p.r : Math.hypot(p.sx, p.sz) / 2;
      if (p.top + 2 < col.bottom || p.y - p.sy / 2 > col.top + 0.5) continue;
      const dx = p.x - col.cx, dz = p.z - col.cz;
      tmp.x = Math.abs(col.cos * dx - col.sin * dz) - col.hx;
      tmp.z = Math.abs(col.sin * dx + col.cos * dz) - col.hz;
      if (Math.hypot(Math.max(0, tmp.x), Math.max(0, tmp.z)) < rr + 0.6) return true;
    }
  }
  // صخرهٔ پرتاب هم نباید روی سکوهای دیگر بیفتد
  for (const el of L.coop) {
    if (el.type !== 'boost') continue;
    const C = L.platforms[el.c], c = Math.cos(C.yaw), s = Math.sin(C.yaw);
    for (const p of L.platforms) {
      if (p.id === el.a || p.id === el.c || p.top > C.top + 1 || p.top < C.y - C.sy / 2) continue;
      const rr = p.shape === 'cyl' ? p.r : Math.min(p.sx, p.sz) / 2;
      const dx = p.x - C.x, dz = p.z - C.z;
      const x = Math.abs(c * dx - s * dz) - C.sx / 2, z = Math.abs(s * dx + c * dz) - C.sz / 2;
      if (Math.hypot(Math.max(0, x), Math.max(0, z)) < rr + 0.3) return true;
    }
  }
  return false;
}

// ترتیب سگمنت‌ها: چند تکهٔ معمولی آسان بین عنصرهای همکاری؛ دروازهٔ تیمی همیشه آخر
const FILL = [['hop', 1], ['stairs', 1], ['pillars', 2], ['turn', 1], ['moverX', 3], ['beam', 4], ['vaults', 6]];
export function coopSequence(level, rng, simple = false) {
  const pool = simple ? ['hop'] : FILL.filter(([, m]) => level >= m).map(([id]) => id);
  const els = ['coboost', 'cogate', 'cobridge'];
  for (let i = els.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const q = els[i]; els[i] = els[j]; els[j] = q; }
  const seq = [];
  let last = '';
  const fill = (n) => {
    for (let k = 0; k < n; k++) {
      let id = rng.pick(pool);
      if (id === last && pool.length > 1) id = rng.pick(pool);
      seq.push((last = id));
    }
  };
  fill(rng.int(1, 2));
  for (const e of els) { seq.push(e); last = e; fill(rng.int(1, 2)); }
  seq.push('coteam');
  return seq;
}

export function coopLevelFor(base) {
  return clamp(Math.round(base * 0.4), 4, 60);
}

// مرحلهٔ همکاری معتبر (قطعی برای یک بذر)
export function makeCoopLevel(level, salt, opts = {}) {
  let s = salt >>> 0, reachMul = 1;
  for (let attempt = 0; attempt < 16; attempt++) {
    const simple = attempt >= 10;
    const rng = mulberry32(s ^ 0x5a17c0);
    const L = generateLevel(level, 'forward', s, {
      sequence: coopSequence(level, rng, simple), ext: EXT, noShortcuts: true, noPowerups: true, noBoss: true,
      reachMul, abilities: {}, theme: opts.theme, difficultyOverride: simple ? 0.05 : undefined,
    });
    if (overlaps(L)) { s = (s * 1664525 + 1013904223) >>> 0; continue; }
    const res = new CoopSolver(L).run();
    L.validation = { ...res, attempts: attempt + 1, salt: s, reachMul };
    // زمان ایده‌آل + کمی صبر برای هر عنصر همکاری
    L.devTime = res.devTime + 4 * L.coop.length;
    L.salt = salt >>> 0;
    L.coopMode = true;
    if (res.ok) return L;
    s = (s * 1664525 + 1013904223) >>> 0;
    if (attempt >= 3) reachMul *= 0.9;
  }
  return null;
}
