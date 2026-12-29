// Growable mesh builder used for trees, rocks, towers and buildings.
import * as THREE from '../vendor/three.js';
import { TAU, lerp, clamp } from './util.js';

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const A = v(), B = v(), C = v(), D = v(), NM = new THREE.Matrix3();

export class Geo {
  constructor(cap = 4096) { this.cap = cap; this.nv = 0; this.ni = 0; this.P = new Float32Array(cap * 3); this.N = new Float32Array(cap * 3); this.U = new Float32Array(cap * 2); this.C = new Float32Array(cap * 3); this.E = new Float32Array(cap * 2); this.X = new Uint32Array(cap * 6); this.col = [1, 1, 1]; this.ex = [0, 0]; this.m = null; this.stack = []; }
  grow(n) { if (this.nv + n <= this.cap) return; const c0 = this.cap; while (this.nv + n > this.cap) this.cap *= 2; for (const k of ['P', 'N', 'U', 'C', 'E']) { const o = this[k], a = new Float32Array(o.length / c0 * this.cap); a.set(o); this[k] = a; } }
  growI(n) { let l = this.X.length; if (this.ni + n <= l) return; while (this.ni + n > l) l *= 2; const a = new Uint32Array(l); a.set(this.X); this.X = a; }
  push(m) { this.stack.push(this.m); this.m = this.m ? this.m.clone().multiply(m) : m.clone(); this.nm = new THREE.Matrix3().getNormalMatrix(this.m); return this; }
  pop() { this.m = this.stack.pop() ?? null; this.nm = this.m ? new THREE.Matrix3().getNormalMatrix(this.m) : null; return this; }
  at(x, y, z, ry = 0, rx = 0, rz = 0, s = 1) { return this.push(new THREE.Matrix4().compose(v(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? v(s, s, s) : s)); }
  vert(x, y, z, nx, ny, nz, u, w, k = 1) {
    this.grow(1); const i = this.nv++; if (this.m) { A.set(x, y, z).applyMatrix4(this.m); x = A.x; y = A.y; z = A.z; A.set(nx, ny, nz).applyMatrix3(this.nm).normalize(); nx = A.x; ny = A.y; nz = A.z; }
    const i3 = i * 3, i2 = i * 2; this.P[i3] = x; this.P[i3 + 1] = y; this.P[i3 + 2] = z; this.N[i3] = nx; this.N[i3 + 1] = ny; this.N[i3 + 2] = nz; this.U[i2] = u; this.U[i2 + 1] = w; this.C[i3] = this.col[0] * k; this.C[i3 + 1] = this.col[1] * k; this.C[i3 + 2] = this.col[2] * k; this.E[i2] = this.ex[0]; this.E[i2 + 1] = this.ex[1]; return i;
  }
  tri(a, b, c) { this.growI(3); this.X[this.ni++] = a; this.X[this.ni++] = b; this.X[this.ni++] = c; }
  // planar quad from corners in counter-clockwise order, uv in metres along its sides
  quad(a, b, c, d, { u0 = 0, v0 = 0, uv = null, k = 1, kb = k } = {}) {
    B.subVectors(b, a); C.subVectors(d, a); D.crossVectors(B, C).normalize(); const w = B.length(), h = C.length(), n = D; const nx = n.x, ny = n.y, nz = n.z;
    const q = uv ?? [[u0, v0], [u0 + w, v0], [u0 + w, v0 + h], [u0, v0 + h]]; const i0 = this.vert(a.x, a.y, a.z, nx, ny, nz, q[0][0], q[0][1], kb), i1 = this.vert(b.x, b.y, b.z, nx, ny, nz, q[1][0], q[1][1], kb), i2 = this.vert(c.x, c.y, c.z, nx, ny, nz, q[2][0], q[2][1], k), i3 = this.vert(d.x, d.y, d.z, nx, ny, nz, q[3][0], q[3][1], k); this.tri(i0, i1, i2); this.tri(i0, i2, i3); return this;
  }
  // box centred at x,z with its base at y; k darkens the bottom a little so objects sit on the ground
  box(x, y, z, w, h, d, { top = true, bottom = false, taper = 1, kb = 1, rot = 0, u0 = 0 } = {}) {
    if (rot) this.at(x, y, z, rot); const X = rot ? 0 : x, Y = rot ? 0 : y, Z = rot ? 0 : z, a = w / 2, b = d / 2, at = a * taper, bt = b * taper, p = [v(X - a, Y, Z + b), v(X + a, Y, Z + b), v(X + a, Y, Z - b), v(X - a, Y, Z - b), v(X - at, Y + h, Z + bt), v(X + at, Y + h, Z + bt), v(X + at, Y + h, Z - bt), v(X - at, Y + h, Z - bt)]; const o = { kb, v0: Y, u0 };
    this.quad(p[0], p[1], p[5], p[4], { ...o, u0: u0 + X - a }); this.quad(p[1], p[2], p[6], p[5], { ...o, u0: u0 - Z - b }); this.quad(p[2], p[3], p[7], p[6], { ...o, u0: u0 - X - a }); this.quad(p[3], p[0], p[4], p[7], { ...o, u0: u0 + Z - b }); if (top) this.quad(p[4], p[5], p[6], p[7], { u0: X, v0: -Z }); if (bottom) this.quad(p[3], p[2], p[1], p[0], { k: .55, kb: .55 }); if (rot) this.pop(); return this;
  }
  // lathe around y: list of [radius, height]; hard edges where flat=true
  lathe(x, y, z, prof, seg = 16, { flat = false, a0 = 0, a1 = TAU, cap = false, us = null, kb = 1 } = {}) {
    const n = prof.length; let vv = 0; for (let i = 0; i < n - 1; i++) { const [r0, h0] = prof[i], [r1, h1] = prof[i + 1], l = Math.hypot(r1 - r0, h1 - h0); if (l < 1e-5) continue; const ny = (r0 - r1) / l, nr = (h1 - h0) / l, R = Math.max(r0, r1); let base = -1; const per = us ?? TAU * R; let pr = null, nx = null; if (!flat && i > 0) pr = prof[i - 1]; if (!flat && i < n - 2) nx = prof[i + 2]; const sm = (a, b, c) => { let q = [nr, ny]; if (c) { const l2 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const o = [(b[1] - a[1]) / l2, (a[0] - b[0]) / l2]; if (o[0] * nr + o[1] * ny > .5) { q = [nr + o[0], ny + o[1]]; const m = Math.hypot(...q); q = [q[0] / m, q[1] / m]; } } return q; }; const n0 = pr ? sm(pr, prof[i], 1) : [nr, ny], n1 = nx ? sm(prof[i + 1], nx, 1) : [nr, ny];
      for (let s = 0; s <= seg; s++) { const a = a0 + (a1 - a0) * s / seg, c = Math.cos(a), q = Math.sin(a), u = s / seg * per; const k0 = i === 0 ? kb : 1; const p = this.vert(x + c * r0, y + h0, z - q * r0, c * n0[0], n0[1], -q * n0[0], u, vv, k0); this.vert(x + c * r1, y + h1, z - q * r1, c * n1[0], n1[1], -q * n1[0], u, vv + l); if (base < 0) base = p; if (s < seg) { const j = base + s * 2; this.tri(j, j + 2, j + 3); this.tri(j, j + 3, j + 1); } } vv += l; }
    if (cap) { const [r, h] = prof[n - 1]; const c = this.vert(x, y + h, z, 0, 1, 0, 0, 0); let f = -1; for (let s = 0; s <= seg; s++) { const a = a0 + (a1 - a0) * s / seg, i = this.vert(x + Math.cos(a) * r, y + h, z - Math.sin(a) * r, 0, 1, 0, Math.cos(a) * r, Math.sin(a) * r); if (f < 0) f = i; if (s < seg) this.tri(c, f + s, f + s + 1); } } return this;
  }
  cyl(x, y, z, r, h, seg = 12, o = {}) { return this.lathe(x, y, z, [[o.r0 ?? r, 0], [r, h]], seg, { cap: true, ...o }); }
  // round bar between two points
  bar(a, b, r, seg = 6, r1 = r) { return this.tube([a, b], [r, r1], seg); }
  tube(path, rad, seg = 8, { uv = 1, k = null, cap = false, flex = null } = {}) {
    const T = v(), U = v(0, 1, 0), W = v(), Np = v(), n = path.length; T.subVectors(path[1], path[0]).normalize(); if (Math.abs(T.y) > .9) U.set(1, 0, 0); W.crossVectors(T, U).normalize(); U.crossVectors(W, T); let len = 0, base = this.nv; const circ = Math.max(1, Math.round(TAU * rad[0] / uv));
    for (let i = 0; i < n; i++) { if (i > 0) len += path[i].distanceTo(path[i - 1]); T.subVectors(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]).normalize(); U.addScaledVector(T, -U.dot(T)).normalize(); W.crossVectors(T, U); if (flex) this.ex = flex(i / (n - 1), i); for (let s = 0; s <= seg; s++) { const a = s / seg * TAU, c = Math.cos(a), q = Math.sin(a); Np.set(0, 0, 0).addScaledVector(U, c).addScaledVector(W, q); this.vert(path[i].x + Np.x * rad[i], path[i].y + Np.y * rad[i], path[i].z + Np.z * rad[i], Np.x, Np.y, Np.z, s / seg * circ, len / uv, k ? k(i / (n - 1)) : 1); } }
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < seg; s++) { const a = base + i * (seg + 1) + s, b = a + seg + 1; this.tri(a, a + 1, b); this.tri(a + 1, b + 1, b); }
    if (cap) { T.subVectors(path[n - 1], path[n - 2]).normalize(); const e = path[n - 1], c = this.vert(e.x, e.y, e.z, T.x, T.y, T.z, 0, 0), o = base + (n - 1) * (seg + 1); for (let s = 0; s < seg; s++) this.tri(o + s, o + s + 1, c); } return this;
  }
  sphere(x, y, z, r, sx = 1, sy = 1, sz = 1, a = 12, b = 8) { const o = this.nv; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const t = j / b * Math.PI, p = i / a * TAU, nx = Math.sin(t) * Math.cos(p), ny = Math.cos(t), nz = Math.sin(t) * Math.sin(p); A.set(nx / sx, ny / sy, nz / sz).normalize(); this.vert(x + nx * r * sx, y + ny * r * sy, z + nz * r * sz, A.x, A.y, A.z, i / a * 4, j / b * 2); } for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const p = o + j * (a + 1) + i; this.tri(p, p + 1, p + a + 1); this.tri(p + 1, p + a + 2, p + a + 1); } return this; }
  // copy everything another builder holds to the end of this one
  append(o) { const n = o.nv, b = this.nv; this.grow(n); this.growI(o.ni); this.P.set(o.P.subarray(0, n * 3), b * 3); this.N.set(o.N.subarray(0, n * 3), b * 3); this.U.set(o.U.subarray(0, n * 2), b * 2); this.C.set(o.C.subarray(0, n * 3), b * 3); this.E.set(o.E.subarray(0, n * 2), b * 2); const X = this.X, Y = o.X, k = this.ni; for (let i = 0; i < o.ni; i++) X[k + i] = Y[i] + b; this.nv += n; this.ni += o.ni; return this; }
  // width, height and depth of what has been drawn so far
  span() { const P = this.P, a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (let i = 0, n = this.nv * 3; i < n; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < a[k]) a[k] = v; if (v > b[k]) b[k] = v; } return this.nv ? [b[0] - a[0], b[1] - a[1], b[2] - a[2]] : [0, 0, 0]; }
  build({ extra = 'aE', color = true } = {}) { const g = new THREE.BufferGeometry(), n = this.nv; g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(this.U.slice(0, n * 2), 2)); if (color) g.setAttribute('color', new THREE.BufferAttribute(this.C.slice(0, n * 3), 3)); if (extra) g.setAttribute(extra, new THREE.BufferAttribute(this.E.slice(0, n * 2), 2)); g.setIndex(new THREE.BufferAttribute(n > 65535 ? this.X.slice(0, this.ni) : new Uint16Array(this.X.subarray(0, this.ni)), 1)); return g; }
}
export const vec = v;
