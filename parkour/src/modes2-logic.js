// منطق بدون DOM حالت‌های ۵.۰ (شهر ناپدیدشونده، فرار از زامبی‌ها، تمرین) — در Node هم اجرا می‌شود (tests/modes2-logic.mjs).
// - شهر ناپدیدشونده: هر سکوی معمولی «ریزان» می‌شود؛ مهلت هر سکو = زمان لازم برای رد شدن از آن (اندازه‌گیری با
//   حل‌کنندهٔ واقعی) + مهلت پایه (۱٫۲ → ۰٫۶ ثانیه با مرحله). بعد کل مسیر یک بار پیوسته با همین ریزش‌ها
//   شبیه‌سازی می‌شود (منطق ریزش physics-world.js: c.solid = !p._fallen) تا ثابت شود رد شدنی است.
// - فرار: مسیر چندضلعی روی لنگرهای مسیر (مثل پهپاد تعقیب) + سرعت کشسانی گروه.
// - تمرین: فهرست تمرین‌ها و گزینه‌های ساخت مسیرشان.
import { Solver, generateValidLevel } from './solver.js';
import { anchorWorld, difficulty } from './level.js';

const H = 1 / 60;
const JUMPS = new Set(['jump', 'bounce', 'wallrun', 'swing', 'zip', 'grapple', 'rail', 'fan', 'portal']);
const SLIDE_K = 1.3; // سُر خوردن کمی کندتر از دویدن است

// ================= شهر ناپدیدشونده =================
// فقط سگمنت‌هایی که منتظر ماندن لازم ندارند (بدون لیزر، چکش، جارو، سکوی متحرک/آسانسور، چشمک‌زن، یخ و نوار).
// لبه‌گیری هم نیست: از سکوی ریزان (برخورددهندهٔ پویا) نمی‌شود آویزان شد (player.js startHang).
export const VANISH_SEGS = ['hop', 'stairs', 'pillars', 'turn', 'beam', 'crumble', 'bounce', 'slidebar', 'wallrun', 'vaults', 'swingbar', 'zipline', 'grapple', 'speedpad', 'rail', 'updraft', 'portal'];
export const VANISH_SEG_COUNT = 10;
// مهلت پایهٔ بعد از فرود: ۱٫۲ ثانیه در مرحله‌های اول تا ۰٫۶ در مرحلهٔ ۱۰۰۰
export function vanishDelay(level) {
  return 1.2 - 0.6 * difficulty(Math.max(1, level));
}
// طول ثابت (۱۰ سگمنت) تا رکورد زمان بین مسیرها قابل مقایسه بماند
export function vanishGenOpts(level) {
  const base = Math.min(36, 7 + Math.floor(level * 0.22) + (level > 200 ? 3 : 0));
  return { only: VANISH_SEGS, lengthMul: VANISH_SEG_COUNT / base, noShortcuts: true, noPowerups: true, noBoss: true };
}

