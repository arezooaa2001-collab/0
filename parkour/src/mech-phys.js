// «سازوکارهای تازهٔ مسیر»: ریل سُرخوردن، پد سرعت، فن هوا (ستون باد رو به بالا) و دروازهٔ جادویی.
// دادهٔ خام در L است (rails, pads, fans, portals)؛ این فایل ثابت‌ها، هندسهٔ ریل و آماده‌سازی برای PhysicsWorld را دارد.
// فیزیک بازیکن (player.js)، حل‌کنندهٔ مسیر، رقبا و سازندهٔ مرحله همه از همین‌ها استفاده می‌کنند.
//
// قالب داده در L:
//   rails:   { pts: [[x, y, z], …] }                    خط بالای ریل (جای کف پا) در مختصات جهان
//   pads:    { p, lx, lz, ry, w, l }                    پد سرعت روی سکوی p (مختصات محلی سکو، ry = چرخش نسبت به سکو)
//   fans:    { x, z, y0, y1, r }                        ستون باد از y0 (جای فن) تا y1
//   portals: { a: {x, y, z, yaw}, b: {x, y, z, yaw}, r } ورود از a (رو به جهت yaw) و خروج از b؛ y = مرکز حلقه
// ورودی‌های تازهٔ مسیر: { type: 'rail', rail }، { type: 'fan', fan }، { type: 'portal', portal } (همه با b = لنگر فرود)
// و پرش معمولی با pad = اندیس پد سرعتِ قبل از آن (حل‌کننده با و بدون پد امتحانش می‌کند).
import { PHYS } from './config.js';
import { clamp } from './util.js';

export const MECH = {
  // ریل
  railSnapR: 0.7, // فاصلهٔ افقی گرفتن ریل (بخشنده: کمی کنار هم بپری، رویش می‌نشینی)
  railSnapUp: 0.5, // کف پا تا این‌قدر بالای ریل → گرفتن
  railSnapDown: 0.35, // … یا این‌قدر پایین‌تر (بخشنده)
  railSnapVy: 1.5, // فقط وقتی دیگر خیلی بالا نمی‌رود
  railEnter: 7.6, // کمینهٔ سرعت شروع سُر
  railMin: 6.5,
  railMax: 19,
  railBuild: 1.4, // افزایش آرام سرعت روی ریل (m/s²)
  railGrav: 0.6, // سهم گرانش در شیب
  railLaunchUp: 4.6, // پرتاب رو به بالا در انتهای ریل
  railJumpK: 0.92, // پرش از روی ریل
  railCd: 0.4,
  // پد سرعت
  padAdd: 6.5, // سرعت اضافه (m/s)
  padTime: 0.75,
  padCd: 0.45,
  // فن هوا
  fanLift: 46, // شتاب رو به بالا وقتی بالا می‌روی
  fanCatch: 64, // … و وقتی می‌افتی (زود می‌گیرد)
  fanRise: 9, // بیشینهٔ سرعت بالا رفتن
  fanFade: 1.7, // از این فاصله زیر ارتفاع شناوری، سرعت نرم به سمت شناور ماندن می‌رود
  fanHover: 0.9, // ارتفاع شناوری = سقف ستون منهای این
  // دروازه
  portalR: 1.25,
  portalCd: 0.35,
  portalMinOut: 3.5, // کمینهٔ سرعت خروج رو به جلو
  portalBody: 0.9, // ارتفاع مرکز بدن از کف پا
};

// ورودی‌های مسیر که سیاست پرش ویژه دارند
export const MECH_TYPES = new Set(['rail', 'fan', 'portal']);

// ---------- ریل ----------
// منحنی درجه‌دوم بزیه از S به E با نقطهٔ کنترل C، n تکه → فهرست نقطه‌ها
export function railCurve(S, C, E, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
    pts.push([a * S.x + b * C.x + c * E.x, a * S.y + b * C.y + c * E.y, a * S.z + b * C.z + c * E.z].map((v) => Math.round(v * 1000) / 1000));
  }
  return pts;
}

