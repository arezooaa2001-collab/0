import { THREE, G } from './core.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M } from './materials.js';

// ---------- static batching: merge everything sharing a material into one draw call ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const cylCache = {};
const shared = (g) => { g.userData.shared = true; return g; };
export const GEO = {
  box: shared(new THREE.BoxGeometry(1, 1, 1)),
  cyl: (seg = 16) => cylCache[seg] || (cylCache[seg] = shared(new THREE.CylinderGeometry(1, 1, 1, seg, 1))),
  sph: shared(new THREE.SphereGeometry(1, 16, 12)),
  plane: shared(new THREE.PlaneGeometry(1, 1)),
};

export function worldUV(g, tile) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  if (!uv) return;
  const tu = tile[0], tv = tile[1];
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (ay >= ax && ay >= az) uv.setXY(i, x / tu, z / tv);
    else if (ax >= az) uv.setXY(i, z / tu, y / tv);
    else uv.setXY(i, x / tu, y / tv);
  }
  uv.needsUpdate = true;
}

export class Batch {
  constructor() { this.groups = new Map(); }
  add(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, opt) {
    const g = geo.clone();
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    this.addGeo(g, mat, opt);
    return g;
  }
  addMatrix(geo, mat, matrix, opt) {
    const g = geo.clone(); g.applyMatrix4(matrix); this.addGeo(g, mat, opt); return g;
  }
  addGeo(g, mat, opt) {
    if (mat.userData.tile) worldUV(g, mat.userData.tile);
    const cast = !(opt && opt.cast === false);
    const key = mat.uuid + (cast ? 'c' : 'n');
    let e = this.groups.get(key);
    if (!e) { e = { mat, cast, geos: [] }; this.groups.set(key, e); }
    // drop any extra attributes so merges stay compatible
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    e.geos.push(g);
  }
  build(parent) {
    const out = [];
    for (const e of this.groups.values()) {
      let geos = e.geos;
      if (geos.some((g) => !g.index)) geos = geos.map((g) => (g.index ? g.toNonIndexed() : g));
      const merged = mergeGeometries(geos, false);
      for (const g of e.geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, e.mat);
      mesh.castShadow = e.cast; mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      parent.add(mesh); out.push(mesh);
    }
    this.groups.clear();
    return out;
  }
}

// ---------- colliders ----------
// box: centre (x,z), half extents (hx,hz), yaw ry, vertical span y0..y1
export function colBox(x, z, hx, hz, y0, y1, ry = 0, list = G.colliders, tag) {
  const c = { t: 0, x, z, hx, hz, y0, y1, ry, c: Math.cos(ry), s: Math.sin(ry), tag };
  c.br = Math.hypot(hx, hz);
  list.push(c); return c;
}
export function colCyl(x, z, r, y0, y1, list = G.colliders, tag) {
  const c = { t: 1, x, z, r, y0, y1, br: r, tag };
  list.push(c); return c;
}

