// AABB spatial hash + kinematic body movement with substeps
import { G } from './ctx.js';

export class CollisionWorld {
  constructor(cell = 40) { this.cell = cell; this.map = new Map(); this.stamp = 0; this.count = 0; }
  key(i, j) { return i * 73856093 ^ j * 19349663; }
  add(b) {
    // b: {min:[x,y,z], max:[x,y,z], tag?, ref?}
    const c = this.cell; b._cells = [];
    for (let i = Math.floor(b.min[0] / c); i <= Math.floor(b.max[0] / c); i++)
      for (let j = Math.floor(b.min[2] / c); j <= Math.floor(b.max[2] / c); j++) {
        const k = this.key(i, j); let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(b); b._cells.push(k);
      }
    b._s = 0; this.count++; return b;
  }
  remove(b) { if (!b || !b._cells) return; for (const k of b._cells) { const a = this.map.get(k); if (a) { const i = a.indexOf(b); if (i >= 0) a.splice(i, 1); } } b._cells = null; this.count--; }
  clear() { this.map.clear(); this.count = 0; }
  query(x0, y0, z0, x1, y1, z1, out) {
    out.length = 0; const c = this.cell, s = ++this.stamp;
    const i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(z0 / c), j1 = Math.floor(z1 / c);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) return out;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = this.map.get(this.key(i, j)); if (!a) continue;
      for (const b of a) { if (b._s === s) continue; b._s = s; if (b.max[0] > x0 && b.min[0] < x1 && b.max[1] > y0 && b.min[1] < y1 && b.max[2] > z0 && b.min[2] < z1) out.push(b); }
    }
    return out;
  }
  /** ray vs boxes; returns distance or Infinity */
  raycast(o, d, maxD) {
    const ex = o.x + d.x * maxD, ey = o.y + d.y * maxD, ez = o.z + d.z * maxD;
    const list = this.query(Math.min(o.x, ex) - 0.1, Math.min(o.y, ey) - 0.1, Math.min(o.z, ez) - 0.1, Math.max(o.x, ex) + 0.1, Math.max(o.y, ey) + 0.1, Math.max(o.z, ez) + 0.1, _tmp);
    let best = Infinity;
    for (const b of list) { if (b.noCam) continue; const t = rayBox(o, d, b.min, b.max); if (t >= 0 && t < best) best = t; }
    return best <= maxD ? best : Infinity;
  }
}
const _tmp = [];
export function rayBox(o, d, mn, mx) {
  let t0 = -Infinity, t1 = Infinity;
  const os = [o.x, o.y, o.z], ds = [d.x, d.y, d.z];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(ds[a]) < 1e-9) { if (os[a] < mn[a] || os[a] > mx[a]) return -1; continue; }
    let ta = (mn[a] - os[a]) / ds[a], tb = (mx[a] - os[a]) / ds[a]; if (ta > tb) { const t = ta; ta = tb; tb = t; }
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return -1;
  }
  if (t1 < 0) return -1; return t0 < 0 ? 0 : t0;
}

const boxes = [];
/** body: {pos(Vector3 feet), vel, hw, h, grounded, step, noClip, gravity}  */
export function moveBody(b, dt) {
  const dim = G.dim; if (!dim) return;
  const sp = Math.hypot(b.vel.x, b.vel.y, b.vel.z) * dt;
  const n = Math.min(10, Math.max(1, Math.ceil(sp / Math.max(0.2, b.hw * 0.8))));
  const h = dt / n; b.grounded = false; b.hitWall = false;
  for (let s = 0; s < n; s++) {
    axis(b, 0, b.vel.x * h, dim); axis(b, 2, b.vel.z * h, dim); axis(b, 1, b.vel.y * h, dim);
  }
  const gh = dim.floorAt ? dim.floorAt(b.pos.x, b.pos.z) : dim.heightAt(b.pos.x, b.pos.z);
  if (b.pos.y <= gh + 0.001) { if (b.vel.y <= 0) { b.pos.y = gh; b.vel.y = 0; b.grounded = true; } else b.pos.y = gh; }
}
function axis(b, a, d, dim) {
  if (d === 0) return;
  const p = b.pos; if (a === 0) p.x += d; else if (a === 1) p.y += d; else p.z += d;
  if (b.noClip) return;
  const hw = b.hw, e = 0.001;
  dim.queryBoxes(p.x - hw, p.y + e, p.z - hw, p.x + hw, p.y + b.h, p.z + hw, boxes);
  for (const bx of boxes) {
    if (bx.max[0] <= p.x - hw || bx.min[0] >= p.x + hw || bx.max[2] <= p.z - hw || bx.min[2] >= p.z + hw || bx.max[1] <= p.y || bx.min[1] >= p.y + b.h) continue;
    if (bx.trigger) { bx.trigger(b); continue; }
    if (a === 1) {
      if (d < 0) { p.y = bx.max[1]; b.vel.y = 0; b.grounded = true; } else { p.y = bx.min[1] - b.h - e; if (b.vel.y > 0) b.vel.y = 0; }
    } else {
      const top = bx.max[1] - p.y;
      if (top <= b.step && top > 0 && canStand(b, bx.max[1], dim)) { p.y = bx.max[1]; continue; }
      if (a === 0) { p.x = d > 0 ? bx.min[0] - hw - e : bx.max[0] + hw + e; b.vel.x *= b.bounce || 0; }
      else { p.z = d > 0 ? bx.min[2] - hw - e : bx.max[2] + hw + e; b.vel.z *= b.bounce || 0; }
      b.hitWall = true;
    }
  }
}
const tmp2 = [];
function canStand(b, y, dim) {
  const p = b.pos, hw = b.hw;
  dim.queryBoxes(p.x - hw, y + 0.01, p.z - hw, p.x + hw, y + b.h, p.z + hw, tmp2);
  return tmp2.every(bx => bx.trigger);
}