// نسخهٔ آماده برای فیزیک: طول‌های تجمعی، بردار یکهٔ هر تکه و جعبهٔ مرزی
export function prepRail(r, idx) {
  const P = r.pts, n = P.length;
  const m = n - 1;
  const cum = new Float64Array(n), sl = new Float64Array(m), tx = new Float64Array(m), ty = new Float64Array(m), tz = new Float64Array(m);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const [x, y, z] = P[i];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    if (i < m) {
      const dx = P[i + 1][0] - x, dy = P[i + 1][1] - y, dz = P[i + 1][2] - z;
      const l = Math.hypot(dx, dy, dz) || 1e-6;
      sl[i] = l; tx[i] = dx / l; ty[i] = dy / l; tz[i] = dz / l;
      cum[i + 1] = cum[i] + l;
    }
  }
  const g = MECH.railSnapR + 0.2;
  return { idx, pts: P, n, cum, sl, tx, ty, tz, len: cum[n - 1], box: { x0: x0 - g, x1: x1 + g, y0: y0 - 0.6, y1: y1 + 0.8, z0: z0 - g, z1: z1 + g } };
}

// تکهٔ شامل s (از حدس i شروع می‌کند؛ ریل‌ها کوتاه‌اند)
export function railSeg(R, s, i = 0) {
  i = clamp(i, 0, R.n - 2);
  while (i < R.n - 2 && s > R.cum[i + 1]) i++;
  while (i > 0 && s < R.cum[i]) i--;
  return i;
}
// نقطهٔ روی ریل در فاصلهٔ s از ابتدا
export function railPoint(R, s, out, i = 0) {
  s = clamp(s, 0, R.len);
  i = railSeg(R, s, i);
  const u = s - R.cum[i], p = R.pts[i];
  out.x = p[0] + R.tx[i] * u; out.y = p[1] + R.ty[i] * u; out.z = p[2] + R.tz[i] * u;
  return i;
}
// نزدیک‌ترین نقطهٔ افقی ریل به (x, z): { s, dh (فاصلهٔ افقی), y (ارتفاع ریل آنجا), i }
export function railNearest(R, x, z, out) {
  let bd = Infinity;
  for (let i = 0; i < R.n - 1; i++) {
    const p = R.pts[i], dx = R.tx[i] * R.sl[i], dz = R.tz[i] * R.sl[i];
    const L2 = dx * dx + dz * dz;
    const u = L2 > 1e-8 ? clamp(((x - p[0]) * dx + (z - p[2]) * dz) / L2, 0, 1) : 0;
    const qx = p[0] + dx * u, qz = p[2] + dz * u;
    const dh = Math.hypot(x - qx, z - qz);
    if (dh < bd) { bd = dh; out.s = R.cum[i] + u * R.sl[i]; out.dh = dh; out.y = p[1] + R.ty[i] * R.sl[i] * u; out.i = i; }
  }
  return out;
}

// تخمین سرعت در انتهای ریل (برای اندازهٔ سکوی فرود در سازنده): همان قانون stepGrind، از فاصلهٔ s0
export function railEndSpeed(R, s0 = 3, v0 = MECH.railEnter, G = PHYS.gravity) {
  let v = v0, s = s0, i = 0;
  const h = 1 / 60;
  while (s < R.len) {
    i = railSeg(R, s, i);
    v = clamp(v + (G * MECH.railGrav * -R.ty[i] + MECH.railBuild) * h, MECH.railMin, MECH.railMax);
    s += v * h;
  }
  return v;
}

