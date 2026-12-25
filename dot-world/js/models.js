'use strict';
// مدل‌های نقطه‌ای: خانه، مغازه، برج، درخت، ماشین، آدم …
const C_BUCKLE = [240, 206, 110], PALE = [240, 232, 220], WOOD = [150, 98, 66], DARK = [62, 52, 76], GLASS = [120, 176, 206, MAT.WIN];
const isIn = (a, y, ops) => ops.some(o => a > o[0] && a < o[1] && y > o[2] && y < o[3]);

// دیوار نازک با در و پنجره. ax='x' یعنی دیوار در راستای x و در z=c است. op = [از, تا, کف, سقف, نوع]
function wall(E, I, ax, c, a0, a1, y0, y1, out, ops, colE, colI, th = .11) {
  const at = (a, y, o) => ax === 'x' ? [a, y, c + o] : [c + o, y, a];
  for (const [cl, sg, col] of [[E, out, colE], [I, -out, colI]]) {
    if (!cl || !col) continue;
    const flip = ax === 'x' ? sg < 0 : sg > 0, o = at(flip ? a1 : a0, y0, sg * th), L = flip ? a0 - a1 : a1 - a0;
    cl.quad(o, ax === 'x' ? [L, 0, 0] : [0, 0, L], [0, y1 - y0, 0], (x, y, z) => { const a = ax === 'x' ? x : z; return isIn(a, y, ops) ? null : typeof col === 'function' ? col(a, y) : col; }, { pc: 1, occ: 0 });
  }
  const B = E || I;
  const as = [...new Set([a0, a1, ...ops.flatMap(o => [o[0], o[1]])])].sort((p, q) => p - q), ys = [...new Set([y0, y1, ...ops.flatMap(o => [o[2], o[3]])])].sort((p, q) => p - q);
  for (let i = 0; i < as.length - 1; i++) for (let k = 0; k < ys.length - 1; k++)
    if (!isIn((as[i] + as[i + 1]) / 2, (ys[k] + ys[k + 1]) / 2, ops)) B.occQ(at(as[i], ys[k], 0), at(as[i + 1], ys[k], 0), at(as[i + 1], ys[k + 1], 0), at(as[i], ys[k + 1], 0));
  // برخورد: فقط درها باز می‌مانند
  let s = a0;
  const put = (p, q) => { if (q - p > .05) { const u = at(p, y0, -th), v = at(q, y1, th); B.solid(Math.min(u[0], v[0]), y0, Math.min(u[2], v[2]), Math.max(u[0], v[0]), y1, Math.max(u[2], v[2])); } };
  for (const d of ops.filter(o => o[4] === 'd').sort((p, q) => p[0] - q[0])) { put(s, d[0]); s = d[1]; }
  put(s, a1);
  for (const o of ops) {
    if (o[4] === 'd') continue;
    const u = at(o[0], o[2], 0), w = o[1] - o[0], h = o[3] - o[2], U = ax === 'x' ? [w, 0, 0] : [0, 0, w];
    if (E) for (const sg of [1, -1]) E.quad(sg > 0 === (ax === 'x') ? u : at(o[1], o[2], 0), sg > 0 === (ax === 'x') ? U : U.map(v => -v), [0, h, 0], GLASS, { occ: 0, d: .16 });
    const fr = (p, q, y, Y) => { const k = at(p, y, out * -.05), l = at(q, Y, out * .17); (E || I).box(Math.min(k[0], l[0]), y, Math.min(k[2], l[2]), Math.max(k[0], l[0]), Y, Math.max(k[2], l[2]), PALE, { occ: 0, d: 1.4 }); };
    fr(o[0] - .08, o[1] + .08, o[2] - .1, o[2]); fr(o[0] - .08, o[1] + .08, o[3], o[3] + .1); fr((o[0] + o[1]) / 2 - .04, (o[0] + o[1]) / 2 + .04, o[2], o[3]);
  }
}

let carpetPx; // نقش قالی، هم برای میدان و هم فرش خانه‌ها
function drawCarpet(g, S) {
  const R1 = '#b3243f', NV = '#2f2a63', TQ = '#25a69a', CR = '#f6e3bf', GD = '#eba63a', PK = '#ef8fa0';
  g.save(); g.scale(S / 512, S / 512);
  const rect = (i, c) => { g.fillStyle = c; g.fillRect(i, i, 512 - 2 * i, 512 - 2 * i); };
  rect(0, CR); rect(8, NV); rect(20, GD); rect(26, TQ); rect(66, CR); rect(72, NV); rect(84, R1);
  const flower = (x, y, r, a, b, n = 8) => { g.fillStyle = a; for (let i = 0; i < n; i++) { const t = TAU * i / n; g.beginPath(); g.ellipse(x + Math.cos(t) * r * .6, y + Math.sin(t) * r * .6, r * .46, r * .25, t, 0, TAU); g.fill(); } g.fillStyle = b; g.beginPath(); g.arc(x, y, r * .28, 0, TAU); g.fill(); };
  for (let i = 0; i < 10; i++) for (const [x, y] of [[46 + i * 46.6, 46], [46 + i * 46.6, 466], [46, 46 + i * 46.6], [466, 46 + i * 46.6]]) flower(x, y, 17, i % 2 ? PK : CR, i % 2 ? CR : R1);
  for (const [x, y] of [[84, 84], [428, 84], [84, 428], [428, 428]]) {
    g.save(); g.beginPath(); g.rect(84, 84, 344, 344); g.clip();
    for (const [r, c] of [[104, GD], [98, NV], [70, TQ], [62, CR], [40, R1]]) { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 64; i++) { const t = TAU * i / 64, q = r * (1 + .1 * Math.cos(t * 12)); g.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q); } g.fill(); }
    g.restore();
  }
  for (let i = 0; i < 40; i++) { const t = i * 2.399, r = 118 + (i * 37 % 46); const x = 256 + Math.cos(t) * r, y = 256 + Math.sin(t) * r; flower(x, y, 9 + i % 3 * 2, i % 3 ? PK : TQ, CR, 6); }
  for (const [r, c, n, k] of [[118, GD, 16, .1], [110, NV, 16, .1], [84, TQ, 12, .12], [74, CR, 12, .12], [54, R1, 8, .16], [30, GD, 8, .2]]) { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 160; i++) { const t = TAU * i / 160, q = r * (1 + k * Math.cos(t * n)); g.lineTo(256 + Math.cos(t) * q, 256 + Math.sin(t) * q); } g.fill(); }
  flower(256, 256, 24, CR, NV, 8);
  g.restore();
}
function rugAt(s, t) { const i = ((t * 255 | 0) * 256 + (s * 255 | 0)) * 4; return [carpetPx[i], carpetPx[i + 1], carpetPx[i + 2]]; }