// ---------- primitive helpers (y = base height) ----------
export function box(B, mat, w, h, d, x, y, z, ry = 0, opt) {
  B.add(GEO.box, mat, x, y + h / 2, z, 0, ry, 0, w, h, d, opt);
  if (opt && opt.col) colBox(x, z, w / 2, d / 2, y, y + h, ry);
  // wide thin slabs up high are roofs: under one you are indoors (the hall lights light you at night)
  if (h <= 0.8 && y >= 2.6 && w * d >= 40 && G.roofs) G.roofs.push({ x, z, hx: w / 2, hz: d / 2, c: Math.cos(ry), s: Math.sin(ry), y });
}
export function boxR(B, mat, w, h, d, x, y, z, rx, ry, rz, opt) {
  B.add(GEO.box, mat, x, y, z, rx, ry, rz, w, h, d, opt);
}
export function cyl(B, mat, r, h, x, y, z, seg = 16, opt) {
  B.add(GEO.cyl(seg), mat, x, y + h / 2, z, 0, 0, 0, r, h, r, opt);
  if (opt && opt.col) colCyl(x, z, r, y, y + h);
}
export function cone(B, mat, r0, r1, h, x, y, z, seg = 16, opt) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, opt && opt.open);
  B.add(g, mat, x, y + h / 2, z, 0, 0, 0, 1, 1, 1, opt); g.dispose();
}
export function sphere(B, mat, r, x, y, z, opt) { B.add(GEO.sph, mat, x, y, z, 0, 0, 0, r, r, r, opt); }

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
export function pipe(B, mat, ax, ay, az, bx, by, bz, r, seg = 10, opt) {
  _a.set(ax, ay, az); _b.set(bx, by, bz); _d.subVectors(_b, _a);
  const len = _d.length(); if (len < 1e-4) return;
  _d.normalize();
  _q.setFromUnitVectors(_up, _d);
  _p.addVectors(_a, _b).multiplyScalar(0.5);
  _s.set(r, len, r);
  _m.compose(_p, _q, _s);
  B.addMatrix(GEO.cyl(seg), mat, _m, opt);
}
// polyline pipe with elbow spheres
export function pipeLine(B, mat, pts, r, seg = 10, opt) {
  for (let i = 0; i < pts.length - 1; i++) pipe(B, mat, ...pts[i], ...pts[i + 1], r, seg, opt);
  for (let i = 1; i < pts.length - 1; i++) sphere(B, mat, r * 1.08, ...pts[i], opt);
}
// guard railing along a segment
export function railing(B, x0, z0, x1, z1, y, h = 1.05, mat = M.steel) {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 1.5));
  for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; pipe(B, mat, x, y, z, x, y + h, z, 0.025, 6); }
  pipe(B, mat, x0, y + h, z0, x1, y + h, z1, 0.03, 6);
  pipe(B, mat, x0, y + h * 0.5, z0, x1, y + h * 0.5, z1, 0.02, 6);
}
// stairs going up along direction ry, from (x,z) base: returns top position
export function stairs(B, x, z, ry, width, height, mat = M.plate, rail = true) {
  const steps = Math.ceil(height / 0.22), rise = height / steps, run = 0.3;
  const c = Math.cos(ry), s = Math.sin(ry);
  for (let i = 0; i < steps; i++) {
    const f = i * run + run / 2; // forward distance
    const px = x + s * f, pz = z + c * f, top = rise * (i + 1);
    box(B, mat, width, 0.06, run, px, top - 0.06, pz, ry);
    colBox(px, pz, width / 2, run / 2, 0, top, ry);
  }
  // stringers
  const L = steps * run;
  const ex = x + s * L, ez = z + c * L;
  for (const side of [-1, 1]) {
    const ox = c * side * width / 2, oz = -s * side * width / 2;
    pipe(B, M.darkSteel, x + ox, 0.05, z + oz, ex + ox, height, ez + oz, 0.05, 6);
    if (rail) {
      pipe(B, M.steel, x + ox, 1.0, z + oz, ex + ox, height + 1.0, ez + oz, 0.03, 6);
      pipe(B, M.steel, x + ox, 0.05, z + oz, x + ox, 1.0, z + oz, 0.025, 6);
      pipe(B, M.steel, ex + ox, height, ez + oz, ex + ox, height + 1.0, ez + oz, 0.025, 6);
    }
  }
  return { x: ex, z: ez, y: height };
}
// raised platform with railing, collider and legs
export function platform(B, x, z, w, d, y, opt = {}) {
  box(B, M.plate, w, 0.12, d, x, y - 0.12, z);
  colBox(x, z, w / 2, d / 2, y - 0.3, y);
  for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pipe(B, M.darkSteel, x + lx * (w / 2 - 0.1), 0, z + lz * (d / 2 - 0.1), x + lx * (w / 2 - 0.1), y - 0.12, z + lz * (d / 2 - 0.1), 0.07, 8);
  const gap = opt.gap; // side without railing: 'n','s','e','w'
  if (gap !== 'n') railing(B, x - w / 2, z + d / 2, x + w / 2, z + d / 2, y);
  if (gap !== 's') railing(B, x - w / 2, z - d / 2, x + w / 2, z - d / 2, y);
  if (gap !== 'e') railing(B, x + w / 2, z - d / 2, x + w / 2, z + d / 2, y);
  if (gap !== 'w') railing(B, x - w / 2, z - d / 2, x - w / 2, z + d / 2, y);
}

