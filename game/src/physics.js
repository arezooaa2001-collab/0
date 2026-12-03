// Static collision world: spatial hash of boxes / cylinders / oriented boxes, plus terrain
import { terrainH } from './world.js';

const CELL = 8;
const cells = new Map();
const byChunk = new Map();
let stamp = 1;

function ck(ix, iz) { return ix * 73856093 ^ iz * 19349663; }

// collider: {k:'box', x0,x1,z0,z1,y0,y1, walk} | {k:'cyl', x,z,r,y0,y1} | {k:'obb', x,z,hx,hz,a,y0,y1}
export function addCollider(c, chunkKey) {
  if (c.k === 'cyl') { c.x0 = c.x - c.r; c.x1 = c.x + c.r; c.z0 = c.z - c.r; c.z1 = c.z + c.r; }
  if (c.k === 'obb') { const e = Math.abs(Math.cos(c.a)) * c.hx + Math.abs(Math.sin(c.a)) * c.hz, f = Math.abs(Math.sin(c.a)) * c.hx + Math.abs(Math.cos(c.a)) * c.hz; c.x0 = c.x - e; c.x1 = c.x + e; c.z0 = c.z - f; c.z1 = c.z + f; c.ca = Math.cos(c.a); c.sa = Math.sin(c.a); }
  if (c.walk === undefined) c.walk = true;
  c._s = 0;
  const ix0 = Math.floor(c.x0 / CELL), ix1 = Math.floor(c.x1 / CELL), iz0 = Math.floor(c.z0 / CELL), iz1 = Math.floor(c.z1 / CELL);
  c._cells = [];
  for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
    const key = ck(ix, iz); let a = cells.get(key); if (!a) { a = []; cells.set(key, a); }
    a.push(c); c._cells.push(key);
  }
  if (chunkKey !== undefined) { let l = byChunk.get(chunkKey); if (!l) { l = []; byChunk.set(chunkKey, l); } l.push(c); }
  return c;
}

export function removeCollider(c) {
  for (const key of c._cells) { const a = cells.get(key); if (!a) continue; const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); if (!a.length) cells.delete(key); }
  c._cells = [];
}
export function removeChunk(chunkKey) {
  const l = byChunk.get(chunkKey); if (!l) return;
  for (const c of l) removeCollider(c);
  byChunk.delete(chunkKey);
}

export function query(x0, z0, x1, z1, out = []) {
  out.length = 0; stamp++;
  const ix0 = Math.floor(x0 / CELL), ix1 = Math.floor(x1 / CELL), iz0 = Math.floor(z0 / CELL), iz1 = Math.floor(z1 / CELL);
  for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
    const a = cells.get(ck(ix, iz)); if (!a) continue;
    for (const c of a) { if (c._s === stamp) continue; c._s = stamp; if (c.x1 < x0 || c.x0 > x1 || c.z1 < z0 || c.z0 > z1) continue; out.push(c); }
  }
  return out;
}