function furnish(I, X, z0, z1, F, kind) {
  const zp = z0 + (z1 - z0) * .42, H = F + 2.95, sofa = [[196, 74, 84], [64, 130, 140], [214, 150, 66], [124, 92, 150]][kind];
  const wc = [[246, 226, 200], [226, 236, 226], [248, 232, 206], [240, 220, 226]][kind];
  // کف، سقف، دیوارهای میانی
  I.quad([-X, F, z1], [2 * X, 0, 0], [0, 0, z0 - z1], (x, y, z) => ((x * 2.5 | 0) + (z * .8 | 0)) % 2 ? [196, 140, 96] : [178, 122, 82], { pc: 1, d: .7, inset: .02 });
  I.quad([-X, H, z0], [2 * X, 0, 0], [0, 0, z1 - z0], [250, 244, 232], { d: .35 });
  wall(null, I, 'x', zp, -X, X, F, H, 1, [[-X * .55, -X * .55 + 1.15, F, F + 2.2, 'd'], [X * .45, X * .45 + 1.15, F, F + 2.2, 'd']], null, wc);
  wall(I, null, 'x', zp, -X, X, F, H, 1, [[-X * .55, -X * .55 + 1.15, F, F + 2.2, 'd'], [X * .45, X * .45 + 1.15, F, F + 2.2, 'd']], wc, null);
  wall(I, I, 'z', .2, z0, zp, F, H, 1, [], wc, wc);
  // نشیمن: فرش، مبل، میز، تلویزیون، کتابخانه، چراغ
  const zc = (zp + z1) / 2;
  I.quad([-1.9, F + .03, zc + 1.35], [3.8, 0, 0], [0, 0, -2.7], rugAt, { d: 2.6, occ: 0, j: .35 });
  I.box(-X + .25, F, zc - 1.3, -X + .75, F + .85, zc + 1.3, sofa, { hit: 1 }); I.box(-X + .7, F, zc - 1.3, -X + 1.3, F + .45, zc + 1.3, sofa.map(v => v + 18), { hit: 1 });
  for (const s of [-1, 1]) { I.box(-X + .25, F, zc + s * 1.35 - .13, -X + 1.3, F + .65, zc + s * 1.35 + .13, sofa.map(v => v * .85)); I.ell(-X + .85, F + .62, zc + s * .8, .14, .22, .24, [246, 214, 130], { d: 1.5 }); }
  I.box(-.55, F + .36, zc - .4, .55, F + .43, zc + .4, WOOD, { hit: 1, d: 1.6 }); for (const [a, b] of [[-.48, -.33], [.48, -.33], [-.48, .33], [.48, .33]]) I.cyl(a, F, zc + b, .03, .03, .36, WOOD, { occ: 0, d: 3 });
  I.ell(0, F + .56, zc, .11, .14, .11, [222, 168, 72], { d: 5 }); I.ell(.1, F + .74, zc, .05, .05, .05, [240, 236, 226], { d: 8, occ: 0 }); // سماور و قوری
  I.box(X - .65, F, zc - .9, X - .2, F + .5, zc + .9, [112, 76, 62], { hit: 1 }); I.box(X - .48, F + .58, zc - .72, X - .4, F + 1.4, zc + .72, (s, t, k) => k === 'x' ? [90 + 90 * s, 150, 190 - 60 * t, MAT.GLOW] : DARK, { d: 1.6 });
  I.box(X - 1.9, F, zp + .12, X - .4, F + 2.1, zp + .45, (s, t, k) => k !== 'Z' ? WOOD : (t * 5 % 1) < .14 ? WOOD : [[196, 60, 72], [44, 140, 140], [236, 178, 74], [84, 74, 140], [238, 226, 206]][(s * 22 | 0) * 7 % 5], { hit: 1, d: 1.5 });
  I.cyl(-X + .4, F, z1 - .5, .02, .02, 1.5, DARK, { occ: 0, d: 6 }); I.cyl(-X + .4, F + 1.4, z1 - .5, .26, .15, .34, [255, 214, 140, MAT.LAMP], { d: 3, occ: 0 });
  I.quad([-.6, F + 1.2, zp + .13], [1.3, 0, 0], [0, .9, 0], (s, t) => s < .05 || s > .95 || t < .06 || t > .94 ? [200, 150, 70] : t > .45 + .3 * Math.abs(s - .5) ? [250, 190, 140] : Math.hypot(s - .5, t - .5) < .12 ? [240, 90, 80] : [80, 120, 150], { d: 3, occ: 0, j: .5 });
  I.cyl(0, H - .25, zc, .02, .02, .25, DARK, { occ: 0, d: 5 }); I.ell(0, H - .32, zc, .2, .13, .2, [255, 224, 160, MAT.LAMP], { d: 2.5, occ: 0 });
  // اتاق خواب
  const bx = -X * .55, bz = z0 + .2;
  I.box(bx - .9, F, bz, bx + .9, F + .5, bz + 2.1, (s, t, k) => k === 'Y' ? (t < .72 ? sofa : [250, 246, 238]) : [214, 196, 180], { hit: 1 }); I.box(bx - .95, F, bz - .08, bx + .95, F + 1.1, bz, WOOD);
  for (const s of [-1, 1]) I.ell(bx + s * .42, F + .6, bz + .35, .34, .1, .22, [255, 252, 246], { d: 1.6 });
  I.box(-.75, F, z0 + .2, .05, F + 2.1, z0 + 1.5, (s, t) => Math.abs(s - .5) < .02 ? DARK : [182, 132, 100], { hit: 1 });
  // آشپزخانه
  I.box(.4, F, z0 + .15, X - .2, F + .9, z0 + .75, (s, t, k) => k === 'Y' ? [226, 222, 216] : (s * 6 % 1) < .06 ? DARK : [70, 150, 150], { hit: 1 });
  I.box(X - .9, F, z0 + .8, X - .2, F + 1.85, z0 + 1.5, (s, t) => Math.abs(t - .62) < .015 ? DARK : [236, 238, 240], { hit: 1 });
  I.box(.4, F + 1.5, z0 + .15, X - .2, F + 2.2, z0 + .5, (s, t) => (s * 6 % 1) < .06 ? DARK : [84, 164, 160], { occ: 0 });
  I.quad([1.2, F + .92, z0 + .7], [.6, 0, 0], [0, 0, -.5], (s, t) => { const q = Math.hypot((s * 2 % 1) - .5, (t * 2 % 1) - .5); return q < .3 ? [230, 90, 50] : [50, 44, 60]; }, { d: 5, occ: 0 });
}