// حل‌کننده با زمان جهانی: زمان ترک سکو را ثبت می‌کند و می‌تواند سکوهای لمس‌شده را سر وقت بیندازد
export class VanishSolver extends Solver {
  constructor(L, abilities = {}) {
    super(L, abilities);
    const pl = this.pl, step = pl.step;
    this.k = 0;
    this.leaveK = -1;
    pl.step = (h, input, adapter, t) => {
      step.call(pl, h, input, adapter, t);
      this.k++;
      if (this.leaveK < 0 && !pl.grounded) this.leaveK = this.k;
    };
    this.fallAt = null; // Map(platform → زمان جهانی ریزش)
    this.T0 = 0;
    const upd = this.pw.update.bind(this.pw);
    this.pw.update = (t) => {
      if (this.fallAt) for (const [p, at] of this.fallAt) p._fallen = this.T0 + t >= at;
      upd(t);
    };
  }
  simulate(i, curPlat, t0) {
    this.k = 0;
    this.leaveK = -1;
    const r = super.simulate(i, curPlat, t0);
    if (r.ok) r.leave = this.leaveK < 0 ? r.time : this.leaveK * H;
    return r;
  }
  // کل مسیر پشت سر هم. graceOf(p) → مهلت سکو (یا undefined برای سکوی محکم)؛ بدون آن فقط اندازه می‌گیرد.
  // خروجی: { ok, fails, dwell: Map(platId → زمان لازم روی سکو از فرود تا جدا شدن), time }
  chain(graceOf = null) {
    const L = this.L, sp = this.pl.baseSpeed;
    const ta = { x: 0, y: 0, z: 0 }, tb = { x: 0, y: 0, z: 0 };
    const dwell = new Map(), fails = [];
    this.fallAt = graceOf ? new Map() : null;
    let T = 0, cur = L.start.plat, land = 0;
    try {
      for (let i = 0; i < L.route.length; i++) {
        const e = L.route[i];
        if ((e.type === 'run' || e.type === 'slide') && e.a && e.b) {
          anchorWorld(L, e.a, 0, ta);
          anchorWorld(L, e.b, 0, tb);
          T += (Math.hypot(tb.x - ta.x, tb.z - ta.z) / sp) * (e.type === 'slide' ? SLIDE_K : 1);
          continue;
        }
        if (!JUMPS.has(e.type)) continue;
        this.T0 = T;
        const r = this.trial(i, cur);
        const need = (T - land) + (r.ok ? r.leave : 0);
        dwell.set(cur, Math.max(dwell.get(cur) || 0, need));
        if (!r.ok) fails.push(i);
        T += r.ok ? r.time : 1;
        land = T;
        cur = e.b.p;
        const tp = L.platforms[cur];
        if (this.fallAt && !this.fallAt.has(tp)) {
          const g = graceOf(tp);
          if (g !== undefined) this.fallAt.set(tp, T + g);
        }
      }
    } finally {
      if (this.fallAt) for (const p of this.fallAt.keys()) p._fallen = false;
      this.fallAt = null;
    }
    return { ok: fails.length === 0, fails, dwell, time: T };
  }
}

// سکوهای محکم: شروع، پایان، پرچم‌ها و یک «لنگر» در هر سه سگمنت (آخرین سکوی جادار سگمنت)
function pickStable(L) {
  const stable = new Set([L.start.plat, L.finish.plat, ...L.checkpoints]);
  const cpSeg = new Set(L.checkpoints.map((id) => L.platforms[id].seg));
  const nSeg = L.segments.length;
  for (let s = 3; s <= nSeg - 1; s += 3) {
    if (cpSeg.has(s) || cpSeg.has(s + 1)) continue;
    // آخرین سکوی جادار همین سگمنت (اگر نبود، سگمنت بعد یا قبل)
    for (const ss of [s, s + 1, s - 1]) {
      let best = null;
      for (const p of L.platforms) {
        if (p.seg !== ss || p.kind !== 'static' || p.shape !== 'box' || p.beam || p.ledge || p.hidden) continue;
        if (p.sz < 3 || p.sx < 1.6) continue; // جای کافی برای برگشتن (lz = -1)
        if (!best || p.order > best.order) best = p;
      }
      if (best) { stable.add(best.id); break; }
    }
  }
  return stable;
}

