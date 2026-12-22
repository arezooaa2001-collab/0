// The living and the grown: mountain ranges carved by ridged noise (drawn and walked on from the
// same grid), trees with real branches and leaf clusters that move in the wind, pines, palms,
// cacti, bushes and boulders, and a carpet of grass blades round the player.
import { THREE, G, PI, rand, seeded } from './core.js';
import { M, paint } from './materials.js';
import { T } from './textures.js';
import { colCyl } from './build.js';
import { addField } from './terrain.js';
import { SU } from './surface.js';
import { QL } from './gfx.js';

const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function hash2(x, y, s) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 144665); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  return lerp(lerp(hash2(xi, yi, s), hash2(xi + 1, yi, s), u), lerp(hash2(xi, yi + 1, s), hash2(xi + 1, yi + 1, s), u), v);
}
// sharp crests between smooth valleys, finer ones growing on the bigger ones
function ridged(x, y, s) {
  let sum = 0, amp = 0.56, w = 1, f = 1;
  for (let o = 0; o < 5; o++) {
    let n = 1 - Math.abs(2 * vnoise(x * f + o * 17.3, y * f - o * 9.1, s + o) - 1); n *= n; n *= w; w = clamp(n * 1.8, 0, 1);
    sum += n * amp; amp *= 0.5; f *= 2.07;
  }
  return sum;
}

// ---------------------------------------------------------------- mountains
// peaks: [x, z, half width, height, stretch, turn]. clear(x, z) -> 0..1 keeps roads and tunnels open
export function mountains(K, peaks, clear, mat, R0, walk = true) {
  const C = 9, N = Math.ceil((2 * R0) / C), n = N + 1, H = new Float32Array(n * n), s = Math.floor(rand(1, 9999)), x0 = -R0, z0 = -R0;
  const P = peaks.map(([x, z, w, h, k, a]) => ({ x, z, w: w * 1.28, h, k, c: Math.cos(a), s: Math.sin(a), r: w * 1.28 }));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * C, z = z0 + j * C;
    let e = 0, e2 = 0;
    // the outline of each mountain wobbles, so no cone shows through
    const wx = (vnoise(x * 0.011, z * 0.011, s + 40) - 0.5) * 70, wz = (vnoise(x * 0.011 + 50, z * 0.011, s + 41) - 0.5) * 70;
    for (const p of P) {
      const dx = x + wx - p.x, dz = z + wz - p.z; if (dx > p.r || dx < -p.r || dz > p.r || dz < -p.r) continue;
      const r = Math.hypot((dx * p.c - dz * p.s) / p.w, (dx * p.s + dz * p.c) / (p.w * p.k)); if (r >= 1) continue;
      const v = p.h * Math.pow(1 - r, 1.35); if (v > e) { e2 = e; e = v; } else if (v > e2) e2 = v;
    }
    if (e <= 0) { H[j * n + i] = -3; continue; }
    const base = e + e2 * 0.3, rg = ridged(x * 0.0068, z * 0.0068, s), c = clear(x, z);
    H[j * n + i] = (base * (0.42 + 0.95 * rg) + (vnoise(x * 0.05, z * 0.05, s + 7) - 0.5) * Math.min(9, base * 0.25)) * c - 3 * (1 - sstep(0, 14, base * c));
  }
  if (walk) addField({ x0, z0, c: C, n, H, r: R0 });
  // only where there is a mountain
  const id = new Int32Array(n * n).fill(-1), pos = [], nor = [], cav = [], idx = [], at = (i, j) => H[clamp(j, 0, N) * n + clamp(i, 0, N)];
  const vert = (i, j) => {
    const k = j * n + i; if (id[k] >= 0) return id[k];
    const h = H[k], gx = (at(i + 1, j) - at(i - 1, j)) / (2 * C), gz = (at(i, j + 1) - at(i, j - 1)) / (2 * C), l = Math.hypot(gx, 1, gz);
    pos.push(x0 + i * C, h, z0 + j * C); nor.push(-gx / l, 1 / l, -gz / l);
    // gullies are darker than crests
    const near = (at(i + 1, j) + at(i - 1, j) + at(i, j + 1) + at(i, j - 1)) / 4 - h, wide = (at(i + 3, j) + at(i - 3, j) + at(i, j + 3) + at(i, j - 3)) / 4 - h;
    cav.push(clamp(near * 0.09 + wide * 0.035, -0.5, 1));
    return (id[k] = pos.length / 3 - 1);
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (Math.max(H[j * n + i], H[j * n + i + 1], H[(j + 1) * n + i], H[(j + 1) * n + i + 1]) < -0.4) continue;
    const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1); idx.push(a, c, b, b, c, d);
  }
  // cut into a few sectors, so what is behind the camera is not drawn
  const sect = Array.from({ length: 8 }, () => []);
  for (let t = 0; t < idx.length; t += 3) { const a = Math.atan2(pos[idx[t] * 3 + 2], pos[idx[t] * 3]); sect[Math.min(7, Math.floor(((a + PI) / (2 * PI)) * 8))].push(idx[t], idx[t + 1], idx[t + 2]); }
  for (const S of sect) {
    if (!S.length) continue;
    const map = new Map(), p = [], q = [], c = [], ix = S.map((v) => { let k = map.get(v); if (k === undefined) { k = map.size; map.set(v, k); p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); q.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); c.push(cav[v]); } return k; });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q, 3)); g.setAttribute('cav', new THREE.Float32BufferAttribute(c, 1)); g.setIndex(ix); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.receiveShadow = false; m.castShadow = false; K.group.add(m);
  }
}