const tmp = [];
// resolve a vertical capsule (circle in XZ between y0..y1). returns {x,z,hit,nx,nz}
export function collideCircle(x, z, r, y0, y1, res = {}) {
  res.x = x; res.z = z; res.hit = false; res.nx = 0; res.nz = 0; res.c = null;
  for (let iter = 0; iter < 2; iter++) {
    query(res.x - r, res.z - r, res.x + r, res.z + r, tmp);
    for (const c of tmp) {
      if (c.off || c.y1 <= y0 + 0.001 || c.y0 >= y1) continue;
      if (c.k === 'box') {
        const px = Math.max(c.x0, Math.min(res.x, c.x1)), pz = Math.max(c.z0, Math.min(res.z, c.z1));
        let dx = res.x - px, dz = res.z - pz; const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 < 1e-8) { // centre inside box: push out along min axis
          const l = res.x - c.x0, rr = c.x1 - res.x, b = res.z - c.z0, t = c.z1 - res.z; const m = Math.min(l, rr, b, t);
          if (m === l) { dx = -1; dz = 0; res.x = c.x0 - r; } else if (m === rr) { dx = 1; dz = 0; res.x = c.x1 + r; } else if (m === b) { dx = 0; dz = -1; res.z = c.z0 - r; } else { dx = 0; dz = 1; res.z = c.z1 + r; }
          res.nx = dx; res.nz = dz;
        } else { const d = Math.sqrt(d2); const pen = r - d; dx /= d; dz /= d; res.x += dx * pen; res.z += dz * pen; res.nx = dx; res.nz = dz; }
        res.hit = true; res.c = c;
      } else if (c.k === 'cyl') {
        let dx = res.x - c.x, dz = res.z - c.z; const rr = r + c.r; const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 1e-4; dx /= d; dz /= d; res.x = c.x + dx * rr; res.z = c.z + dz * rr; res.nx = dx; res.nz = dz; res.hit = true; res.c = c;
      } else if (c.k === 'obb') {
        // to local
        const lx = (res.x - c.x) * c.ca - (res.z - c.z) * c.sa, lz = (res.x - c.x) * c.sa + (res.z - c.z) * c.ca;
        const px = Math.max(-c.hx, Math.min(lx, c.hx)), pz = Math.max(-c.hz, Math.min(lz, c.hz));
        let dx = lx - px, dz = lz - pz; let d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        let nlx, nlz, nx2, nz2;
        if (d2 < 1e-8) {
          const ex = c.hx - Math.abs(lx), ez = c.hz - Math.abs(lz);
          if (ex < ez) { nlx = Math.sign(lx) || 1; nlz = 0; nx2 = nlx * (c.hx + r); nz2 = lz; } else { nlx = 0; nlz = Math.sign(lz) || 1; nx2 = lx; nz2 = nlz * (c.hz + r); }
        } else { const d = Math.sqrt(d2); nlx = dx / d; nlz = dz / d; nx2 = px + nlx * r; nz2 = pz + nlz * r; }
        // back to world
        res.x = c.x + nx2 * c.ca + nz2 * c.sa; res.z = c.z - nx2 * c.sa + nz2 * c.ca;
        res.nx = nlx * c.ca + nlz * c.sa; res.nz = -nlx * c.sa + nlz * c.ca; res.hit = true; res.c = c;
      }
    }
  }
  return res;
}

// highest walkable surface at (x,z) below yTop (feet + step). Terrain via sampler.
let terrainSampler = terrainH;
export function setTerrainSampler(f) { terrainSampler = f; }
export function groundAt(x, z, yTop = 1e9, r = 0) {
  let h = terrainSampler(x, z);
  query(x - r, z - r, x + r, z + r, tmp);
  for (const c of tmp) {
    if (!c.walk) continue;
    if (c.k === 'box') { if (x + r < c.x0 || x - r > c.x1 || z + r < c.z0 || z - r > c.z1) continue; }
    else if (c.k === 'cyl') { if (Math.hypot(x - c.x, z - c.z) > c.r + r) continue; }
    else if (c.k === 'obb') { const lx = (x - c.x) * c.ca - (z - c.z) * c.sa, lz = (x - c.x) * c.sa + (z - c.z) * c.ca; if (Math.abs(lx) > c.hx + r || Math.abs(lz) > c.hz + r) continue; }
    const top = c.ramp ? c.ramp(x, z) : c.y1;
    if (top > yTop || top <= h) continue;
    h = top;
  }
  return h;
}
export function terrainAt(x, z) { return terrainSampler(x, z); }

// point inside any solid (for camera collision)
export function pointBlocked(x, y, z) {
  query(x - 0.1, z - 0.1, x + 0.1, z + 0.1, tmp);
  for (const c of tmp) {
    if (c.off || y < c.y0 || y > c.y1 || c.noCam) continue;
    if (c.k === 'box') { if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return true; }
    else if (c.k === 'cyl') { if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) return true; }
    else { const lx = (x - c.x) * c.ca - (z - c.z) * c.sa, lz = (x - c.x) * c.sa + (z - c.z) * c.ca; if (Math.abs(lx) < c.hx && Math.abs(lz) < c.hz) return true; }
  }
  return y < terrainSampler(x, z) + 0.15;
}