// تبدیل مسیر معتبر به شهر ناپدیدشونده + اثبات رد شدن با ریزش واقعی. L را تغییر می‌دهد و گزارش برمی‌گرداند.
export function prepareVanish(L, level, abilities = {}) {
  const delay = vanishDelay(level);
  const stable = pickStable(L);
  const vanish = [];
  for (const p of L.platforms) {
    if (stable.has(p.id)) {
      if (p.kind !== 'start' && p.kind !== 'finish') p.stable = true;
      if (p.kind === 'static') p.vanishAnchor = true; // لنگر امن: جای برگشتن بعد از سقوط
      continue;
    }
    if (p.kind === 'static' || p.kind === 'crumble') { p.kind = 'crumble'; p.vanish = true; vanish.push(p); }
  }
  const S = new VanishSolver(L, abilities);
  const harden = (p) => {
    p.kind = 'static'; p.vanish = false; p.stable = true; delete p.vanishGrace;
    if (p.col) { p.col.kind = 'static'; p.col.dynamic = false; p.col.solid = true; } // برخورددهندهٔ همین حل‌کننده
  };
  const curOf = (i) => {
    let cur = L.start.plat;
    for (let k = 0; k < i; k++) if (L.route[k].b && JUMPS.has(L.route[k].type)) cur = L.route[k].b.p;
    return cur;
  };
  // ۱) زمان لازم روی هر سکو با فیزیک واقعی؛ پرشی که فقط با آویزان شدن از لبه می‌رسید (از سکوی ریزان نمی‌شود)
  //    سکوی مقصدش را محکم نگه می‌دارد
  let m = S.chain(), fixes = 0;
  while (!m.ok && fixes < 8) {
    for (const i of m.fails) { const p = L.platforms[L.route[i].b.p]; if (p.vanish) { harden(p); fixes++; } }
    const again = S.chain();
    if (again.fails.length >= m.fails.length && again.fails.every((x, k) => x === m.fails[k])) { m = again; break; }
    m = again;
  }
  for (const p of vanish) {
    if (!p.vanish) continue;
    const d = m.dwell.get(p.id);
    p.vanishGrace = +(delay + (d === undefined ? 1 : d) + 0.15).toFixed(3);
  }
  // ۲) شبیه‌سازی پیوسته با ریزش؛ اگر جایی نشد (نباید بشود) سکوی پرش و مقصدش محکم می‌شوند
  const graceOf = (q) => (q.vanish ? q.vanishGrace : undefined);
  let chk = m.ok ? S.chain(graceOf) : m;
  while (m.ok && !chk.ok && fixes < 14) {
    const i = chk.fails[0];
    const a = L.platforms[curOf(i)], b = L.platforms[L.route[i].b.p];
    if (!a.vanish && !b.vanish) break;
    if (a.vanish) harden(a);
    if (b.vanish) harden(b);
    fixes++;
    chk = S.chain(graceOf);
  }
  if (!chk.ok) {
    // آخرین راه: بدون ریزش (هیچ‌وقت مسیر ردنشدنی نمی‌سازیم)
    for (const p of vanish) if (p.vanish) { p.kind = 'static'; p.vanish = false; delete p.vanishGrace; }
  }
  for (const p of L.platforms) p._fallen = false;
  const g = vanish.filter((p) => p.vanish).map((p) => p.vanishGrace);
  L.vanish = { ok: chk.ok, delay, count: g.length, stable: L.platforms.filter((p) => p.stable).length, fixes, graceMin: g.length ? Math.min(...g) : 0, graceMax: g.length ? Math.max(...g) : 0, time: chk.time };
  return L.vanish;
}

export function makeVanishLevel(level, salt, opts = {}) {
  const L = generateValidLevel(level, 'forward', salt >>> 0, { ...opts, ...vanishGenOpts(level) });
  prepareVanish(L, level, opts.abilities);
  return L;
}

// ================= فرار از زامبی‌ها =================
// همهٔ سگمنت‌ها جز آن‌هایی که انتظار طولانی دارند (آسانسور، سکوی رفت‌وبرگشتی، سکوی چرخان)
export const HORDE_SEGS = ['hop', 'stairs', 'pillars', 'turn', 'moverX', 'beam', 'crumble', 'bounce', 'slidebar', 'wallrun', 'sweeper', 'conveyor', 'lasers', 'blink', 'hammers', 'ice', 'gauntlet', 'vaults', 'ledges', 'swingbar', 'zipline', 'grapple', 'speedpad', 'rail', 'updraft', 'portal'];