// ---------------------------------------------------------------- plants: parts
const V = (x, y, z) => new THREE.Vector3(x, y, z);
class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  v(p, n, u, v, c = 1) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); if (typeof c === 'number') this.c.push(c, c, c); else this.c.push(c[0], c[1], c[2]); return this.p.length / 3 - 1; }
  // a round limb along points, getting thinner
  tube(pts, rad, seg, rib = 0) {
    let len = 0; const up = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0), d = V(0, 0, 0), base = this.p.length / 3;
    for (let k = 0; k < pts.length; k++) {
      if (k) len += pts[k].distanceTo(pts[k - 1]);
      d.subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]).normalize(); up.set(0, 0, 1); if (Math.abs(d.z) > 0.9) up.set(1, 0, 0);
      a.crossVectors(up, d).normalize(); b.crossVectors(d, a);
      for (let i = 0; i <= seg; i++) { const t = (i / seg) * PI * 2, r = rad[k] * (rib ? 1 - rib * (i % 2) : 1), n = V(0, 0, 0).addScaledVector(a, Math.cos(t)).addScaledVector(b, Math.sin(t)); this.v(pts[k].clone().addScaledVector(n, r), n, i / seg, len * 0.8, rib && i % 2 ? 0.6 : 1); }
    }
    for (let k = 0; k < pts.length - 1; k++) for (let i = 0; i < seg; i++) { const q = base + k * (seg + 1) + i, w = q + seg + 1; this.i.push(q, q + 1, w, q + 1, w + 1, w); }
    return this;
  }
  // a square of leaves: centre, the two half axes, and which way it is lit
  card(o, x, y, n, c = 1, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const q = [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]].map(([s, t, u, w]) => { const p = o.clone().addScaledVector(x, s).addScaledVector(y, t); return this.v(p, n(p), u, w, c); });
    this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g; }
}
const rich = () => (G.quality === 'low' ? 0.5 : G.quality === 'med' ? 0.75 : 1);
let mats = null;
function plantMats() {
  if (mats) return mats;
  const leaf = (map, o = {}) => { const m = new THREE.MeshStandardMaterial(Object.assign({ map, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.78, vertexColors: true }, o)); m.defines = Object.assign(m.defines || {}, { SRF_LEAF: '', SRF_SWAY: '' }); m.userData.noSky = true; m.userData.srf = [o.snow ?? 0.8, 0, 0, 0.5]; return m; };
  const bark = new THREE.MeshStandardMaterial({ map: T.bark, normalMap: T.barkN, roughness: 1, vertexColors: true }); bark.defines = Object.assign(bark.defines || {}, { SRF_SWAY: '' }); bark.userData.noSky = true;
  return (mats = { leaf: leaf(T.leaf), needle: leaf(T.needle), frond: leaf(T.frond), bark, cactus: Object.assign(new THREE.MeshStandardMaterial({ color: 0x5c8f45, roughness: 0.75, vertexColors: true })) });
}
const cache = new Map();
const tpl = (key, make) => { const k = key + rich(); if (!cache.has(k)) cache.set(k, make()); return cache.get(k); };
const rot = new THREE.Matrix4(), tr = new THREE.Matrix4();
function place(B, geo, mat, x, y, z, ry, s, tint, sy = s) {
  if (!geo) return;
  const g = geo.clone(); tr.makeTranslation(x, y, z).multiply(rot.makeRotationY(ry)).scale(V(s, sy, s)); g.applyMatrix4(tr);
  if (tint) { const c = g.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * tint[0], c.getY(i) * tint[1], c.getZ(i) * tint[2]); }
  B.addGeo(g, mat);
}
const bentPath = (R, a, dir, len, n, bend, lift = 0) => { const pts = [a.clone()], d = dir.clone().normalize(), p = a.clone(); for (let i = 1; i <= n; i++) { d.x += (R() - 0.5) * bend; d.z += (R() - 0.5) * bend; d.y += lift + (R() - 0.5) * bend * 0.5; d.normalize(); p.addScaledVector(d, len / n); pts.push(p.clone()); } return pts; };
const taper = (n, a, b) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