function houseModel(k) {
  const E = new Cloud(92), I = new Cloud(80);
  const X = [5.5, 5.25, 6, 5][k], z1 = 6.5, z0 = z1 - [9.4, 9.4, 9.4, 9][k], F = .15, fl = [1, 2, 1, 2][k], top = F + 3 * fl + (k === 2 ? .5 : .1), H1 = F + 3.05;
  const brick = (a, y) => { const r = y / .16 | 0; return (y % .16) < .025 || ((a + (r % 2) * .2 + 50) % .4) < .03 ? [196, 180, 176] : [G * 1.02, G * .98, G * .98, MAT.T1]; };
  const body = k === 1 ? brick : k === 2 ? (a, y) => [G * (1 + .05 * Math.sin(a * 3 + y * 2)), G, G, MAT.T1] : k === 3 ? (a, y) => { const q = (y % .3) < .05 ? .74 : 1; return [G * q, G * q, G * q, MAT.T1]; } : (a, y) => y < .8 ? [178, 150, 140] : [G, G, G, MAT.T1];
  // طبقه‌ی بالا: پنجره‌ها نقاشی شده‌اند
  const skin = (wins) => (a, y) => {
    if (fl > 1 && y > H1) for (const c of wins) { const u = Math.abs(a - c), v = y - H1 - .75; if (u < .75 && v > 0 && v < 1.4) return u > .66 || v < .08 || v > 1.32 || u < .035 ? PALE : GLASS; }
    return body(a, y);
  };
  const D = [-.6, .6, F, F + 2.25, 'd'], W = c => [c - .8, c + .8, 1.05, 2.3];
  wall(E, I, 'x', z1, -X, X, 0, top, 1, [D, W(-X * .62), W(X * .62)], skin([-X * .62, 0, X * .62]), [246, 230, 208]);
  wall(E, I, 'x', z0, -X, X, 0, top, -1, [W(-X * .62), W(X * .62)], skin([-X * .5, X * .5]), [246, 230, 208]);
  for (const s of [-1, 1]) wall(E, I, 'z', s * X, z0, z1, 0, top, s, [W(z0 + 1.9), W(z1 - 2.6)], skin([z0 + 2, z1 - 2.4]), [246, 230, 208]);
  furnish(I, X, z0, z1, F, k);
  E.solid(-X, 0, z0, X, F, z1);
  // قاب و لنگه‌ی باز در
  for (const s of [-1, 1]) E.box(s * .66 - .06, F, z1 - .16, s * .66 + .06, F + 2.3, z1 + .18, [G, G, G, MAT.T3], { occ: 0, d: 1.6 });
  E.box(-.72, F + 2.25, z1 - .16, .72, F + 2.38, z1 + .18, [G, G, G, MAT.T3], { occ: 0, d: 1.6 });
  E.box(.62, F, z1 - 1.25, .7, F + 2.2, z1 - .12, (s, t) => (Math.abs(s - .5) < .3 && Math.abs(t - .7) < .16) || (Math.abs(s - .5) < .3 && Math.abs(t - .28) < .2) ? [G * .78, G * .78, G * .78, MAT.T3] : [G, G, G, MAT.T3], { d: 1.5 });
  E.box(-1, 0, z1 + .1, 1, .14, z1 + 1, [206, 196, 190], { hit: 1 });
  E.box(.8, 1.66, z1 + .1, 1.72, 2.34, z1 + .15, [24, 78, 112], { d: 4, j: .4 }); // پلاک
  const rf = (x, y, z) => { const q = ((k ? y * 2.2 : x) * 3 + 90) % 1 < .16 ? .72 : 1.02; return [G * q, G * q, G * q, MAT.T2]; };
  const o = .55;
  if (k === 0) { // شیروانی
    const yr = top + 2.5, zm = (z0 + z1) / 2, hd = (z1 - z0) / 2 + o, e = .28;
    E.quad([-X - o, top - e, z1 + o], [2 * X + 2 * o, 0, 0], [0, yr - top + e, -hd], rf, { pc: 1 }); E.quad([X + o, top - e, z0 - o], [-2 * X - 2 * o, 0, 0], [0, yr - top + e, hd], rf, { pc: 1 });
    E.tri([X, top, z1], [X, top, z0], [X, yr - .1, zm], body); E.tri([-X, top, z0], [-X, top, z1], [-X, yr - .1, zm], body);
    for (let i = 0; i < 6; i++) { const t = i / 6; E.solid(-X - o, top - .3 + t * 2.5, z0 - o + hd * t, X + o, top + .15 + t * 2.5, z1 + o - hd * t); }
    E.box(X * .4, top + .6, zm - 2, X * .4 + .8, yr + .8, zm - 1.2, [186, 92, 76], { d: 1.2 });
    // ایوان
    E.box(-2.2, 2.75, z1, 2.2, 2.92, z1 + 1.5, [G, G, G, MAT.T2]); for (const s of [-2, 2]) { E.cyl(s, 0, z1 + 1.35, .09, .09, 2.75, PALE, { d: 2.4 }); E.solid(s - .1, 0, z1 + 1.25, s + .1, 2.7, z1 + 1.45); }
  } else if (k === 1) { // بام تخت با کولر آبی و بشقاب
    E.quad([-X, top, z1], [2 * X, 0, 0], [0, 0, z0 - z1], [176, 170, 178], { d: .8 }); E.solid(-X, top - .25, z0, X, top, z1);
    for (const [a, b, c, d] of [[-X, z0, X, z0 + .2], [-X, z1 - .2, X, z1], [-X, z0, -X + .2, z1], [X - .2, z0, X, z1]]) E.box(a - .06, top - .05, b - .06, c + .06, top + .75, d + .06, [G, G, G, MAT.T2], { hit: 1, d: .9 });
    E.box(1.5, top + .2, z0 + 1.4, 2.7, top + 1.4, z0 + 2.6, (s, t, f) => f === 'Y' ? [196, 206, 214] : (t * 9 % 1) < .3 ? [120, 142, 170] : [206, 218, 226], { hit: 1, d: 1.3 });
    E.ell(-2.5, top + 1.1, z0 + 2, .62, .62, .14, (x, y, z) => z > 0 ? [236, 236, 236] : [170, 170, 186], { d: 1.6 }); E.cyl(-2.5, top, z0 + 1.9, .05, .05, 1, DARK, { occ: 0, d: 3 });
    E.box(-2.1, H1 + .02, z1, 2.1, H1 + .16, z1 + 1.3, PALE); E.box(-2.1, H1 + .16, z1 + 1.22, 2.1, H1 + 1.05, z1 + 1.3, (s, t) => t > .9 || (s * 21 % 1) < .28 ? [G, G, G, MAT.T3] : null, { occ: 0, d: 2 });
  } else if (k === 2) { // خشتی با گنبد و بادگیر
    const cl = (x, y, z) => [G * 1.04, G * 1.02, G, MAT.T1];
    E.quad([-X, top, z1], [2 * X, 0, 0], [0, 0, z0 - z1], cl, { pc: 1, d: .8 }); E.solid(-X, top - .25, z0, X, top, z1);
    E.ell(1.8, top, 1.6, 2.6, 2.2, 2.6, (x, y, z) => { const p = Math.atan2(z, x); return y < .16 && y > .06 ? [64, 178, 174] : Math.abs(((p * 8 / PI + 40) % 1) - .5) < .05 ? [G * .8, G * .78, G * .76, MAT.T1] : [G * 1.05, G * 1.02, G, MAT.T1]; }, { cut: 0, seg: 10, k: .93 }); E.solid(.1, top, 0, 3.5, top + 1.7, 3.2);
    E.cyl(1.8, top + 2.15, 1.6, .1, .02, .6, [64, 178, 174], { d: 4 });
    E.box(-5, top, z0 + .6, -3, top + 4.6, z0 + 2.6, (s, t, f) => f !== 'Y' && t > .52 && t < .92 && ((s * 4 + .0) % 1 > .28 && (s * 4) % 1 < .78) ? [84, 62, 76] : t > .94 ? [G * .84, G * .8, G * .8, MAT.T1] : [G * 1.03, G, G, MAT.T1], { hit: 1, d: 1.1 });
    for (const s of [-1, 1]) E.box(s * 1.5 - .22, 0, z1 + .1, s * 1.5 + .22, top + .6, z1 + .4, cl(), { hit: 1 }); E.box(-1.72, 2.9, z1 + .1, 1.72, top + .6, z1 + .4, (s, t) => Math.abs((s * 9 % 1) - .5) + Math.abs((t * 1.6 % 1) - .5) < .36 ? [64, 178, 174] : [G, G, G, MAT.T1], { d: 1.4 });
  } else { // شیب چهارطرفه
    const yr = top + 2.1, zm = (z0 + z1) / 2, a = X + o, q0 = z0 - o, q1 = z1 + o, r = 1.4, e = .2, t = top - e;
    const slab = (A, B, C, Dd) => { E.tri(A, B, C, rf); E.tri(A, C, Dd, rf); };
    slab([-a, t, q1], [a, t, q1], [r, yr, zm], [-r, yr, zm]); slab([a, t, q0], [-a, t, q0], [-r, yr, zm], [r, yr, zm]);
    E.tri([a, t, q1], [a, t, q0], [r, yr, zm], rf); E.tri([-a, t, q0], [-a, t, q1], [-r, yr, zm], rf);
    for (let i = 0; i < 5; i++) { const u = i / 5; E.solid(-a + (a - r) * u, t - .1 + u * 2.2, lerp(q0, zm, u), a - (a - r) * u, t + .3 + u * 2.2, lerp(q1, zm, u)); }
    E.box(-1.3, 2.6, z1, 1.3, 2.75, z1 + 1.2, [G, G, G, MAT.T2]);
  }
  // پرچین جلوی حیاط
  const leaf = (s, t) => rnd() < .06 ? [236, 110, 140, MAT.LEAF] : [96 + 40 * t, 158 + 30 * t, 74, MAT.LEAF];
  for (const s of [-1, 1]) E.box(Math.min(s * 1.3, s * 8.2), 0, 12, Math.max(s * 1.3, s * 8.2), .8, 12.5, leaf, { hit: 1, d: .9 });
  for (const s of [-1, 1]) E.box(s * 8.35 - .14, 0, -12, s * 8.35 + .14, 1.1, 12.5, (a, t) => (a * 40 % 1) < .16 ? [170, 130, 100] : [226, 206, 180], { hit: 1, d: .4 });
  return { ext: E.finish(3), int: I.finish(2.6), door: [0, z1 + 1], X, z0, z1, chim: k ? null : [X * .4 + .4, top + 3.4, (z0 + z1) / 2 - 1.6] };
}

