import { G } from './core.js';
import { TERRAIN, terrainAt } from './terrain.js';

export const GRAVITY = 24;
export const STEP = 0.45;

// ---------- broad phase: static colliders bucketed in a grid; moving (dyn) and huge ones are
// always checked. The index is rebuilt when the static set changes (the list counts its edits).
const CELL = 6;
const IX = { list: null, ver: -1, loose: [], cells: new Map(), n: -1, sum: -1, sum2: -1, q: 0 };
let colId = 0;
const ckey = (i, j) => (i + 2048) * 4096 + (j + 2048);
function reindex(list) {
  IX.list = list; IX.ver = list.ver;
  const loose = []; let n = 0, sum = 0, sum2 = 0;
  for (const c of list) {
    if (c._id === undefined) c._id = ++colId;
    if (c.dyn || c.br > 40) loose.push(c); else { n++; sum += c._id; sum2 += c._id * c._id; }
  }
  IX.loose = loose;
  if (n === IX.n && sum === IX.sum && sum2 === IX.sum2) return;
  IX.n = n; IX.sum = sum; IX.sum2 = sum2;
  const cells = IX.cells; cells.clear();
  for (const c of list) {
    if (c.dyn || c.br > 40) continue;
    const i0 = Math.floor((c.x - c.br) / CELL), i1 = Math.floor((c.x + c.br) / CELL), j0 = Math.floor((c.z - c.br) / CELL), j1 = Math.floor((c.z + c.br) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = ckey(i, j); let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push(c); }
  }
}
// colliders that may touch the rectangle; `list` itself when it is not the indexed world list
export function nearCols(list, x0, z0, x1, z1, out) {
  if (list.ver === undefined) return list;
  if (IX.list !== list || IX.ver !== list.ver) reindex(list);
  out.length = 0;
  for (const c of IX.loose) out.push(c);
  const q = ++IX.q;
  const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL), j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL);
  if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) { out.length = 0; return list; }
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const a = IX.cells.get(ckey(i, j)); if (!a) continue;
    for (const c of a) if (c._q !== q) { c._q = q; out.push(c); }
  }
  return out;
}
const bufA = [], bufB = [], bufC = [];

// Kinematic character vs. static colliders (oriented boxes and cylinders).
// body: {pos, vel, r, h, grounded}
export function moveBody(body, dt, all = G.colliders, skipTag = null) {
  const p = body.pos, v = body.vel;
  const reach = Math.hypot(v.x, v.z) * dt + body.r + 0.6;
  const list = nearCols(all, p.x - reach, p.z - reach, p.x + reach, p.z + reach, bufA);
  const steps = Math.max(1, Math.ceil((Math.hypot(v.x, v.z) * dt) / 0.18));
  const sdt = dt / steps;
  // ended up inside a hill (set down from a car, a teleport, a spawn under the slope): come up
  // onto the ground instead of being held there by the slope check
  if (TERRAIN.list.length) {
    const t = terrainAt(p.x, p.z, p.y);
    if (t > p.y + 0.05) { p.y = t; if (v.y < 0) v.y = 0; body.grounded = true; if (body.visY !== undefined && body.visY < t - 3) body.visY = t; }
  }
  for (let k = 0; k < steps; k++) {
    v.y -= GRAVITY * (G.grav || 1) * sdt;
    if (v.y < -40) v.y = -40;
    const ox = p.x, oz = p.z;
    p.x += v.x * sdt; p.z += v.z * sdt; p.y += v.y * sdt;
    if (TERRAIN.list.length) climb(body, ox, oz);
    pushOut(body, list, skipTag);
    ground(body, list, skipTag);
  }
}

// hills: NPCs walk up to about 46 degrees (MAX_SLOPE); a body may set climbMax to scramble up
// steeper banks (the player does, about 70 degrees). Steeper than that stops you like a wall,
// sliding along it.
export const MAX_SLOPE = 1.05;
function climb(body, ox, oz) {
  const p = body.pos, y = p.y, mx = body.climbMax || MAX_SLOPE;
  const ok = (x, z) => terrainAt(x, z, y) <= y + Math.hypot(x - ox, z - oz) * mx + 0.04;
  if (ok(p.x, p.z)) return;
  const nx = p.x, nz = p.z;
  if (Math.abs(nx - ox) > 1e-5 && ok(nx, oz)) { p.z = oz; body.vel.z *= 0.3; }
  else if (Math.abs(nz - oz) > 1e-5 && ok(ox, nz)) { p.x = ox; body.vel.x *= 0.3; }
  else { p.x = ox; p.z = oz; body.vel.x = 0; body.vel.z = 0; }
}

