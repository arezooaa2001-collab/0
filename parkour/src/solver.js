// «حل‌کنندهٔ مسیر»: با فیزیک واقعی بازیکن (بدون ارتقا) هر پرش مسیر را امتحان می‌کند،
// زمان ایده‌آل (مدال سازنده) را تخمین می‌زند و برای دید دونده و مربی، مسیر را برمی‌گرداند.
import { PhysicsWorld } from './physics-world.js';
import { Player } from './player.js';
import { anchorWorld, platTransform, generateLevel } from './level.js';
import { PHYS } from './config.js';
import { MECH_TYPES, mechAim, mechSteer } from './mech-phys.js';

const H = 1 / 60;
const JUMPS = new Set(['jump', 'bounce', 'wallrun', 'swing', 'zip', 'grapple', 'rail', 'fan', 'portal']);

function periodOf(p) {
  if (!p) return 0;
  if (p.kind === 'mover' || p.kind === 'elevator' || p.kind === 'blink' || p.kind === 'spinner') return p.period || 4;
  return 0;
}

export class Solver {
  constructor(L, abilities = {}) {
    this.L = L;
    this.pw = new PhysicsWorld(L);
    this.pw.hazards = [];
    this.pl = new Player(null, {}, { headless: true });
    this.pl.setAbilities({ speed: 0, jump: 0, doubleJump: 0, magnet: 0 }, { tricks: ['front'], grapple: !!abilities.grapple, focus: false });
    this.pl.flags = { tricks: false, flow: false, moves: true, powerups: false };
    this.adapter = { pw: this.pw, hazards: [], nearby: (p, r, o) => this.pw.nearby(p, r, o) };
    this.landed = null;
    this.pl.events = { onBounce: (p) => (this.landed = p) };
    this.tmp = { x: 0, y: 0, z: 0 };
  }

  // آیا پرش ورودی i (از سکوی cur) شدنی است؟
  trial(i, curPlat) {
    const L = this.L, e = L.route[i];
    const cp = L.platforms[curPlat], tp = L.platforms[e.b.p];
    const per = Math.max(periodOf(cp), periodOf(tp));
    const samples = per ? 10 : 1;
    for (let k = 0; k < samples; k++) {
      // ترتیب پراکنده: ۰، نیم، ربع، ...
      const f = [0, 0.5, 0.25, 0.75, 0.125, 0.625, 0.375, 0.875, 0.06, 0.56][k];
      const r = this.simulate(i, curPlat, per ? f * per : 0);
      if (r.ok) return r;
    }
    return { ok: false };
  }

  withoutPads(fn) {
    const M = this.pw.mech, pads = M.pads, map = M.padMap;
    M.pads = []; M.padMap = new Map();
    try { return fn(); } finally { M.pads = pads; M.padMap = map; }
  }

  takeoffLocal(i, curPlat) {
    // آخرین لنگر دویدن روی همین سکو
    for (let k = i - 1; k >= 0; k--) {
      const r = this.L.route[k];
      if (r.type === 'run' && r.b.p === curPlat) return { lx: r.b.lx, lz: r.b.lz };
      if (r.b && r.b.p !== curPlat) break;
      if (r.b && r.b.p === curPlat) return { lx: r.b.lx, lz: r.b.lz };
    }
    return { lx: 0, lz: 0 };
  }