const SHOPS = [
  { name: 'نانوایی', c: [232, 164, 72], items: [[222, 164, 92], [204, 134, 70], [240, 200, 130]] },
  { name: 'میوه‌فروشی', c: [92, 172, 82], items: [[226, 60, 60], [250, 160, 40], [150, 200, 70], [250, 216, 80], [128, 60, 130]] },
  { name: 'کتاب‌فروشی', c: [84, 110, 178], items: [[200, 60, 72], [44, 140, 140], [236, 178, 74], [84, 74, 140], [240, 230, 210]] },
  { name: 'کافه نقطه', c: [206, 78, 92], items: [[120, 76, 60], [240, 236, 226], [206, 78, 92]] },
  { name: 'گل‌فروشی', c: [222, 112, 162], items: [[240, 90, 120], [250, 200, 80], [250, 250, 240], [180, 110, 210], [240, 130, 70]] }
];
function shopModel(k) {
  const S = SHOPS[k], E = new Cloud(84), I = new Cloud(70), X = 5.4, z1 = 8, z0 = -3, F = .12, top = 4.5, it = () => pick(S.items, rnd);
  const bod = (a, y) => y > 3.3 ? S.c : y < .5 ? [150, 136, 146] : [244, 230, 212];
  wall(E, I, 'x', z1, -X, X, 0, top, 1, [[-.8, .8, F, 2.5, 'd'], [-X + .4, -1.1, .6, 2.9], [1.1, X - .4, .6, 2.9]], bod, [246, 236, 220]);
  wall(E, I, 'x', z0, -X, X, 0, top, -1, [], bod, [246, 236, 220]);
  for (const s of [-1, 1]) wall(E, I, 'z', s * X, z0, z1, 0, top, s, [], bod, [246, 236, 220]);
  E.quad([-X, top, z1], [2 * X, 0, 0], [0, 0, z0 - z1], [190, 180, 186], { d: .7 }); E.solid(-X, top - .3, z0, X, top, z1);
  E.box(-X - .1, 3.55, z1 - .1, X + .1, top + .95, z1 + .2, S.c.map(v => v * .72), { d: 1.6, j: .5 }); E.box(-X, top, z0, X, top + .4, z0 + .2, [214, 200, 190], { d: .6 });
  E.quad([-X, 2.95, z1 + 1.6], [2 * X, 0, 0], [0, .6, -1.5], (s) => (s * 12 | 0) % 2 ? S.c : [252, 246, 236], { d: 1.3 }); E.quad([X, 3.5, z1 + .1], [-2 * X, 0, 0], [0, -.6, 1.5], s => (s * 12 | 0) % 2 ? S.c.map(v => v * .7) : [200, 190, 196], { d: .8, occ: 0 });
  E.solid(-X, 0, z0, X, F, z1);
  I.quad([-X, F, z1], [2 * X, 0, 0], [0, 0, z0 - z1], (x, y, z) => (Math.floor(x) + Math.floor(z)) % 2 ? [226, 214, 206] : [178, 196, 196], { pc: 1, d: .8 }); I.quad([-X, 3.9, z0], [2 * X, 0, 0], [0, 0, z1 - z0], [250, 246, 238], { d: .4 });
  // قفسه‌ها و پیشخوان
  const shelf = (x0, zA, x1, zB, face) => {
    I.box(x0, F, zA, x1, F + 2.4, zB, (s, t, f) => f === face && t * 4 % 1 > .12 ? [96, 76, 86] : WOOD, { hit: 1 });
    for (let y = 0; y < 4; y++) for (let i = 0, L = Math.max(x1 - x0, zB - zA); i < L / .42 - 1; i++) { const u = .3 + i * .42, p = face === 'Z' ? [x0 + u, zB + .02] : [face === 'X' ? x1 + .02 : x0 - .02, zA + u]; const c = it(); k === 2 ? I.box(p[0] - .14, F + .1 + y * .6, p[1] - .14, p[0] + .14, F + .48 + y * .6, p[1] + .14, c, { occ: 0, d: 2 }) : I.ell(p[0], F + .24 + y * .6, p[1], .17, .15, .17, c, { occ: 0, d: 2.4 }); }
  };
  shelf(-X + .2, z0 + .2, X - .2, z0 + .7, 'Z'); shelf(-X + .2, z0 + 1, -X + .7, z1 - 1.5, 'X');
  I.box(X - 2.2, F, z0 + 2.2, X - 1.4, F + 1.05, z1 - 2.5, (s, t, f) => f === 'Y' ? [240, 226, 206] : S.c, { hit: 1 });
  I.box(X - 2, F + 1.05, 2.4, X - 1.6, F + 1.4, 2.9, DARK, { d: 2 });
  for (const [x, z] of [[-1.5, 1], [-1.5, 5], [2, 3]]) { I.cyl(x, 3.3, z, .02, .02, .6, DARK, { occ: 0, d: 5 }); I.cyl(x, 3.05, z, .3, .1, .28, [255, 222, 150, MAT.LAMP], { occ: 0, d: 3 }); }
  if (k === 3) for (const [x, z] of [[-1.8, 2], [-1.2, 5]]) table(I, x, F, z);
  // بیرون مغازه
  if (k === 1 || k === 4 || k === 0) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const x = s * (1.8 + i * 1.15), z = z1 + 1.1, c = it(); E.box(x - .5, 0, z - .35, x + .5, .62, z + .35, (a, t) => (t * 4 % 1) < .2 ? DARK : [204, 158, 106], { hit: 1, d: 1.4 });
    for (let q = 0; q < 12; q++) E.ell(x - .36 + (q % 4) * .24, .7 + rnd() * .06, z - .22 + (q / 4 | 0) * .22, .12, k === 4 ? .2 : .11, .12, k === 4 ? it() : c, { occ: 0, d: 2.2 });
  }
  if (k === 3) for (const x of [-3.3, 3.3]) table(E, x, 0, z1 + 1.9);
  return { ext: E.finish(3), int: I.finish(2.6), door: [0, z1 + 1.2], X, z0, z1 };
}
function table(C, x, y, z) {
  C.cyl(x, y + .7, z, .5, .5, .05, [226, 96, 104], { cap: 1, d: 2 }); C.cyl(x, y, z, .05, .05, .7, DARK, { occ: 0, d: 3 }); C.solid(x - .4, y, z - .4, x + .4, y + .75, z + .4);
  C.ell(x + .1, y + .8, z, .06, .06, .06, [255, 255, 250], { occ: 0, d: 8 });
  for (const s of [-1, 1]) { C.box(x + s * .85 - .2, y + .42, z - .2, x + s * .85 + .2, y + .47, z + .2, WOOD, { d: 2 }); C.box(x + s * 1.05 - .03, y + .42, z - .2, x + s * 1.05 + .03, y + .95, z + .2, WOOD, { d: 2 }); for (const a of [-.17, .17]) for (const b of [-.17, .17]) C.cyl(x + s * .85 + a, y, z + b, .02, .02, .42, WOOD, { occ: 0, d: 5 }); }
}

function towerModel(k) {
  const C = new Cloud(38), fl = [7, 10][k], h = fl * 3.1 + .6, X = 6.5;
  const lit = new Map(), face = (n) => (s, t, f) => {
    if (f === 'Y' || f === 'y') return [180, 174, 184];
    const y = t * h, a = s * 13, fi = (y - .6) / 3.1, fy = fi % 1, ci = a / 2.6, cx = ci % 1;
    if (y < .6) return [150, 140, 150];
    if (fi < 1 && f === 'Z' && Math.abs(a - 6.5) < 1.3) return Math.abs(a - 6.5) < .06 || Math.abs(a - 6.5) > 1.18 || fy > .8 ? PALE : GLASS;
    if (fy > .28 && fy < .78 && cx > .2 && cx < .8) {
      const id = f + (fi | 0) + '_' + (ci | 0); if (!lit.has(id)) lit.set(id, rnd() < .55);
      if (cx < .24 || cx > .76 || Math.abs(cx - .5) < .02 || fy < .31 || fy > .75) return PALE;
      return lit.get(id) ? GLASS : [92, 128, 158];
    }
    if (fy < .06) return k ? [214, 200, 194] : [G * .75, G * .75, G * .75, MAT.T1];
    return k && (ci | 0) % 2 ? [G, G, G, MAT.T2] : [G, G, G, MAT.T1];
  };
  C.box(-X, 0, -X, X, h, X, face(), { hit: 1 });
  for (let i = 1; i < fl; i++) for (const s of [-1, 1]) for (const zz of [1, -1]) {
    const y = .6 + i * 3.1, x = s * 3.9, z = zz * (X + .6);
    C.box(x - 1.2, y - .1, z - .6, x + 1.2, y + .05, z + .6, [226, 216, 206], { d: .9 }); C.box(x - 1.2, y + .05, z + zz * .55 - .05, x + 1.2, y + .95, z + zz * .55 + .05, (a, t) => t > .86 || (a * 14 % 1) < .35 ? [G, G, G, MAT.T3] : null, { occ: 0, d: 2 });
    if ((i * 7 + s + zz) % 4 === 0) for (let q = 0; q < 4; q++) C.ell(x - .8 + q * .5, y + .25, z + zz * .3, .22, .26, .16, pick([[236, 100, 130], [110, 170, 80], [250, 200, 90]], rnd), { occ: 0, d: 2 });
  }
  for (const [a, b, c, d] of [[-X, -X, X, -X + .22], [-X, X - .22, X, X], [-X, -X, -X + .22, X], [X - .22, -X, X, X]]) C.box(a - .06, h - .05, b - .06, c + .06, h + .75, d + .06, [G, G, G, MAT.T3], { hit: 1, d: .9 }); C.box(-2, h, -2, 2, h + 2.4, 2, [220, 206, 196], { hit: 1 });
  for (const x of [-4.4, 4.4]) { C.cyl(x, h, -3.5, 1, 1, 1.8, [196, 206, 216], { cap: 1 }); C.solid(x - .8, h, -4.3, x + .8, h + 1.8, -2.7); }
  C.cyl(0, h + 2.4, 0, .06, .03, 5, [220, 70, 70], { d: 6, occ: 0 }); C.ell(0, h + 7.5, 0, .2, .2, .2, [255, 60, 60, MAT.GLOW], { d: 8, occ: 0 });
  const o = C.finish(7); o.occH = h; return o;
}

