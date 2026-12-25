'use strict';
// ابزارهای پایه: ریاضی، عدد تصادفی، و سازنده‌ی «ابر نقطه» (Cloud)
const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const rng = s => () => {
  s |= 0; s = s + 0x6D2B79F5 | 0;
  let t = Math.imul(s ^ s >>> 15, 1 | s);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const rnd = rng(1402);
const pick = (a, r = Math.random) => a[r() * a.length | 0];
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const fa = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; };
const rotY = (x, z, a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c + z * s, -x * s + z * c]; };

// ماتریس‌های ۴×۴ ستونی
const M4 = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  persp(f, asp, n, fr) {
    return new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (fr + n) / (n - fr), -1, 0, 0, 2 * fr * n / (n - fr), 0]);
  },
  ortho(h, n, f) {
    return new Float32Array([1 / h, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]);
  },
  look(p, f, up = [0, 1, 0]) {
    let s = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
    const l = Math.hypot(...s) || 1; s = s.map(v => v / l);
    const u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]];
    const d = (a) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2];
    return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -d(s), -d(u), d(f), 1]);
  }
};

// جنس هر نقطه
const MAT = { T1: 1, T2: 2, T3: 3, T4: 4, WIN: 5, LAMP: 6, LEAF: 8, GLOW: 9, RISE: 10, BULB: 11, TBULB: 12 }; // BULB: لامپ چشمک‌زن؛ نوبتش در نرمال x است
const G = 128;                       // خاکستری خنثی برای نقطه‌هایی که رنگشان از پالت می‌آید
const TINT = [G, G, G];
const COV = .82;                     // نقطه‌ها چه سهمی از سطح را می‌پوشانند
const A1 = .7548776662466927, A2 = .5698402909980532; // دنباله‌ی R2: هر پیشوندش یکنواخت پخش است