// lattice tower (transmission pylon)
export function pylon(B, x, z, h, ry = 0, mat = M.steel) {
  const base = h * 0.13, top = h * 0.04;
  const c = Math.cos(ry), s = Math.sin(ry);
  const P = (lx, ly, lz) => [x + lx * c + lz * s, ly, z - lx * s + lz * c];
  const levels = 6;
  const corner = (k, t) => { const w = base + (top - base) * t; return [(k & 1 ? 1 : -1) * w, (k & 2 ? 1 : -1) * w]; };
  for (let k = 0; k < 4; k++) {
    const [a0, b0] = corner(k, 0), [a1, b1] = corner(k, 0.92);
    pipe(B, mat, ...P(a0, 0, b0), ...P(a1, h * 0.92, b1), 0.07, 5);
  }
  for (let l = 0; l < levels; l++) {
    const t0 = l / levels * 0.92, t1 = (l + 1) / levels * 0.92;
    const ring = [0, 1, 3, 2, 0];
    for (let r = 0; r < 4; r++) {
      const [a0, b0] = corner(ring[r], t0), [a1, b1] = corner(ring[r + 1], t1), [a2, b2] = corner(ring[r + 1], t0), [a3, b3] = corner(ring[r], t1);
      pipe(B, mat, ...P(a0, h * t0, b0), ...P(a1, h * t1, b1), 0.025, 4);
      pipe(B, mat, ...P(a2, h * t0, b2), ...P(a3, h * t1, b3), 0.025, 4);
      const [c0, d0] = corner(ring[r], t1), [c1, d1] = corner(ring[r + 1], t1);
      pipe(B, mat, ...P(c0, h * t1, d0), ...P(c1, h * t1, d1), 0.03, 4);
    }
  }
  // cross arms
  const arms = [h * 0.72, h * 0.86];
  const tips = [];
  for (const ay of arms) {
    const span = ay === arms[0] ? h * 0.32 : h * 0.24;
    pipe(B, mat, ...P(-span, ay, 0), ...P(span, ay, 0), 0.06, 5);
    pipe(B, mat, ...P(-span, ay, 0), ...P(0, ay + h * 0.06, 0), 0.03, 4);
    pipe(B, mat, ...P(span, ay, 0), ...P(0, ay + h * 0.06, 0), 0.03, 4);
    for (const sx of [-1, 1]) {
      const tp = P(sx * span * 0.92, ay, 0);
      cyl(B, M.glassDark, 0.07, 0.7, tp[0], ay - 0.7, tp[2], 8);
      tips.push([tp[0], ay - 0.7, tp[2]]);
    }
  }
  pipe(B, mat, ...P(0, h * 0.92, 0), ...P(0, h, 0), 0.05, 5);
  colBox(x, z, base, base, 0, 3, ry);
  return tips;
}

// sagging cable between two points
export function cable(B, a, b, sag = 2, mat = M.black, r = 0.025) {
  const n = 10; let prev = a;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t];
    pipe(B, mat, ...prev, ...p, r, 4, { cast: false });
    prev = p;
  }
}

// low poly tree
export function tree(B, x, z, s = 1) {
  cyl(B, M.bark, 0.14 * s, 2.2 * s, x, 0, z, 7);
  const g = new THREE.IcosahedronGeometry(1, 1);
  B.add(g, M.leaf, x, 2.8 * s, z, 0, Math.random() * 6, 0, 1.5 * s, 1.3 * s, 1.5 * s);
  B.add(g, M.leaf2, x + 0.5 * s, 3.5 * s, z - 0.3 * s, 0, Math.random() * 6, 0, 1.0 * s, 0.9 * s, 1.0 * s);
  B.add(g, M.leaf, x - 0.4 * s, 3.9 * s, z + 0.3 * s, 0, 0, 0, 0.8 * s, 0.8 * s, 0.8 * s);
  g.dispose();
  colCyl(x, z, 0.25 * s, 0, 3);
}

