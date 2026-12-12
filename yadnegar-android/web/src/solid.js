// ===================== solid.js: closed shapes become puffy 3D solids =====================
//
// When a line ends where it started, the outline is filled and "inflated" like a balloon:
// a circle becomes a ball, a heart a plump 3D heart. The outline is laid in the plane facing
// the camera, filled with a triangle mesh, and every point is lifted by its distance from the
// edge (round at the edge, flat on top), on the front and the back. Same algorithm as Solid3D.kt.

/**
 * @param pts   Float32Array x,y,z,... in the line's own coordinates
 * @param n     number of points
 * @param eye   camera position in the same coordinates (the shape faces it)
 * @param radius tube radius of the line (used for the smallest shapes)
 * @returns { verts: Float32Array (pos3 normal3 color3), idx: Uint16Array, center, normal, size } or null
 */
function buildSolid(pts, n, eye, radius, color, style) {
  if (n < 8) return null;
  // centre and plane
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    cx += pts[i * 3]; cy += pts[i * 3 + 1]; cz += pts[i * 3 + 2];
  }
  cx /= n; cy /= n; cz /= n;
  const N = normalize3([eye[0] - cx, eye[1] - cy, eye[2] - cz]);
  const helper = Math.abs(N[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  // U = helper x N, V = N x U  (so U x V = N)
  const U = normalize3([helper[1] * N[2] - helper[2] * N[1], helper[2] * N[0] - helper[0] * N[2], helper[0] * N[1] - helper[1] * N[0]]);
  const V = [N[1] * U[2] - N[2] * U[1], N[2] * U[0] - N[0] * U[2], N[0] * U[1] - N[1] * U[0]];

  const xs = new Float64Array(n), ys = new Float64Array(n);
  let off = 0;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const dx = pts[i * 3] - cx, dy = pts[i * 3 + 1] - cy, dz = pts[i * 3 + 2] - cz;
    xs[i] = dx * U[0] + dy * U[1] + dz * U[2];
    ys[i] = dx * V[0] + dy * V[1] + dz * V[2];
    off = Math.max(off, Math.abs(dx * N[0] + dy * N[1] + dz * N[2]));
    minX = Math.min(minX, xs[i]); maxX = Math.max(maxX, xs[i]);
    minY = Math.min(minY, ys[i]); maxY = Math.max(maxY, ys[i]);
  }
  const diag = Math.hypot(maxX - minX, maxY - minY);
  if (diag < radius * 4) return null;
  if (off > diag * 0.35) return null; // a line drawn in depth, not a flat outline

  // is it closed? the end comes back near the start, and the loop encloses real area
  let length = 0;
  for (let i = 1; i < n; i++) length += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
  const gap = Math.hypot(xs[n - 1] - xs[0], ys[n - 1] - ys[0]);
  if (gap > Math.max(diag * 0.22, radius * 3)) return null;
  // a circle is 2.2 times its bounding diagonal; a line drawn out and back is 2 (and has no area)
  if (length < diag * 1.8) return null;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += xs[i] * ys[j] - xs[j] * ys[i];
  }
  if (Math.abs(area / 2) < diag * diag * 0.06) return null;

  // outline: evenly spaced points (closing the small gap)
  const total = length + gap;
  const M = Math.max(24, Math.min(120, Math.round(total / (diag / 40))));
  const bx = [], by = [];
  {
    let seg = 0, segStart = 0;
    const segLen = (k) => k < n - 1 ? Math.hypot(xs[k + 1] - xs[k], ys[k + 1] - ys[k]) : gap;
    for (let m = 0; m < M; m++) {
      const t = (m / M) * total;
      while (seg < n && segStart + segLen(seg) < t) {
        segStart += segLen(seg);
        seg++;
      }
      const a = seg % n, b = (seg + 1) % n;
      const l = segLen(seg) || 1;
      const f = Math.min(1, Math.max(0, (t - segStart) / l));
      bx.push(xs[a] + (xs[b] - xs[a]) * f);
      by.push(ys[a] + (ys[b] - ys[a]) * f);
    }
  }
  // counter-clockwise outline, so the front faces the camera
  let a2 = 0;
  for (let i = 0; i < M; i++) {
    const j = (i + 1) % M;
    a2 += bx[i] * by[j] - bx[j] * by[i];
  }
  if (a2 < 0) {
    bx.reverse();
    by.reverse();
  }

  const inside = (x, y) => {
    let c = false;
    for (let i = 0, j = M - 1; i < M; j = i++) {
      if ((by[i] > y) !== (by[j] > y) && x < ((bx[j] - bx[i]) * (y - by[i])) / (by[j] - by[i]) + bx[i]) c = !c;
    }
    return c;
  };
  /** distance to the outline, and the direction from the nearest edge point to (x, y) */
  const edge = (x, y) => {
    let best = Infinity, gx = 0, gy = 0;
    for (let i = 0, j = M - 1; i < M; j = i++) {
      const ex = bx[i] - bx[j], ey = by[i] - by[j];
      const l2 = ex * ex + ey * ey || 1e-12;
      const t = Math.max(0, Math.min(1, ((x - bx[j]) * ex + (y - by[j]) * ey) / l2));
      const px = bx[j] + ex * t, py = by[j] + ey * t;
      const d = Math.hypot(x - px, y - py);
      if (d < best) {
        best = d;
        gx = x - px;
        gy = y - py;
      }
    }
    return [best, gx, gy];
  };

  // inner points on a triangular lattice
  const h = (total / M) * 1.05;
  const px = bx.slice(), py = by.slice();
  const dist = new Array(M).fill(0);
  let row = 0;
  for (let y = minY - h; y <= maxY + h; y += h * 0.866, row++) {
    for (let x = minX - h + (row % 2 ? h / 2 : 0); x <= maxX + h; x += h) {
      // a tiny wobble keeps the triangulation free of exact ties
      const jx = x + h * 0.003 * Math.sin(row * 12.9898 + x * 78.233);
      const jy = y + h * 0.003 * Math.cos(row * 4.1414 + x * 9.151);
      if (!inside(jx, jy)) continue;
      const [d] = edge(jx, jy);
      if (d < h * 0.45) continue;
      px.push(jx);
      py.push(jy);
      dist.push(d);
      if (px.length > 1400) break;
    }
  }
  const P = px.length;
  let tris = delaunay(px, py).filter(([a, b, c]) => inside((px[a] + px[b] + px[c]) / 3, (py[a] + py[b] + py[c]) / 3));
  if (!tris.length) return null;

  // height: round like a balloon at the edge, gentle over the middle
  let D = 0;
  for (const d of dist) D = Math.max(D, d);
  D = Math.max(D, radius);
  const height = new Float64Array(P);
  for (let i = M; i < P; i++) {
    const d = Math.min(dist[i], D);
    height[i] = 0.9 * Math.sqrt(Math.max(0, 2 * D * d - d * d));
  }
  // smooth the creases over the middle line of long shapes
  const nb = Array.from({ length: P }, () => new Set());
  for (const [a, b, c] of tris) {
    nb[a].add(b); nb[a].add(c); nb[b].add(a); nb[b].add(c); nb[c].add(a); nb[c].add(b);
  }
  for (let it = 0; it < 4; it++) {
    const next = Float64Array.from(height);
    for (let i = M; i < P; i++) {
      if (!nb[i].size) continue;
      let s = 0;
      for (const j of nb[i]) s += height[j];
      next[i] = height[i] * 0.5 + (s / nb[i].size) * 0.5;
    }
    height.set(next);
  }

  // vertices: outline (shared by front and back), front inner, back inner
  const inner = P - M;
  const count = M + inner * 2;
  if (count > 65000) return null;
  const pos = new Float64Array(count * 3);
  const put = (k, x, y, z) => {
    pos[k * 3] = cx + U[0] * x + V[0] * y + N[0] * z;
    pos[k * 3 + 1] = cy + U[1] * x + V[1] * y + N[1] * z;
    pos[k * 3 + 2] = cz + U[2] * x + V[2] * y + N[2] * z;
  };
  for (let i = 0; i < M; i++) put(i, px[i], py[i], 0);
  for (let i = M; i < P; i++) {
    put(i, px[i], py[i], height[i]);
    put(i + inner, px[i], py[i], -height[i]);
  }
  const front = (i) => i;
  const back = (i) => (i < M ? i : i + inner);
  const idx = new Uint16Array(tris.length * 6);
  let o = 0;
  for (const t of tris) {
    // make each triangle counter-clockwise in the plane
    let [a, b, c] = t;
    if ((px[b] - px[a]) * (py[c] - py[a]) - (py[b] - py[a]) * (px[c] - px[a]) < 0) [b, c] = [c, b];
    idx[o++] = front(a); idx[o++] = front(b); idx[o++] = front(c);
    idx[o++] = back(a); idx[o++] = back(c); idx[o++] = back(b);
  }

  // smooth normals from the faces around each vertex
  const nor = new Float64Array(count * 3);
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    for (const v of [a, b, c]) {
      nor[v] += fx; nor[v + 1] += fy; nor[v + 2] += fz;
    }
  }
  const verts = new Float32Array(count * FLOATS);
  for (let k = 0; k < count; k++) {
    const l = Math.hypot(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]) || 1;
    let col = color;
    if (style === "rainbow") {
      const i = k < M ? k : k < P ? k : k - inner;
      col = hsvToRgb((Math.atan2(py[i], px[i]) * 180) / Math.PI + 180 + (dist[i] / D) * 120, 0.85, 1);
    }
    const w = k * FLOATS;
    verts[w] = pos[k * 3]; verts[w + 1] = pos[k * 3 + 1]; verts[w + 2] = pos[k * 3 + 2];
    verts[w + 3] = nor[k * 3] / l; verts[w + 4] = nor[k * 3 + 1] / l; verts[w + 5] = nor[k * 3 + 2] / l;
    verts[w + 6] = col[0]; verts[w + 7] = col[1]; verts[w + 8] = col[2];
  }
  return { verts, idx, center: [cx, cy, cz], normal: N, size: D };
}