// مسیر چندضلعی روی لنگرهای مسیر (فاصلهٔ s از شروع)؛ بخش‌های «پرش» علامت هوا دارند (گروه از رویشان می‌جهد)
export class RoutePath {
  constructor(L) {
    const w = { x: 0, y: 0, z: 0 };
    const pts = [{ x: L.start.x, y: L.start.y, z: L.start.z, s: 0, air: false }];
    const platS = new Map([[L.start.plat, 0]]);
    const entryS = new Float64Array(L.route.length + 1);
    let s = 0, prev = pts[0];
    L.route.forEach((e, i) => {
      if (e.b) {
        anchorWorld(L, e.b, 0, w);
        const d = Math.hypot(w.x - prev.x, w.y - prev.y, w.z - prev.z);
        if (d > 0.05) {
          s += d;
          prev = { x: w.x, y: w.y, z: w.z, s, air: JUMPS.has(e.type) };
          pts.push(prev);
        }
        if (!platS.has(e.b.p)) platS.set(e.b.p, s);
      }
      entryS[i] = s;
    });
    entryS[L.route.length] = s;
    this.pts = pts;
    this.platS = platS;
    this.entryS = entryS;
    this.total = s;
    this.i = 1;
  }
  // نقطهٔ s روی مسیر → out {x,y,z,yaw,air}؛ air = ارتفاع جهش روی شکاف‌ها
  at(s, out) {
    const P = this.pts;
    if (P.length < 2) { out.x = P[0].x; out.y = P[0].y; out.z = P[0].z; out.yaw = 0; out.air = 0; return out; }
    let i = Math.min(Math.max(1, this.i), P.length - 1);
    while (i > 1 && P[i - 1].s > s) i--;
    while (i < P.length - 1 && P[i].s < s) i++;
    this.i = i;
    const a = P[i - 1], b = P[i];
    const len = Math.max(0.001, b.s - a.s);
    const k = Math.min(1, Math.max(s <= 0 && i === 1 ? -Infinity : 0, (s - a.s) / len));
    out.x = a.x + (b.x - a.x) * k;
    out.y = a.y + (b.y - a.y) * Math.max(0, k);
    out.z = a.z + (b.z - a.z) * k;
    out.yaw = Math.atan2(b.x - a.x, b.z - a.z);
    out.air = b.air && k > 0 && k < 1 ? Math.sin(Math.PI * k) * Math.min(2.6, 0.18 * len + 0.6) : 0;
    return out;
  }
  // نزدیک‌ترین s روی مسیر به pos، در بازهٔ [s0 − ۸، s0 + ۴۰] (s0 = سکوی آخر)
  project(pos, s0) {
    const P = this.pts;
    let best = s0, bd = Infinity;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i];
      if (b.s < s0 - 8) continue;
      if (a.s > s0 + 40) break;
      const dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y;
      const l2 = dx * dx + dz * dz + 1e-6;
      const k = Math.min(1, Math.max(0, ((pos.x - a.x) * dx + (pos.z - a.z) * dz) / l2));
      const ex = a.x + dx * k - pos.x, ez = a.z + dz * k - pos.z, ey = (a.y + dy * k - pos.y) * 0.5;
      const d = ex * ex + ez * ez + ey * ey;
      if (d < bd) { bd = d; best = a.s + (b.s - a.s) * k; }
    }
    return best;
  }
  // پیشرفت رقیب (شمارهٔ بخش مسیر با کسر) → s
  sOfProgress(prog) {
    const E = this.entryS, n = E.length - 1;
    if (prog <= 0) return 0;
    if (prog >= n) return E[n];
    const i = Math.floor(prog), f = prog - i;
    return E[i] + ((E[i + 1] ?? E[i]) - E[i]) * f;
  }
}