// a leafy tree: trunk, boughs, twigs with clusters of leaves lit like one soft crown
function broad(seed) {
  const R = seeded(seed * 71 + 5), wood = new Geo(), lf = new Geo(), q = rich(), c0 = V(0, 3.15, 0), tips = [];
  const trunk = bentPath(R, V(0, -0.1, 0), V(0, 1, 0), 2.5, 5, 0.16); wood.tube(trunk, [0.24, 0.165, 0.14, 0.125, 0.11, 0.085], q < 0.6 ? 6 : 9);
  const nb = 6 + (seed % 2);
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * PI * 2 + R() * 0.7, k = 2 + Math.floor((i / nb) * 3.4), at = trunk[Math.min(k, 5)], up = 0.55 + R() * 0.6 + (i % 3 === 0 ? 0.7 : 0);
    const br = bentPath(R, at, V(Math.cos(a), up, Math.sin(a)), 1.25 + R() * 0.6, 3, 0.35, 0.05); wood.tube(br, taper(3, 0.075, 0.025), 5);
    tips.push([br[3], 0.62], [br[2], 0.5]);
    if (q >= 0.75) for (let t = 0; t < 2; t++) { const b2 = bentPath(R, br[1 + t], V(Math.cos(a + (t ? 1 : -1)), 0.5 + R() * 0.5, Math.sin(a + (t ? 1 : -1))), 0.7, 2, 0.4); wood.tube(b2, [0.035, 0.022, 0.012], 4); tips.push([b2[2], 0.5]); }
  }
  tips.push([trunk[5].clone().add(V(0, 0.75, 0)), 0.7], [trunk[5].clone().add(V(0.3, 0.3, 0.2)), 0.6]);
  const per = Math.max(3, Math.round(6.5 * q)), n = (p) => p.clone().sub(c0).multiply(V(1, 0.9, 1)).normalize().add(V(0, 0.35, 0)).normalize();
  for (const [o, r] of tips) for (let k = 0; k < per; k++) {
    const d = V(R() - 0.5, (R() - 0.42) * 0.9, R() - 0.5).normalize(), p = o.clone().addScaledVector(d, r * (0.35 + 0.65 * R())), sz = 0.36 + R() * 0.2;
    const ax = V(R() - 0.5, (R() - 0.5) * 0.5, R() - 0.5).normalize(), ay = V(R() - 0.5, R() * 0.9 + 0.1, R() - 0.5).cross(ax).normalize();
    // the deeper in the crown, the darker
    const deep = clamp(p.distanceTo(c0) / 1.75, 0, 1), sh = lerp(0.42, 1.06, deep * 0.75 + 0.25 * clamp((p.y - 2) / 2.4, 0, 1)) * (0.88 + R() * 0.24);
    lf.card(p, ax.multiplyScalar(sz), ay.multiplyScalar(sz), n, [sh * (0.92 + R() * 0.2), sh, sh * 0.92]);
  }
  return { wood: wood.geo(), leaf: lf.geo() };
}
function pineT(seed) {
  const R = seeded(seed * 37 + 3), wood = new Geo(), lf = new Geo(), q = rich();
  wood.tube([V(0, -0.1, 0), V(0.02, 1.8, 0), V(0, 3.8, 0.02), V(0, 6.2, 0)], [0.24, 0.17, 0.1, 0.02], q < 0.6 ? 5 : 8);
  const rings = q < 0.6 ? 7 : 11;
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1), y = lerp(1.15, 5.95, Math.pow(t, 0.92)), L = lerp(2.05, 0.3, Math.pow(t, 0.85)), m = Math.max(4, Math.round(lerp(8, 4, t) * (q < 0.6 ? 0.75 : 1)));
    for (let k = 0; k < m; k++) {
      const a = (k / m) * PI * 2 + i * 0.9 + R() * 0.4, l = L * (0.85 + R() * 0.3), dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x), drop = lerp(0.42, -0.25, t) + R() * 0.12, w = 0.42 * l + 0.14;
      const o = V(0, y, 0), mid = o.clone().addScaledVector(dir, l * 0.55); mid.y -= drop * l * 0.35; const tip = o.clone().addScaledVector(dir, l); tip.y -= drop * l;
      const nn = (p) => V(p.x, 0, p.z).normalize().add(V(0, 0.75, 0)).normalize(), sh = (0.55 + 0.4 * t) * (0.85 + R() * 0.3);
      // a bough hangs down on both sides of its twig
      for (const e of [-1, 1]) {
        const rows = [[o, 0], [mid, 0.55], [tip, 1]].map(([p, v]) => { const ed = p.clone().addScaledVector(side, e * w); ed.y -= w * 0.45; return [lf.v(p, nn(p.lengthSq() ? p : dir), 0.5, v, sh * lerp(0.55, 1.15, v)), lf.v(ed, nn(ed), e < 0 ? 0 : 1, v, sh * lerp(0.6, 1.15, v))]; });
        for (let r = 0; r < 2; r++) lf.i.push(rows[r][0], rows[r][1], rows[r + 1][0], rows[r][1], rows[r + 1][1], rows[r + 1][0]);
      }
    }
  }
  return { wood: wood.geo(), leaf: lf.geo() };
}
function palmT(seed) {
  const R = seeded(seed * 53 + 9), wood = new Geo(), lf = new Geo(), q = rich(), lean = R() * 6;
  const pts = [], rad = []; for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(V(Math.cos(lean) * 0.95 * t * t, t * 6.1 - 0.1, Math.sin(lean) * 0.95 * t * t)); rad.push((0.25 - 0.1 * t + (i === 0 ? 0.08 : 0)) * (i % 2 ? 1.09 : 0.95)); }
  wood.tube(pts, rad, q < 0.6 ? 6 : 9);
  const top = pts[14], nf = q < 0.6 ? 9 : 15;
  for (let k = 0; k < nf; k++) {
    const a = (k / nf) * PI * 2 + R() * 0.4, dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x), L = 2.5 + R() * 0.5, up0 = k % 3 === 0 ? 1.25 : k % 3 === 1 ? 0.75 : 0.2, S = q < 0.6 ? 4 : 6, rows = [];
    for (let i = 0; i <= S; i++) {
      const t = i / S, p = top.clone().addScaledVector(dir, L * (t - 0.12 * t * t)); p.y += (up0 * t - (1.1 + up0 * 0.95) * t * t) * 1.35; const w = 0.52 * Math.sin(PI * Math.min(1, t * 0.86 + 0.13)), n = V(dir.x * t * 0.7, 1, dir.z * t * 0.7).normalize(), sh = lerp(0.6, 1.08, t) * (0.9 + R() * 0.15);
      const e1 = p.clone().addScaledVector(side, -w), e2 = p.clone().addScaledVector(side, w); e1.y -= w * 0.5; e2.y -= w * 0.5;
      rows.push([lf.v(e1, n.clone().addScaledVector(side, -0.4).normalize(), 0, t, sh), lf.v(p, n, 0.5, t, sh * 1.05), lf.v(e2, n.clone().addScaledVector(side, 0.4).normalize(), 1, t, sh)]);
    }
    for (let i = 0; i < S; i++) for (const e of [0, 1]) lf.i.push(rows[i][e], rows[i][e + 1], rows[i + 1][e], rows[i][e + 1], rows[i + 1][e + 1], rows[i + 1][e]);
  }
  for (let k = 0; k < 5; k++) { const a = k * 1.3, o = top.clone().add(V(Math.cos(a) * 0.2, -0.22, Math.sin(a) * 0.2)); wood.tube([o.clone().add(V(0, 0.16, 0)), o.clone().add(V(0, 0.07, 0)), o, o.clone().add(V(0, -0.1, 0)), o.clone().add(V(0, -0.15, 0))], [0.02, 0.12, 0.15, 0.1, 0.01], 6); }
  return { wood: wood.geo(), leaf: lf.geo(), top: [top.x, top.z] };
}
function bushT(seed) {
  const R = seeded(seed * 91 + 1), lf = new Geo(), n = Math.round(30 * rich()), nn = (p) => V(p.x, p.y + 0.15, p.z).normalize().add(V(0, 0.3, 0)).normalize();
  for (let i = 0; i < n; i++) { const a = R() * 6.28, e = Math.acos(R() * 0.95), r = 0.55 + R() * 0.4, p = V(Math.cos(a) * Math.sin(e) * r, 0.12 + Math.cos(e) * r * 0.85, Math.sin(a) * Math.sin(e) * r), ax = V(R() - 0.5, (R() - 0.5) * 0.4, R() - 0.5).normalize(), ay = V(R() - 0.5, R() + 0.2, R() - 0.5).cross(ax).normalize(), s = 0.34 + R() * 0.14, sh = lerp(0.5, 1.1, clamp(p.y / 0.9, 0, 1)) * (0.9 + R() * 0.2); lf.card(p, ax.multiplyScalar(s), ay.multiplyScalar(s), nn, sh); }
  return { leaf: lf.geo() };
}
function deadT(seed) {
  const R = seeded(seed * 13 + 2), g = new Geo();
  const grow = (a, d, len, r, lvl) => { const pts = bentPath(R, a, d, len, 4, 0.45); g.tube(pts, taper(4, r, r * 0.55), lvl ? 5 : 8); if (lvl >= 3 || (rich() < 0.6 && lvl >= 2)) return; const m = lvl ? 2 : 4; for (let i = 0; i < m; i++) { const b = pts[2 + (i % 3)], t = R() * 6.28, e = pts[4].clone().sub(pts[3]).normalize(); grow(b, e.add(V(Math.cos(t) * 0.9, 0.25, Math.sin(t) * 0.9)), len * (0.45 + R() * 0.2), r * 0.52, lvl + 1); } };
  grow(V(0, -0.1, 0), V(0.08, 1, 0), 2.8, 0.2, 0);
  return { wood: g.geo() };
}
function cactusT(seed) {
  const R = seeded(seed * 29 + 4), g = new Geo(), cap = (pts, rad) => { const a = pts[pts.length - 1], b = pts[pts.length - 2], d = a.clone().sub(b).normalize(), r = rad[rad.length - 1]; for (const [k, s] of [[0.45, 0.86], [0.8, 0.55], [0.98, 0.05]]) { pts.push(a.clone().addScaledVector(d, r * k)); rad.push(r * s); } return [pts, rad]; };
  const limb = (pts, r) => { const [p, q] = cap(pts, pts.map(() => r)); g.tube(p, q, rich() < 0.6 ? 12 : 20, 0.13); };
  limb([V(0, -0.1, 0), V(0, 0.8, 0), V(0, 1.7, 0), V(0, 2.6, 0), V(0, 3.4, 0)], 0.32);
  for (const k of [-1, 1]) { const h = 1.25 + (k > 0 ? 0.55 : 0), t = R() * 0.6; limb([V(k * 0.2, h, 0), V(k * 0.55, h, t * 0.3), V(k * 0.8, h + 0.14, t * 0.4), V(k * 0.88, h + 0.45, t * 0.4), V(k * 0.88, h + 1.15 + R() * 0.4, t * 0.4)], 0.19); }
  const q = g.geo(); q.computeVertexNormals(); return { wood: q };
}
// ---------------------------------------------------------------- plants: planting
let nth = 0;
const tintOf = (h) => { const a = hash2(h, 1, 3), b = hash2(h, 2, 3); return [0.86 + a * 0.4, 0.92 + b * 0.18, 0.8 + a * 0.2]; };
export function tree(B, x, z, s = 1) {
  const m = plantMats(), k = ++nth, t = tpl('broad' + (k % 4), () => broad(k % 4 + 1)), ry = Math.random() * 6.28, sy = s * (0.92 + Math.random() * 0.22);
  place(B, t.wood, m.bark, x, 0, z, ry, s, null, sy); place(B, t.leaf, m.leaf, x, 0, z, ry, s, tintOf(k), sy);
  colCyl(x, z, 0.25 * s, 0, 3);
}
export function pine(B, x, z, s = 1, snow = false) {
  const m = plantMats(), k = ++nth, t = tpl('pine' + (k % 3), () => pineT(k % 3 + 1)), ry = Math.random() * 6.28, q = 0.88 + Math.random() * 0.3;
  place(B, t.wood, m.bark, x, 0, z, ry, s, null, s * q); place(B, t.leaf, m.needle, x, 0, z, ry, s, snow ? [1.25, 1.3, 1.5] : tintOf(k), s * q);
  colCyl(x, z, 0.3 * s, 0, 4 * s);
}
export function palm(B, x, z, s = 1) {
  const m = plantMats(), k = ++nth, t = tpl('palm' + (k % 3), () => palmT(k % 3 + 1)), ry = Math.random() * 6.28;
  place(B, t.wood, m.bark, x, 0, z, ry, s, [1.15, 1.05, 0.9]); place(B, t.leaf, m.frond, x, 0, z, ry, s, tintOf(k)); colCyl(x, z, 0.25 * s, 0, 4);
}
export function bush(B, x, z, s = 1, tint) {
  const m = plantMats(), k = ++nth, t = tpl('bush' + (k % 3), () => bushT(k % 3 + 1)), sc = s * (0.85 + Math.random() * 0.4);
  place(B, t.leaf, m.leaf, x, 0, z, Math.random() * 6.28, sc, tint || tintOf(k), sc * 0.95);
}
export function deadTree(B, x, z, s = 1) { const m = plantMats(), k = ++nth, t = tpl('dead' + (k % 3), () => deadT(k % 3 + 1)); place(B, t.wood, m.bark, x, 0, z, Math.random() * 6.28, s, [0.6, 0.55, 0.52]); colCyl(x, z, 0.22 * s, 0, 3); }
export function cactus(B, x, z, s = 1) { const m = plantMats(), k = ++nth, t = tpl('cact' + (k % 3), () => cactusT(k % 3 + 1)); place(B, t.wood, m.cactus, x, 0, z, Math.random() * 6.28, s); colCyl(x, z, 0.36 * s, 0, 3.4 * s); }
// the shape and materials of one plant, for kits (build mode) and things that are not in a batch
const KIND = { broad: ['broad', broad, 'leaf', 4], pine: ['pine', pineT, 'needle', 3], palm: ['palm', palmT, 'frond', 3], bush: ['bush', bushT, 'leaf', 3] };
export function plantParts(kind, k = 0) { const [n, make, mat, c] = KIND[kind], m = plantMats(), i = k % c, t = tpl(n + i, () => make(i + 1)); return [t.wood && [t.wood, m.bark], t.leaf && [t.leaf, m[mat]]].filter(Boolean); }
export function plantMesh(g, kind, k = 0, s = 1) { for (const [q, m] of plantParts(kind, k)) { q.userData.shared = true; const o = new THREE.Mesh(q, m); o.scale.setScalar(s); o.castShadow = o.receiveShadow = true; g.add(o); } return g; }
// only the leafy crown of a big tree, hung at a height
export function crown(B, x, y, z, s, sy = s) { const m = plantMats(), k = ++nth, t = tpl('broad' + (k % 4), () => broad(k % 4 + 1)); place(B, t.leaf, m.leaf, x, y, z, Math.random() * 6.28, s, tintOf(k), sy); }
// a boulder: a lump pushed in and out by noise
const lump = (k) => { const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, v = V(0, 0, 0); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = vnoise(v.x * 1.4 + 9 * k, v.y * 1.4 + v.z * 1.1 + 5, k), b = vnoise(v.x * 3.3 + v.z * 2, v.y * 3.3 + 3, k + 4); v.multiplyScalar(0.74 + a * 0.42 + b * 0.14); if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.2; p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return { wood: g }; };
export function boulder(B, mat, x, y, z, sx, sy = sx, sz = sx) { const k = ++nth % 4; B.add(tpl('lump' + k, () => lump(k + 1)).wood, mat, x, y, z, 0, Math.random() * 6.28, 0, sx, sy, sz); }

