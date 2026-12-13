// Static collision world: yaw-rotated boxes and vertical cylinders in a spatial hash.
// Boxes double as walkable surfaces (their tops) — stairs, piers, decks, floors.
const CELL = 12;
let stamp = 1;

export class Colliders {
  constructor() { this.map = new Map(); this.all = new Set(); }
  clear() { this.map.clear(); this.all.clear(); }
  // c: {type:'box', x,y,z,w,h,d,rot} or {type:'cyl', x,y,z,r,h}; y = box centre / cylinder bottom
  add(c, tag = null) {
    const o = { ...c, tag, enabled: c.enabled !== false, _s: 0 };
    if (o.type === 'box') {
      o.hw = o.w / 2; o.hd = o.d / 2; o.rot = o.rot || 0; o.c = Math.cos(o.rot); o.s = Math.sin(o.rot);
      o.y0 = o.y - o.h / 2; o.y1 = o.y + o.h / 2; o.rad = Math.hypot(o.hw, o.hd);
    } else { o.y0 = o.y; o.y1 = o.y + o.h; o.rad = o.r; }
    const x0 = Math.floor((o.x - o.rad) / CELL), x1 = Math.floor((o.x + o.rad) / CELL);
    const z0 = Math.floor((o.z - o.rad) / CELL), z1 = Math.floor((o.z + o.rad) / CELL);
    o._cells = [];
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const k = i * 100003 + j; let l = this.map.get(k); if (!l) this.map.set(k, l = []); l.push(o); o._cells.push(k);
    }
    this.all.add(o); return o;
  }
  // add a list of local colliders transformed by a placement (x,y,z,yaw)
  addLocal(list, px, py, pz, yaw = 0, tag = null) {
    const c = Math.cos(yaw), s = Math.sin(yaw); const out = [];
    for (const l of list || []) {
      const wx = px + l.x * c + l.z * s, wz = pz - l.x * s + l.z * c;
      out.push(this.add({ ...l, x: wx, y: py + (l.y || 0), z: wz, rot: (l.rot || 0) + yaw }, tag));
    }
    return out;
  }
  remove(o) { if (!o || !this.all.has(o)) return; for (const k of o._cells) { const l = this.map.get(k); if (l) { const i = l.indexOf(o); if (i >= 0) l.splice(i, 1); } } this.all.delete(o); }
  removeTag(tag) { for (const o of [...this.all]) if (o.tag === tag) this.remove(o); }
  byId(id) { for (const o of this.all) if (o.id === id) return o; return null; }
  setEnabled(id, on) { for (const o of this.all) if (o.id === id) o.enabled = on; }
  query(x, z, r, out = []) {
    out.length = 0; const s = ++stamp;
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const l = this.map.get(i * 100003 + j); if (!l) continue;
      for (const o of l) { if (o._s === s || !o.enabled) continue; o._s = s; const dx = o.x - x, dz = o.z - z, rr = o.rad + r; if (dx * dx + dz * dz < rr * rr) out.push(o); }
    }
    return out;
  }
  // closest point info in the XZ plane: returns penetration vector for a circle (x,z,r) or null
  static circle(o, x, z, r) {
    if (o.type === 'cyl') {
      const dx = x - o.x, dz = z - o.z; const d = Math.hypot(dx, dz); const pen = o.r + r - d;
      if (pen <= 0) return null; if (d < 1e-5) return { x: pen, z: 0, pen };
      return { x: (dx / d) * pen, z: (dz / d) * pen, pen };
    }
    const dx = x - o.x, dz = z - o.z;
    const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
    const cx = Math.max(-o.hw, Math.min(o.hw, lx)), cz = Math.max(-o.hd, Math.min(o.hd, lz));
    let px = lx - cx, pz = lz - cz; let d = Math.hypot(px, pz);
    let nx, nz, pen;
    if (d > 1e-5) { pen = r - d; if (pen <= 0) return null; nx = px / d; nz = pz / d; }
    else { // inside: push along the shallow axis
      const ex = o.hw - Math.abs(lx), ez = o.hd - Math.abs(lz);
      if (ex < ez) { nx = Math.sign(lx) || 1; nz = 0; pen = ex + r; } else { nx = 0; nz = Math.sign(lz) || 1; pen = ez + r; }
    }
    // back to world
    const wx = nx * o.c + nz * o.s, wz = -nx * o.s + nz * o.c;
    return { x: wx * pen, z: wz * pen, pen };
  }
  inside2D(o, x, z, pad = 0) {
    if (o.type === 'cyl') return Math.hypot(x - o.x, z - o.z) < o.r + pad;
    const dx = x - o.x, dz = z - o.z; const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
    return Math.abs(lx) < o.hw + pad && Math.abs(lz) < o.hd + pad;
  }
  // highest walkable top under (x,z) not above maxY (feet + step); returns -Infinity if none
  groundAt(x, z, maxY, r = 0.2) {
    let best = -Infinity; const list = this.query(x, z, r, this._q || (this._q = []));
    for (const o of list) { if (o.y1 > maxY || o.y1 <= best || o.noWalk) continue; if (this.inside2D(o, x, z, r * 0.5)) best = o.y1; }
    return best;
  }
  // lowest ceiling above y (for jumping under things)
  ceilingAt(x, z, y, r = 0.3) {
    let best = Infinity; const list = this.query(x, z, r, this._q || (this._q = []));
    for (const o of list) { if (o.y0 < y || o.y0 >= best) continue; if (this.inside2D(o, x, z, 0)) best = o.y0; }
    return best;
  }
  // push a vertical capsule (feet y, height h) out of solid colliders; returns true if touched a wall
  push(pos, r, h, step) {
    let hit = false; const list = this.query(pos.x, pos.z, r + 0.5, this._p || (this._p = []));
    for (let it = 0; it < 2; it++) for (const o of list) {
      if (o.y1 <= pos.y + step || o.y0 >= pos.y + h) continue; // walkable / above head
      const p = Colliders.circle(o, pos.x, pos.z, r); if (!p) continue;
      pos.x += p.x; pos.z += p.z; hit = o;
    }
    return hit;
  }
  // ship blocking: any collider crossing the waterline at (x,z) within radius
  shipBlock(x, z, r) {
    const list = this.query(x, z, r, this._s || (this._s = []));
    for (const o of list) { if (o.y0 > 0.6 || o.y1 < -0.5 || o.noShip) continue; if (Colliders.circle(o, x, z, r)) return o; }
    return null;
  }
}