  simulate(i, curPlat, t0) {
    const L = this.L, e = L.route[i], pw = this.pw, pl = this.pl;
    const cp = L.platforms[curPlat];
    pw.update(t0);
    pw.update(t0 + 0.001);
    const tk = this.takeoffLocal(i, curPlat);
    const startW = anchorWorld(L, { p: curPlat, lx: tk.lx, lz: tk.lz }, t0, {});
    const mech = MECH_TYPES.has(e.type);
    // ریل، فن و دروازه: دورخیز رو به خود سازوکار، نه سکوی فرود
    const tgt0 = (mech && mechAim(pw.mech, e, {})) || anchorWorld(L, e.b, t0, {});
    let dx = tgt0.x - startW.x, dz = tgt0.z - startW.z;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    // کمی عقب‌تر برای دورخیز، اگر هنوز روی سکو باشد
    const col = cp.col;
    let sx = startW.x, sz = startW.z;
    const near = pw.nearby({ x: startW.x, z: startW.z }, 6, []);
    const blocked = (x, z) => {
      for (const c of near) {
        if (!c.solid || c === col) continue;
        if (c.bottom >= col.top + PHYS.height || c.top <= col.top + 0.4) continue;
        if (c.shape === 'cyl') { if (Math.hypot(x - c.cx, z - c.cz) < c.r + PHYS.radius + 0.05) return true; continue; }
        const [lx, lz] = pl.localOf(c, x, z);
        if (Math.abs(lx) < c.hx + PHYS.radius + 0.05 && Math.abs(lz) < c.hz + PHYS.radius + 0.05) return true;
      }
      return false;
    };
    for (let back = 2.2; back > 0; back -= 0.4) {
      const bx = startW.x - dx * back, bz = startW.z - dz * back;
      if (!pl.supports(col, bx, bz, -0.1)) continue;
      let clear = true;
      for (let q = 0; q <= back; q += 0.3) if (blocked(startW.x - dx * q, startW.z - dz * q)) { clear = false; break; }
      if (clear) { sx = bx; sz = bz; break; }
    }
    pl.reset();
    this.landed = null;
    pl.pos.set(sx, col.top, sz);
    pl.grounded = true;
    pl.groundCol = col;
    pl.lastGround = col;
    pl.vel.set(dx * pl.baseSpeed, 0, dz * pl.baseSpeed);
    pl.yaw = Math.atan2(dx, dz);
    if (e.type === 'bounce') {
      pl.grounded = false;
      pl.groundCol = null;
      pl.vel.set(dx * pl.baseSpeed * 0.62, PHYS.bounceV, dz * pl.baseSpeed * 0.62);
    }
    const seg = cp.seg;
    const killY = Math.min(L.killY[Math.min(L.killY.length - 1, seg)] ?? -60, L.killY[Math.min(L.killY.length - 1, seg + 1)] ?? -60);
    const tw = { x: 0, y: 0, z: 0 };
    let jumpHold = 0, released = false, graT = 0;
    const input = { x: 0, z: 0, mag: 1, jumpHeld: false, slide: false, slideHeld: false, focusHeld: false };
    const grab = e.grab !== undefined ? pw.grabs[e.grab] : null;
    const wallP = e.type === 'wallrun' ? L.platforms[e.wall] : null;
    const maxT = e.type === 'jump' || e.type === 'bounce' ? 3 : 4.5;
    const tp = L.platforms[e.b.p];
    const ms = mech ? { released: false } : null, mo = { x: 0, z: 0 };
    // پایین‌ترین ارتفاع مجاز در هوا: فن و دروازه می‌توانند از خیلی پایین‌تر از سکوی هدف شروع شوند
    const lowTop = e.type === 'fan' || e.type === 'portal' ? Math.min(tp.top, cp.top) : tp.top;
    for (let k = 0; k < maxT / H; k++) {
      const t = t0 + k * H;
      pw.update(t);
      anchorWorld(L, e.b, t, tw);
      // هدف فرمان: روی زمین به لنگر ورود، در هوا به مرکز سکوی هدف
      let gx = tw.x, gz = tw.z;
      if (!pl.grounded && tp.col && e.type !== 'zip') { gx = tp.col.cx; gz = tp.col.cz; }
      if (wallP && !pl.wall && !released) {
        const wc = wallP.col;
        const w = pl.worldOf(wc, e.side * (wc.hx + 0.65), -wc.hz + 2.6, { x: 0, z: 0 });
        gx = w.x; gz = w.z;
      }
      if (pl.zip) released = true; // بعد از سوار شدن روی طناب دیگر به ابتدای آن برنگرد
      if (e.type === 'zip' && !pl.zip && !released && grab) { gx = grab.a.x + (grab.b.x - grab.a.x) * 0.06; gz = grab.a.z + (grab.b.z - grab.a.z) * 0.06; }
      let still = 0;
      if (mech) { still = mechSteer(pl, ms, pw.mech, e, tw, tp.col, mo); gx = mo.x; gz = mo.z; }
      let ix = gx - pl.pos.x, iz = gz - pl.pos.z;
      const il = Math.hypot(ix, iz) || 1;
      input.x = ix / il; input.z = iz / il; input.mag = il > 0.3 ? 1 : il / 0.3;
      if (!pl.grounded && il < 0.9) input.mag = 0.15;
      if (pl.zip || pl.swing || still) { input.mag = 0; }
      // پرش در لبه
      if (pl.grounded && pl.groundCol === col) {
        const ax = pl.pos.x + input.x * 0.6, az = pl.pos.z + input.z * 0.6;
        let go = !pl.supports(col, ax, az, 0);
        if (e.type === 'zip' && grab) go = Math.hypot(pl.pos.x - grab.a.x, pl.pos.z - grab.a.z) < 1.6 || go;
        if (go) { pl.jumpBuf = 0.1; jumpHold = 0.5; }
      }
      jumpHold -= H;
      input.jumpHeld = jumpHold > 0;
      // رها کردن تاب/قلاب در لحظهٔ مناسب
      if (pl.swing && pl.swing.theta > 0.55 && pl.swing.omega > 0) { pl.jumpBuf = 0.1; released = true; }
      if (pl.hang) pl.jumpBuf = 0.1;
      if (e.type === 'grapple' && !pl.grounded && !pl.grap && !released) {
        graT += H;
        if (graT > 0.22) { pl.grappleBuf = 0.1; }
      }
      if (pl.grap && grab && !grab.pull) {
        const fx = tw.x - grab.x, fz = tw.z - grab.z;
        const past = (pl.pos.x - grab.x) * fx + (pl.pos.z - grab.z) * fz;
        if (past > 0.5 && pl.vel.y > 0.5) { pl.jumpBuf = 0.1; released = true; }
      }
      if (pl.grap === null && graT > 0.3) released = true;
      if (wallP && pl.wall && pl.wall.t < 0.55) { pl.jumpBuf = 0.1; released = true; }
      if (wallP && pl.wall) { input.x = pl.wall.dir.x; input.z = pl.wall.dir.z; }
      pl.step(H, input, this.adapter, t);
      if (this.landed && this.landed.id === e.b.p && k > 3) return { ok: true, time: k * H };
      // گرفتن دستگیرهٔ بخش بعدی هم یعنی پیشرفت
      if ((pl.zip && e.type !== 'zip') || (pl.swing && e.type !== 'swing')) return { ok: true, time: k * H };
      if (pl.grounded && pl.groundCol && pl.groundCol.p) {
        const gp = pl.groundCol.p;
        if (gp.id === e.b.p || (gp.order > cp.order + 0.4 && !gp.hidden && gp.id !== curPlat)) return { ok: true, time: k * H };
      }
      if (pl.pos.y < killY || pl.pos.y < pw.groundY + 2) return { ok: false };
      if (!pl.grounded && pl.vel.y < 0 && pl.pos.y < lowTop - 5 && !pl.grap && !pl.zip && !pl.swing && pl.inFan < 0) return { ok: false };
    }
    return { ok: false };
  }