// ---------- تعقیب با «ساعت گروه» ----------
// خط زمانی مرجع از همان اعتبارسنجی مسیر (L.validation.sections = زمان بازیکن بی‌نقص در هر بخش، مثل «زمان سازنده»).
// گروه روی همین خط زمانی جلو می‌آید ولی k برابر کندتر (۱٫۷ = نزدیک مدال نقره)؛ پس هر مسیری با هر سازوکاری
// (صبر برای سکوی متحرک و لیزر هم) منصفانه است. کشسانی: دورتر از ۱۴ متر تندتر می‌شود و نزدیک‌تر از ۶ متر کمی کند،
// تا دویدن خوب با فاصلهٔ کم ولی واقعی نجات پیدا کند و دویدن کند گیر بیفتد.
export const HORDE = { start: -3.5, delay: 2.5, catch: 0.8, k: 1.7, near: 6, far: 14, ramp: 70 };
const periodOf = (p) => (p && (p.kind === 'mover' || p.kind === 'elevator' || p.kind === 'blink' || p.kind === 'spinner') ? p.period || 4 : 0);
export class HordeChase {
  constructor(L, path, base = 7.4) {
    const n = L.route.length, E = path.entryS;
    const byI = new Map(((L.validation && L.validation.sections) || []).map((x) => [x.i, x]));
    const Tk = new Float64Array(n + 1), Sk = new Float64Array(n + 1);
    let T = 0, cur = L.start.plat;
    for (let i = 0; i < n; i++) {
      const e = L.route[i], sec = byI.get(i), len = E[i] - (i ? E[i - 1] : 0);
      let d = 0;
      if (sec && e.type === 'run') d = sec.time + (e.wait === 'laser' ? 0.9 : e.wait === 'hammer' ? 0.7 : 0);
      else if (sec) d = sec.time + (periodOf(L.platforms[e.b.p]) || periodOf(L.platforms[cur]) ? 0.6 : 0);
      else if (e.type === 'ride') d = 1.6;
      else if (e.type === 'slide') d = (len / base) * SLIDE_K;
      d = Math.max(d, len / 12); // هیچ بخشی بی‌نهایت تند نیست
      if (e.b && JUMPS.has(e.type)) cur = e.b.p;
      Tk[i] = T;
      Sk[i] = i ? E[i - 1] : 0;
      T += d;
    }
    Tk[n] = T;
    Sk[n] = E[n];
    this.Tk = Tk;
    this.Sk = Sk;
    this.total = T;
    this.base = base;
    this.j = 0;
    this.reset();
  }
  reset() {
    this.s = HORDE.start;
    this.tau = 0;
    this.t = 0;
    this.hold = HORDE.delay;
    this.speed = 0;
  }
  // s در زمان مرجع tau (و برعکس)
  sAt(tau) {
    const T = this.Tk, S = this.Sk, n = T.length - 1;
    if (tau <= 0) return 0;
    if (tau >= T[n]) return S[n];
    let j = Math.min(Math.max(0, this.j), n - 1);
    while (j > 0 && T[j] > tau) j--;
    while (j < n - 1 && T[j + 1] <= tau) j++;
    this.j = j;
    const d = T[j + 1] - T[j];
    return S[j] + (S[j + 1] - S[j]) * (d > 0 ? (tau - T[j]) / d : 1);
  }
  tauAt(s) {
    const T = this.Tk, S = this.Sk, n = T.length - 1;
    if (s <= 0) return 0;
    if (s >= S[n]) return T[n];
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const ds = S[hi] - S[lo];
    return T[lo] + (T[hi] - T[lo]) * (ds > 0 ? (s - S[lo]) / ds : 0);
  }
  // ضریب ساعت گروه نسبت به زمان مرجع؛ boost برای ارتقای سرعت بازیکن
  rate(gap, boost = 1) {
    const H = HORDE;
    const ramp = 0.82 + 0.18 * Math.min(1, this.t / H.ramp);
    let rb = 1;
    if (gap > H.far) rb = 1 + Math.min(1.2, (gap - H.far) / 10);
    else if (gap < H.near) rb = 0.7 + (0.3 * Math.max(0, gap)) / H.near;
    return (ramp * rb * boost) / H.k;
  }
  // یک گام؛ playerS = جای بازیکن روی مسیر. خروجی: s سر گروه
  step(dt, playerS, boost = 1) {
    this.t += dt;
    if (this.hold > 0) { this.hold -= dt; this.speed = 0; return this.s; }
    const r = this.rate(playerS - this.s, boost), s0 = this.s;
    if (this.s < 0) {
      this.s = Math.min(0, this.s + dt * r * this.base);
      if (this.s >= 0) this.tau = 0;
    } else {
      this.tau += dt * r;
      this.s = this.sAt(this.tau);
    }
    this.speed = dt > 0 ? (this.s - s0) / dt : 0;
    return this.s;
  }
  // بعد از سقوط بازیکن: گروه حداکثر تا sMax عقب می‌رود و کمی مکث می‌کند
  pushBack(sMax, hold = 1) {
    const m = Math.max(sMax, HORDE.start - 2);
    if (this.s > m) { this.s = m; this.tau = this.tauAt(m); }
    this.hold = Math.max(this.hold, hold);
  }
}