// هر مدل = نقطه‌های روی سطح + مثلث‌های نامرئی که فقط جلوی دیده‌شدن پشت جسم را می‌گیرند + جعبه‌های برخورد
class Cloud {
  constructor(den) {
    this.den = den; this.n = 0; this.a = new Float32Array(2048 * 12);
    this.o = []; this.col = []; this.bone = 0; this.piv = new Float32Array(30);
  }
  add(x, y, z, nx, ny, nz, c, mat, key, j = 1) {
    if ((this.n + 1) * 12 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    const v = 1 + (rnd() - .5) * .3 * j, h = (rnd() - .5) * 36 * j;
    let r = c[0] * v + h, g = c[1] * v + (rnd() - .5) * 18 * j, b = c[2] * v - h;
    if (rnd() < .08 * j) { const l = (r + g + b) / 3 * 1.1; r = l * 1.6 - r * .6; g = l * 1.6 - g * .6; b = l * 1.6 - b * .6; }
    const a = this.a, i = this.n++ * 12;
    a[i] = x; a[i + 1] = y; a[i + 2] = z; a[i + 3] = nx; a[i + 4] = ny; a[i + 5] = nz;
    a[i + 6] = clamp(r, 0, 255); a[i + 7] = clamp(g, 0, 255); a[i + 8] = clamp(b, 0, 255);
    a[i + 9] = mat; a[i + 10] = this.bone; a[i + 11] = key;
  }
  occT(...v) { for (const p of v) this.o.push(p[0], p[1], p[2], this.bone); }
  occQ(a, b, c, d) { this.occT(a, b, c, a, c, d); }
  solid(x0, y0, z0, x1, y1, z1) { this.col.push([x0, y0, z0, x1, y1, z1]); }

  quad(o, u, v, col, { m = 0, occ = 1, d = 1, j = 1, pc = 0, inset = .03 } = {}) {
    let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    const area = Math.hypot(nx, ny, nz); if (area < 1e-6) return;
    nx /= area; ny /= area; nz /= area;
    const N = Math.max(1, Math.round(area * this.den * d)), s0 = rnd(), t0 = rnd();
    const jt = .9 / Math.sqrt(N), f = typeof col === 'function';
    for (let i = 0; i < N; i++) {
      const s = clamp((s0 + i * A1) % 1 + (rnd() - .5) * jt), t = clamp((t0 + i * A2) % 1 + (rnd() - .5) * jt);
      const x = o[0] + u[0] * s + v[0] * t, y = o[1] + u[1] * s + v[1] * t, z = o[2] + u[2] * s + v[2] * t;
      const c = f ? (pc ? col(x, y, z) : col(s, t)) : col;
      if (c) this.add(x, y, z, nx, ny, nz, c, c[3] ?? m, (i + rnd()) / N, j);
    }
    if (occ) {
      const e = [o[0] - nx * inset, o[1] - ny * inset, o[2] - nz * inset], p = (a, b) => [e[0] + u[0] * a + v[0] * b, e[1] + u[1] * a + v[1] * b, e[2] + u[2] * a + v[2] * b];
      this.occQ(p(0, 0), p(1, 0), p(1, 1), p(0, 1));
    }
  }
  tri(a, b, c, col, { m = 0, occ = 1, d = 1 } = {}) {
    const u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]);
    let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const N = Math.round(l / 2 * this.den * d);
    for (let i = 0; i < N; i++) {
      let s = (i * A1) % 1, t = (i * A2) % 1; if (s + t > 1) { s = 1 - s; t = 1 - t; }
      const x = a[0] + u[0] * s + v[0] * t, y = a[1] + u[1] * s + v[1] * t, z = a[2] + u[2] * s + v[2] * t;
      const k = typeof col === 'function' ? col(x, y, z) : col;
      if (k) this.add(x, y, z, nx, ny, nz, k, k[3] ?? m, (i + rnd()) / N);
    }
    if (occ) { const q = p => [p[0] - nx * .03, p[1] - ny * .03, p[2] - nz * .03]; this.occT(q(a), q(b), q(c)); }
  }
  // f: کدام وجه‌ها ساخته شوند (حرف کوچک = سمت منفی، بزرگ = سمت مثبت)
  box(x0, y0, z0, x1, y1, z1, col, opt = {}) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, f = opt.f || 'xXyYzZ', c = typeof col === 'function' && !opt.pc ? k => (s, t) => col(s, t, k) : () => col;
    const o = { ...opt, inset: Math.min(.03, dx * .3, dy * .3, dz * .3) };
    if (f.includes('X')) this.quad([x1, y0, z1], [0, 0, -dz], [0, dy, 0], c('X'), o);
    if (f.includes('x')) this.quad([x0, y0, z0], [0, 0, dz], [0, dy, 0], c('x'), o);
    if (f.includes('Z')) this.quad([x0, y0, z1], [dx, 0, 0], [0, dy, 0], c('Z'), o);
    if (f.includes('z')) this.quad([x1, y0, z0], [-dx, 0, 0], [0, dy, 0], c('z'), o);
    if (f.includes('Y')) this.quad([x0, y1, z1], [dx, 0, 0], [0, 0, -dz], c('Y'), o);
    if (f.includes('y')) this.quad([x0, y0, z0], [dx, 0, 0], [0, 0, dz], c('y'), o);
    if (opt.hit) this.solid(x0, y0, z0, x1, y1, z1);
  }
  ell(cx, cy, cz, rx, ry, rz, col, { m = 0, occ = 1, d = 1, sh = 0, cut = -2, k = .86, seg = 7, j = 1 } = {}) {
    const area = 4 * PI * Math.pow((Math.pow(rx * ry, 1.6) + Math.pow(rx * rz, 1.6) + Math.pow(ry * rz, 1.6)) / 3, 1 / 1.6);
    const N = Math.max(4, Math.round(area * this.den * d)), s0 = rnd(), t0 = rnd();
    for (let i = 0; i < N; i++) {
      const v = 1 - 2 * ((s0 + i * A1) % 1), p = TAU * ((t0 + i * A2) % 1), q = Math.sqrt(1 - v * v);
      if (v < cut) continue;
      const nx = Math.cos(p) * q, nz = Math.sin(p) * q, r = 1 - rnd() * sh;
      const c = typeof col === 'function' ? col(nx, v, nz) : col; if (!c) continue;
      const l = Math.hypot(nx / rx, v / ry, nz / rz);
      this.add(cx + nx * rx * r, cy + v * ry * r, cz + nz * rz * r, nx / rx / l, v / ry / l, nz / rz / l, c, c[3] ?? m, (i + rnd()) / N, j);
    }
    if (occ) {
      const S = Math.max(3, seg >> 1), at = (i, l) => { const a = PI * i / S - PI / 2, b = TAU * l / seg, y = Math.max(Math.sin(a), cut); return [cx + Math.cos(a) * Math.cos(b) * rx * k, cy + y * ry * k, cz + Math.cos(a) * Math.sin(b) * rz * k]; };
      for (let i = 0; i < S; i++) for (let l = 0; l < seg; l++) this.occQ(at(i, l), at(i + 1, l), at(i + 1, l + 1), at(i, l + 1));
    }
  }
  cyl(x, y, z, r0, r1, h, col, { m = 0, occ = 1, d = 1, cap = 0, under = 0, seg = 7, k = .84, sx = 1, sz = 1 } = {}) {
    const N = Math.max(3, Math.round(PI * (r0 + r1) * Math.hypot(h, r0 - r1) * this.den * d)), s0 = rnd(), t0 = rnd();
    const ny = (r0 - r1) / h, l = Math.hypot(1, ny), f = typeof col === 'function';
    for (let i = 0; i < N; i++) {
      const p = TAU * ((s0 + i * A1) % 1), t = (t0 + i * A2) % 1, r = lerp(r0, r1, t), c = f ? col(p, t) : col; if (!c) continue;
      this.add(x + Math.cos(p) * r * sx, y + h * t, z + Math.sin(p) * r * sz, Math.cos(p) / l, ny / l, Math.sin(p) / l, c, c[3] ?? m, (i + rnd()) / N);
    }
    if (cap) {
      const K = Math.round(PI * r1 * r1 * this.den * d);
      for (let i = 0; i < K; i++) { const p = TAU * ((i * A1) % 1), q = Math.sqrt((i * A2) % 1), c = f ? col(p, 1) : col; if (c) this.add(x + Math.cos(p) * r1 * q * sx, y + h, z + Math.sin(p) * r1 * q * sz, 0, 1, 0, c, c[3] ?? m, (i + rnd()) / K); }
    }
    if (under) { const K = Math.round(PI * r0 * r0 * this.den * d), f2 = typeof under === 'function' ? under : col; for (let i = 0; i < K; i++) { const p = TAU * ((i * A1) % 1), q = Math.sqrt((i * A2) % 1), c = typeof f2 === 'function' ? f2(p, .1, q) : f2; if (c) this.add(x + Math.cos(p) * r0 * q * sx, y + .01, z + Math.sin(p) * r0 * q * sz, 0, -1, 0, c, c[3] ?? m, (i + rnd()) / K); } }
    if (occ) {
      const at = (i, r, yy) => [x + Math.cos(TAU * i / seg) * r * k * sx, yy, z + Math.sin(TAU * i / seg) * r * k * sz];
      for (let i = 0; i < seg; i++) {
        this.occQ(at(i, r0, y), at(i + 1, r0, y), at(i + 1, r1, y + h), at(i, r1, y + h));
        this.occT([x, y + h - .02, z], at(i, r1, y + h - .02), at(i + 1, r1, y + h - .02));
      }
    }
  }
  // لوله‌ی کج بین دو نقطه‌ی دلخواه
  tube(a, b, r, col, { m = 0, occ = 1, d = 1, r1 = r } = {}) {
    const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...v); if (L < 1e-4) return; const w = v.map(q => q / L), t = Math.abs(w[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
    let e = [t[1] * w[2] - t[2] * w[1], t[2] * w[0] - t[0] * w[2], t[0] * w[1] - t[1] * w[0]]; const l = Math.hypot(...e); e = e.map(q => q / l); const g = [w[1] * e[2] - w[2] * e[1], w[2] * e[0] - w[0] * e[2], w[0] * e[1] - w[1] * e[0]];
    const N = Math.max(3, Math.round(PI * (r + r1) * L * this.den * d)), s0 = rnd(), t0 = rnd(), f = typeof col === 'function';
    for (let i = 0; i < N; i++) { const p = TAU * ((s0 + i * A1) % 1), k = (t0 + i * A2) % 1, q = lerp(r, r1, k), c = Math.cos(p), s = Math.sin(p), n = [0, 1, 2].map(j => e[j] * c + g[j] * s), cc = f ? col(p, k) : col; if (cc) this.add(a[0] + v[0] * k + n[0] * q, a[1] + v[1] * k + n[1] * q, a[2] + v[2] * k + n[2] * q, n[0], n[1], n[2], cc, cc[3] ?? m, (i + rnd()) / N, .6); }
    if (occ) for (const q of [e, g]) { const k = r * .75, k1 = r1 * .75; this.occQ(a.map((o, j) => o - q[j] * k), b.map((o, j) => o - q[j] * k1), b.map((o, j) => o + q[j] * k1), a.map((o, j) => o + q[j] * k)); }
  }
  // لامپ رنگی؛ ph نوبت چشمک است (۰ تا ۱)
  bulb(x, y, z, ph, col, { r = .075, n = 12, m = MAT.BULB } = {}) { for (let i = 0; i < n; i++) { const v = 1 - 2 * (i + .5) / n, p = i * 2.39996, q = Math.sqrt(1 - v * v); this.add(x + Math.cos(p) * q * r, y + v * r, z + Math.sin(p) * q * r, ((ph % 1 + 1) % 1) * 2 - 1, 0, 0, col, m, (i + rnd()) / n, .15); } }
  bulbs(a, b, k, col, o = {}) { for (let i = 0; i <= k; i++) { const t = i / k; this.bulb(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), (o.p0 || 0) + t * (o.turns ?? 1), Array.isArray(col[0]) ? col[i % col.length] : col, o); } }
  // چرخ: استوانه‌ی خوابیده روی محور x
  wheel(x, y, z, r, hw, bone) {
    const keep = this.bone; this.bone = bone; this.piv.set([x, y, z], bone * 3);
    const N = Math.round(TAU * r * hw * 2 * this.den * .8);
    for (let i = 0; i < N; i++) { const p = TAU * ((i * A1) % 1), t = (i * A2) % 1; this.add(x + (t * 2 - 1) * hw, y + Math.cos(p) * r, z + Math.sin(p) * r, 0, Math.cos(p), Math.sin(p), [52, 46, 60], 0, (i + rnd()) / N, .5); }
    const K = Math.round(PI * r * r * this.den * 1.3);
    for (const sd of [-1, 1]) for (let i = 0; i < K; i++) {
      const p = TAU * ((i * A1) % 1), q = Math.sqrt((i * A2) % 1), rim = q < .62, sp = Math.abs(Math.sin(p * 2.5)) < .45;
      this.add(x + sd * hw, y + Math.cos(p) * r * q, z + Math.sin(p) * r * q, sd, 0, 0, rim ? (sp ? [225, 222, 215] : [96, 88, 104]) : [48, 42, 56], 0, (i + rnd()) / K, .5);
    }
    const at = (i, xx) => [x + xx, y + Math.cos(TAU * i / 8) * r * .85, z + Math.sin(TAU * i / 8) * r * .85];
    for (let i = 0; i < 8; i++) { this.occQ(at(i, -hw * .8), at(i + 1, -hw * .8), at(i + 1, hw * .8), at(i, hw * .8)); for (const s of [-.8, .8]) this.occT([x + hw * s, y, z], at(i, hw * s), at(i + 1, hw * s)); }
    this.bone = keep;
  }
  // نیم‌رخ [z,y] که در راستای x کشیده می‌شود؛ رنگ تابعی از مختصات است
  extrude(prof, hw, col, { d = 1, occ = 1, sides = 1, taper = 0 } = {}) {
    const cz = prof.reduce((a, p) => a + p[0], 0) / prof.length, cy = prof.reduce((a, p) => a + p[1], 0) / prof.length;
    const ys = prof.map(p => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), wd = y => hw - taper * (y - y0) / (y1 - y0);
    const inside = (z, y) => { let c = false; for (let i = 0, k = prof.length - 1; i < prof.length; k = i++) { const [a, b] = prof[i], [e, f] = prof[k]; if (b > y !== f > y && z < (e - a) * (y - b) / (f - b) + a) c = !c; } return c; };
    prof.forEach((p, i) => {
      const q = prof[(i + 1) % prof.length], a = [-wd(p[1]), p[1], p[0]], b = [wd(p[1]), p[1], p[0]], e = [wd(q[1]), q[1], q[0]];
      let u = [2 * wd(p[1]), 0, 0], v = [0, q[1] - p[1], q[0] - p[0]], o = a;
      const ny = -u[0] * v[2], nz = u[0] * v[1];
      const nl = Math.hypot(ny, nz) || 1; if (inside((p[0] + q[0]) / 2 + nz / nl * .02, (p[1] + q[1]) / 2 + ny / nl * .02)) { o = b; u = [-u[0], 0, 0]; }
      this.quad(o, u, v, col, { pc: 1, d, occ });
    });
    if (!sides) return;
    const zs = prof.map(p => p[0]), z0 = Math.min(...zs), z1 = Math.max(...zs), N = Math.round((y1 - y0) * (z1 - z0) * this.den * d);
    for (const sd of [-1, 1]) for (let i = 0; i < N; i++) {
      const z = z0 + (z1 - z0) * ((i * A1) % 1), y = y0 + (y1 - y0) * ((i * A2) % 1); if (!inside(z, y)) continue;
      const c = col(sd * hw, y, z); if (c) this.add(sd * wd(y), y, z, sd, 0, 0, c, c[3] ?? 0, (i + rnd()) / N);
    }
    if (occ) for (const sd of [-1, 1]) prof.forEach((p, i) => { const q = prof[(i + 1) % prof.length]; this.occT([sd * (wd(cy) - .03), cy, cz], [sd * (wd(p[1]) - .03), p[1], p[0]], [sd * (wd(q[1]) - .03), q[1], q[0]]); });
  }
  // نوشته‌ی فارسی از نقطه؛ رو به ‎+z‎
  text(str, x, y, z, h, col, { m = MAT.GLOW, n = 900, font = 'Lalezar', nz = 1, depth = 0, own = 0 } = {}) {
    const c = document.createElement('canvas'), S = 120, g = c.getContext('2d', { willReadFrequently: true }), F = `${S}px ${font}, Vazirmatn, Tahoma, sans-serif`;
    g.font = F; const w = Math.ceil(g.measureText(str).width) + 20; c.width = w; c.height = S * 1.7;
    g.font = F; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.fillText(str, w / 2, S * .85);
    const d = g.getImageData(0, 0, w, c.height).data, on = [];
    for (let j = 0; j < c.height; j += 2) for (let i = 0; i < w; i += 2) if (d[(j * w + i) * 4 + 3] > 120) on.push(i, j);
    const K = on.length / 2, k = h / S; if (!K) return 0;
    if (own) this.den = n / (K * 4 * k * k) * .55;
    for (let i = K - 1; i > 0; i--) { const q = rnd() * (i + 1) | 0, a = on[i * 2], b = on[i * 2 + 1]; on[i * 2] = on[q * 2]; on[i * 2 + 1] = on[q * 2 + 1]; on[q * 2] = a; on[q * 2 + 1] = b; }
    for (let i = 0; i < n; i++) { const p = i % K; this.add(x + (on[p * 2] + rnd() * 2 - w / 2) * k * nz, y - (on[p * 2 + 1] + rnd() * 2 - S * .85) * k, z + (rnd() - .5) * depth, 0, 0, nz, col, m, i / n, .5); }
    return w * k;
  }
  // مرتب‌سازی سطلی بر اساس کلید تا «n نقطه‌ی اول» همیشه نمونه‌ی یکنواخت کل جسم باشد
  finish(cell = 0, split = 1) {
    const N = this.n, a = this.a, cnt = new Uint32Array(N + 2), idx = new Uint32Array(N);
    for (let i = 0; i < N; i++) cnt[(clamp(a[i * 12 + 11], 0, .999999) * N | 0) + 1]++;
    for (let i = 0; i < N; i++) cnt[i + 1] += cnt[i];
    for (let i = 0; i < N; i++) idx[cnt[clamp(a[i * 12 + 11], 0, .999999) * N | 0]++] = i;
    const buf = new ArrayBuffer(N * 20), f = new Float32Array(buf), s8 = new Int8Array(buf), u8 = new Uint8Array(buf);
    let r = 0, top = 0, R = 0;
    for (let k = 0; k < N; k++) {
      const i = idx[k] * 12, b = k * 20;
      f[k * 5] = a[i]; f[k * 5 + 1] = a[i + 1]; f[k * 5 + 2] = a[i + 2];
      s8[b + 12] = a[i + 3] * 127; s8[b + 13] = a[i + 4] * 127; s8[b + 14] = a[i + 5] * 127; u8[b + 15] = a[i + 10];
      u8[b + 16] = a[i + 6]; u8[b + 17] = a[i + 7]; u8[b + 18] = a[i + 8]; u8[b + 19] = a[i + 9];
      r = Math.max(r, a[i] * a[i] + a[i + 2] * a[i + 2]); top = Math.max(top, a[i + 1]); R = Math.max(R, a[i] ** 2 + a[i + 1] ** 2 + a[i + 2] ** 2);
    }
    const out = { n: N, buf, occ: new Float32Array(this.o), col: this.col, piv: this.piv, den: this.den, r: Math.hypot(Math.sqrt(r), top / 2), h: top, R: Math.sqrt(R) };
    // خوشه‌بندی مکانی: برای جسم‌های بزرگ، هر تکه جدا سنجیده می‌شود تا فقط تکه‌ی نزدیک پرنقطه شود
    if (cell) {
      const m = new Map(); for (let k = 0; k < N; k++) {
        const nx = s8[k * 20 + 12], ny = s8[k * 20 + 13], nz = s8[k * 20 + 14], ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), dir = !split ? 0 : ay > ax && ay > az ? (ny > 0 ? 0 : 1) : ax > az ? (nx > 0 ? 2 : 3) : nz > 0 ? 4 : 5; // هر خوشه رو به یک سمت است (لوله‌ها نه)
        const q = Math.floor(f[k * 5] / cell) + ',' + Math.floor(f[k * 5 + 1] / cell) + ',' + Math.floor(f[k * 5 + 2] / cell) + ',' + dir; let c = m.get(q); if (!c) m.set(q, c = { l: [], a: [1e9, 1e9, 1e9], b: [-1e9, -1e9, -1e9], N: [0, 0, 0] }); c.l.push(k); c.N[0] += nx; c.N[1] += ny; c.N[2] += nz; for (let j = 0; j < 3; j++) { const v = f[k * 5 + j]; if (v < c.a[j]) c.a[j] = v; if (v > c.b[j]) c.b[j] = v; }
      }
      const ix = new Uint32Array(N); let o = 0; out.cl = []; for (const c of m.values()) {
        ix.set(c.l, o); const l = Math.hypot(...c.N) || 1, nn = c.N.map(v => v / l), x = (c.a[0] + c.b[0]) / 2, y = (c.a[1] + c.b[1]) / 2, z = (c.a[2] + c.b[2]) / 2; let th = 0, sp = 1; for (const k of c.l) { th = Math.max(th, Math.abs((f[k * 5] - x) * nn[0] + (f[k * 5 + 1] - y) * nn[1] + (f[k * 5 + 2] - z) * nn[2])); sp = Math.min(sp, (s8[k * 20 + 12] * nn[0] + s8[k * 20 + 13] * nn[1] + s8[k * 20 + 14] * nn[2]) / 127); }
        out.cl.push({ o, n: c.l.length, x, y, z, r: Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]) / 2, N: nn, th: th + .1, sp: sp > .5 ? Math.sqrt(1 - Math.min(sp, 1) ** 2) + .03 : 9 }); o += c.l.length;
      } out.ix = ix;
    }
    this.a = this.o = null;
    return out;
  }
}