  run() {
    const L = this.L;
    let cur = L.start.plat, dev = 0;
    const fails = [];
    const sections = [];
    const tw = { x: 0, y: 0, z: 0 }, ta = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < L.route.length; i++) {
      const e = L.route[i];
      if (e.type === 'run') {
        anchorWorld(L, e.a, 0, ta);
        anchorWorld(L, e.b, 0, tw);
        const dt = Math.hypot(tw.x - ta.x, tw.z - ta.z) / this.pl.baseSpeed;
        dev += dt + (e.wait === 'laser' ? 0.9 : e.wait === 'hammer' ? 0.7 : 0);
        sections.push({ i, type: 'run', time: dt, p: e.b.p, wait: e.wait });
        cur = e.b.p;
      } else if (e.type === 'ride') {
        dev += 1.6;
      } else if (JUMPS.has(e.type)) {
        let r = this.trial(i, cur);
        // پرش بعد از پد سرعت باید بدون پد هم شدنی باشد (کسی که از کنارش رد شود)
        if (r.ok && e.pad !== undefined) r = this.withoutPads(() => this.trial(i, cur)).ok ? r : { ok: false };
        if (!r.ok) fails.push(i);
        else dev += r.time + (periodOf(L.platforms[e.b.p]) || periodOf(L.platforms[cur]) ? 0.6 : 0);
        sections.push({ i, type: e.type, time: r.ok ? r.time : 1, p: e.b.p, from: cur });
        cur = e.b.p;
      }
    }
    return { ok: fails.length === 0, fails, devTime: dev, sections };
  }
}

