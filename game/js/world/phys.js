// Collision world: heightfield plus rotated boxes, ramps and cylinders kept in a coarse grid.
import * as THREE from '../vendor/three.js';
import { clamp } from '../core/util.js';

const CS = 8, key = (i, j) => (i + 4096) * 8192 + j + 4096;
export class Phys {
  constructor(terrain) { this.t = terrain; this.grid = new Map(); this.st = 0; this.veg = null; this.tmp = []; this.vt = []; }
  // {k:'b', x,z,y0,y1,hx,hz,yaw, ramp:[h at -z, h at +z]} or {k:'c', x,z,y0,y1,r}
  add(c) {
    c.on = true; c.cs = Math.cos(c.yaw ?? 0); c.sn = Math.sin(c.yaw ?? 0); const R = c.k === 'c' ? c.r : Math.hypot(c.hx, c.hz); c.R = R; c.cells = []; for (let i = Math.floor((c.x - R) / CS); i <= Math.floor((c.x + R) / CS); i++) for (let j = Math.floor((c.z - R) / CS); j <= Math.floor((c.z + R) / CS); j++) { const k = key(i, j); (this.grid.get(k) ?? this.grid.set(k, []).get(k)).push(c); c.cells.push(k); } return c;
  }
  remove(c) { for (const k of c.cells) { const l = this.grid.get(k), i = l?.indexOf(c); if (i >= 0) l.splice(i, 1); } c.cells = []; c.on = false; }
  // a solid part of something that travels; the grid is only touched when it reaches other squares
  carry(c, x, z, yaw) { c.x = x; c.z = z; c.yaw = yaw; c.cs = Math.cos(yaw); c.sn = Math.sin(yaw); const R = c.R, k = ((Math.floor((x - R) / CS) + 512) * 1024 + Math.floor((x + R) / CS) + 512) * 1048576 + (Math.floor((z - R) / CS) + 512) * 1024 + Math.floor((z + R) / CS) + 512; if (c.sq !== k || !c.on) { if (c.on) this.remove(c); this.add(c); c.sq = k; } }
  near(x, z, r, out = this.tmp) { out.length = 0; this.st++; for (let i = Math.floor((x - r) / CS); i <= Math.floor((x + r) / CS); i++) for (let j = Math.floor((z - r) / CS); j <= Math.floor((z + r) / CS); j++) { const l = this.grid.get(key(i, j)); if (l) for (const c of l) if (c.on && c.s !== this.st) { c.s = this.st; out.push(c); } } return out; }
  lx(c, x, z) { return (x - c.x) * c.cs - (z - c.z) * c.sn; }
  lz(c, x, z) { return (x - c.x) * c.sn + (z - c.z) * c.cs; }
  topOf(c, x, z) { if (!c.ramp) return c.y1; const t = clamp((this.lz(c, x, z) + c.hz) / (2 * c.hz)); return c.ramp[0] + (c.ramp[1] - c.ramp[0]) * t; }
  inside(c, x, z, m = 0) { return c.k === 'c' ? Math.hypot(x - c.x, z - c.z) < c.r + m : Math.abs(this.lx(c, x, z)) < c.hx + m && Math.abs(this.lz(c, x, z)) < c.hz + m; }
  // highest thing one can stand on at or just above y
  floor(x, z, y, step = .5, m = .12) { let h = this.t.heightAt(x, z); this.hitC = null; for (const c of this.near(x, z, .6)) { if (c.nostand || !this.inside(c, x, z, m)) continue; const t = this.topOf(c, x, z); if (t <= y + step && t > h) { h = t; this.hitC = c; } } return h; }
  ceil(x, z, y0, y1) { let h = 1e9; for (const c of this.near(x, z, .6)) if (this.inside(c, x, z, .1) && c.y0 >= y0 - .2 && c.y0 < y1 && c.y0 < h) h = c.y0; return h; }
  // push a standing capsule out of everything it cannot step onto; returns true if something was hit
  push(b, r, h, step = .5) {
    let hit = null; for (let pass = 0; pass < 2; pass++) { let any = false;
      for (const c of this.near(b.x, b.z, r + .3)) {
        if (b.y + h < c.y0 || c.pass) continue; const t = this.topOf(c, b.x, b.z); if (b.y + step >= t) continue; if (c.rail && this.norail) { if (this.inside(c, b.x, b.z, r) && !this.norail.includes(c)) this.norail.push(c); continue; }
        if (c.k === 'c') { const dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz), m = c.r + r; if (d < m) { const k = d > 1e-4 ? (m - d) / d : 0; b.x += dx * k || m; b.z += dz * k; hit = c; any = true; } }
        else { const x = this.lx(c, b.x, b.z), z = this.lz(c, b.x, b.z), px = clamp(x, -c.hx, c.hx), pz = clamp(z, -c.hz, c.hz); let ox = x - px, oz = z - pz; const d = Math.hypot(ox, oz); if (d > r) continue; let nx, nz; if (d > 1e-4) { nx = ox / d * (r - d); nz = oz / d * (r - d); } else { const ex = c.hx + r - Math.abs(x), ez = c.hz + r - Math.abs(z); if (ex < ez) { nx = Math.sign(x || 1) * ex; nz = 0; } else { nx = 0; nz = Math.sign(z || 1) * ez; } } b.x += nx * c.cs + nz * c.sn; b.z += -nx * c.sn + nz * c.cs; hit = c; any = true; }
      }
      if (this.veg) for (const c of this.veg.near(b.x, b.z, this.vt)) { if (b.y + h < c.y0 || b.y + step > c.y1) continue; if (c.o.fall) continue; const dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz), m = c.r + r; if (d < m) { const k = d > 1e-4 ? (m - d) / d : 0; b.x += dx * k || m; b.z += dz * k; hit = c; any = true; } }
      if (!any) break; } return hit;
  }
  // first solid along a ray; {t, x, y, z, nx, ny, nz, c}
  ray(o, d, max = 200, { ground = true, skip = null, trees = false } = {}) {
    let best = max, bc = null, nx = 0, ny = 1, nz = 0; const seen = ++this.st; const n = Math.ceil(max / CS) + 1;
    for (let q = 0; q <= n; q++) {
      const s = Math.min(max, q * CS); if (s - CS * 1.5 > best) break; const px = o.x + d.x * s, pz = o.z + d.z * s, ci = Math.floor(px / CS), cj = Math.floor(pz / CS);
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { const l = this.grid.get(key(i, j)); if (l) for (const c of l) { if (!c.on || c.s === seen || c === skip || c.noray) continue; c.s = seen;
        if (c.k === 'c') { const ax = o.x - c.x, az = o.z - c.z, A = d.x * d.x + d.z * d.z, B = ax * d.x + az * d.z, C = ax * ax + az * az - c.r * c.r, D = B * B - A * C; if (A < 1e-8 || D < 0) continue; let t = (-B - Math.sqrt(D)) / A, y = o.y + d.y * t; if (t > 0 && t < best && y > c.y0 && y < c.y1) { best = t; bc = c; nx = (ax + d.x * t) / c.r; nz = (az + d.z * t) / c.r; ny = 0; } else if (d.y < 0) { t = (c.y1 - o.y) / d.y; if (t > 0 && t < best && Math.hypot(ax + d.x * t, az + d.z * t) < c.r) { best = t; bc = c; nx = nz = 0; ny = 1; } } }
        else { const lx = this.lx(c, o.x, o.z), lz = this.lz(c, o.x, o.z), dx = d.x * c.cs - d.z * c.sn, dz = d.x * c.sn + d.z * c.cs; let t0 = 0, t1 = best, ax = -1, sg = 1; const S = [[lx, dx, -c.hx, c.hx], [o.y, d.y, c.y0, c.y1], [lz, dz, -c.hz, c.hz]]; let ok = true; for (let a = 0; a < 3; a++) { const [p, v, lo, hi] = S[a]; if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) { ok = false; break; } continue; } let a0 = (lo - p) / v, a1 = (hi - p) / v, sn = -1; if (a0 > a1) { [a0, a1] = [a1, a0]; sn = 1; } if (a0 > t0) { t0 = a0; ax = a; sg = sn; } if (a1 < t1) t1 = a1; if (t0 > t1) { ok = false; break; } } if (ok && ax >= 0 && t0 < best) { best = t0; bc = c; if (ax === 1) { nx = nz = 0; ny = sg; } else { const u = ax === 0 ? sg : 0, w = ax === 2 ? sg : 0; nx = u * c.cs + w * c.sn; nz = -u * c.sn + w * c.cs; ny = 0; } } } } }
    }
    if (trees && this.veg) for (let s = 0; s < best; s += 12) for (const c of this.veg.near(o.x + d.x * s, o.z + d.z * s, this.vt)) { const ax = o.x - c.x, az = o.z - c.z, A = d.x * d.x + d.z * d.z, B = ax * d.x + az * d.z, D = B * B - A * (ax * ax + az * az - c.r * c.r); if (A < 1e-8 || D < 0) continue; const t = (-B - Math.sqrt(D)) / A, y = o.y + d.y * t; if (t > 0 && t < best && y > c.y0 && y < c.y1) { best = t; bc = c; nx = (ax + d.x * t) / c.r; nz = (az + d.z * t) / c.r; ny = 0; } }
    if (ground) { const g = this.t.ray(o, d, best); if (g < best) { best = g; bc = 'ground'; const q = this.t.normalAt(o.x + d.x * g, o.z + d.z * g, this._n ??= new THREE.Vector3()); nx = q.x; ny = q.y; nz = q.z; } }
    const R = this.R ??= {}; R.t = best; R.c = bc; R.hit = !!bc; R.x = o.x + d.x * best; R.y = o.y + d.y * best; R.z = o.z + d.z * best; R.nx = nx; R.ny = ny; R.nz = nz; return R;
  }
}
