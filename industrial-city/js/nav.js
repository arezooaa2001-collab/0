import { G } from './core.js';

// Coarse occupancy grid + A* so coworkers walk around buildings instead of into them.
export class NavGrid {
  constructor(b = { x0: -70, x1: 70, z1: 70 }, cell = 1) {
    this.cell = cell;
    this.x0 = b.x0 - 2; this.z0 = -72;
    this.nx = Math.ceil((b.x1 - b.x0 + 4) / cell); this.nz = Math.ceil((b.z1 + 74) / cell); this.n = this.nx;
    this.block = new Uint8Array(this.nx * this.nz);
    const m = 0.45;
    for (const c of G.colliders) {
      if (c.dyn || c.tag === 'veh' || c.y1 < 0.5 || c.y0 > 1.7) continue;
      let ex, ez;
      if (c.t === 1) { ex = ez = c.r + m; } else { ex = Math.abs(c.c * c.hx) + Math.abs(c.s * c.hz) + m; ez = Math.abs(c.s * c.hx) + Math.abs(c.c * c.hz) + m; }
      const i0 = this.ix(c.x - ex), i1 = this.ix(c.x + ex), j0 = this.iz(c.z - ez), j1 = this.iz(c.z + ez);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = this.cx(i), z = this.cz(j), dx = x - c.x, dz = z - c.z;
        let inside;
        if (c.t === 1) inside = dx * dx + dz * dz < (c.r + m) * (c.r + m);
        else { const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c; inside = Math.abs(lx) < c.hx + m && Math.abs(lz) < c.hz + m; }
        if (inside) this.block[j * this.n + i] = 1;
      }
    }
    // keep coworkers inside the fence and off the transit road
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) { const x = this.cx(i), z = this.cz(j); if (x < b.x0 + 1.5 || x > b.x1 - 1.5 || z > b.z1 - 1.5 || z < -49.2) this.block[j * this.n + i] = 1; }
    const N = this.nx * this.nz;
    this.g = new Float32Array(N); this.f = new Float32Array(N);
    this.from = new Int32Array(N); this.stamp = new Uint32Array(N); this.closed = new Uint32Array(N); this.run = 0;
  }
  // mark a rectangle as not walkable (lanes, parking places of vehicles)
  blockRect(x0, z0, x1, z1) {
    const i0 = this.ix(Math.min(x0, x1)), i1 = this.ix(Math.max(x0, x1)), j0 = this.iz(Math.min(z0, z1)), j1 = this.iz(Math.max(z0, z1));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.block[j * this.n + i] = 1;
  }
  // add (d = 1) or take away (d = -1) a collider placed after the grid was made (what the player builds)
  mark(c, d) {
    if (c.y1 < 0.5 || c.y0 > 1.7) return;
    if (!this.bc) this.bc = new Int16Array(this.nx * this.nz);
    const m = 0.45;
    let ex, ez;
    if (c.t === 1) { ex = ez = c.r + m; } else { ex = Math.abs(c.c * c.hx) + Math.abs(c.s * c.hz) + m; ez = Math.abs(c.s * c.hx) + Math.abs(c.c * c.hz) + m; }
    const i0 = this.ix(c.x - ex), i1 = this.ix(c.x + ex), j0 = this.iz(c.z - ez), j1 = this.iz(c.z + ez);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = this.cx(i) - c.x, dz = this.cz(j) - c.z;
      let inside;
      if (c.t === 1) inside = dx * dx + dz * dz < (c.r + m) * (c.r + m);
      else { const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c; inside = Math.abs(lx) < c.hx + m && Math.abs(lz) < c.hz + m; }
      if (inside) this.bc[j * this.n + i] = Math.max(0, this.bc[j * this.n + i] + d);
    }
  }
  ix(x) { return Math.max(0, Math.min(this.nx - 1, Math.floor((x - this.x0) / this.cell))); }
  iz(z) { return Math.max(0, Math.min(this.nz - 1, Math.floor((z - this.z0) / this.cell))); }
  cx(i) { return this.x0 + (i + 0.5) * this.cell; }
  cz(j) { return this.z0 + (j + 0.5) * this.cell; }
  free(i, j) { return i >= 0 && j >= 0 && i < this.nx && j < this.nz && !this.block[j * this.n + i] && !(this.bc && this.bc[j * this.n + i]); }
  nearestFree(i, j) {
    if (this.free(i, j)) return [i, j];
    for (let r = 1; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      if (this.free(i + di, j + dj)) return [i + di, j + dj];
    }
    return null;
  }
  los(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / (this.cell * 0.5));
    for (let k = 1; k < n; k++) { const t = k / n; if (!this.free(this.ix(x0 + (x1 - x0) * t), this.iz(z0 + (z1 - z0) * t))) return false; }
    return true;
  }
  path(sx, sz, tx, tz) {
    const S = this.nearestFree(this.ix(sx), this.iz(sz)), E = this.nearestFree(this.ix(tx), this.iz(tz));
    if (!S || !E) return null;
    if (this.los(sx, sz, tx, tz)) return [[tx, tz]];
    const n = this.n, run = ++this.run, start = S[1] * n + S[0], goal = E[1] * n + E[0];
    const heap = [start];
    const h = (k) => { const dx = Math.abs((k % n) - E[0]), dz = Math.abs(((k / n) | 0) - E[1]); return (dx + dz + (1.414 - 2) * Math.min(dx, dz)); };
    this.stamp[start] = run; this.g[start] = 0; this.f[start] = h(start); this.from[start] = -1;
    const less = (a, b) => this.f[a] < this.f[b];
    const push = (k) => { heap.push(k); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && less(heap[l], heap[m])) m = l; if (r < heap.length && less(heap[r], heap[m])) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; };
    let found = false, it = 0;
    while (heap.length && it++ < 16000) {
      const k = pop();
      if (this.closed[k] === run) continue;
      this.closed[k] = run;
      if (k === goal) { found = true; break; }
      const ci = k % n, cj = (k / n) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj;
        if (!this.free(ni, nj)) continue;
        if (di && dj && (!this.free(ci + di, cj) || !this.free(ci, cj + dj))) continue;
        const nk = nj * n + ni;
        if (this.closed[nk] === run) continue;
        const ng = this.g[k] + (di && dj ? 1.414 : 1);
        if (this.stamp[nk] !== run || ng < this.g[nk]) { this.stamp[nk] = run; this.g[nk] = ng; this.f[nk] = ng + h(nk); this.from[nk] = k; push(nk); }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let k = goal; k !== -1; k = this.from[k]) cells.push([this.cx(k % n), this.cz((k / n) | 0)]);
    cells.reverse();
    cells[cells.length - 1] = [tx, tz];
    // string pulling
    const out = []; let ax = sx, az = sz, i = 0;
    while (i < cells.length) {
      let j = cells.length - 1;
      while (j > i && !this.los(ax, az, cells[j][0], cells[j][1])) j--;
      out.push(cells[j]); ax = cells[j][0]; az = cells[j][1]; i = j + 1;
    }
    return out;
  }
}