// پشت‌بامی که بازی از آن شروع می‌شود: کف ریزنقش، فرش، متکا، گلدان
function deckModel() {
  const C = new Cloud(170), X = 6.25;
  C.quad([-X, .02, X], [2 * X, 0, 0], [0, 0, -2 * X], (x, y, z) => ((x + 90) % 1.2) < .07 || ((z + 90) % 1.2) < .07 ? [170, 146, 150] : [226, 196, 182], { pc: 1, occ: 0 });
  const Y = 6.16; for (const [o, u] of [[[-Y, 0, -Y], [2 * Y, 0, 0]], [[Y, 0, Y], [-2 * Y, 0, 0]], [[-Y, 0, Y], [0, 0, -2 * Y]], [[Y, 0, -Y], [0, 0, 2 * Y]]]) C.quad(o, u, [0, .74, 0], (s, t) => t > .9 ? [250, 240, 224] : Math.abs((s * 26 % 1) - .5) + Math.abs(t - .45) < .36 ? [30, 150, 146] : [240, 214, 190], { occ: 0 });
  C.quad([-5.6, .05, -2.9], [3, 0, 0], [0, 0, -2.3], rugAt, { occ: 0, d: 2, j: .4 });
  for (const [x, z, c] of [[-5.7, -3.4, [214, 60, 84]], [-5.7, -4.6, [240, 170, 60]]]) C.ell(x, .26, z, .2, .22, .5, c, { d: 1.6 });
  for (const [x, z] of [[-1.6, -5.7], [-.8, -5.75], [3.4, -5.7], [4.2, -5.7]]) { C.cyl(x, 0, z, .17, .25, .42, [200, 104, 72], { d: 2 }); C.ell(x, .72, z, .34, .36, .32, () => rnd() < .35 ? [240, 84, 120, MAT.LEAF] : [92, 160, 78, MAT.LEAF], { d: 1.6, sh: .3 }); }
  return C.finish(3);
}

// یادمان وسط میدان: چهار پایه که با طاق به هم می‌رسند
function monument() {
  const C = new Cloud(60), H = 30, g = y => Math.pow(clamp(1 - y / (H * .74)), 2.3), Wd = y => 4.3 + 8.2 * g(y) + .5 * ss(.82, 1, y / H), Dp = y => 3.1 + 5.4 * g(y) + .4 * ss(.82, 1, y / H);
  const arch = (y, h, w) => y < h ? w * Math.pow(1 - y / h, .55) * (1 + .12 * (y / h)) : 0, aF = y => arch(y, 12.5, 5), aS = y => arch(y, 8.2, 2.7);
  const TQ = [48, 176, 176], MB = [246, 238, 228];
  const colAt = (u, y, a, W) => {
    if (y > H - 4.6 && y < H - 1.2) return ((Math.abs(u) * 1.1) % 1) < .55 && y > H - 4.2 && y < H - 1.8 ? [70, 104, 150, MAT.WIN] : MB;
    if (y > H - 1.2) return [226, 214, 210];
    const r = Math.abs(u) - a; if (a > .05 && r < .5) return TQ;
    if (y > 12 && y < 20.5) { const v = 1 - (y - 12) / 8.5, q = Math.abs(u) / (W * .78), b = Math.abs(q - Math.pow(v, .6)); if (b < .07) return TQ; if (q < Math.pow(v, .6)) return (Math.abs(((u + y) * 1.3 + 90) % 1 - .5) < .1 || Math.abs(((u - y) * 1.3 + 90) % 1 - .5) < .1) ? TQ : [250, 226, 190]; }
    return Math.abs(((Math.abs(u) / W) * 5) % 1 - .5) < .07 ? [206, 194, 204] : (y % 1.1) < .07 ? [218, 206, 206] : MB;
  };
  for (const [W, Dd, a, ax] of [[Wd, Dp, aF, 'z'], [Dp, Wd, aS, 'x']]) for (const sg of [-1, 1]) {
    const Wm = W(0), N = Math.round(2 * Wm * H * C.den);
    for (let i = 0; i < N; i++) {
      const y = H * ((i * A1) % 1), u = Wm * (2 * ((i * A2) % 1) - 1); if (Math.abs(u) > W(y) || Math.abs(u) < a(y)) continue;
      const sl = (Dd(y - .2) - Dd(y + .2)) / .4, l = Math.hypot(1, sl), c = colAt(u, y, a(y), W(y)), p = sg * Dd(y);
      ax === 'z' ? C.add(u, y, p, 0, sl / l, sg / l, c, c[3] ?? 0, (i + rnd()) / N) : C.add(p, y, u, sg / l, sl / l, 0, c, c[3] ?? 0, (i + rnd()) / N);
    }
    for (let i = 0; i < 15; i++) for (const s of [-1, 1]) { // پوشش نامرئی
      const y0 = H * i / 15, y1 = H * (i + 1) / 15, P3 = (u, y) => { const p = sg * (Dd(y) - .12); return ax === 'z' ? [u, y, p] : [p, y, u]; };
      C.occQ(P3(s * a(y0), y0), P3(s * (W(y0) - .12), y0), P3(s * (W(y1) - .12), y1), P3(s * a(y1), y1));
    }
  }
  // سقف طاق
  for (const [a, h, L, ax] of [[aF, 12.5, Dp, 'z'], [aS, 8.2, Wd, 'x']]) for (const s of [-1, 1]) {
    const N = h * 16 * C.den * .8 | 0;
    for (let i = 0; i < N; i++) { const y = h * ((i * A1) % 1), v = (2 * ((i * A2) % 1) - 1) * L(y), u = s * a(y); if (ax === 'z' ? Math.abs(v) < aS(y) : Math.abs(v) < aF(y)) continue; const c = Math.abs((v * .7 + 90) % 1 - .5) < .08 ? TQ : [240, 222, 206]; ax === 'z' ? C.add(u, y, v, -s * .8, -.6, 0, c, 0, i / N) : C.add(v, y, u, 0, -.6, -s * .8, c, 0, i / N); }
    for (let i = 0; i < 6; i++) { const y0 = h * i / 6, y1 = h * (i + 1) / 6; for (const q of [-1, 1]) { const m = ax === 'z' ? aS : aF, P3 = (y, v) => { const u = s * (a(y) + .1); return ax === 'z' ? [u, y, v] : [v, y, u]; }; C.occQ(P3(y0, q * m(y0)), P3(y0, q * L(y0) * .97), P3(y1, q * L(y1) * .97), P3(y1, q * m(y1))); } }
  }
  C.quad([-Wd(H), H, Dp(H)], [2 * Wd(H), 0, 0], [0, 0, -2 * Dp(H)], MB, {});
  for (const [y0, y1] of [[0, 2], [2, 4.5], [4.5, 7], [7, 9.5], [9.5, 12.5]]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const y = y0 + .4, a = [sx * aF(y), sx * Wd(y1)].sort((p, q) => p - q), b = [sz * aS(y), sz * Dp(y1)].sort((p, q) => p - q); C.solid(a[0], y0, b[0], a[1], y1, b[1]); }
  C.solid(-4.8, 12.5, -3.4, 4.8, H, 3.4);
  return C.finish(7);
}

function treeModel(k) {
  const C = new Cloud(k === 1 ? 60 : 46), tr = (h, r) => { C.cyl(0, 0, 0, r * 1.25, r, h, (p) => Math.sin(p * 5) > .3 ? [128, 96, 84] : [164, 130, 106], { d: 2 }); C.solid(-r, 0, -r, r, h, r); };
  const pal = [[[104, 160, 66], [146, 186, 74], [70, 128, 74]], [[52, 112, 78], [74, 138, 84], [40, 90, 78]], [[244, 138, 172], [250, 184, 200], [220, 94, 146]], [[236, 140, 52], [246, 184, 70], [206, 92, 52]]][k];
  const leaf = (x, y) => { const q = rnd(); return [...(q < .4 ? pal[0] : q < .5 + y * .4 ? pal[1] : pal[2]), MAT.LEAF]; };
  if (k === 1) { tr(.8, .14); C.ell(0, 3.9, 0, .95, 3.5, .95, leaf, { sh: .16, k: .78 }); }
  else {
    const h = [3.2, 0, 2.1, 2.3][k], s = [1.25, 0, .92, .95][k]; tr(h + .5, .17 * s + .04);
    for (const [x, y, z, r] of [[0, 1.5, 0, 1.6], [1.15, .8, .3, 1.15], [-1, 1, .6, 1.2], [.1, .9, -1.1, 1.2], [-.4, 2.4, -.2, 1.1]]) C.ell(x * s, h + y * s, z * s, r * s, r * .82 * s, r * s, leaf, { sh: .22, k: .76, seg: 6 });
  }
  return C.finish();
}

