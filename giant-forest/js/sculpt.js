'use strict';
/* ---------- a little sculptor: soft shapes flow into one skin, which is then wrapped in triangles and tied to bones ---------- */
const Sculpt = (() => {
  /** distance from a point to a shape: a capsule {a,b,r0,r1} or an egg {o,r:[x,y,z]} */
  function dist(s, x, y, z) {
    if (s.o) { const dx = x - s.o[0], dy = y - s.o[1], dz = z - s.o[2], [a, b, c] = s.r, k0 = Math.hypot(dx / a, dy / b, dz / c), k1 = Math.hypot(dx / (a * a), dy / (b * b), dz / (c * c)); return k1 < 1e-6 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; }
    const [ax, ay, az] = s.a, bx = s.b[0] - ax, by = s.b[1] - ay, bz = s.b[2] - az, px = x - ax, py = y - ay, pz = z - az, t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)); return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (s.r0 + (s.r1 - s.r0) * t);
  }
  const box = (s, m) => { const lo = [], hi = []; for (let i = 0; i < 3; i++) if (s.o) { lo[i] = s.o[i] - s.r[i] - m; hi[i] = s.o[i] + s.r[i] + m; } else { const r = Math.max(s.r0, s.r1) + m; lo[i] = Math.min(s.a[i], s.b[i]) - r; hi[i] = Math.max(s.a[i], s.b[i]) + r; } return [lo, hi]; };
  /**
   * add: shapes with {bone, col}; cut: shapes pressed out of them. cell = size of a grid step, k = softness of the joins.
   * returns {pos, nor, col, ao, ids, wts, idx}
   */
  function form({ add, cut = [], cell, k, bones = 1 }) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], m = cell * 2.5 + k * 1.5; for (const s of add) { const [a, b] = box(s, m); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], a[i]); hi[i] = Math.max(hi[i], b[i]); } }
    const N = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = N, nxy = nx * ny, F = new Float32Array(nxy * nz).fill(1e-7), K = 1 / k, reach = 6 * k;
    const each = (s, pad, f) => { const [a, b] = box(s, pad), i0 = Math.max(0, Math.floor((a[0] - lo[0]) / cell)), i1 = Math.min(nx - 1, Math.ceil((b[0] - lo[0]) / cell)), j0 = Math.max(0, Math.floor((a[1] - lo[1]) / cell)), j1 = Math.min(ny - 1, Math.ceil((b[1] - lo[1]) / cell)), k0 = Math.max(0, Math.floor((a[2] - lo[2]) / cell)), k1 = Math.min(nz - 1, Math.ceil((b[2] - lo[2]) / cell)); for (let q = k0; q <= k1; q++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(q * nxy + j * nx + i, dist(s, lo[0] + i * cell, lo[1] + j * cell, lo[2] + q * cell)); };
    for (const s of add) each(s, reach, (n, d) => { if (d < reach) F[n] += Math.exp(-Math.max(d, -8 * k) * K); });
    for (let i = 0; i < F.length; i++) F[i] = -k * Math.log(F[i]);
    for (const s of cut) { const kc = s.k || k * .5; each(s, kc * 4, (n, d) => { const a = F[n], b = -d, h = clamp(.5 + .5 * (a - b) / kc); F[n] = lerp(b, a, h) + kc * h * (1 - h); }); }
    const at = (x, y, z) => { const u = clamp((x - lo[0]) / cell, 0, nx - 1.001), v = clamp((y - lo[1]) / cell, 0, ny - 1.001), w = clamp((z - lo[2]) / cell, 0, nz - 1.001), i = u | 0, j = v | 0, q = w | 0, a = u - i, b = v - j, c = w - q, n = q * nxy + j * nx + i; return lerp(lerp(lerp(F[n], F[n + 1], a), lerp(F[n + nx], F[n + nx + 1], a), b), lerp(lerp(F[n + nxy], F[n + nxy + 1], a), lerp(F[n + nxy + nx], F[n + nxy + nx + 1], a), b), c); };
    // surface nets: one point in every cell the skin passes through, then a square across every edge it crosses
    const cellId = new Int32Array(F.length).fill(-1), P = [], I = [], off = [0, 1, nx, nx + 1, nxy, nxy + 1, nxy + nx, nxy + nx + 1], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let q = 0; q < nz - 1; q++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const n = q * nxy + j * nx + i; let mask = 0; for (let c = 0; c < 8; c++) if (F[n + off[c]] < 0) mask |= 1 << c; if (!mask || mask === 255) continue; let x = 0, y = 0, z = 0, t = 0;
      for (const [a, b] of E) { if ((mask >> a & 1) === (mask >> b & 1)) continue; const fa = F[n + off[a]], f = fa / (fa - F[n + off[b]]); x += lerp(a & 1, b & 1, f); y += lerp(a >> 1 & 1, b >> 1 & 1, f); z += lerp(a >> 2, b >> 2, f); t++; }
      cellId[n] = P.length / 3; P.push(lo[0] + (i + x / t) * cell, lo[1] + (j + y / t) * cell, lo[2] + (q + z / t) * cell);
    }
    for (let q = 1; q < nz - 1; q++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const n = q * nxy + j * nx + i, s = F[n] < 0; for (const [d, u, v] of [[1, nx, nxy], [nx, nxy, 1], [nxy, 1, nx]]) { if (s === F[n + d] < 0) continue; const a = cellId[n], b = cellId[n - u], c = cellId[n - u - v], e = cellId[n - v]; if (a < 0 || b < 0 || c < 0 || e < 0) continue; s ? I.push(a, b, c, a, c, e) : I.push(a, c, b, a, e, c); } }
    const nv = P.length / 3, pos = new Float32Array(P), nor = new Float32Array(nv * 3), ao = new Float32Array(nv), W = new Float32Array(nv * bones), C = new Float32Array(nv * 3), T = new Float32Array(nv), e = cell * .8;
    for (let i = 0; i < nv; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let a = at(x + e, y, z) - at(x - e, y, z), b = at(x, y + e, z) - at(x, y - e, z), c = at(x, y, z + e) - at(x, y, z - e); const l = Math.hypot(a, b, c) || 1; a /= l; b /= l; c /= l; nor.set([a, b, c], i * 3); const h = Math.max(cell * 4, .02); ao[i] = clamp((at(x + a * h, y + b * h, z + c * h) / h + .55) / 1.5); }
    for (const s of add) { const [a, b] = box(s, reach), col = s.col || [1, 1, 1], bn = s.bone || 0; for (let i = 0; i < nv; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (x < a[0] || x > b[0] || y < a[1] || y > b[1] || z < a[2] || z > b[2]) continue; const w = Math.exp(-clamp(dist(s, x, y, z), -4 * k, 9) * K); W[i * bones + bn] += w; T[i] += w; C[i * 3] += col[0] * w; C[i * 3 + 1] += col[1] * w; C[i * 3 + 2] += col[2] * w; } }
    const ids = new Uint16Array(nv * 4), wts = new Float32Array(nv * 4); for (let i = 0; i < nv; i++) { const t = T[i] || 1; C[i * 3] /= t; C[i * 3 + 1] /= t; C[i * 3 + 2] /= t; const best = []; for (let b = 0; b < bones; b++) { const w = W[i * bones + b]; if (w > 0) best.push([w, b]); } best.sort((a, b) => b[0] - a[0]); let s = 0; for (let q = 0; q < Math.min(4, best.length); q++) s += best[q][0]; if (!s) wts[i * 4] = 1; for (let q = 0; q < Math.min(4, best.length); q++) { ids[i * 4 + q] = best[q][1]; wts[i * 4 + q] = best[q][0] / s; } }
    return { pos, nor, col: C, ao, ids, wts, idx: I, nv };
  }
  return { form, dist };
})();