/** Bowyer–Watson Delaunay triangulation; returns [[a, b, c], ...]. */
function delaunay(xs, ys) {
  const n = xs.length;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, xs[i]); maxX = Math.max(maxX, xs[i]);
    minY = Math.min(minY, ys[i]); maxY = Math.max(maxY, ys[i]);
  }
  const d = Math.max(maxX - minX, maxY - minY) * 20 || 1;
  const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const X = Array.from(xs), Y = Array.from(ys);
  X.push(mx - d, mx, mx + d);
  Y.push(my - d, my + d, my - d);
  const circ = (a, b, c) => {
    const ax = X[a], ay = Y[a], bx = X[b], by = Y[b], cx = X[c], cy = Y[c];
    const dd = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(dd) < 1e-18) return { a, b, c, x: 0, y: 0, r2: Infinity, right: Infinity };
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / dd;
    const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / dd;
    const r2 = (ax - ux) ** 2 + (ay - uy) ** 2;
    return { a, b, c, x: ux, y: uy, r2, right: ux + Math.sqrt(r2) };
  };
  // points go in from left to right: a triangle whose circle lies wholly to the left of the
  // new point can never change again, so only a narrow band of triangles is searched
  const order = Array.from({ length: n }, (_, i) => i).sort((p, q) => xs[p] - xs[q]);
  let open = [circ(n, n + 1, n + 2)];
  const done = [];
  const ea = [], eb = [];
  const addEdge = (p, q) => {
    for (let k = 0; k < ea.length; k++) {
      if ((ea[k] === q && eb[k] === p) || (ea[k] === p && eb[k] === q)) {
        ea[k] = ea[ea.length - 1]; eb[k] = eb[eb.length - 1];
        ea.pop(); eb.pop();
        return;
      }
    }
    ea.push(p); eb.push(q);
  };
  for (const i of order) {
    const x = X[i], y = Y[i];
    const keep = [];
    ea.length = 0; eb.length = 0;
    for (const t of open) {
      if (t.right < x) { done.push(t); continue; }
      if ((x - t.x) ** 2 + (y - t.y) ** 2 < t.r2) {
        addEdge(t.a, t.b);
        addEdge(t.b, t.c);
        addEdge(t.c, t.a);
      } else keep.push(t);
    }
    for (let k = 0; k < ea.length; k++) keep.push(circ(ea[k], eb[k], i));
    open = keep;
  }
  for (const t of open) done.push(t);
  return done.filter((t) => t.a < n && t.b < n && t.c < n).map((t) => [t.a, t.b, t.c]);
}

/** A filled 3D shape made from a closed line (drawn with the same shader as the tubes). */
class Solid3D {
  constructor(group, mesh, style, color) {
    this.group = group;
    this.style = style;
    this.color = color;
    this.verts = mesh.verts;
    this.idx = mesh.idx;
    this.center = mesh.center;
    this.normal = mesh.normal;
    this.size = mesh.size;
    this.count = mesh.verts.length / FLOATS;
    this.born = performance.now();
    this.vbo = null;
    this.ibo = null;
  }

  x(i) { return this.verts[i * FLOATS]; }
  y(i) { return this.verts[i * FLOATS + 1]; }
  z(i) { return this.verts[i * FLOATS + 2]; }

  /** 0..1 while the shape puffs up after the finger is lifted. */
  get growth() {
    const t = Math.min(1, (performance.now() - this.born) / 280);
    return 1 - (1 - t) * (1 - t) * (1 - t);
  }
}