function pushOut(body, list, skipTag) {
  const p = body.pos, v = body.vel, r = body.r;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (skipTag && c.tag === skipTag) continue;
    if (c.tag === 'bound' && body.noBound) continue;
    const dx = p.x - c.x, dz = p.z - c.z;
    if (Math.abs(dx) > c.br + r || Math.abs(dz) > c.br + r) continue;
    if (p.y >= c.y1 - 0.02 || p.y + body.h <= c.y0) continue;
    if (c.y1 - p.y <= STEP && (body.grounded || v.y <= 0)) continue; // step up handled by ground()
    if (c.t === 1) {
      const d = Math.hypot(dx, dz), m = c.r + r;
      if (d < m && d > 1e-6) {
        const nx = dx / d, nz = dz / d, push = m - d;
        p.x += nx * push; p.z += nz * push;
        if (body.wallSense && c.y1 > p.y + 1.2 && c.r > 0.7) body.wallHit = { nx, nz, c };
        const vn = v.x * nx + v.z * nz; if (vn < 0) { v.x -= vn * nx; v.z -= vn * nz; }
      }
    } else {
      const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c;
      const qx = lx < -c.hx ? -c.hx : lx > c.hx ? c.hx : lx;
      const qz = lz < -c.hz ? -c.hz : lz > c.hz ? c.hz : lz;
      let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez), nx, nz, push;
      if (d > 1e-6) {
        if (d >= r) continue;
        nx = ex / d; nz = ez / d; push = r - d;
      } else {
        // centre inside the box: leave by the nearest face
        const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz);
        if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; push = px + r; } else { nx = 0; nz = Math.sign(lz) || 1; push = pz + r; }
      }
      // back to world
      const wx = nx * c.c + nz * c.s, wz = -nx * c.s + nz * c.c;
      p.x += wx * push; p.z += wz * push;
      if (body.wallSense && c.y1 > p.y + 1.2 && (c.hx > 0.6 || c.hz > 0.6)) body.wallHit = { nx: wx, nz: wz, c };
      const vn = v.x * wx + v.z * wz; if (vn < 0) { v.x -= vn * wx; v.z -= vn * wz; }
    }
  }
}

function inside(c, x, z, m) {
  const dx = x - c.x, dz = z - c.z;
  if (c.t === 1) return dx * dx + dz * dz < (c.r + m) * (c.r + m);
  const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c;
  return Math.abs(lx) < c.hx + m && Math.abs(lz) < c.hz + m;
}

// the collider last found under a body (moving belts carry what stands on them)
let groundCol = null;
export function groundHeight(x, y, z, r, all = G.colliders, skipTag = null) {
  let g = 0; groundCol = null;
  if (TERRAIN.list.length) { const t = terrainAt(x, z, y); if (t > 0 && t <= y + 3) g = t; }
  const list = all === bufA ? all : nearCols(all, x - r - 0.5, z - r - 0.5, x + r + 0.5, z + r + 0.5, bufB);
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (skipTag && c.tag === skipTag) continue;
    if (c.y1 <= g || c.y1 > y + STEP + 0.01) continue;
    if (Math.abs(x - c.x) > c.br + r || Math.abs(z - c.z) > c.br + r) continue;
    if (inside(c, x, z, r * 0.45)) { g = c.y1; groundCol = c; }
  }
  return g;
}

function ground(body, list, skipTag) {
  const p = body.pos, v = body.vel;
  const g = groundHeight(p.x, p.y, p.z, body.r, list, skipTag);
  body.groundY = g; body.groundC = groundCol;
  if (p.y <= g) {
    if (v.y <= 0 || g - p.y < STEP) {
      if (!body.grounded && v.y < -2) body.landV = v.y;
      p.y = g; if (v.y < 0) v.y = 0; body.grounded = true;
    }
  } else if (body.grounded && v.y <= 0 && p.y - g < 0.42) {
    p.y = g; v.y = 0; // stick to stairs going down
  } else {
    body.grounded = false;
  }
  // ceiling
  if (v.y > 0) {
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (skipTag && c.tag === skipTag) continue;
      if (c.y0 > p.y + 0.5 && c.y0 < p.y + body.h && inside(c, p.x, p.z, 0)) { p.y = c.y0 - body.h; v.y = 0; }
    }
  }
}