// ---------------------------------------------------------------- grass
// Tufts in a square that wraps round the player: every tuft keeps its place in the world. Where
// they may grow, and how high the ground is, comes from the photo of the zone from above.
export class Grass {
  constructor(scene) { this.scene = scene; this.uni = { uP: { value: new THREE.Vector4() }, uGc: { value: new THREE.Color(1, 1, 1) }, uFeet: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, -99, 0, 0)) } }; this.mesh = null; this.q = null; }
  build() {
    const L = QL[G.quality] || {}, R = L.grass || 0, dens = L.gd || 0;
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh = null; }
    this.q = G.quality; this.R = R;
    if (!R || !SU.uSkyT.value) return;
    const g = new THREE.InstancedBufferGeometry(), p = [], n = [], u = [], ix = [], rnd = seeded(77), blades = G.quality === 'med' ? 4 : G.quality === 'high' ? 5 : 6;
    // one tuft: a few bent blades
    for (let b = 0; b < blades; b++) {
      const a = (b / blades) * PI * 2 + rnd(), r = 0.03 + rnd() * 0.16, cx = Math.cos(a * 1.7) * r, cz = Math.sin(a * 1.7) * r, dx = Math.cos(a), dz = Math.sin(a), h = 0.55 + rnd() * 0.45, w = 0.016 + rnd() * 0.01, lean = 0.12 + rnd() * 0.3, i0 = p.length / 3, sg = 2;
      for (let k = 0; k <= sg; k++) { const t = k / sg, ww = w * (1 - t * 0.85), l = lean * t * t; for (const e of k === sg ? [0] : [-1, 1]) { p.push(cx - dz * ww * e + dx * l, h * t, cz + dx * ww * e + dz * l); n.push(0, 1, 0); u.push(b / blades, t); } }
      ix.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2, i0 + 2, i0 + 3, i0 + 4);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix);
    const N = Math.round(4 * R * R * dens * 1.6), a = new Float32Array(N * 4); for (let i = 0; i < N; i++) { a[i * 4] = Math.random(); a[i * 4 + 1] = Math.random(); a[i * 4 + 2] = Math.random(); a[i * 4 + 3] = Math.random(); }
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }), U = this.uni, base = m.onBeforeCompile;
    m.defines = Object.assign(m.defines || {}, { SRF_LEAF: '' }); m.userData.srf = [0.6, 0, 0, 0.5];
    m.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 seed; uniform vec4 uP; uniform vec4 uFeet[4]; uniform sampler2D uSkyT, uNoiT; uniform vec4 uSkyR, uEnvA; varying vec4 vGr;`)
        .replace('#include <begin_vertex>', `
        vec2 cell = uP.xy + (fract(seed.xy - uP.xy / (2.0 * uP.z)) - 0.5) * 2.0 * uP.z;
        vec2 suv = (cell - uSkyR.xy) * uSkyR.zw; vec4 sk = texture2D(uSkyT, suv);
        float patchy = texture2D(uNoiT, cell * 0.031).g, tall = texture2D(uNoiT, cell * 0.012 + 0.4).b;
        float edge = 1.0 - smoothstep(0.62, 1.0, length(cell - uP.xy) / uP.z);
        float ok = step(1e-6, uSkyR.z) * step(0.97, sk.b) * step(abs(sk.a), 0.4) * step(0.0, min(min(suv.x, suv.y), min(1.0 - suv.x, 1.0 - suv.y)));
        ok *= step(seed.z * 0.85, 0.4 + patchy * 1.1) * edge;
        float size = ok * (0.15 + 0.26 * tall * tall + 0.1 * seed.w), an = seed.z * 40.0, ca = cos(an), sa = sin(an);
        vec3 transformed = vec3(position.x * ca - position.z * sa, position.y, position.x * sa + position.z * ca);
        transformed.xz *= ok * (0.7 + 0.5 * seed.w); transformed.y *= size;
        float bend = uv.y * uv.y, wt = uEnvA.y, gust = texture2D(uNoiT, cell * 0.013 - vec2(wt * 0.035, wt * 0.021)).r;
        transformed.x += bend * size * ((gust - 0.35) * 1.1 + sin(wt * 3.0 + cell.x * 2.0 + seed.w * 6.0) * 0.09) * (1.0 + uEnvA.x);
        transformed.z += bend * size * ((gust - 0.4) * 0.5 + cos(wt * 2.6 + cell.y * 2.0 + seed.z * 6.0) * 0.09);
        // feet and wheels press it down
        for (int i = 0; i < 4; i++) { vec2 q = cell - uFeet[i].xz; float d = length(q), k = (1.0 - smoothstep(uFeet[i].w * 0.35, uFeet[i].w, d)) * step(abs(uFeet[i].y), 0.7); transformed.xz += q / max(d, 0.05) * k * bend * size * 1.1; transformed.y *= 1.0 - k * 0.72; }
        transformed.xz += cell; transformed.y += sk.a;
        if (ok <= 0.0) transformed = vec3(0.0, -999.0, 0.0);
        vGr = vec4(uv.y, seed.w, patchy, seed.z);`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3((seed.x - 0.5) * 0.5, 1.0, (seed.y - 0.5) * 0.5));');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vGr; uniform vec3 uGc;')
        .replace('#include <map_fragment>', `
        vec3 gr = mix(vec3(0.075, 0.15, 0.032), vec3(0.2, 0.33, 0.07), vGr.y) * (0.75 + vGr.z * 0.6);
        gr = mix(gr, vec3(0.36, 0.33, 0.13), smoothstep(0.62, 0.95, vGr.y * 0.6 + vGr.z * 0.5) * 0.6);
        diffuseColor.rgb = gr * uGc * mix(0.32, 1.35, vGr.x);
        // here and there a flower
        float fl = step(0.968, vGr.w) * step(0.6, vGr.x) * step(0.35, vGr.z);
        vec3 fc = vGr.y < 0.33 ? vec3(0.95, 0.85, 0.2) : vGr.y < 0.66 ? vec3(0.95, 0.95, 0.95) : vec3(0.75, 0.25, 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, fc, fl);`);
      base.call(m, sh);
    };
    m.customProgramCacheKey = () => 'grass' + G.quality;
    const M3 = this.mesh = new THREE.Mesh(g, m); M3.frustumCulled = false; M3.receiveShadow = true; M3.castShadow = false; M3.renderOrder = 1; this.scene.add(M3);
  }
  // the lawn's own colour in this zone, and whether there is any lawn at all
  setZone(K, mat) { this.has = !!mat; if (mat) this.uni.uGc.value.copy(mat.color).lerp(new THREE.Color(1, 1, 1), 0.25); if (this.mesh) this.mesh.visible = this.has; this.nFeet = 0; }
  update(cam, feet) {
    if (this.q !== G.quality) this.build();
    const m = this.mesh; if (!m) return;
    m.visible = this.has && cam.position.y < 30; if (!m.visible) return;
    cam.getWorldDirection(_f); const k = this.R * 0.62, l = Math.hypot(_f.x, _f.z) || 1;
    // most of the square lies in front of the camera
    this.uni.uP.value.set(cam.position.x + (_f.x / l) * k, cam.position.z + (_f.z / l) * k, this.R, 0);
    const F = this.uni.uFeet.value; for (let i = 0; i < 4; i++) { const f = feet[i]; if (f) F[i].set(f[0], f[1], f[2], f[3]); else F[i].set(0, -99, 0, 0.01); }
  }
}
const _f = new THREE.Vector3();