// تولید مرحله‌ای که حتماً قابل رد است
export function generateValidLevel(level, mode, salt, opts = {}) {
  let reachMul = 1;
  let s = salt >>> 0;
  let last = null;
  for (let attempt = 0; attempt < 9; attempt++) {
    const L = generateLevel(level, mode, s, { ...opts, reachMul });
    const res = new Solver(L, opts.abilities).run();
    L.validation = { ...res, attempts: attempt + 1, salt: s, reachMul };
    L.devTime = res.devTime;
    // L.salt همیشه بذر ورودی است تا «کد مسیر» دقیقاً همین مرحله را دوباره بسازد
    L.salt = salt >>> 0;
    if (res.ok) return L;
    last = L;
    s = (s * 1664525 + 1013904223) >>> 0;
    if (attempt >= 3) reachMul *= 0.88;
  }
  // آخرین راه: برای هر پرش ردنشدنی یک سکوی واسط بگذار
  bridgeFailures(last);
  const res = new Solver(last, opts.abilities).run();
  last.validation = { ...res, attempts: 10, bridged: true };
  last.devTime = res.devTime;
  last.salt = salt >>> 0;
  return last;
}

function bridgeFailures(L) {
  const fails = L.validation ? L.validation.fails.slice().sort((a, b) => b - a) : [];
  for (const i of fails) {
    const e = L.route[i];
    let cur = L.start.plat;
    for (let k = 0; k < i; k++) if (L.route[k].b) cur = L.route[k].b.p;
    const cp = L.platforms[cur], tp = L.platforms[e.b.p];
    const a = anchorWorld(L, e.b, 0, {});
    let tk = { lx: 0, lz: 0 };
    for (let k = i - 1; k >= 0; k--) { const r = L.route[k]; if (r.b && r.b.p === cur) { tk = r.b; break; } }
    const o = anchorWorld(L, { p: cur, lx: tk.lx, lz: tk.lz }, 0, {});
    const x = (o.x + a.x) / 2, z = (o.z + a.z) / 2, top = Math.min(cp.top, tp.top) + Math.abs(cp.top - tp.top) * 0.35;
    const yaw = Math.atan2(a.x - o.x, a.z - o.z);
    const p = { id: L.platforms.length, order: cp.order + 0.5, seg: cp.seg, shape: 'box', kind: 'static', x, y: top - 0.45, z, sx: 3, sy: 0.9, sz: 3, top, yaw, bridge: true };
    L.platforms.push(p);
    L.route.splice(i, 1,
      { type: 'jump', b: { p: p.id, lx: 0, lz: -0.6 }, h: 1, hard: 0.1 },
      { type: 'run', a: { p: p.id, lx: 0, lz: -0.6 }, b: { p: p.id, lx: 0, lz: 1 }, hard: 0.02 },
      { type: 'jump', b: e.b, h: 1, hard: 0.15 });
  }
}

export function medalTimes(dev) {
  const d = Math.max(8, dev);
  return { dev: d * 1.02, diamond: d * 1.18, gold: d * 1.4, silver: d * 1.8 };
}
// 0 = برنز (پایان)، 1 نقره، 2 طلا، 3 الماس، 4 سازنده
export function medalFor(time, dev) {
  const m = medalTimes(dev);
  if (time <= m.dev) return 4;
  if (time <= m.diamond) return 3;
  if (time <= m.gold) return 2;
  if (time <= m.silver) return 1;
  return 0;
}
export const MEDAL_NAMES = ['برنز', 'نقره', 'طلا', 'الماس', 'سازنده'];
export const MEDAL_COLORS = ['#e0915a', '#d9e2ee', '#ffc93d', '#7af2ff', '#ff4d8b'];