function carModel(k) {
  const C = new Cloud(330), dk = [58, 50, 66];
  const L = [2.2, 1.9, 2.35][k], w = [.84, .8, .88][k], wz = [1.38, 1.18, 1.45][k], bel = [.9, .92, 1][k], P1 = (q = 1) => [G * q, G * q, G * q, MAT.T1];
  const bod = (x, y, z) => {
    const ax = Math.abs(x), az = Math.abs(z), side = ax > w - .06;
    if (side && Math.hypot(az - wz, y - .34) < .42) return Math.hypot(az - wz, y - .34) < .37 ? null : dk;
    if (y < .42) return dk;
    if (z > L - .1) { if (ax > .5 && y > .56 && y < .8) return [255, 246, 214, MAT.LAMP]; if (y > .56 && y < .78) return (y * 22 % 1) < .5 ? dk : [206, 206, 212]; if (y < .54) return [198, 198, 206]; }
    if (z < -L + .1) { if (ax > .48 && y > .58 && y < .8) return [255, 54, 48, MAT.GLOW]; if (ax < .28 && y > .56 && y < .7) return [250, 250, 246]; if (y < .54) return [198, 198, 206]; }
    if (side) { if (Math.abs(y - .66) < .02) return [220, 220, 226]; if ((Math.abs(z - .82) < .015 || Math.abs(z + .1) < .015 || (k !== 2 && Math.abs(z + .95) < .015)) && y > .45) return dk; if (Math.abs(y - .78) < .02 && (Math.abs(z - .1) < .08 || (k !== 2 && Math.abs(z + .75) < .08))) return [230, 230, 236]; }
    return P1(k === 0 && y > .85 ? 1.08 : 1);
  };
  const cab = (z0, z1, top) => (x, y, z) => {
    const ax = Math.abs(x), t = (y - bel) / (top - bel);
    if (t > .94) return P1(.98); if (t < .06) return P1(.9);
    if (ax > w - .16 && Math.abs(z - (z0 + z1) / 2) < .05) return P1(.86);
    const fr = lerp(z1, z1 - .5, t), bk = lerp(z0, z0 + .42, t); if (ax > w - .24 && (Math.abs(z - fr) < .07 || Math.abs(z - bk) < .07)) return P1(.9);
    return rnd() < .1 ? [150, 196, 216] : null;
  };
  if (k < 2) {
    const hd = k ? .84 : .86;
    C.extrude([[-L, .36], [-L, .82], [k ? -1.75 : -2.05, bel], [L - .85, bel], [L - .1, hd], [L, .72], [L, .36]], w, bod);
    const z0 = k ? -1.72 : -1.45, z1 = k ? 1.02 : .92, top = 1.42; C.extrude([[z0, bel], [z0 + .42, top], [z1 - .5, top], [z1, bel]], w - .05, cab(z0, z1, top), { taper: .12, occ: 0 });
    C.occQ([-w + .2, top - .05, z0 + .45], [w - .2, top - .05, z0 + .45], [w - .2, top - .05, z1 - .55], [-w + .2, top - .05, z1 - .55]);
  } else {
    C.extrude([[-.35, .4], [-.35, bel], [L - .55, bel], [L - .02, .86], [L, .4]], w, bod); C.extrude([[-.3, bel], [-.22, 1.62], [.85, 1.62], [1.35, bel]], w - .05, cab(-.3, 1.35, 1.62), { taper: .1, occ: 0 });
    C.box(-w, .55, -L, w, .68, -.4, (s, t, f) => f === 'Y' ? [150, 120, 100] : P1(.8), { d: .9 }); // بار
    for (const s of [-1, 1]) C.box(s * w - .04, .66, -L, s * w + .04, 1.12, -.4, (a, t) => (t * 3 % 1) < .16 ? [240, 240, 244] : P1()); C.box(-w, .66, -L - .04, w, 1.12, -L + .04, (a, t, f) => f === 'z' && (a < .14 || a > .86) ? [255, 54, 48, MAT.GLOW] : (t * 3 % 1) < .16 ? [240, 240, 244] : P1());
    C.box(-w + .1, .36, -L + .1, w - .1, .55, -.4, dk, { d: .5 });
    for (const [x, z] of [[-.4, -1.7], [.35, -1.6], [-.05, -.95]]) { C.box(x - .3, .68, z - .28, x + .3, 1.0, z + .28, (a, t) => (t * 3 % 1) < .22 ? dk : [206, 160, 104], { d: .8 }); for (let i = 0; i < 6; i++) C.ell(x - .18 + (i % 3) * .18, 1.02, z - .1 + (i / 3 | 0) * .2, .1, .08, .1, pick([[250, 150, 50], [220, 60, 60], [150, 196, 70]], rnd), { occ: 0, d: 1 }); }
  }
  // داخل: صندلی، داشبورد، فرمان
  const sz = k === 2 ? -.05 : -.35; for (const s of [-.38, .38]) { C.box(s - .24, .42, sz, s + .24, .56, sz + .5, [120, 86, 84], { d: .7, occ: 0 }); C.box(s - .24, .5, sz - .12, s + .24, 1.12, sz, [136, 98, 94], { d: .7, occ: 0 }); }
  if (k < 2) C.box(-.66, .42, -1.3, .66, 1, -1.05, [136, 98, 94], { d: .6, occ: 0 });
  const dz = (k === 2 ? 1.05 : .72); C.box(-w + .1, .72, dz, w - .1, .95, dz + .16, dk, { d: 1, occ: 0 });
  { const tp = k === 2 ? 1.56 : 1.36, a = k === 2 ? .1 : -.95, b = k === 2 ? .8 : .42, u = w - .18; C.quad([-u, tp, a], [2 * u, 0, 0], [0, 0, b - a], [232, 220, 206], { occ: 0, d: .8 }); // سقف و درها از داخل
    for (const s of [-1, 1]) C.quad([s * (w - .1), .38, s > 0 ? -.75 : dz], [0, 0, s > 0 ? dz + .75 : -dz - .75], [0, bel - .4, 0], (q, t) => t > .86 ? [G, G, G, MAT.T1] : t > .5 && t < .6 ? dk : [156, 112, 104], { occ: 0, d: .9 });
    C.quad([w - .1, .5, dz - .02], [-2 * w + .2, 0, 0], [0, .44, 0], (q, t) => Math.hypot((q - .27) * 4.2, (t - .72) * 2) < .5 ? [250, 246, 232] : q > .55 && q < .72 && t > .5 && t < .85 ? [96, 190, 180, MAT.GLOW] : [84, 66, 88], { occ: 0, d: 1.3, j: .5 }); C.quad([-w + .1, .4, dz], [2 * w - .2, 0, 0], [0, 0, -dz - .7], [96, 74, 84], { occ: 0, d: .7 }); }
  for (let i = 0; i < 110; i++) { const p = i * 2.4; C.add(.38 + Math.cos(p) * .18, .9 + Math.sin(p) * .15, dz - .16 - Math.sin(p) * .07, 0, .5, -.86, [40, 34, 48], 0, i / 110, .3); }
  let b = 2; for (const z of [wz, -wz]) for (const s of [-1, 1]) { C.wheel(s * (w - .1), .33, z, .33, .11, b); b += 2; }
  const o = C.finish(); o.half = [w, L]; o.seat = [.38, k === 2 ? .3 : -.02]; o.wheels = 1; return o;
}