// ================= حالت تمرین =================
// need: grapple (قلاب خریده شده و حرکت‌های تازه)، moves (آزمایشگاه «حرکت‌های تازه») یا mechanics («مانع‌های تازه»)
const rep = (id, n) => Array(n).fill(id);
export const DRILLS = [
  { id: 'hop', icon: '🦘', name: 'پرش', seq: rep('hop', 4) },
  { id: 'stairs', icon: '🪜', name: 'پله‌ها', seq: rep('stairs', 3) },
  { id: 'pillars', icon: '🏛️', name: 'ستون‌ها', seq: rep('pillars', 3), hint: 'روی ستون‌های گرد فرود بیا و بی‌درنگ بپر؛ نگاهت به ستون بعدی باشد.' },
  { id: 'beam', icon: '🪵', name: 'تیر باریک', seq: rep('beam', 3), hint: 'روی تیر باریک صاف بدو و جهت را آرام نگه دار؛ آخر تیر بپر.' },
  { id: 'slidebar', icon: '🛷', name: 'سُر خوردن', seq: rep('slidebar', 3) },
  { id: 'vaults', icon: '🚧', name: 'پرش از روی مانع', seq: rep('vaults', 3), need: 'moves' },
  { id: 'wallrun', icon: '🧱', name: 'دیواردوی', seq: rep('wallrun', 4) },
  { id: 'ledges', icon: '🧗', name: 'لبه‌گیری', seq: rep('ledges', 2), need: 'moves' },
  { id: 'swingbar', icon: '🤸', name: 'میلهٔ تاب', seq: rep('swingbar', 4), need: 'moves' },
  { id: 'zipline', icon: '🚡', name: 'طناب سُرسُره', seq: rep('zipline', 3), need: 'moves' },
  { id: 'bounce', icon: '🟢', name: 'پد پرتاب', seq: rep('bounce', 3) },
  { id: 'tricks', icon: '🌀', name: 'حرکت نمایشی', seq: ['stairs', 'bounce', 'stairs', 'bounce'], hint: 'وسط هوا <kbd>F</kbd> یا دکمهٔ «نمایش» را بزن؛ قبل از فرود صاف شو تا حرکت درست حساب شود. از پد سبز پرش بلندتری برای چند حرکت پشت هم داری!' },
  { id: 'grapple', icon: '🪝', name: 'قلاب', seq: rep('grapple', 4), need: 'grapple' },
  { id: 'rail', icon: '🛤️', name: 'ریل', seq: rep('rail', 3), need: 'mechanics' },
  { id: 'speedpad', icon: '⚡', name: 'پد سرعت', seq: rep('speedpad', 3), need: 'mechanics' },
  { id: 'updraft', icon: '🌬️', name: 'ستون باد', seq: rep('updraft', 3), need: 'mechanics' },
  { id: 'portal', icon: '🔮', name: 'دروازه', seq: rep('portal', 3), need: 'mechanics' },
  { id: 'lasers', icon: '🔴', name: 'لیزرها', seq: rep('lasers', 3), hint: 'لیزرها روشن و خاموش می‌شوند؛ چشمک زدن یعنی الان روشن می‌شود. لیزر پایین را با پرش و بالا را با سُر رد کن.' },
  { id: 'movers', icon: '↔️', name: 'سکوی متحرک', seq: ['moverX', 'moverZ', 'moverX', 'moverZ'], hint: 'صبر کن سکو نزدیک شود، بعد بپر؛ روی سکوی رفت‌وبرگشتی بمان تا به آن طرف برسی.' },
  { id: 'elevator', icon: '🛗', name: 'آسانسور', seq: rep('elevator', 3), hint: 'روی آسانسور بایست تا بالا یا پایین ببردت؛ نزدیک سکوی بعدی بپر.' },
  { id: 'crumble', icon: '🪨', name: 'سکوی ریزان', seq: rep('crumble', 3), hint: 'سکوی ترک‌خورده کمی بعد از فرود می‌ریزد؛ معطل نکن و زود بپر.' },
  { id: 'blink', icon: '💡', name: 'سکوی چشمک‌زن', seq: rep('blink', 3), hint: 'سکوی چشمک‌زن خاموش و روشن می‌شود؛ وقتی روشن است رویش فرود بیا و قبل از خاموش شدن برو.' },
  { id: 'hammers', icon: '🔨', name: 'چکش‌ها', seq: rep('hammers', 3), hint: 'ریتم چکش‌ها را ببین و درست بعد از رد شدنشان بدو.' },
  { id: 'sweeper', icon: '🌪️', name: 'جاروی چرخان', seq: rep('sweeper', 3), hint: 'وقتی بازوی چرخان نزدیک شد از رویش بپر.' },
  { id: 'spinner', icon: '🎡', name: 'سکوی چرخان', seq: rep('spinner', 2), hint: 'صبر کن سر سکوی چرخان رو به تو بیاید، بعد بپر و با چرخشش به آن طرف برو.' },
  { id: 'ice', icon: '🧊', name: 'یخ', seq: rep('ice', 3), hint: 'روی یخ سُر می‌خوری؛ زودتر ترمز کن و جهت را کم‌کم عوض کن.' },
  { id: 'conveyor', icon: '🏭', name: 'نوار نقاله', seq: rep('conveyor', 3), hint: 'نوار نقاله هُلت می‌دهد؛ خلاف جهتش محکم‌تر بدو.' },
];
export const DRILL_DIFF = [
  { id: 'easy', name: 'آسان', d: 0.06 },
  { id: 'normal', name: 'متوسط', d: 0.3 },
  { id: 'hard', name: 'سخت', d: 0.6 },
];
// lab = { moves, mechanics } (پیش‌فرض روشن)
export function drillAvailable(drill, owned = {}, lab = {}) {
  if (drill.need === 'grapple') return !!owned.grapple && lab.moves !== false;
  if (drill.need === 'moves') return lab.moves !== false;
  if (drill.need === 'mechanics') return lab.mechanics !== false;
  return true;
}
// گزینه‌های ساخت مسیر تمرین (مثل startTutorial در game.js)
export function drillGenOpts(drill, diffId = 'normal') {
  const df = DRILL_DIFF.find((x) => x.id === diffId) || DRILL_DIFF[1];
  return { sequence: drill.seq.slice(), difficultyOverride: df.d, noBoss: true, noShortcuts: true, noPowerups: true, custom: 'practice' };
}
// سکوهایی که برگشتن رویشان امن است (بازگشت به آخرین سکو در تمرین)
const SAFE_KINDS = new Set(['static', 'start', 'checkpoint', 'finish', 'ice', 'conveyor']);
export function practiceSafe(L) {
  const bad = new Set();
  for (const hz of L.hazards) if (hz.type === 'sweeper' || hz.type === 'hammer') bad.add(hz.p);
  return L.platforms.map((p) => SAFE_KINDS.has(p.kind) && !bad.has(p.id));
}
