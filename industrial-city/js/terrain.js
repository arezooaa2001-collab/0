// Hills and mountains are real ground: walk up a gentle slope, stop at a cliff, stand on a hill
// over a tunnel. Each zone registers the shapes it draws (with the same numbers, so the ground
// matches what you see) and physics, vehicles and the camera ask for the height under a point.
// Tunnel bores are cut out, so a tunnel under a hill still has its floor at road level.
const C30 = Math.cos(Math.PI / 6);
const NRM = [];
for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + Math.PI / 6; NRM.push([Math.sin(a), Math.cos(a)]); }
export const TERRAIN = { list: [], bores: [], ver: 0 };
// how far out anyone may roam: the ground ends a little past the mountains
export const WORLD = 700;
export function terrainClear() { TERRAIN.list.length = 0; TERRAIN.bores.length = 0; TERRAIN.ver++; }
// a six-sided mountain: ConeGeometry(1, 1, 6) placed at (x, y0 + h/2, z), turned ry, scaled sx, h, sz
export function addCone(x, z, ry, sx, h, sz, y0) {
  TERRAIN.list.push({ k: 0, x, z, c: Math.cos(ry), s: Math.sin(ry), sx, sz, h, y0, br: Math.max(sx, sz) });
  TERRAIN.ver++;
}
// half an ellipsoid (a hemisphere scaled sx, h, sz) whose base is at height y0
export function addDome(x, z, ry, sx, h, sz, y0) {
  TERRAIN.list.push({ k: 1, x, z, c: Math.cos(ry), s: Math.sin(ry), sx, sz, h, y0, br: Math.max(sx, sz) });
  TERRAIN.ver++;
}
// a mountain range as a square grid of heights H (n x n points, c metres apart, from x0, z0)
export function addField(f) { TERRAIN.list.push(Object.assign({ k: 2, x: 0, z: 0, br: f.r }, f)); TERRAIN.ver++; }
// a tunnel bore: portal at (x, z), running along yaw, half width hw, height h, from v0 to v1 metres in
export function addBore(x, z, yaw, hw, h, v0, v1) {
  TERRAIN.bores.push({ x, z, c: Math.cos(yaw), s: Math.sin(yaw), hw, h, v0, v1 });
}
// is (x, z) at height y inside a tunnel bore?
export function inBore(x, z, y) {
  for (const b of TERRAIN.bores) {
    const dx = x - b.x, dz = z - b.z, u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c;
    if (Math.abs(u) < b.hw && v > b.v0 && v < b.v1 && y < b.h + 0.6) return true;
  }
  return false;
}
// the ground height of the hills at (x, z), or -Infinity where there is none. y is the height of
// whoever asks: inside a bore the hill above does not count.
export function terrainAt(x, z, y = 1e9) {
  const L = TERRAIN.list;
  if (!L.length) return -Infinity;
  let best = -Infinity;
  for (let i = 0; i < L.length; i++) {
    const t = L[i], dx = x - t.x, dz = z - t.z;
    if (dx > t.br || dx < -t.br || dz > t.br || dz < -t.br) continue;
    if (t.k === 2) {
      // the same two triangles per square that are drawn
      const gx = (x - t.x0) / t.c, gz = (z - t.z0) / t.c, i = gx | 0, j = gz | 0;
      if (i < 0 || j < 0 || i >= t.n - 1 || j >= t.n - 1) continue;
      const u = gx - i, v = gz - j, q = j * t.n + i, a = t.H[q], b = t.H[q + 1], c = t.H[q + t.n], d = t.H[q + t.n + 1];
      const h2 = u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
      if (h2 > -1.9 && h2 > best) best = h2;
      continue;
    }
    const lx = (dx * t.c - dz * t.s) / t.sx, lz = (dx * t.s + dz * t.c) / t.sz;
    let hgt;
    if (t.k === 0) {
      let r = 0;
      for (let j = 0; j < 6; j++) { const d = lx * NRM[j][0] + lz * NRM[j][1]; if (d > r) r = d; }
      r /= C30;
      if (r >= 1) continue;
      hgt = t.y0 + t.h * (1 - r);
    } else {
      const q = 1 - lx * lx - lz * lz;
      if (q <= 0) continue;
      hgt = t.y0 + t.h * Math.sqrt(q) * 0.993;
    }
    if (hgt > best) best = hgt;
  }
  if (best > -Infinity && TERRAIN.bores.length && inBore(x, z, y)) return -Infinity;
  return best;
}
// slope at (x, z): rise per metre, the steepest way
export function terrainSlope(x, z, y) {
  const e = 0.35, h0 = terrainAt(x, z, y);
  if (h0 === -Infinity) return 0;
  const hx = terrainAt(x + e, z, y), hz = terrainAt(x, z + e, y);
  const gx = (hx === -Infinity ? h0 : hx) - h0, gz = (hz === -Infinity ? h0 : hz) - h0;
  return Math.hypot(gx, gz) / e;
}