// آدم؛ پالت: ۱ لباس، ۲ شلوار، ۳ مو، ۴ پوست. k: مرد، زن مو بلند، زن با روسری، پیرمرد، بچه
function personModel(k) {
  const C = new Cloud(2300), T = m => [G, G, G, m], shoe = [70, 52, 66], sk = T(4), hipY = .92, wm = k === 1 || k === 2, kid = k === 4;
  const V = [[0, .92, 0], [0, 1.48, 0], [.2, 1.4, 0], [.235, 1.13, 0], [-.2, 1.4, 0], [-.235, 1.13, 0], [.095, .92, 0], [.1, .5, 0], [-.095, .92, 0], [-.1, .5, 0]];
  V.forEach((v, i) => C.piv.set(v, i * 3));
  const top = (x, y, z) => k === 0 && Math.abs(y * 7 % 1) < .22 ? [G * 1.35, G * 1.35, G * 1.35, 1] : k === 3 && z > .8 && Math.abs(x) < .3 ? [246, 240, 230] : T(1);
  C.bone = 0;
  C.ell(0, 1.3, .004, wm ? .165 : .188, .175, .116, top, { k: .85 }); C.ell(0, 1.12, 0, wm ? .148 : .166, .2, .106, top, { k: .85 }); C.ell(0, 1.425, 0, .19, .05, .07, top, { occ: 0 }); if (!wm && !kid) { C.cyl(0, .985, 0, .172, .17, .045, [70, 48, 44], { sz: .68, occ: 0, d: 1.4 }); C.ell(0, 1.005, .118, .026, .02, .008, C_BUCKLE, { occ: 0, d: 3 }); C.cyl(0, 1.44, .005, .078, .062, .045, [246, 240, 232], { occ: 0, d: 1.4 }); } C.ell(0, .97, 0, wm ? .17 : .165, .12, .12, k === 2 ? T(1) : T(2)); C.cyl(0, 1.44, 0, .055, .05, .1, sk, { d: 1.2, occ: 0 });
  if (k === 1) C.cyl(0, .56, 0, .27, .16, .42, (p, t) => t < .08 ? [250, 240, 230] : T(1), { sz: .85 });
  if (k === 2) C.cyl(0, .5, 0, .24, .165, .52, (p, t) => Math.abs(Math.sin(p) - 1) < .02 ? [G * .7, G * .7, G * .7, 1] : T(1), { sz: .85 });
  if (kid) { C.box(-.13, 1.08, -.24, .13, 1.4, -.1, (s, t) => t < .45 && t > .4 ? [250, 220, 90] : [66, 150, 160], { d: .9 }); }
  C.bone = 1;
  C.ell(0, 1.63, .005, .102, .135, .115, (x, y, z) => {
    if (z > .5) {
      const ax = Math.abs(x);
      if (Math.abs(y - .1) < .09 && Math.abs(ax - .36) < .12) return Math.abs(ax - .36) < .07 ? [36, 26, 40] : [252, 250, 246];
      if (Math.abs(y - .32) < .05 && Math.abs(ax - .37) < .17) return T(3);
      if (Math.abs(y + .46) < .055 && ax < .24) return [206, 78, 84];
      if (k === 3 && y > -.42 && y < -.24 && ax < .34) return [236, 232, 228];
      if (Math.abs(y + .12) < .3 && ax > .5) return [G * 1.12, G * .92, G * .9, 4];
    }
    return T(4);
  }, { d: 1.9, seg: 8, j: .4 });
  C.ell(0, 1.61, .115, .02, .03, .022, sk, { occ: 0, d: 2 });
  if (k === 2) { C.ell(0, 1.64, -.018, .13, .165, .132, (x, y, z) => z > .42 && y < .62 ? null : Math.abs((x + y * 2) * 3 % 1) < .16 ? [G * 1.5, G * 1.5, G * 1.4, 3] : T(3), { d: 1.3 }); C.cyl(0, 1.36, 0, .17, .085, .16, T(3), { sz: .8 }); }
  else {
    C.ell(0, 1.655, -.012, .118, .14, .127, (x, y, z) => z > .35 && y < (k === 1 ? .55 : .5) ? null : y < -.35 && k !== 1 ? null : k === 3 && y > .1 ? null : T(3), { d: 1.25, sh: .06, occ: 0 });
    if (k === 1) C.ell(0, 1.5, -.085, .115, .24, .055, T(3), { d: 1.1, sh: .1 });
    if (k === 0) C.ell(0, 1.76, .05, .09, .035, .075, T(3), { occ: 0, d: 1.4 });
    if (k === 3) { C.ell(0, 1.7, 0, .13, .1, .135, [96, 84, 100], { cut: .1, d: 1.4 }); C.cyl(0, 1.7, .05, .15, .13, .02, [80, 70, 86], { cap: 1 }); }
    if (kid) C.ell(0, 1.71, 0, .125, .11, .13, (x, y, z) => Math.abs(x) < .1 ? [255, 244, 220] : [230, 80, 80], { cut: 0, d: 1.4 });
  }
  for (const [s, b] of [[1, 2], [-1, 4]]) {
    C.bone = b; C.cyl(s * .222, 1.12, 0, .046, .058, .27, T(1)); C.ell(s * .206, 1.385, 0, .061, .064, .062, T(1)); C.bone = b + 1; C.cyl(s * .24, .9, 0, .034, .045, .24, k === 0 || kid ? sk : T(1)); C.ell(s * .242, .85, .008, .03, .055, .04, sk, { d: 1.4 }); C.ell(s * .225, .8, .012, .02, .045, .03, sk, { d: 1.6, occ: 0 }); C.ell(s * .222, .86, .046, .013, .032, .015, sk, { d: 1.8, occ: 0 });
  }
  for (const [s, b] of [[1, 6], [-1, 8]]) {
    C.bone = b; C.cyl(s * .097, .5, 0, .066, .09, .44, k === 1 ? sk : T(2)); C.bone = b + 1; C.cyl(s * .1, .09, 0, .046, .066, .42, k === 1 ? sk : T(2)); C.ell(s * .1, .055, .045, .05, .055, .125, shoe, { d: 1.2 });
  }
  if (k === 3) { C.bone = 5; C.cyl(-.26, 0, .03, .014, .014, .86, WOOD, { occ: 0, d: 2 }); }
  return C.finish();
}

