// Animals of the regions: smooth bodies pulled over a few rings, a neck and head that graze and look
// about, a tail, and two-piece legs that step without sliding. One herd is five instanced draw calls.
import { THREE, G, PI, rand, clamp, damp } from './core.js';
import { isFree } from './physics.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _c = new THREE.Color();
const rich = () => (G.quality === 'low' ? 0.6 : G.quality === 'med' ? 0.8 : 1);
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
const h3 = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
const n3 = (x, y, z) => { // smooth noise 0..1
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), m = (a, b, t) => a + (b - a) * t;
  const q = (k) => m(m(h3(X, Y, Z + k), h3(X + 1, Y, Z + k), u), m(h3(X, Y + 1, Z + k), h3(X + 1, Y + 1, Z + k), u), v); return m(q(0), q(1), w);
};

// collects smooth coloured pieces into one geometry
export class Shape {
  constructor(o = V(0, 0, 0)) { this.P = []; this.C = []; this.I = []; this.o = o; }
  _paint(col, x, y, z) { const c = typeof col === 'function' ? col(x, y, z) : col; if (Array.isArray(c)) { _c.setHex(c[0]).lerp(_d.setHex(c[1]), clamp(c[2], 0, 1)); } else _c.setHex(c); const k = 0.93 + n3(x * 9 + 7, y * 9 + 3, z * 9 + 5) * 0.14; this.C.push(_c.r * k, _c.g * k, _c.b * k); }
  // rings of the same number of points joined into a closed skin
  _skin(rings, col) {
    const s = this.P.length / 3, n = rings[0].length, i0 = this.I.length, P = this.P;
    for (const r of rings) for (const p of r) { P.push(p.x - this.o.x, p.y - this.o.y, p.z - this.o.z); this._paint(col, p.x, p.y, p.z); }
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) { const a = s + i * n + j, b = s + i * n + (j + 1) % n; this.I.push(a, b, a + n, b, b + n, a + n); }
    // the ends close on their middles
    for (const [r, e] of [[0, 0], [rings.length - 1, 1]]) { const c = V(0, 0, 0); for (const p of rings[r]) c.add(p); c.multiplyScalar(1 / n); const m = P.length / 3; P.push(c.x - this.o.x, c.y - this.o.y, c.z - this.o.z); this._paint(col, c.x, c.y, c.z); for (let j = 0; j < n; j++) { const a = s + r * n + j, b = s + r * n + (j + 1) % n; e ? this.I.push(a, b, m) : this.I.push(b, a, m); } }
    let vol = 0; const I = this.I, g = (i) => V(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    for (let i = i0; i < I.length; i += 3) vol += g(I[i]).dot(g(I[i + 1]).cross(g(I[i + 2])));
    if (vol < 0) for (let i = i0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; }
    return this;
  }
  // a body drawn over rings [y, z, half width, half height] standing across the middle plane; x moves it aside
  loft(R, col, { seg = 14, sub = 4, e = 2, x = 0, lump = 0, cap = 0.55 } = {}) {
    const k = rich(), S = Math.max(6, Math.round(seg * k)), U = Math.max(2, Math.round(sub * k)), D = [];
    for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < U; j++) { const a = R[Math.max(0, i - 1)], b = R[i], c = R[i + 1], d = R[Math.min(R.length - 1, i + 2)]; D.push([0, 1, 2, 3].map((q) => cr(a[q], b[q], c[q], d[q], j / U))); }
    D.push(R[R.length - 1].slice());
    const T = D.map((_, i) => { const a = D[Math.max(0, i - 1)], b = D[Math.min(D.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
    const L = D.map((d, i) => [...d, ...T[i]]), A = L[0], B = L[L.length - 1];
    for (const q of [30, 58, 80]) { const s = Math.sin(q * PI / 180), c = Math.cos(q * PI / 180); const f = (E, g) => { const r = Math.min(E[2], E[3]) * cap * s * g; return [E[0] + E[4] * r, E[1] + E[5] * r, E[2] * c, E[3] * c, E[4], E[5]]; }; L.unshift(f(A, -1)); L.push(f(B, 1)); }
    return this._skin(L.map(([y, z, w, h, ty, tz]) => Array.from({ length: S }, (_, j) => {
      const a = (j / S) * PI * 2, c = Math.cos(a), s = Math.sin(a), p = 2 / e, X = Math.sign(c) * Math.pow(Math.abs(c), p), Y = Math.sign(s) * Math.pow(Math.abs(s), p);
      const v = V(x + X * w, y + Y * h * tz, z - Y * h * ty); if (lump) { const q = 1 + (n3(v.x * 9 + 20, v.y * 9 + 20, v.z * 9 + 20) - 0.45) * lump; v.set(x + X * w * q, y + (v.y - y) * q, z + (v.z - z) * q); } return v;
    })), col);
  }
  // a tapering tube through any points; flat squeezes it along the given side
  tube(pts, rad, col, { seg = 8, flat = 1, up = V(0, 0, 1), sub = 2 } = {}) {
    const k = rich(), S = Math.max(5, Math.round(seg * k)), D = [], at = (i) => pts[clamp(i, 0, pts.length - 1)], ra = (i) => rad[clamp(i, 0, rad.length - 1)];
    for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < sub; j++) { const t = j / sub, f = (q) => cr(at(i - 1)[q], at(i)[q], at(i + 1)[q], at(i + 2)[q], t); D.push([V(f('x'), f('y'), f('z')), Math.max(0.001, cr(ra(i - 1), ra(i), ra(i + 1), ra(i + 2), t))]); }
    D.push([at(pts.length - 1).clone(), ra(rad.length - 1)]);
    const f = D.map((_, i) => D[Math.min(D.length - 1, i + 1)][0].clone().sub(D[Math.max(0, i - 1)][0]).normalize()), L = [];
    D.forEach(([p, r], i) => { const a = up.clone().cross(f[i]); if (a.lengthSq() < 1e-4) a.set(1, 0, 0).cross(f[i]); a.normalize(); const b = f[i].clone().cross(a).normalize(); L.push([p, r, a, b, f[i]]); });
    const z = L[L.length - 1], y = L[0]; L.push([z[0].clone().addScaledVector(z[4], z[1] * 0.5), z[1] * 0.7, z[2], z[3]]); L.unshift([y[0].clone().addScaledVector(y[4], -y[1] * 0.5), y[1] * 0.7, y[2], y[3]]);
    return this._skin(L.map(([p, r, a, b]) => Array.from({ length: S }, (_, j) => { const t = (j / S) * PI * 2; return p.clone().addScaledVector(a, Math.cos(t) * r).addScaledVector(b, Math.sin(t) * r * flat); })), col);
  }
  ball(x, y, z, r, col, sx = 1, sy = 1, sz = 1, seg = 9) { const n = Math.max(6, Math.round(seg * rich())), R = []; for (let i = 1; i < 6; i++) { const a = (i / 6) * PI; R.push(Array.from({ length: n }, (_, j) => { const b = (j / n) * PI * 2; return V(x + Math.sin(a) * Math.cos(b) * r * sx, y + Math.cos(a) * r * sy, z + Math.sin(a) * Math.sin(b) * r * sz); })); } return this._skin(R, col); }
  // both sides at once: f(k) with k = -1 and 1
  both(f) { f(-1, this); f(1, this); return this; }
  geo() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.setIndex(this.I);
    g.computeVertexNormals(); g.computeBoundingSphere(); g.userData.shared = true; return g;
  }
}
const _d = new THREE.Color();
const EYE = 0x0d0a08, HOOF = 0x2c2521;
const eyes = (S, x, y, z, r) => S.both((k) => { S.ball(k * x, y, z, r, EYE, 0.7, 1, 1, 7); S.ball(k * (x + r * 0.5), y + r * 0.45, z + r * 0.45, r * 0.28, 0xffffff, 1, 1, 1, 6); });
const ears = (S, x, y, z, l, w, col, out = 0.8, upY = 0.6) => S.both((k) => S.tube([V(k * x, y, z), V(k * (x + l * out * 0.5), y + l * upY * 0.55, z - l * 0.1), V(k * (x + l * out), y + l * upY, z - l * 0.16)], [w * 0.55, w, w * 0.12], col, { seg: 7, flat: 0.32 }));
// a leg that ends in a hoof or paw: upper piece hangs from the hip, lower one from the knee
const upper = (L, r0, r1, col, up = 0.25) => new Shape().tube([V(0, L * up, 0), V(0, -L * 0.1, 0), V(0, -L * 0.55, 0), V(0, -L, 0)], [r0 * 0.85, r0, (r0 + r1) * 0.52, r1], col, { seg: 9 }).geo();
const lower = (L, r1, r2, col, foot) => { const S = new Shape().tube([V(0, 0.01, 0), V(0, -L * 0.18, 0), V(0, -L * 0.75, 0), V(0, -L * 0.93, 0)], [r1 * 1.04, r1 * 0.92, r2, r2 * 1.08], col, { seg: 8 }); foot && foot(S, -L); return S.geo(); };
const hoof = (r) => (S, y) => S.tube([V(0, y + r * 1.5, 0), V(0, y + r * 0.6, r * 0.18), V(0, y + 0.004, r * 0.3)], [r, r * 1.15, r * 1.32], HOOF, { seg: 8, sub: 1 });
const paw = (r, c) => (S, y) => S.loft([[y + r * 0.7, -r * 0.6, r, r * 0.7], [y + r * 0.62, r * 0.6, r * 1.15, r * 0.62], [y + r * 0.45, r * 1.5, r * 0.9, r * 0.42]], c, { seg: 8, sub: 2 });
const toes = (l, r, c) => (S, y) => { for (const a of [-0.55, 0, 0.55]) S.tube([V(0, y + r * 1.4, 0), V(Math.sin(a) * l * 0.5, y + r, Math.cos(a) * l * 0.5), V(Math.sin(a) * l, y + r * 0.5, Math.cos(a) * l)], [r, r * 0.9, r * 0.35], c, { seg: 5, sub: 1 }); S.tube([V(0, y + r * 1.4, 0), V(0, y + r * 0.6, -l * 0.4)], [r, r * 0.4], c, { seg: 5, sub: 1 }); };

// ---- the species. hip: height of the hips; L: the two leg pieces; feet: [x, z] of every leg; piv: where the neck turns
const SPEC = {
  deer: { sp: 1.6, hip: 0.96, L: [0.5, 0.53], feet: [[-0.13, 0.4], [0.13, 0.4], [-0.13, -0.42], [0.13, -0.42]], piv: V(0, 1.24, 0.46), graze: 1, tailAt: V(0, 1.28, -0.62), make() {
    const c = 0xa06a3e, b = 0xe6d3b4, B = new Shape(), coat = (x, y, z) => (y < 1.0 ? [c, b, (1.0 - y) * 7] : z < -0.2 && Math.abs(x) > 0.08 && n3(x * 22, y * 22, z * 22) > 0.74 ? 0xd8b78c : [c, 0x7a4a28, (y - 1.24) * 6]);
    B.loft([[1.17, -0.62, 0.1, 0.13], [1.15, -0.45, 0.185, 0.22], [1.1, -0.15, 0.185, 0.225], [1.08, 0.18, 0.19, 0.25], [1.12, 0.42, 0.15, 0.23], [1.2, 0.58, 0.09, 0.14]], coat);
    const N = new Shape(this.piv); N.loft([[1.14, 0.4, 0.11, 0.17], [1.36, 0.58, 0.085, 0.125], [1.6, 0.72, 0.068, 0.095], [1.74, 0.76, 0.06, 0.085]], (x, y, z) => (z > 0.68 && y < 1.62 ? b : c));
    N.loft([[1.78, 0.7, 0.07, 0.085], [1.78, 0.8, 0.082, 0.09], [1.73, 0.93, 0.056, 0.064], [1.68, 1.06, 0.042, 0.046]], (x, y, z) => (z > 1.05 ? 0x201714 : y < 1.7 ? b : c)); eyes(N, 0.068, 1.8, 0.84, 0.02); ears(N, 0.06, 1.84, 0.72, 0.2, 0.05, (x, y, z) => (z > 0.71 ? b : c), 0.9, 0.45);
    const h = 0x8a7258; N.both((k) => { N.tube([V(k * 0.04, 1.84, 0.76), V(k * 0.12, 2.0, 0.68), V(k * 0.27, 2.2, 0.66), V(k * 0.3, 2.42, 0.78)], [0.022, 0.019, 0.015, 0.006], h, { seg: 6 }); N.tube([V(k * 0.12, 1.99, 0.69), V(k * 0.12, 2.12, 0.84)], [0.015, 0.005], h, { seg: 5 }); N.tube([V(k * 0.24, 2.16, 0.66), V(k * 0.2, 2.36, 0.66)], [0.014, 0.005], h, { seg: 5 }); });
    const t = new Shape(this.tailAt).loft([[1.27, -0.6, 0.045, 0.04], [1.2, -0.7, 0.06, 0.035], [1.1, -0.74, 0.02, 0.015]], (x, y, z) => (z < -0.7 ? 0xf6f0e4 : c), { seg: 8 });
    return [B, N, t, upper(this.L[0], 0.095, 0.04, c, 0.5), lower(this.L[1], 0.038, 0.024, 0x8a5a34, hoof(0.026))];
  } },
  cow: { sp: 0.9, hip: 0.8, L: [0.43, 0.42], feet: [[-0.24, 0.55], [0.24, 0.55], [-0.24, -0.62], [0.24, -0.62]], piv: V(0, 1.24, 0.72), graze: 1, tailAt: V(0, 1.42, -0.92), make() {
    const spot = (x, y, z) => (n3(x * 2.6 + 5, y * 2.6 + 1.7, z * 2.4 + 9) > 0.56 ? 0x231f1e : 0xf4f1ea), B = new Shape();
    B.loft([[1.22, -0.92, 0.16, 0.18], [1.16, -0.76, 0.31, 0.32], [1.08, -0.4, 0.36, 0.38], [1.03, 0.0, 0.39, 0.42], [1.05, 0.4, 0.36, 0.41], [1.1, 0.7, 0.28, 0.36], [1.16, 0.88, 0.16, 0.24]], spot, { seg: 18, e: 2.3 });
    B.ball(0, 0.68, -0.45, 0.17, 0xe9a9a0, 1, 0.75, 1); B.both((k) => B.tube([V(k * 0.07, 0.6, -0.42), V(k * 0.075, 0.5, -0.42)], [0.022, 0.016], 0xd98f88, { seg: 5, sub: 1 }));
    const N = new Shape(this.piv); N.loft([[1.18, 0.66, 0.2, 0.28], [1.27, 0.92, 0.15, 0.2], [1.36, 1.1, 0.125, 0.16]], spot, { seg: 14 });
    N.loft([[1.46, 1.05, 0.13, 0.13], [1.44, 1.18, 0.155, 0.16], [1.36, 1.36, 0.115, 0.125], [1.28, 1.52, 0.1, 0.098], [1.25, 1.6, 0.095, 0.08]], (x, y, z) => (z > 1.5 ? 0xe3a59a : Math.abs(x) < 0.05 ? 0xf4f1ea : 0x2a2422), { e: 2.4 }); eyes(N, 0.135, 1.48, 1.26, 0.028); ears(N, 0.13, 1.5, 1.12, 0.24, 0.07, 0x2a2422, 0.95, 0.05);
    N.both((k) => { N.tube([V(k * 0.09, 1.56, 1.1), V(k * 0.2, 1.62, 1.12), V(k * 0.24, 1.74, 1.18)], [0.032, 0.024, 0.006], 0xe8dcc2, { seg: 7 }); N.ball(k * 0.04, 1.28, 1.665, 0.016, 0x3a2220, 1, 1, 0.6, 6); });
    const t = new Shape(this.tailAt).tube([V(0, 1.42, -0.92), V(0, 1.3, -1.02), V(0, 0.95, -1.05), V(0, 0.7, -1.04)], [0.03, 0.022, 0.016, 0.014], 0xf4f1ea, { seg: 6 }).ball(0, 0.62, -1.04, 0.055, 0x231f1e, 0.8, 1.9, 0.8);
    return [B, N, t, upper(this.L[0], 0.15, 0.07, 0xf0ece2, 0.6), lower(this.L[1], 0.068, 0.046, 0xe9e3d6, hoof(0.056))];
  } },
  camel: { sp: 1.3, hip: 1.32, L: [0.7, 0.68], feet: [[-0.2, 0.5], [0.2, 0.5], [-0.2, -0.5], [0.2, -0.5]], piv: V(0, 1.68, 0.62), graze: 0.25, tailAt: V(0, 1.72, -0.78), make() {
    const c = 0xc79c62, d = 0x9c7440, B = new Shape(), coat = (x, y) => (y > 1.98 ? [c, d, (y - 1.98) * 5] : [0xd9b67f, c, (y - 1.35) * 4]);
    B.loft([[1.6, -0.78, 0.14, 0.16], [1.6, -0.62, 0.25, 0.27], [1.62, -0.25, 0.3, 0.34], [1.6, 0.15, 0.31, 0.37], [1.62, 0.5, 0.25, 0.32], [1.64, 0.7, 0.14, 0.2]], coat, { seg: 16 });
    B.loft([[1.8, -0.42, 0.1, 0.1], [1.98, -0.24, 0.19, 0.24], [2.06, -0.02, 0.18, 0.3], [1.95, 0.2, 0.17, 0.2], [1.8, 0.36, 0.1, 0.08]], coat);
    const N = new Shape(this.piv); N.loft([[1.62, 0.52, 0.15, 0.22], [1.5, 0.86, 0.105, 0.145], [1.58, 1.14, 0.088, 0.115], [1.86, 1.28, 0.078, 0.1], [2.14, 1.32, 0.075, 0.095]], (x, y, z) => (z > 1.1 && y < 1.7 ? d : c));
    N.loft([[2.24, 1.24, 0.085, 0.1], [2.25, 1.38, 0.1, 0.11], [2.18, 1.56, 0.075, 0.085], [2.12, 1.72, 0.068, 0.072]], (x, y, z) => (z > 1.72 ? 0x6a4a2c : c)); eyes(N, 0.088, 2.29, 1.42, 0.024); ears(N, 0.07, 2.32, 1.24, 0.12, 0.04, d, 0.5, 0.8); N.loft([[2.33, 1.22, 0.05, 0.05], [2.36, 1.34, 0.045, 0.04]], d, { seg: 8, sub: 2, lump: 0.6 });
    const t = new Shape(this.tailAt).tube([V(0, 1.72, -0.78), V(0, 1.55, -0.9), V(0, 1.25, -0.92)], [0.035, 0.025, 0.018], c, { seg: 6 }).ball(0, 1.18, -0.92, 0.045, 0x6a4a2c, 0.8, 1.8, 0.8);
    return [B, N, t, upper(this.L[0], 0.14, 0.065, c, 0.4), lower(this.L[1], 0.075, 0.045, c, paw(0.085, d))];
  } },
  goat: { sp: 1.4, hip: 0.55, L: [0.29, 0.3], feet: [[-0.12, 0.27], [0.12, 0.27], [-0.12, -0.3], [0.12, -0.3]], piv: V(0, 0.78, 0.32), graze: 1, tailAt: V(0, 0.84, -0.44), make() {
    const c = 0xece5d4, d = 0x8a6a4c, B = new Shape(), coat = (x, y, z) => (z > 0.2 && y > 0.6 ? [c, d, (z - 0.2) * 6] : c);
    B.loft([[0.74, -0.44, 0.09, 0.11], [0.72, -0.3, 0.16, 0.18], [0.67, -0.05, 0.185, 0.2], [0.67, 0.18, 0.17, 0.2], [0.72, 0.36, 0.11, 0.16]], coat, { lump: 0.18 });
    const N = new Shape(this.piv); N.loft([[0.74, 0.28, 0.095, 0.14], [0.88, 0.42, 0.075, 0.1], [1.0, 0.5, 0.064, 0.08]], d); N.loft([[1.06, 0.44, 0.066, 0.078], [1.05, 0.54, 0.076, 0.084], [0.98, 0.67, 0.054, 0.06], [0.92, 0.77, 0.042, 0.044]], (x, y, z) => (Math.abs(x) < 0.022 || z > 0.74 ? c : d)); eyes(N, 0.062, 1.08, 0.58, 0.018); ears(N, 0.06, 1.07, 0.48, 0.15, 0.04, d, 0.95, 0.05);
    N.both((k) => N.tube([V(k * 0.035, 1.12, 0.5), V(k * 0.06, 1.24, 0.42), V(k * 0.09, 1.25, 0.28), V(k * 0.12, 1.15, 0.2)], [0.024, 0.02, 0.015, 0.005], 0x6b5a4c, { seg: 7 })); N.tube([V(0, 0.89, 0.72), V(0, 0.8, 0.72), V(0, 0.72, 0.7)], [0.024, 0.018, 0.004], c, { seg: 6 });
    const t = new Shape(this.tailAt).tube([V(0, 0.83, -0.42), V(0, 0.9, -0.5), V(0, 0.93, -0.57)], [0.03, 0.03, 0.006], c, { seg: 6 });
    return [B, N, t, upper(this.L[0], 0.07, 0.034, c, 0.6), lower(this.L[1], 0.034, 0.024, (x, y) => (y < -0.14 ? 0x5a4634 : c), hoof(0.026))];
  } },
  sheep: { sp: 0.9, hip: 0.46, L: [0.24, 0.26], feet: [[-0.14, 0.26], [0.14, 0.26], [-0.14, -0.28], [0.14, -0.28]], piv: V(0, 0.82, 0.42), graze: 1, tailAt: V(0, 0.84, -0.52), make() {
    const w = 0xf1ece0, k0 = 0x2a2522, B = new Shape(); B.loft([[0.76, -0.52, 0.16, 0.18], [0.75, -0.36, 0.3, 0.31], [0.72, 0.0, 0.34, 0.34], [0.75, 0.32, 0.29, 0.31], [0.82, 0.5, 0.16, 0.19]], w, { seg: 22, sub: 6, lump: 0.42 });
    const N = new Shape(this.piv); N.loft([[0.84, 0.36, 0.15, 0.17], [0.94, 0.52, 0.12, 0.14]], w, { lump: 0.4, seg: 14 }); N.loft([[0.98, 0.5, 0.075, 0.085], [0.97, 0.6, 0.088, 0.098], [0.88, 0.74, 0.066, 0.07], [0.82, 0.83, 0.052, 0.052]], k0); N.loft([[1.05, 0.46, 0.09, 0.05], [1.07, 0.56, 0.085, 0.04]], w, { lump: 0.6, seg: 10 }); eyes(N, 0.074, 1.0, 0.65, 0.018); ears(N, 0.07, 0.99, 0.54, 0.16, 0.045, k0, 1, -0.1);
    const t = new Shape(this.tailAt).loft([[0.84, -0.48, 0.05, 0.05], [0.76, -0.56, 0.06, 0.05], [0.66, -0.57, 0.03, 0.03]], w, { seg: 8, lump: 0.5 });
    return [B, N, t, upper(this.L[0], 0.07, 0.036, w, 0.5), lower(this.L[1], 0.036, 0.028, k0, hoof(0.03))];
  } },
  fox: { sp: 1.8, hip: 0.34, L: [0.18, 0.19], feet: [[-0.075, 0.2], [0.075, 0.2], [-0.075, -0.21], [0.075, -0.21]], piv: V(0, 0.47, 0.24), graze: 0.3, tailAt: V(0, 0.46, -0.31), make() {
    const c = 0xd9681f, w = 0xf6efe2, B = new Shape(); B.loft([[0.43, -0.32, 0.055, 0.065], [0.43, -0.22, 0.095, 0.11], [0.41, -0.02, 0.092, 0.105], [0.405, 0.16, 0.1, 0.125], [0.44, 0.29, 0.065, 0.09]], (x, y, z) => (y < 0.35 ? [c, w, (0.36 - y) * 16] : c));
    const N = new Shape(this.piv); N.loft([[0.45, 0.2, 0.07, 0.095], [0.54, 0.31, 0.056, 0.075]], (x, y, z) => (z > 0.29 && y < 0.52 ? w : c)); N.loft([[0.6, 0.27, 0.06, 0.06], [0.6, 0.35, 0.083, 0.072], [0.575, 0.44, 0.048, 0.045], [0.555, 0.54, 0.022, 0.024]], (x, y, z) => (z > 0.55 ? 0x14100e : y < 0.575 || (Math.abs(x) > 0.05 && y < 0.6) ? w : c)); eyes(N, 0.05, 0.615, 0.405, 0.013);
    N.both((k) => { N.tube([V(k * 0.045, 0.64, 0.31), V(k * 0.06, 0.71, 0.3), V(k * 0.066, 0.78, 0.295)], [0.036, 0.026, 0.004], (x, y) => (y > 0.73 ? 0x1c1512 : c), { seg: 7, flat: 0.45 }); });
    const t = new Shape(this.tailAt).loft([[0.46, -0.3, 0.03, 0.03], [0.43, -0.42, 0.06, 0.06], [0.38, -0.56, 0.082, 0.082], [0.36, -0.7, 0.062, 0.062], [0.37, -0.8, 0.022, 0.022]], (x, y, z) => (z < -0.68 ? w : c), { seg: 10 });
    return [B, N, t, upper(this.L[0], 0.048, 0.024, c, 0.5), lower(this.L[1], 0.024, 0.018, 0x231a16, paw(0.024, 0x231a16))];
  } },
  penguin: { sp: 0.7, bird: 1, hip: 0.17, L: [0.09, 0.1], feet: [[-0.1, 0], [0.1, 0]], piv: V(0, 0.92, 0.0), graze: 0, waddle: 0.16, make() {
    const k0 = 0x20242a, w = 0xf5f3ec, B = new Shape(); B.loft([[0.16, -0.03, 0.15, 0.13], [0.36, 0.0, 0.235, 0.215], [0.6, 0.01, 0.21, 0.195], [0.82, 0.0, 0.135, 0.13], [0.94, 0.0, 0.1, 0.1]], (x, y, z) => (z > 0.05 && Math.abs(x) < 0.17 ? (y > 0.76 ? [w, 0xf2b03a, (y - 0.76) * 7] : w) : k0), { seg: 20, sub: 5 });
    B.both((k) => B.tube([V(k * 0.2, 0.74, 0), V(k * 0.28, 0.56, -0.01), V(k * 0.3, 0.38, -0.03), V(k * 0.28, 0.28, -0.05)], [0.05, 0.075, 0.06, 0.02], k0, { seg: 8, flat: 0.28 })); B.tube([V(0, 0.2, -0.12), V(0, 0.1, -0.24)], [0.07, 0.02], k0, { seg: 6, flat: 0.4 });
    const N = new Shape(this.piv); N.loft([[0.9, 0.0, 0.1, 0.1], [1.02, 0.01, 0.105, 0.11], [1.1, 0.02, 0.07, 0.075]], (x, y, z) => (Math.abs(x) > 0.066 && z < 0.06 && y < 1.03 ? 0xf2b03a : k0), { seg: 16 }); N.loft([[1.025, 0.09, 0.034, 0.028], [1.015, 0.17, 0.018, 0.016], [0.995, 0.22, 0.007, 0.008]], (x, y) => (y < 1.01 ? 0xe8842a : 0x1c1c1e), { seg: 8 }); eyes(N, 0.083, 1.06, 0.06, 0.014);
    return [B, N, null, upper(this.L[0], 0.05, 0.035, k0, 0.5), lower(this.L[1], 0.032, 0.025, 0xe8842a, toes(0.12, 0.02, 0xe8842a))];
  } },
  chicken: { sp: 1.0, bird: 1, hip: 0.22, L: [0.115, 0.125], feet: [[-0.055, 0], [0.055, 0]], piv: V(0, 0.4, 0.13), graze: 1, peck: 1, make() {
    const w = 0xf7f2e6, r = 0xd32a22, B = new Shape(); B.loft([[0.42, -0.2, 0.035, 0.05], [0.35, -0.1, 0.105, 0.12], [0.32, 0.04, 0.125, 0.135], [0.37, 0.16, 0.075, 0.095]], w, { seg: 16, lump: 0.08 }); B.both((k) => B.loft([[0.37, 0.09, 0.02, 0.05], [0.34, -0.04, 0.032, 0.085], [0.34, -0.18, 0.012, 0.035]], 0xe4d8c0, { seg: 8, x: k * 0.112 }));
    for (const [a, l] of [[0.5, 0.2], [0.85, 0.24], [1.15, 0.22]]) B.both((k) => B.tube([V(k * 0.015, 0.4, -0.15), V(k * 0.035, 0.4 + Math.sin(a) * l * 0.6, -0.17 - Math.cos(a) * l * 0.6), V(k * 0.04, 0.4 + Math.sin(a) * l, -0.17 - Math.cos(a) * l * 1.2)], [0.02, 0.034, 0.01], [w, 0x3a3a3a, 0.25], { seg: 6, flat: 0.3 }));
    const N = new Shape(this.piv); N.loft([[0.37, 0.12, 0.066, 0.08], [0.48, 0.17, 0.045, 0.05], [0.57, 0.18, 0.043, 0.047], [0.61, 0.185, 0.03, 0.033]], w, { seg: 12 }); N.loft([[0.572, 0.22, 0.018, 0.018], [0.56, 0.27, 0.005, 0.006]], 0xe8a02a, { seg: 6 }); for (let i = 0; i < 4; i++) N.ball(0, 0.635 + (i === 1 || i === 2 ? 0.012 : 0), 0.225 - i * 0.026, 0.02, r, 0.4, 1.3, 0.8, 6); N.both((k) => N.ball(k * 0.012, 0.525, 0.226, 0.014, r, 0.6, 1.6, 0.7, 6)); eyes(N, 0.036, 0.585, 0.2, 0.008);
    return [B, N, null, upper(this.L[0], 0.038, 0.016, w, 0.4), lower(this.L[1], 0.012, 0.009, 0xe8a02a, toes(0.06, 0.009, 0xe8a02a))];
  } },
  flamingo: { sp: 0.8, bird: 1, hip: 0.86, L: [0.43, 0.5], feet: [[-0.07, -0.02], [0.07, -0.02]], piv: V(0, 1.12, 0.2), graze: 0.8, make() {
    const p = 0xf58aa8, q = 0xe8557f, B = new Shape(); B.loft([[1.0, -0.42, 0.03, 0.03], [1.02, -0.26, 0.1, 0.1], [1.03, -0.04, 0.155, 0.165], [1.07, 0.14, 0.12, 0.135], [1.14, 0.25, 0.06, 0.07]], (x, y, z) => (z < -0.34 ? 0x3a2428 : [p, q, (1.0 - y) * 4]), { seg: 16 }); B.both((k) => B.loft([[1.1, 0.12, 0.02, 0.05], [1.06, -0.08, 0.035, 0.12], [1.02, -0.36, 0.012, 0.035]], (x, y, z) => (z < -0.28 ? 0x2c1c20 : q), { seg: 8, x: k * 0.135 }));
    const N = new Shape(this.piv); N.loft([[1.1, 0.16, 0.06, 0.07], [1.16, 0.32, 0.038, 0.042], [1.34, 0.38, 0.032, 0.035], [1.5, 0.27, 0.03, 0.032], [1.66, 0.22, 0.029, 0.031], [1.8, 0.29, 0.03, 0.033]], p, { seg: 10, sub: 5 }); N.loft([[1.81, 0.27, 0.034, 0.036], [1.82, 0.34, 0.04, 0.044], [1.79, 0.41, 0.024, 0.028]], p, { seg: 10 }); N.loft([[1.79, 0.4, 0.022, 0.026], [1.75, 0.47, 0.02, 0.026], [1.66, 0.5, 0.008, 0.012]], (x, y) => (y < 1.73 ? 0x18181a : 0xf6d9cf), { seg: 8 }); eyes(N, 0.036, 1.83, 0.355, 0.009);
    return [B, N, null, upper(this.L[0], 0.04, 0.017, p, 0.25), lower(this.L[1], 0.02, 0.013, q, toes(0.11, 0.013, q))];
  } },
  robot: { sp: 1.5, hip: 0.56, L: [0.29, 0.31], feet: [[-0.24, 0.32], [0.24, 0.32], [-0.24, -0.32], [0.24, -0.32]], piv: V(0, 0.72, 0.46), graze: 0.2, metal: 1, make() {
    const c = 0xc3cad2, d = 0x2f343b, B = new Shape(); B.loft([[0.66, -0.52, 0.15, 0.1], [0.67, -0.44, 0.2, 0.15], [0.67, 0.4, 0.2, 0.15], [0.67, 0.5, 0.16, 0.11]], (x, y, z) => (y < 0.6 || Math.abs(z) < 0.03 ? d : y > 0.78 && Math.abs(x) < 0.05 ? 0xf2b21a : c), { seg: 24, e: 6, sub: 7, cap: 0.2 });
    B.both((k) => { for (const z of [-0.32, 0.32]) B.tube([V(k * 0.17, 0.58, z), V(k * 0.29, 0.58, z)], [0.075, 0.075], d, { seg: 12, sub: 1 }); }); B.tube([V(0, 0.8, -0.3), V(0, 1.02, -0.34)], [0.012, 0.006], d, { seg: 5 }).ball(0, 1.03, -0.34, 0.02, 0xff5a3a);
    const N = new Shape(this.piv); N.tube([V(0, 0.7, 0.42), V(0, 0.82, 0.56)], [0.05, 0.045], d, { seg: 10, sub: 1 }); N.loft([[0.88, 0.5, 0.12, 0.08], [0.88, 0.56, 0.15, 0.1], [0.87, 0.74, 0.14, 0.09], [0.87, 0.78, 0.12, 0.07]], (x, y, z) => (z > 0.77 ? 0x12161a : c), { seg: 20, e: 5, sub: 3, cap: 0.15 }); N.both((k) => N.ball(k * 0.055, 0.885, 0.795, 0.024, 0x38e1ff, 1, 1, 0.5));
    return [B, N, null, upper(this.L[0], 0.055, 0.04, c, 0.1), lower(this.L[1], 0.038, 0.026, d, (S, y) => S.ball(0, y + 0.035, 0, 0.04, 0x16181b))];
  } },
  crab: { sp: 1.1, side: 1, crab: 1, hip: 0.2, feet: [], piv: V(0, 0.2, 0.16), graze: 0, make() {
    const c = 0xd6452a, d = 0xa8301c, w = 0xf3cba4, B = new Shape(); B.loft([[0.2, -0.17, 0.16, 0.05], [0.215, -0.08, 0.26, 0.09], [0.22, 0.05, 0.28, 0.1], [0.21, 0.15, 0.2, 0.065]], (x, y, z) => (y < 0.17 ? w : [c, d, n3(x * 14, y * 14, z * 14) * 1.2 - 0.3]), { seg: 18 }); B.both((k) => { B.tube([V(k * 0.07, 0.24, 0.18), V(k * 0.085, 0.36, 0.2)], [0.014, 0.012], c, { seg: 5, sub: 1 }); B.ball(k * 0.085, 0.385, 0.2, 0.028, EYE, 1, 1.2, 1); B.ball(k * 0.095, 0.4, 0.22, 0.008, 0xffffff, 1, 1, 1, 6); });
    const N = new Shape(this.piv); N.both((k) => { N.tube([V(k * 0.2, 0.2, 0.1), V(k * 0.36, 0.22, 0.2), V(k * 0.32, 0.24, 0.32)], [0.035, 0.034, 0.04], c, { seg: 7 }); N.loft([[0.25, 0.3, 0.05, 0.05], [0.27, 0.38, 0.068, 0.062], [0.27, 0.48, 0.03, 0.03], [0.26, 0.54, 0.008, 0.008]], (x, y, z) => (z > 0.47 ? w : c), { seg: 9, x: k * 0.31 }); N.tube([V(k * 0.24, 0.27, 0.4), V(k * 0.2, 0.27, 0.48), V(k * 0.25, 0.265, 0.55)], [0.03, 0.022, 0.005], c, { seg: 6 }); });
    // one leg, drawn to the right: out, up over the knee and down to the point
    const l = new Shape().tube([V(-0.03, 0, 0), V(0.12, 0.08, 0), V(0.24, 0.03, 0), V(0.32, -0.19, 0)], [0.024, 0.026, 0.018, 0.005], (x) => (x > 0.27 ? d : c), { seg: 6 }).geo();
    return [B, N, null, l, null];
  } },
};
// legs just a little longer than the hips are high, so standing knees are nearly straight
for (const S of Object.values(SPEC)) if (S.L) { const k = S.hip * (S.bird ? 1.03 : 1.035) / (S.L[0] + S.L[1]); S.L = [S.L[0] * k, S.L[1] * k]; }
const made = new Map();
function shapes(kind) { const k = kind + rich(); if (!made.has(k)) made.set(k, SPEC[kind].make().map((s) => (s instanceof Shape ? s.geo() : s))); return made.get(k); }
export const beastKinds = Object.keys(SPEC);

let coat = null, steel = null;
const A = new THREE.Matrix4(), B = new THREE.Matrix4(), D = new THREE.Object3D(), E = new THREE.Object3D();
// turn about x by a, then stand at a place
const rx = (m, a, x, y, z, s = 1) => { const c = Math.cos(a), n = Math.sin(a); return m.set(s, 0, 0, x, 0, c, -n, y, 0, n, c, z, 0, 0, 0, 1); };
export function animals(K, kind, n, area) {
  const S = SPEC[kind]; if (!S || n <= 0) return;
  coat = coat || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }); steel = steel || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.45 });
  const [body, neck, tail, up, low] = shapes(kind), mat = S.metal ? steel : coat, legs = S.crab ? 8 : S.feet.length;
  const inst = (g, c) => { if (!g) return null; const m = new THREE.InstancedMesh(g, mat, c); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; K.group.add(m); return m; };
  const mb = inst(body, n), mn = inst(neck, n), mt = inst(tail, n), mu = inst(up, n * legs), ml = inst(low, n * legs), all = [mb, mn, mt, mu, ml].filter(Boolean);
  const [x0, z0, x1, z1] = area, list = [], tint = new THREE.Color();
  for (let i = 0; i < n; i++) {
    let x = rand(x0, x1), z = rand(z0, z1), k = 0; while (!isFree(x, z, 0.8) && k++ < 20) { x = rand(x0, x1); z = rand(z0, z1); }
    list.push({ x, z, yaw: rand(0, 6.28), tx: x, tz: z, wait: rand(0, 5), ph: rand(0, 1), mv: 0, k: 0, v: 0, s: rand(0.88, 1.08), g: 0, eat: Math.random() < S.graze, eatT: rand(2, 8), look: 0, lookTo: 0, lookT: rand(0, 3), sw: rand(0, 6), r: 0 });
    const b = S.metal ? 1 : rand(0.82, 1.1); tint.setRGB(b, b * rand(0.96, 1.02), b * rand(0.92, 1.02)); mb.setColorAt(i, tint); mn.setColorAt(i, tint); if (mt) mt.setColorAt(i, tint); for (let j = 0; j < legs; j++) { mu.setColorAt(i * legs + j, tint); if (ml) ml.setColorAt(i * legs + j, tint); }
  }
  // how far the neck must turn (and stretch a little) for the mouth to reach the grass
  neck.computeBoundingBox(); const bb = neck.boundingBox, my = kind === 'flamingo' ? bb.max.y * 0.8 : bb.max.y * 0.45, mz = bb.max.z, len = Math.hypot(my, mz), need = S.piv.y - 0.06, st = clamp(need / len, 1, 1.28), down = Math.asin(clamp(need / (len * st), 0, 1)) + Math.atan2(my, mz);
  (K.herds || (K.herds = [])).push({ scare(x, z, r) { for (const a of list) { const d = Math.hypot(a.x - x, a.z - z) || 1; if (d < r) { a.tx = clamp(a.x + ((a.x - x) / d) * 10, x0, x1); a.tz = clamp(a.z + ((a.z - z) / d) * 10, z0, z1); a.mv = 2; } } } });
  const [L1, L2] = S.L || [0, 0], reach = (L1 + L2) * 0.998, off = S.bird ? [0, 0.5] : [0.25, 0.75, 0, 0.5], trot = [0, 0.5, 0.5, 0];
  K.anim.push((dt, t) => {
    const p = G.player;
    list.forEach((a, i) => {
      a.wait -= dt; let sp = 0;
      if (a.wait <= 0 && a.mv === 0) { a.tx = clamp(a.x + rand(-12, 12), x0, x1); a.tz = clamp(a.z + rand(-12, 12), z0, z1); a.mv = 1; }
      // run from a player who comes too close
      if (p && Math.hypot(p.pos.x - a.x, p.pos.z - a.z) < 2.2 && p.pos.y < 2) { const d = Math.hypot(a.x - p.pos.x, a.z - p.pos.z) || 1; a.tx = clamp(a.x + (a.x - p.pos.x) / d * 6, x0, x1); a.tz = clamp(a.z + (a.z - p.pos.z) / d * 6, z0, z1); a.mv = 2; }
      if (a.mv) {
        const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
        if (d < 0.4) { a.mv = 0; a.wait = rand(4, 11); a.eat = Math.random() < S.graze; a.eatT = rand(3, 9); }
        else {
          const want = S.side ? Math.atan2(dx, dz) + PI / 2 : Math.atan2(dx, dz); let df = want - a.yaw; df = Math.atan2(Math.sin(df), Math.cos(df));
          a.yaw += clamp(df, -dt * 3, dt * 3); a.r = damp(a.r, clamp(df, -0.5, 0.5), 5, dt);
          sp = S.sp * a.s * (a.mv === 2 ? 2.4 : 1) * (Math.abs(df) > 1.2 ? 0.35 : 1); const mx = S.side ? dx / d : Math.sin(a.yaw), mz2 = S.side ? dz / d : Math.cos(a.yaw), nx = a.x + mx * a.v * dt, nz = a.z + mz2 * a.v * dt;
          if (isFree(nx, nz, 0.5)) { a.x = nx; a.z = nz; } else { a.mv = 0; a.v = 0; sp = 0; a.wait = rand(0.5, 2); }
        }
      } else a.r = damp(a.r, 0, 5, dt);
      a.v = damp(a.v, sp, 5, dt); a.k = damp(a.k, a.mv ? 1 : 0, 9, dt);
      const run = clamp((a.v / (S.sp * a.s) - 1.1) / 0.9, 0, 1), leg = (S.crab ? 0.3 : S.hip) * a.s, stride = leg * (1.2 + run * 1.5), duty = 0.62 - run * 0.2; a.ph = (a.ph + a.v * dt / stride) % 1;
      // the head: down to graze, up to look about, nodding with every step
      if ((a.eatT -= dt) < 0) { a.eat = Math.random() < S.graze; a.eatT = rand(3, 9); }
      if ((a.lookT -= dt) < 0) { a.lookTo = Math.random() < 0.55 ? 0 : rand(-0.9, 0.9); a.lookT = rand(0.8, 3.5); }
      a.g = damp(a.g, a.eat && !a.mv && S.graze ? 1 : 0, 3, dt); a.look = damp(a.look, a.mv ? a.r * 0.8 : a.lookTo * (1 - a.g), 4, dt);
      const nib = S.peck ? Math.pow(Math.max(0, Math.sin(t * 9 + a.sw)), 3) * 0.5 : Math.sin(t * 5 + a.sw) * 0.03, w1 = Math.sin(a.ph * PI * 4), br = Math.sin(t * 1.7 + a.sw);
      const bob = S.crab ? Math.abs(Math.sin(a.ph * PI * 4)) * 0.012 * a.k : w1 * leg * (0.014 + run * 0.05) * a.k;
      D.position.set(a.x, bob, a.z); D.rotation.set(run * Math.sin(a.ph * PI * 2) * 0.07 * a.k, a.yaw, (S.waddle || 0) * Math.sin(a.ph * PI * 2) * a.k - a.r * run * 0.25, 'YXZ'); D.scale.setScalar(a.s); D.updateMatrix(); const M0 = D.matrix;
      E.position.copy(S.piv); E.rotation.set(down * a.g * (S.peck ? 1 - nib : 1) + (1 - a.g) * (w1 * 0.05 * a.k + br * 0.015 + run * 0.18) + a.g * nib * (S.peck ? 0 : 1), a.look, S.crab ? Math.sin(t * 2.2 + a.sw) * 0.05 : 0, 'YXZ'); E.scale.setScalar(1 + (st - 1) * a.g); E.updateMatrix(); mn.setMatrixAt(i, A.multiplyMatrices(M0, E.matrix));
      if (mt) { E.position.copy(S.tailAt); const wag = Math.sin(t * (a.mv ? 5 : 2.3) + a.sw); E.rotation.set(-run * 0.6 * (kind === 'fox' || kind === 'deer' ? 1 : 0.3), wag * (kind === 'cow' || kind === 'camel' ? 0.12 : 0.28), wag * (kind === 'cow' || kind === 'camel' ? 0.35 : 0.06), 'YXZ'); E.scale.setScalar(1); E.updateMatrix(); mt.setMatrixAt(i, A.multiplyMatrices(M0, E.matrix)); }
      // the chest breathes
      E.position.set(0, 0, 0); E.rotation.set(0, 0, 0); E.scale.set(1 + br * 0.012, 1 + br * 0.004, 1); E.updateMatrix(); mb.setMatrixAt(i, A.multiplyMatrices(M0, E.matrix));
      if (S.crab) for (let j = 0; j < 8; j++) { const k = j < 4 ? 1 : -1, q = j % 4, f = (a.ph * 2 + (q % 2) * 0.5 + (k > 0 ? 0 : 0.5)) % 1, c = f < 0.5 ? 0 : Math.sin((f - 0.5) * PI * 2); E.position.set(k * 0.22, 0.2, 0.12 - q * 0.085); E.rotation.set(0, (k > 0 ? 0 : PI) + k * (0.55 - q * 0.42), (c * 0.45 + Math.cos(f * PI * 2) * 0.12) * a.k, 'YXZ'); E.scale.setScalar(1); E.updateMatrix(); mu.setMatrixAt(i * 8 + j, A.multiplyMatrices(M0, E.matrix)); }
      else S.feet.forEach(([lx, lz], j) => {
        const f = (a.ph + off[j] + (S.bird ? 0 : (trot[j] - off[j]) * (run > 0.5 ? 1 : 0)) + 1) % 1, T = stride / a.s * duty; let z, y = 0;
        if (f < duty) z = T * (0.5 - f / duty); else { const q = (f - duty) / (1 - duty), e = q * q * (3 - 2 * q); z = T * (e - 0.5); y = Math.sin(q * PI) * S.hip * (0.13 + run * 0.12); }
        z *= a.k; y *= a.k; const dy = S.hip + bob / a.s - y, d = clamp(Math.hypot(dy, z), 0.05, reach), base = Math.atan2(z, dy), bend = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
        const a1 = base + (!S.bird && j > 1 ? -bend : bend), kz = Math.sin(a1) * L1, ky = -Math.cos(a1) * L1, tz = Math.sin(base) * d, ty = -Math.cos(base) * d, a2 = Math.atan2(tz - kz, ky - ty), th = !S.bird && j > 1 ? 1.18 : 1;
        mu.setMatrixAt(i * legs + j, B.multiplyMatrices(M0, rx(A, -a1, lx, S.hip, lz, th))); ml.setMatrixAt(i * legs + j, B.multiplyMatrices(M0, rx(A, -a2, lx, S.hip + ky, lz + kz)));
      });
    });
    for (const m of all) m.instanceMatrix.needsUpdate = true;
  });
}