// ---------- دنیای فیزیکی ----------
// برای PhysicsWorld: نسخه‌های آماده و ثابت (همه در مختصات جهان؛ پدها نسبت به سکوی خودشان)
export function buildMechWorld(L) {
  const rails = (L.rails || []).map((r, i) => prepRail(r, i));
  const padMap = new Map();
  const pads = (L.pads || []).map((d, i) => {
    const q = { idx: i, p: d.p, lx: d.lx || 0, lz: d.lz || 0, ry: d.ry || 0, hw: (d.w || 1.8) / 2, hl: (d.l || 1.6) / 2 };
    q.cr = Math.cos(q.ry); q.sr = Math.sin(q.ry);
    if (!padMap.has(d.p)) padMap.set(d.p, []);
    padMap.get(d.p).push(q);
    return q;
  });
  const fans = (L.fans || []).map((f, i) => ({ idx: i, x: f.x, z: f.z, y0: f.y0, y1: f.y1, r: f.r || 1.7 }));
  const end = (e) => ({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, fx: Math.sin(e.yaw), fz: Math.cos(e.yaw), rx: Math.cos(e.yaw), rz: -Math.sin(e.yaw) });
  const portals = (L.portals || []).map((q, i) => ({ idx: i, a: end(q.a), b: end(q.b), r: q.r || MECH.portalR }));
  return { rails, pads, padMap, fans, portals, any: rails.length + pads.length + fans.length + portals.length > 0 };
}

// نقطه‌ای که دونده برای شروع یک ورودی تازه به سمتش می‌دود (جهت دورخیز و سرعت اولیه)؛ null = همان لنگر فرود
export function mechAim(M, e, out) {
  if (!M) return null;
  if (e.type === 'rail') {
    const R = M.rails[e.rail];
    if (!R) return null;
    railPoint(R, Math.min(3, R.len * 0.3), out);
    return out;
  }
  if (e.type === 'fan') {
    const f = M.fans[e.fan];
    if (!f) return null;
    out.x = f.x; out.y = f.y0; out.z = f.z;
    return out;
  }
  if (e.type === 'portal') {
    const q = M.portals[e.portal];
    if (!q) return null;
    out.x = q.a.x; out.y = q.a.y; out.z = q.a.z;
    return out;
  }
  return null;
}

// ---------- قانون کنترل مشترک (حل‌کننده و رقبای فیزیکی) ----------
// هدف فرمان برای ورودی‌های تازه را در out.x/out.z می‌گذارد. ps: وضعیت پرش (released، tp0)؛ tcol = برخورددهندهٔ سکوی هدف.
// برمی‌گرداند: 0 = عادی، 1 = بدون ورودی (روی ریل)
const _near = { s: 0, dh: 0, y: 0, i: 0 };
export function mechSteer(pl, ps, M, e, tw, tcol, out) {
  out.x = tw.x; out.z = tw.z;
  const toTarget = () => { if (!pl.grounded && tcol) { out.x = tcol.cx; out.z = tcol.cz; } };
  if (e.type === 'rail') {
    const R = M.rails[e.rail];
    if (pl.grind) { ps.released = true; return 1; }
    if (ps.released || !R) { toTarget(); return 0; }
    // هم‌راستا با ریل: کمی جلوتر از نزدیک‌ترین نقطه
    railNearest(R, pl.pos.x, pl.pos.z, _near);
    railPoint(R, Math.min(R.len - 0.5, Math.max(_near.s, 0) + 2.2), out);
    return 0;
  }
  if (e.type === 'fan') {
    const f = M.fans[e.fan];
    if (!f) { toTarget(); return 0; }
    // ستون را تا نزدیک سقف سوار شو، بعد به سمت سکو
    if (!ps.released && pl.inFan === e.fan && (pl.pos.y >= f.y1 - 1.25 || (pl.vel.y < 0.6 && pl.pos.y > f.y1 - 2.4))) ps.released = true;
    if (ps.released) toTarget();
    else { out.x = f.x; out.z = f.z; }
    return 0;
  }
  if (e.type === 'portal') {
    const q = M.portals[e.portal];
    if (ps.tp0 === undefined) ps.tp0 = pl.tpN;
    if (pl.tpN !== ps.tp0) ps.released = true;
    if (ps.released || !q) toTarget();
    else { out.x = q.a.x + q.a.fx * 3; out.z = q.a.z + q.a.fz * 3; } // از وسط حلقه رد شو، نه اینکه رویش بایستی
    return 0;
  }
  return 0;
}