// ray (origin o, unit dir d, max len) vs colliders: returns hit distance
export function rayCast(ox, oy, oz, dx, dy, dz, maxLen, all = G.colliders, skipTag = null) {
  let best = maxLen;
  const ex = ox + dx * maxLen, ez = oz + dz * maxLen;
  const list = nearCols(all, Math.min(ox, ex) - 0.5, Math.min(oz, ez) - 0.5, Math.max(ox, ex) + 0.5, Math.max(oz, ez) + 0.5, bufC);
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if ((skipTag && c.tag === skipTag) || c.tag === 'bound') continue;
    if (c.y1 - c.y0 < 0.4) continue;
    let tmin = 0, tmax = best;
    if (c.t === 0) {
      const lx = (ox - c.x) * c.c - (oz - c.z) * c.s, lz = (ox - c.x) * c.s + (oz - c.z) * c.c;
      const ldx = dx * c.c - dz * c.s, ldz = dx * c.s + dz * c.c;
      const sl = [[lx, ldx, c.hx], [lz, ldz, c.hz]];
      let ok = true;
      for (const [o, d, h] of sl) {
        if (Math.abs(d) < 1e-8) { if (Math.abs(o) > h) { ok = false; break; } }
        else { let t1 = (-h - o) / d, t2 = (h - o) / d; if (t1 > t2) [t1, t2] = [t2, t1]; tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) { ok = false; break; } }
      }
      if (!ok) continue;
    } else {
      const fx = ox - c.x, fz = oz - c.z;
      const a = dx * dx + dz * dz; if (a < 1e-8) continue;
      const b = 2 * (fx * dx + fz * dz), cc = fx * fx + fz * fz - c.r * c.r, disc = b * b - 4 * a * cc;
      if (disc < 0) continue;
      const sq = Math.sqrt(disc); tmin = Math.max(tmin, (-b - sq) / (2 * a)); tmax = Math.min(tmax, (-b + sq) / (2 * a));
      if (tmin > tmax) continue;
    }
    // vertical slab
    if (Math.abs(dy) < 1e-8) { if (oy < c.y0 || oy > c.y1) continue; }
    else { let t1 = (c.y0 - oy) / dy, t2 = (c.y1 - oy) / dy; if (t1 > t2) [t1, t2] = [t2, t1]; tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) continue; }
    if (tmin > 0.05 && tmin < best) best = tmin;
  }
  return best;
}

// horizontal distance from (x,z) to the nearest solid at body height (negative = inside one)
export function clearance(x, y, z, all = G.colliders, maxD = 3) {
  let best = maxD;
  const list = nearCols(all, x - maxD - 0.5, z - maxD - 0.5, x + maxD + 0.5, z + maxD + 0.5, bufC);
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.y1 <= y + STEP || c.y0 >= y + 1.75 || c.tag === 'bound') continue;
    const dx = x - c.x, dz = z - c.z;
    if (Math.abs(dx) > c.br + best || Math.abs(dz) > c.br + best) continue;
    let d;
    if (c.t === 1) d = Math.hypot(dx, dz) - c.r;
    else {
      const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c;
      const ex = Math.abs(lx) - c.hx, ez = Math.abs(lz) - c.hz;
      d = ex > 0 || ez > 0 ? Math.hypot(Math.max(ex, 0), Math.max(ez, 0)) : Math.max(ex, ez);
    }
    if (d < best) best = d;
  }
  return best;
}
// how far a worker must stand from what they work on so the pose (leaning, crouching) stays clear of it
export const STAND_OFF = { phone: 0.4, weld: 0.8, crouch: 0.78, sample: 0.78, clean: 0.64, spray: 0.62, hammer: 0.64, wrench: 0.56, drill: 0.56, valve: 0.56, panel: 0.5, type: 0.5, inspect: 0.46 };
// a standing spot looking at (lx,lz), on the side of (px,pz), with the needed clearance; null if (px,pz) is fine
export function standSpot(lx, lz, px, pz, y, need, list = G.colliders) {
  if (clearance(px, y, pz, list) >= need - 0.02) return null;
  let dx = px - lx, dz = pz - lz;
  const d = Math.hypot(dx, dz);
  if (d < 0.05) return null;
  dx /= d; dz /= d;
  // walk outward from the target along the line through the worker, then try small side angles
  for (const turn of [0, 0.35, -0.35, 0.7, -0.7]) {
    const c = Math.cos(turn), s = Math.sin(turn), ux = dx * c - dz * s, uz = dx * s + dz * c;
    for (let k = Math.max(0, d - 0.6); k < d + 1.4; k += 0.04) {
      const x = lx + ux * k, z = lz + uz * k;
      if (clearance(x, y, z, list) >= need) return { x, z };
    }
  }
  return null;
}

// is the point free of colliders (used to place things)
export function isFree(x, z, m = 1, list = G.colliders) {
  for (const c of list) if (c.y1 > 0.15 && inside(c, x, z, m)) return false;
  return true;
}

// lowest underside of anything above height y at (x,z): ceilings, slabs, stairs overhead
export function ceilingAbove(x, y, z, all = G.colliders, m = 0.25) {
  let top = Infinity;
  const list = nearCols(all, x - m - 0.5, z - m - 0.5, x + m + 0.5, z + m + 0.5, bufC);
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.dyn || c.tag === 'bound' || c.tag === 'veh' || c.y0 <= y || c.y0 >= top) continue;
    if (inside(c, x, z, m)) top = c.y0;
  }
  return top;
}