export function crate(B, x, y, z, s = 0.6, ry = 0) {
  box(B, M.wood, s, s, s, x, y, z, ry);
}
export function pallet(B, x, z, ry = 0) {
  box(B, M.wood, 1.2, 0.14, 1.0, x, 0, z, ry, { cast: false });
}
export function barrel(B, x, y, z, mat) {
  cyl(B, mat, 0.3, 0.88, x, y, z, 14);
  cyl(B, M.darkSteel, 0.305, 0.04, x, y + 0.28, z, 14);
  cyl(B, M.darkSteel, 0.305, 0.04, x, y + 0.58, z, 14);
}

// shipping container with corrugation + doors
export function container(B, mat, x, y, z, ry = 0, len = 6.06) {
  const w = 2.44, h = 2.59;
  box(B, mat, len, h, w, x, y, z, ry);
  const c = Math.cos(ry), s = Math.sin(ry);
  // end frames
  for (const e of [-1, 1]) {
    const ex = x + c * e * len / 2, ez = z - s * e * len / 2;
    box(B, M.darkSteel, 0.08, h + 0.02, w + 0.04, ex, y - 0.01, ez, ry);
    for (const k of [-0.5, 0.5]) {
      const lx = ex + s * k * 0.3, lz = ez + c * k * 0.3;
      if (e === 1) pipe(B, M.steel, lx, y + 0.15, lz, lx, y + h - 0.15, lz, 0.025, 6);
    }
  }
  colBox(x, z, len / 2, w / 2, y, y + h, ry);
}

// fence line with posts and chain link panels
export function fence(B, x0, z0, x1, z1, h = 2.4) {
  const len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.5) return;
  const ry = Math.atan2(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / 3));
  for (let i = 0; i <= n; i++) { const t = i / n; cyl(B, M.steel, 0.045, h + 0.2, x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t, 6); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  B.add(new THREE.PlaneGeometry(1, 1), M.chain, cx, h / 2, cz, 0, ry + Math.PI / 2, 0, len, h, 1, { cast: false });
  pipe(B, M.steel, x0, h, z0, x1, h, z1, 0.03, 6);
  // barbed wire strands
  pipe(B, M.darkSteel, x0, h + 0.18, z0, x1, h + 0.18, z1, 0.008, 3, { cast: false });
  colBox(cx, cz, 0.08, len / 2, 0, h + 0.3, ry);
}

// street lamp: returns head position for glow sprites
export function lamp(B, x, z, ry = 0, h = 7) {
  cyl(B, M.darkSteel, 0.09, h, x, 0, z, 8);
  cyl(B, M.concreteDark, 0.25, 0.4, x, 0, z, 8);
  const c = Math.cos(ry), s = Math.sin(ry);
  const hx = x + s * 1.4, hz = z + c * 1.4;
  pipe(B, M.darkSteel, x, h - 0.1, z, hx, h + 0.15, hz, 0.05, 6);
  box(B, M.darkSteel, 0.35, 0.12, 0.7, hx, h + 0.05, hz, ry);
  box(B, M.lamp, 0.28, 0.04, 0.6, hx, h + 0.01, hz, ry, { cast: false });
  colCyl(x, z, 0.2, 0, h);
  return [hx, h - 0.1, hz];
}

export function addGlow(group, x, y, z, s = 3, color) {
  const mat = color ? M.glowSprite.clone() : M.glowSprite;
  if (color) mat.color.set(color);
  const sp = new THREE.Sprite(mat); sp.position.set(x, y, z); sp.scale.set(s, s, s);
  sp.renderOrder = 5;
  group.add(sp); return sp;
}

// generic building: facade material on walls, concrete roof slab, parapet
export function building(B, x, z, w, d, h, wallMat, ry = 0, roofMat = M.concreteDark) {
  box(B, wallMat, w, h, d, x, 0, z, ry, { col: true });
  box(B, roofMat, w + 0.3, 0.35, d + 0.3, x, h, z, ry);
}