function catModel() {
  const C = new Cloud(4200), f = (x, y, z) => Math.abs((z * 4 + 9) % 1 - .5) < .14 && y > -.2 ? [196, 104, 48] : y < -.4 ? [252, 240, 224] : [240, 156, 74];
  C.piv.set([0, .2, 0], 0); let b = 2; for (const z of [.13, -.13]) for (const s of [1, -1]) { C.piv.set([s * .05, .2, z], b * 3); C.bone = b; C.cyl(s * .05, 0, z, .02, .028, .2, [244, 180, 110]); b += 2; }
  C.bone = 0; C.ell(0, .24, 0, .075, .085, .2, f); C.bone = 0; C.ell(0, .35, .2, .075, .068, .07, (x, y, z) => z > .5 && Math.abs(y - .1) < .16 && Math.abs(Math.abs(x) - .4) < .15 ? [50, 130, 70] : z > .85 && y < 0 && y > -.3 ? [240, 110, 120] : f(x, y, z), { d: 1.6 });
  for (const s of [1, -1]) C.cyl(s * .045, .395, .19, .026, .002, .06, [224, 130, 60], { d: 2, occ: 0 });
  for (let i = 0; i < 160; i++) { const t = i / 160, p = i * 2.4; C.add(Math.cos(p) * .02 + Math.sin(t * 4) * .04, .27 + t * .28, -.18 - Math.sin(t * 2.4) * .14, Math.cos(p), 0, Math.sin(p), t > .8 ? [252, 240, 224] : [232, 140, 64], 0, (i * A1) % 1); }
  return C.finish();
}
function smallModels() {
  let titleW = 1;
  const m = {}, mk = (n, d, f) => { const C = new Cloud(d); f(C); m[n] = C.finish(); };
  mk('lamp', 260, C => { C.cyl(0, 0, 0, .13, .1, .5, DARK); C.cyl(0, .5, 0, .055, .045, 4.4, [84, 74, 100], { occ: 1 }); C.box(-.04, 4.8, 0, .04, 4.88, 1.3, [84, 74, 100], { occ: 0 }); C.ell(0, 4.74, 1.25, .2, .13, .26, [255, 226, 160, MAT.LAMP], { d: 2 }); C.solid(-.12, 0, -.12, .12, 4, .12); });
  mk('bench', 230, C => { for (let i = 0; i < 4; i++) C.box(-.85, .44, -.22 + i * .13, .85, .48, -.12 + i * .13, [190, 124, 76]); for (let i = 0; i < 3; i++) C.box(-.85, .6 + i * .14, -.3, .85, .7 + i * .14, -.26, [190, 124, 76]); for (const s of [-.7, .7]) C.box(s - .04, 0, -.28, s + .04, .44, .26, DARK); C.solid(-.85, 0, -.3, .85, .5, .28); });
  mk('gazebo', 70, C => { for (let i = 0; i < 8; i++) { const a = TAU * i / 8, x = Math.cos(a) * 3.4, z = Math.sin(a) * 3.4; C.cyl(x, .3, z, .13, .11, 3, PALE, { d: 2 }); C.solid(x - .13, 0, z - .13, x + .13, 3.2, z + .13); } C.cyl(0, 0, 0, 4.1, 4, .3, (p, t) => t > .99 || Math.sin(p * 24) > 0 ? [230, 214, 200] : [72, 168, 170], { cap: 1, seg: 12, k: .97 }); C.solid(-3.2, 0, -3.2, 3.2, .3, 3.2); C.cyl(0, 3.3, 0, 4.3, 3.9, .3, PALE, { seg: 12 }); C.cyl(0, 3.5, 0, 4.4, .25, 2.4, (p, t) => Math.abs((p * 12 / TAU) % 1 - .5) < .08 ? [246, 230, 200] : [48, 170, 168], { seg: 12, k: .96, d: 1.4 }); C.ell(0, 6.1, 0, .22, .3, .22, [240, 180, 60], { d: 4 }); });
  mk('goal', 260, C => { const w = [250, 250, 250]; for (const s of [-3, 3]) C.cyl(s, 0, 0, .07, .07, 2.3, w); C.box(-3, 2.24, -.06, 3, 2.36, .06, w); C.quad([-3, 0, -1.4], [6, 0, 0], [0, 2.3, 1.2], (s, t) => (s * 30 % 1) < .16 || (t * 12 % 1) < .16 ? [236, 236, 240] : null, { occ: 0, d: 1 }); C.quad([3, 0, -1.4], [-6, 0, 0], [0, 2.3, 1.2], (s, t) => (s * 30 % 1) < .16 || (t * 12 % 1) < .16 ? [206, 206, 214] : null, { occ: 0, d: 1 }); });
  mk('ball', 1500, C => C.ell(0, 0, 0, .24, .24, .24, (x, y, z) => { const q = Math.sin(x * 6) * Math.sin(y * 6 + 1) * Math.sin(z * 6 + 2); return q > .22 ? [40, 34, 50] : [252, 250, 246]; }, { j: .3, seg: 8 }));
  mk('box', 900, C => C.box(-.22, 0, -.17, .22, .32, .17, (s, t, f) => Math.abs(s - .5) < .08 || (f === 'Y' && Math.abs(t - .5) < .1) ? [226, 64, 92] : [222, 176, 118]));
  mk('bread', 700, C => C.ell(0, .1, 0, .15, .34, .025, (x, y) => Math.sin(x * 9 + y * 14) * Math.sin(y * 21) > .45 ? [158, 98, 52] : [226, 172, 104], { d: 1.4, k: .7 }));
  mk('tea', 1800, C => { C.cyl(0, 0, 0, .03, .024, .06, [196, 84, 40], { d: 1.4 }); C.cyl(0, .06, 0, .024, .038, .06, (p, t) => t > .7 ? [246, 240, 236] : [214, 98, 44], { d: 1.4 }); C.cyl(0, -.02, 0, .07, .08, .015, [250, 246, 240], { cap: 1, occ: 0 }); });
  mk('book', 900, C => C.box(-.12, -.02, -.02, .12, .3, .03, (s, t, f) => f === 'X' || f === 'Y' ? [250, 244, 230] : Math.abs(t - .7) < .06 ? [255, 214, 100] : [44, 120, 150]));
  mk('flower', 900, C => { C.cyl(0, -.12, 0, .03, .1, .28, (p, t) => t > .6 ? [96, 160, 80] : [250, 226, 236]); for (let i = 0; i < 11; i++) { const a = i * 2.4, r = .045 * Math.sqrt(i); C.ell(Math.cos(a) * r, .22 + (i % 3) * .02, Math.sin(a) * r, .05, .045, .05, [[240, 80, 116], [255, 204, 80], [255, 250, 244], [190, 110, 214]][i % 4], { occ: 0, d: 1.4 }); } });
  mk('fruit', 900, C => { C.cyl(0, -.06, 0, .11, .15, .14, (p, t) => (p * 16 / TAU | 0) + (t * 4 | 0) & 1 ? [196, 144, 84] : [160, 108, 60]); for (let i = 0; i < 7; i++) { const a = i * 2.4, r = .035 * Math.sqrt(i); C.ell(Math.cos(a) * r, .1, Math.sin(a) * r, .055, .055, .055, [[226, 60, 60], [250, 160, 40], [150, 200, 70]][i % 3], { occ: 0, d: 1.4 }); } });
  mk('phone', 1500, C => C.box(-.035, 0, -.008, .035, .13, .008, (s, t, f) => f === 'z' ? [160, 220, 255, MAT.GLOW] : [40, 34, 54]));
  mk('umbrella', 260, C => { C.cyl(0, .62, 0, .62, .04, .24, (p, t) => (p * 8 / TAU | 0) % 2 ? [G, G, G, MAT.T1] : [G * 1.3, G * 1.3, G * 1.3, MAT.T1], { seg: 8, k: .96 }); C.cyl(0, 0, 0, .012, .012, .86, [70, 60, 84], { occ: 0, d: 2 }); });
  mk('orb', 420, C => { C.ell(0, 0, 0, .24, .24, .24, (x, y, z) => [...[[255, 92, 122], [255, 206, 84], [64, 206, 196], [255, 255, 250]][Math.floor((Math.atan2(z, x) / TAU + .5) * 8 + y * 3 + 8) % 4], MAT.GLOW], { occ: 0, j: .4 }); for (let i = 0; i < 90; i++) { const p = i * 2.39996, r = .46 + .03 * Math.sin(i); C.add(Math.cos(p) * r, Math.sin(p * 2) * .06, Math.sin(p) * r, 0, 1, 0, [255, 240, 190], MAT.GLOW, i / 90, .3); } });
  mk('beam', 24, C => { for (let i = 0; i < 1500; i++) { const p = i * 2.39996; C.add(Math.cos(p) * .75, ((i * A1) % 1) * 40, Math.sin(p) * .75, Math.cos(p), 0, Math.sin(p), i % 5 ? [255, 74, 112] : [255, 240, 220], MAT.RISE, i / 1500, .4); } });
  SHOPS.forEach((s, i) => mk('sign' + i, 1, C => C.text(s.name, 0, 0, 0, 1.75, [255, 250, 236], { n: 3600, own: 1 })));
  mk('title', 1, C => { titleW = C.text('نقطه‌آباد', 0, 0, 0, 1, [255, 240, 200], { n: 9000, own: 1 }); }); m.title.w = titleW;
  mk('mark', 1, C => C.text('؟', 0, 0, 0, 1.5, [255, 60, 104], { n: 900, own: 1 }));
  for (let i = 0; i < 10; i++) mk('d' + i, 1, C => { C.text(fa(i), 0, 0, 0, .66, [255, 252, 244], { n: 420, own: 1 }); });
  return m;
}
// کوه‌های دور شهر و قله‌ی برفی
function mountains() {
  const C = new Cloud(1), nz = (a, r) => .5 + .5 * Math.sin(a * 7 + r * .013) * Math.cos(a * 3.3 + 1.7) + .28 * Math.sin(a * 19 + r * .03) + .14 * Math.sin(a * 43 + r * .07);
  const ht = (a, r) => { const x = Math.sin(a) * r, z = Math.cos(a) * r; let h = ss(240, 430, r) * (16 + 44 * nz(a, r)) * (1 - .5 * ss(520, 700, r)); const d = Math.hypot(x - 60, z + 600), pk = clamp(1 - d / 330); h += pk * pk * 330 * (1 + .1 * Math.sin(Math.atan2(z + 600, x - 60) * 9)); return h; };
  const N = 220000;
  for (let i = 0; i < N; i++) {
    const a = TAU * ((i * A1) % 1 + (rnd() - .5) * .005), r = 236 * Math.pow(2.95, clamp((i * A2) % 1 + (rnd() - .5) * .006)), h = ht(a, r), e = 5, hr = (ht(a, r + e) - h) / e, ha = (ht(a + e / r, r) - h) / e;
    const sn = Math.sin(a), cs = Math.cos(a), gx = hr * sn + ha * cs, gz = hr * cs - ha * sn, l = Math.hypot(1, gx, gz), st = Math.hypot(gx, gz);
    const c = h > 150 + 22 * Math.sin(a * 60) ? [252, 250, 255] : h > 62 ? [152, 128, 168] : h > 26 ? (st > .5 ? [172, 136, 140] : [184, 160, 124]) : rnd() < .3 ? [214, 190, 110] : [132, 168, 92];
    C.add(sn * r, h, cs * r, -gx / l, 1 / l, -gz / l, c, 0, (i + rnd()) / N, .9);
  }
  const at = (i, k) => { const a = TAU * i / 110, r = 236 * Math.pow(2.95, k / 13); return [Math.sin(a) * r, ht(a, r) - 1.5 - k * .15, Math.cos(a) * r]; };
  for (let i = 0; i < 110; i++) for (let k = 0; k < 13; k++) C.occQ(at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1));
  return C.finish(150);
}
