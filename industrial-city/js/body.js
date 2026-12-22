// The body of every person in the game: one smooth skin over the bones (cloth, vest, hands with
// fingers, a face with lids, eyes and a jaw), and one painted sheet per look with everything that
// is too fine to model: seams, zips, pockets, reflective tape, folds, brows, lips and stubble.
// The shape is shared by everybody built alike; only the painted sheet belongs to a person.
import { THREE, G, PI, clamp, lerp, seeded } from './core.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { T } from './textures.js';

const sst = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const spow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);
const bump = (dx, w) => Math.exp(-(dx * dx) / (w * w));

// ---------------------------------------------------------------- the sheet: where everything lies (x0, y0, x1, y1 from the top left)
const R = {
  torso: [0, 0, 0.5, 0.5], arm: [0.5, 0, 0.75, 0.5], leg: [0.75, 0, 1, 0.5], face: [0, 0.5, 0.5, 1],
  hair: [0.5, 0.5, 0.625, 0.75], skin: [0.625, 0.5, 0.75, 0.625], helmet: [0.625, 0.625, 0.75, 0.75], glove: [0.5, 0.75, 0.75, 1], boot: [0.75, 0.5, 1, 0.75], eye: [0.75, 0.75, 0.875, 0.875],
};
const SW = {}; ['white', 'black', 'strap', 'metal', 'leather', 'sole', 'red', 'tape'].forEach((k, i) => { const x = 0.875 + (i % 2) * 0.0625, y = 0.75 + (i >> 1) * 0.0625; SW[k] = [x, y, x + 0.0625, y + 0.0625]; });
const inset = 0.004;
const uvIn = (r, u, v) => [lerp(r[0] + inset, r[2] - inset, u), 1 - lerp(r[1] + inset, r[3] - inset, v)];

// ---------------------------------------------------------------- outlines: [height, half width, front, back]
const TORSO = [[0.845, 0.05, 0.045, 0.05], [0.87, 0.105, 0.08, 0.088], [0.9, 0.146, 0.098, 0.112], [0.95, 0.166, 0.104, 0.122], [1.0, 0.168, 0.103, 0.116], [1.05, 0.159, 0.1, 0.1], [1.09, 0.153, 0.101, 0.093], [1.15, 0.155, 0.105, 0.092], [1.22, 0.165, 0.111, 0.1], [1.3, 0.179, 0.117, 0.11], [1.37, 0.187, 0.114, 0.114], [1.43, 0.19, 0.1, 0.11], [1.465, 0.188, 0.086, 0.099], [1.495, 0.172, 0.072, 0.086], [1.517, 0.145, 0.062, 0.075], [1.537, 0.108, 0.057, 0.067], [1.555, 0.078, 0.056, 0.062], [1.575, 0.062, 0.055, 0.057]];
const HEAD = [[-0.012, 0.018, 0.03, 0.012], [-0.006, 0.034, 0.062, 0.03], [0.004, 0.045, 0.079, 0.042], [0.02, 0.053, 0.0885, 0.054], [0.035, 0.0595, 0.0915, 0.062], [0.05, 0.0645, 0.0905, 0.067], [0.066, 0.0685, 0.0905, 0.072], [0.082, 0.072, 0.0905, 0.078], [0.098, 0.0745, 0.0905, 0.085], [0.114, 0.0765, 0.0905, 0.092], [0.128, 0.0775, 0.0895, 0.097], [0.143, 0.078, 0.0925, 0.1], [0.16, 0.0785, 0.0935, 0.101], [0.18, 0.077, 0.09, 0.099], [0.2, 0.0705, 0.08, 0.091], [0.216, 0.058, 0.064, 0.075], [0.227, 0.04, 0.044, 0.052], [0.233, 0.02, 0.022, 0.026], [0.235, 0.002, 0.002, 0.002]];
const prof = (P, y) => { let i = 0; while (i < P.length - 2 && y > P[i + 1][0]) i++; const a = P[i], b = P[i + 1], t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]; };
// how far round (0..1 of the sheet, front = 0.5) a point x metres off the middle lies
const around = (x, W, n) => Math.asin(clamp(Math.pow(Math.abs(x) / W, n / 2), 0, 1)) / (2 * PI) * Math.sign(x);
const NT = 2.55, NH = 2.2, FACE = 1.95; // roundness of torso and head; the face sheet reaches this far round

// ---------------------------------------------------------------- geometry
class Skin {
  constructor(bi) { this.bi = bi; this.p = []; this.u = []; this.c = []; this.si = []; this.sw = []; this.ix = []; this.n = []; this.from = 0; }
  get count() { return this.p.length / 3; }
  v(x, y, z, u, v, w, c = 1) {
    this.p.push(x, y, z); this.u.push(u, v); this.c.push(c, c, c); this.n.push(0, 0, 0);
    const b = [0, 0, 0, 0], q = [0, 0, 0, 0]; let s = 0; for (let i = 0; i < 4; i++) if (w[i * 2] !== undefined && w[i * 2 + 1] > 0.001) { b[i] = this.bi[w[i * 2]]; q[i] = w[i * 2 + 1]; s += q[i]; }
    this.si.push(...b); this.sw.push(q[0] / s, q[1] / s, q[2] / s, q[3] / s); return this.count - 1;
  }
  // rows of rings: y, cx, cz, half width, front, back, roundness, shade, weights, place on the sheet 0..1
  loft(rows, seg, rect, o = {}) {
    const f = this.count, dens = o.front || 0;
    rows.forEach((r) => {
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * 2 * PI, a = dens ? t + dens * Math.sin(t) : t, sn = Math.sin(a), cs = Math.cos(a), e = 2 / (r.n || 2);
        let x = (r.cx || 0) + r.w * spow(sn, e), z = (r.cz || 0) - (cs > 0 ? r.b : r.f) * spow(cs, e), y = r.y, sh = r.sh ?? 1;
        if (o.mod) { const m = o.mod(x, y, z, a, r); x = m[0]; y = m[1]; z = m[2]; if (m[3] !== undefined) sh *= m[3]; }
        const ur = o.wrap ? clamp(0.5 + (PI - a) / (2 * o.wrap), 0, 1) : 1 - a / (2 * PI), [u, v] = uvIn(rect, o.mirror ? 1 - ur : ur, r.v);
        this.v(x, y, z, u, v, typeof r.bw === 'function' ? r.bw(x, y, z) : r.bw, sh);
      }
    });
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < seg; i++) { const a = f + j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; if (o.down) this.ix.push(a, b, c, b, d, c); else this.ix.push(a, c, b, b, c, d); }
    this.smooth(f); return this;
  }
  // any ready shape, bound to one bone, in one plain colour of the sheet
  geo(g, sw, bone, x, y, z, o = {}) {
    const f = this.count, m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)), new THREE.Vector3(o.sx || 1, o.sy || 1, o.sz || 1)), nm = new THREE.Matrix3().getNormalMatrix(m), P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), r = R[sw] || SW[sw], c = uvIn(r, 0.5, 0.5);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); const uv = o.uv ? uvIn(r, ...o.uv(v.x - x, v.y - y, v.z - z)) : c; this.v(v.x, v.y, v.z, uv[0], uv[1], [bone, 1], o.sh ? o.sh(v.x - x, v.y - y, v.z - z) : 1);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); const k = (this.count - 1) * 3; this.n[k] = v.x; this.n[k + 1] = v.y; this.n[k + 2] = v.z;
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.ix.push(f + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.ix.push(f + i);
    return this;
  }
  // soft normals for all since f; points in the same place share one, so no seam shows
  smooth(f) {
    const { p, n } = this, at = new Map(), key = (i) => Math.round(p[i * 3] * 2e4) + '_' + Math.round(p[i * 3 + 1] * 2e4) + '_' + Math.round(p[i * 3 + 2] * 2e4), S = new Float64Array((this.count - f) * 3);
    let k0 = this.smoothFrom || 0; for (let t = k0; t < this.ix.length; t += 3) {
      const a = this.ix[t], b = this.ix[t + 1], c = this.ix[t + 2], ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      if (a < f) continue; for (const q of [a, b, c]) { const r = (q - f) * 3; S[r] += x; S[r + 1] += y; S[r + 2] += z; }
    }
    for (let i = f; i < this.count; i++) { const k = key(i), e = at.get(k) || at.set(k, [0, 0, 0]).get(k), r = (i - f) * 3; e[0] += S[r]; e[1] += S[r + 1]; e[2] += S[r + 2]; }
    for (let i = f; i < this.count; i++) { const e = at.get(key(i)), l = Math.hypot(e[0], e[1], e[2]) || 1; n[i * 3] = e[0] / l; n[i * 3 + 1] = e[1] / l; n[i * 3 + 2] = e[2] / l; }
    this.smoothFrom = this.ix.length;
  }
  build() {
    const g = new THREE.BufferGeometry(); if (!this.count) return null;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4)); g.setIndex(this.ix); g.userData.shared = true; return g;
  }
}
const between = (P, ys) => ys.map((y) => [y, ...prof(P, y)]);
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

export const HEADY = 1.615, EYE = [0.0315, 0.127, 0.0665];
// lie of the face over the plain head: how far each spot comes forward
function face(x, y, fem) {
  const ax = Math.abs(x);
  let z = 0;
  z += 0.0055 * bump(ax - 0.03, 0.02) * bump(y - 0.145, 0.0075) * (fem ? 0.45 : 1);            // brows
  z -= 0.0125 * bump(ax - 0.0315, 0.0165) * bump(y - 0.1265, 0.0115);                            // eye sockets
  z -= 0.003 * bump(ax, 0.007) * bump(y - 0.138, 0.007);                                         // root of the nose
  const t = clamp((0.142 - y) / 0.041, 0, 1), nz = t > 0 ? lerp(0.004, 0.0235, Math.pow(t, 0.9)) * sst(0.0915, 0.099, y) : 0; // bridge down to the tip
  z += nz * bump(ax, lerp(0.0078, 0.0112, t));
  z += 0.0095 * bump(ax - 0.0125, 0.0068) * bump(y - 0.0995, 0.0062);                            // wings of the nose
  z += 0.004 * bump(ax - 0.044, 0.02) * bump(y - 0.1, 0.016);                                    // cheekbones
  z -= 0.0035 * bump(ax - 0.047, 0.014) * bump(y - 0.066, 0.017) * (fem ? 0.5 : 1);              // hollow of the cheeks
  z += 0.0062 * bump(ax, 0.021) * bump(y - 0.0715, 0.0055) + 0.0066 * bump(ax, 0.018) * bump(y - 0.0585, 0.0055); // lips
  z -= 0.0036 * bump(ax, 0.02) * bump(y - 0.0652, 0.0022);
  z -= 0.003 * bump(ax, 0.02) * bump(y - 0.048, 0.005);
  z += (fem ? 0.004 : 0.0075) * bump(ax, 0.02) * bump(y - 0.029, 0.013);                         // chin
  return z;
}
const cache = new Map();
// lod 2 for a face filling the screen, 1 and 0 in the street, -1 for somebody far off
export const bodyLod = (big) => (G.quality === 'low' ? 0 : G.quality === 'med' ? (big ? 1 : 0) : big ? 2 : 1);
export function bodyGeo(k, BI, lod) {
  const fem = !!k.female, bare = k.gloves === k.skin || !k.gloves;
  const key = [lod, fem, !!k.helmet, !!k.vest && !!k.helmet, !!k.beard, !!k.glasses, bare].join();
  if (cache.has(key)) return cache.get(key);
  const A = new Skin(BI), S = new Skin(BI), q = [0.3, 0.5, 0.75, 1][lod + 1], sg = (n) => Math.max(6, Math.round(n * q)), work = !!k.vest && !!k.helmet;
  // ---- trunk
  const ys = steps(0.845, 1.575, Math.round(34 * q)), hipW = (y) => 1 - sst(1.0, 1.11, y), cW = (y) => sst(1.13, 1.3, y);
  A.loft(ys.map((y) => {
    let [w, f, b] = prof(TORSO, y);
    if (fem) { w += 0.008 * bump(y - 0.95, 0.07) - 0.016 * bump(y - 1.13, 0.09) - 0.012 * sst(1.32, 1.45, y) * (1 - sst(1.48, 1.55, y)); f += 0.026 * bump(y - 1.325, 0.05) - 0.006 * bump(y - 1.12, 0.06); }
    const h = hipW(y), c = cW(y), nk = sst(1.545, 1.6, y) * 0.6;
    return { y, w, f, b, n: lerp(2.15, NT, 1 - sst(1.5, 1.56, y)), v: (1.58 - y) / 0.74, sh: 1 - 0.35 * bump(y - 0.86, 0.03), bw: ['hips', h, 'spine', Math.max(0, 1 - h - c), 'chest', c * (1 - nk), 'neck', nk] };
  }), sg(36), R.torso, {
    // folds gather at the waist; the vest stands off the shirt
    mod: (x, y, z, a, r) => { const fold = 0.0022 * Math.sin(y * 190 + Math.sin(a * 3) * 2.2) * bump(y - 1.1, 0.06) + 0.0016 * Math.sin(y * 150 + a * 4) * bump(y - 0.96, 0.05), l = Math.hypot(x, z) || 1, vest = work ? 0.008 * sst(1.03, 1.05, y) * (1 - sst(1.44, 1.5, y)) : 0, d = fold + vest, side = Math.abs(x) / r.w; return [x * (1 + d / l), y, z * (1 + d / l), 1 - 0.28 * bump(y - 1.4, 0.07) * sst(0.86, 1, side)]; },
  });
  // ---- neck
  A.loft(steps(1.5, 1.66, 5).map((y) => ({ y, w: lerp(0.058, 0.05, (y - 1.5) / 0.16) * (fem ? 0.86 : 1), f: 0.05, b: lerp(0.056, 0.05, (y - 1.5) / 0.16), cz: -0.004 - (y - 1.5) * 0.03, v: 0.5, sh: lerp(0.72, 0.62, (y - 1.5) / 0.16), bw: ['chest', 1 - sst(1.5, 1.56, y), 'neck', sst(1.5, 1.56, y) * (1 - sst(1.6, 1.66, y) * 0.7), 'head', sst(1.6, 1.66, y) * 0.7] })), sg(16), R.skin, {});
  // ---- head: rings close together where the eyes, nose and mouth are
  const hy = lod < 0 ? [-0.012, 0.004, 0.03, 0.06, 0.09, 0.115, 0.14, 0.17, 0.205, 0.235] : lod === 0 ? [-0.012, -0.004, 0.012, 0.03, 0.05, 0.058, 0.0655, 0.072, 0.09, 0.102, 0.115, 0.126, 0.138, 0.148, 0.165, 0.19, 0.21, 0.225, 0.235]
    : [-0.012, -0.006, 0.004, 0.016, 0.027, 0.038, 0.047, 0.053, 0.0585, 0.0625, 0.0652, 0.068, 0.0725, 0.078, 0.085, 0.091, 0.0955, 0.1, 0.1055, 0.1115, 0.1175, 0.1235, 0.1295, 0.1355, 0.1415, 0.148, 0.156, 0.167, 0.18, 0.194, 0.207, 0.217, 0.225, 0.231, 0.235];
  A.loft(hy.map((y) => { const [w, f, b] = prof(HEAD, y); return { y: HEADY + y, w: w * (fem ? 0.965 : 1), f, b, n: NH, v: (0.236 - y) / 0.25, bw: (x, yy, z) => { const j = (1 - sst(0.0575, 0.0665, y)) * sst(-0.03, 0.035, z); return ['head', 1 - j, 'jaw', j]; } }; }), lod < 0 ? 14 : sg(lod === 2 ? 52 : 44), R.face, {
    front: 0.5, wrap: FACE,
    mod: (x, y, z) => { const yy = y - HEADY, k2 = sst(0.02, 0.055, z); let d = face(x, yy, fem) * k2; if (k.beard) { const m = beardAt(x, yy, z); d += 0.0065 * m; } return [x * (1 + (k.beard ? 0.05 * beardAt(x, yy, z) : 0)), y, z + d, 1 - 0.16 * bump(Math.abs(x) - 0.0315, 0.018) * bump(yy - 0.129, 0.012) * k2 - 0.3 * (1 - sst(-0.012, 0.012, yy))]; },
  });
  if (lod >= 0) for (const s of [1, -1]) {
    A.geo(new THREE.SphereGeometry(1, sg(12), sg(10)), 'skin', 'head', s * 0.0795, HEADY + 0.108, -0.006, { sx: 0.0085, sy: 0.029, sz: 0.0185, rz: -s * 0.12, ry: s * 0.35, sh: (x, y, z) => 0.92 - 0.42 * bump(Math.hypot(y * 1.0, z * 1.4), 0.013) * (x * s > 0 ? 1 : 0) });
    // the lower lid stays with the head, the upper one has its own bone
    const lid = (o) => new THREE.SphereGeometry(0.0142, sg(14), 6, 0, PI * 2, 0, PI / 2);
    A.geo(lid(), 'skin', 'head', s * EYE[0], HEADY + EYE[1], EYE[2], { rx: PI + 0.4, sh: (x, y) => 0.86 + 0.1 * sst(-0.004, -0.012, y) });
    A.geo(lid(), 'skin', s > 0 ? 'lidL' : 'lidR', s * EYE[0], HEADY + EYE[1], EYE[2], { sx: 1.03, sy: 1.03, sz: 1.03, sh: (x, y) => (y < 0.0012 ? 0.24 : y < 0.004 ? 0.72 : 0.92) });
    // eyeball: the painted iris looks forward
    S.geo(new THREE.SphereGeometry(0.0128, sg(16), sg(14)).rotateX(PI / 2), 'eye', s > 0 ? 'eyeL' : 'eyeR', s * EYE[0], HEADY + EYE[1], EYE[2], { uv: (x, y, z) => (z > 0 ? [0.5 + x / 0.0262, 0.5 - y / 0.0262] : [0.03, 0.03]) });
  }
  // ---- hair: a second skin that dives under the first where there is none
  {
    const top = !k.helmet, len = fem ? 0.075 : 0, seg = sg(40), hr = steps(fem ? -0.045 : 0.02, 0.234, Math.round(22 * q)), rs = seeded(5);
    const nse = Array.from({ length: 64 }, () => rs() - 0.5);
    A.loft(hr.map((y) => { const yy = Math.max(y, 0.012), [w, f, b] = prof(HEAD, yy); return { y: HEADY + y, w, f, b: b * (y < 0.05 ? lerp(0.92, 1, clamp(y / 0.05, 0, 1)) : 1), n: NH, v: (0.236 - y) / 0.3, bw: y < 0 ? ['head', 0.6, 'neck', 0.4] : ['head', 1] }; }), seg, R.hair, {
      mod: (x, y, z, a, r) => {
        const yy = y - HEADY, fr = Math.abs(a - PI), side = 1 - sst(0.9, 1.35, fr); // 0 at the sides and back, 1 in front
        // the hair line: high over the brow, down before the ears, low in the neck
        const line = fr < 1.2 ? lerp(0.176, 0.15, sst(0.5, 1.15, fr)) : fr < 1.62 ? lerp(0.15, 0.092, sst(1.2, 1.5, fr)) : fr < 1.9 ? lerp(0.092, 0.125, sst(1.62, 1.75, fr)) : lerp(0.125, 0.03 - len, sst(1.9, 2.3, fr));
        const m = sst(line - 0.004, line + 0.01, yy), lock = nse[Math.floor((a / (2 * PI)) * 64) & 63] * 0.5 + 0.5 * Math.sin(a * 23 + yy * 40) * 0.5;
        const vol = top ? 0.008 + 0.012 * sst(0.13, 0.2, yy) + (fem ? 0.005 : 0) : 0.007, d = lerp(-0.012 - 0.03 * (1 - sst(0.0, 0.05, yy)), vol + lock * 0.004, m);
        // straight away from the middle of the head, so the crown stays round
        const ux = x, uy = Math.max(0, yy - 0.12), uz = z + 0.005, l = Math.hypot(ux, uy, uz) || 1;
        return [x + (ux / l) * d, y + (uy / l) * d, z + (uz / l) * d, 0.72 + 0.3 * lock + 0.18 * sst(0.1, 0.2, yy)];
      },
    });
    if (fem) A.loft(steps(0, 1, 8).map((t) => ({ y: HEADY + 0.105 - t * 0.21, cz: -0.112 - Math.sin(t * 2.4) * 0.028, w: 0.027 * Math.sin(PI * clamp(t * 0.82 + 0.16, 0, 1)) + 0.004, f: 0.022 * Math.sin(PI * clamp(t * 0.82 + 0.16, 0, 1)) + 0.004, b: 0.024 * Math.sin(PI * clamp(t * 0.82 + 0.16, 0, 1)) + 0.004, v: t, sh: 0.9 - 0.25 * t, bw: t < 0.35 ? ['head', 1] : ['head', 0.55, 'neck', 0.45] })), sg(10), R.hair, { down: true });
  }
  // ---- helmet: ribbed shell, brim, headband and chin strap
  if (k.helmet) {
    const dome = new THREE.SphereGeometry(0.138, sg(36), sg(16), 0, PI * 2, 0, PI / 2), P = dome.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), up = clamp(y / 0.138, 0, 1), rib = (bump(x, 0.012) + 0.7 * bump(Math.abs(x) - 0.042, 0.009)) * 0.0085 * sst(0.25, 0.6, up) * (1 - sst(0.075, 0.12, Math.abs(z)) * 0.6), l = Math.hypot(x, y, z); P.setXYZ(i, x * (1 + rib / l * 0.3), y * (1 + rib / l), z * (1 + rib / l * 0.6)); }
    dome.computeVertexNormals();
    S.geo(dome, 'helmet', 'head', 0, HEADY + 0.158, 0, { sx: 0.9, sy: 0.88, sz: 1.04, uv: (x, y, z) => [0.5 + x / 0.3, 0.5 - z / 0.32], sh: (x, y) => 0.86 + 0.14 * sst(0, 0.03, y) });
    const f = S.count; { // brim, longer over the eyes
      const n = sg(40), row = []; for (const [r, y, sh] of [[0.93, 0.004, 0.8], [1.0, 0.0065, 1], [1.13, 0.002, 1], [1.145, -0.002, 1], [1.13, -0.005, 0.8], [0.93, -0.003, 0.5]]) { const L = []; for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * PI, fr = Math.max(0, Math.cos(a)), pk = 1 + (r > 1.05 ? 0.24 * Math.pow(fr, 3) : 0); L.push(S.v(Math.sin(a) * 0.1245 * r, HEADY + 0.16 + y - (r > 1.05 ? 0.012 * Math.pow(fr, 3) : 0), Math.cos(a) * 0.1435 * r * pk, ...uvIn(R.helmet, 0.5, 0.9), ['head', 1], sh)); } row.push(L); }
      for (let j = 0; j < row.length - 1; j++) for (let i = 0; i < n; i++) S.ix.push(row[j][i], row[j + 1][i], row[j][i + 1], row[j][i + 1], row[j + 1][i], row[j + 1][i + 1]); S.smooth(f);
    }
    if (lod >= 0) A.geo(new THREE.TorusGeometry(0.093, 0.0032, 5, sg(22), PI * 0.98), 'strap', 'head', 0, HEADY + 0.098, 0.018, { rz: PI + 0.03, sy: 1.12, sz: 1.6, rx: 0.34 });
    A.geo(new RoundedBoxGeometry(0.034, 0.03, 0.004, 1, 0.0015), 'white', 'head', 0, HEADY + 0.211, 0.126, { rx: -0.72 });
    A.geo(new RoundedBoxGeometry(0.018, 0.014, 0.0045, 1, 0.0015), 'red', 'head', 0, HEADY + 0.2115, 0.1265, { rx: -0.72 });
  }
  if (k.glasses && lod >= 0) for (const s of [1, -1]) {
    S.geo(new THREE.TorusGeometry(0.0215, 0.0019, 5, sg(18)), 'black', 'head', s * 0.0325, HEADY + 0.126, 0.0945, { sx: 1.12, sy: 0.82, ry: s * 0.2 });
    S.geo(new THREE.CylinderGeometry(0.0016, 0.0016, 0.095, 5), 'black', 'head', s * 0.0735, HEADY + 0.13, 0.044, { rx: PI / 2, rz: s * 0.17 });
    S.geo(new THREE.CylinderGeometry(0.0018, 0.0018, 0.014, 5), 'black', 'head', 0, HEADY + 0.128, 0.0985, { rz: PI / 2 });
  }
  // ---- arms, hands
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R', X = s * 0.188, uA = 'uArm' + L, fA = 'fArm' + L, hd = 'hand' + L, nm = fem ? 0.88 : 1;
    const AR = [[1.5225, 0.001], [1.5215, 0.013], [1.516, 0.029], [1.504, 0.0435], [1.487, 0.0535], [1.466, 0.0585], [1.436, 0.0585], [1.405, 0.0565], [1.37, 0.0545], [1.33, 0.053], [1.29, 0.0505], [1.262, 0.0495], [1.24, 0.0492], [1.225, 0.049], [1.21, 0.0492], [1.195, 0.0494], [1.18, 0.0492], [1.155, 0.0485], [1.125, 0.047], [1.09, 0.0445], [1.055, 0.0415], [1.025, 0.039], [1.0, 0.0385], [0.99, 0.0395], [0.983, 0.036]];
    A.loft((lod > 0 ? AR : AR.filter((_, i) => (lod ? i % 4 === 0 : i % 2 === 0) || i > 22)).map(([y, r]) => { const e = sst(1.165, 1.255, y), rr = r * nm; return { y, cx: X - s * 0.02 * sst(1.44, 1.52, y), cz: -0.004 * bump(y - 1.21, 0.05), w: rr, f: rr * 1.03, b: rr * 1.03, v: (1.558 - y) / 0.58, sh: 1 - 0.12 * bump(y - 1.2, 0.03), bw: [uA, e, fA, 1 - e] }; }), sg(18), R.arm, {
      down: true, mirror: s < 0,
      mod: (x, y, z, a, r) => { const w = 0.0021 * Math.sin(y * 330 + Math.sin(a * 2) * 2) * bump(y - 1.22, 0.05) + 0.0017 * Math.sin(y * 260 + a * 2) * bump(y - 1.03, 0.045), dx = x - r.cx, l = Math.hypot(dx, z) || 1; return [r.cx + dx * (1 + w / l), y, z * (1 + w / l), dx * s < 0 && y > 1.36 ? 0.8 : 1]; },
    });
    const GL = bare ? 'skin' : 'glove', gr = bare ? R.skin : R.glove, th = bare ? 0.92 : 1.08;
    // cuff, wrist, palm (thin from side to side: the palm faces the thigh)
    A.loft([[1.012, 0.0425, 0.0425, 1], [0.985, 0.0405, 0.0405, 1], [0.968, 0.0295, 0.0335, 0], [0.95, 0.0245, 0.0345, 0], [0.93, 0.0215, 0.0405, 0], [0.905, 0.0195, 0.0435, 0], [0.885, 0.017, 0.0425, 0], [0.872, 0.0125, 0.0395, 0], [0.866, 0.004, 0.033, 0]].filter((r) => !bare || !r[3]).map(([y, w, d, cuff]) => ({ y, cx: X - s * 0.002, cz: 0.003, w: w * th * (cuff ? 1 : 1), f: d * th, b: d * th, n: 2.5, v: (1.012 - y) / 0.24, sh: 0.98, bw: y > 0.975 ? [fA, 1] : y > 0.955 ? [fA, 0.5, hd, 0.5] : [hd, 1] })), sg(14), gr, { down: true });
    const fr = (bare ? 0.0082 : 0.0096) * nm;
    if (lod < 0) A.loft([[0.012, 1], [-0.04, 1], [-0.07, 0.7], [-0.078, 0.2]].map(([d, r]) => ({ y: 0.872 + d, cx: X - s * 0.002, cz: 0, w: fr * r, f: 0.036 * r, b: 0.036 * r, v: 0.5 - d * 4, bw: d > 0 ? [hd, 0.6, 'fing' + L, 0.4] : ['fing' + L, 1] })), 6, gr, { down: true });
    else for (let i = 0; i < 4; i++) {
      const z = 0.03 - i * 0.0195, ln = [0.072, 0.08, 0.075, 0.06][i], top = 0.876 - (i === 3 ? 0.006 : i === 0 ? 0.003 : 0), fg = 'fing' + L, tp = 'tip' + L;
      A.loft([[0.01, 0.95], [-0.012, 1.04], [-ln * 0.38, 0.98], [-ln * 0.5, 1.03], [-ln * 0.62, 0.97], [-ln * 0.88, 0.88], [-ln * 0.97, 0.6], [-ln, 0.1]].map(([d, r]) => ({ y: top + d, cx: X - s * 0.002, cz: z + (z > 0 ? 1 : -1) * 0.0005, w: fr * r, f: fr * r, b: fr * r, v: 0.55 - d * 5, sh: 0.8 + 0.2 * sst(0, 0.02, -d), bw: d > 0 ? [hd, 0.6, fg, 0.4] : -d < ln * 0.42 ? [fg, 1] : -d < ln * 0.55 ? [fg, 0.5, tp, 0.5] : [tp, 1] })), sg(8), gr, { down: true });
    }
    // thumb: from the heel of the hand forwards and down
    A.loft([[0, 1.15], [0.018, 1.3], [0.036, 1.12], [0.05, 1.1], [0.066, 0.95], [0.074, 0.6], [0.077, 0.1]].map(([d, r]) => ({ y: 0.94 - d * 0.83, cx: X - s * (0.006 + d * 0.16), cz: 0.03 + d * 0.5, w: fr * r * 1.08, f: fr * r * 1.12, b: fr * r * 1.12, v: 0.4 + d * 5, bw: d < 0.012 ? [hd, 0.6, 'thumb' + L, 0.4] : ['thumb' + L, 1] })), sg(8), gr, { down: true });
  }
  // ---- legs, boots
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R', X = s * 0.095, th = 'thigh' + L, sh = 'shin' + L, ft = 'foot' + L;
    const LG = [[0.995, 0.03, 0], [0.985, 0.058, 0], [0.965, 0.077, 0], [0.94, 0.0875, 0], [0.905, 0.0905, 0], [0.86, 0.0885, 0], [0.81, 0.085, 0], [0.76, 0.081, 0], [0.71, 0.077, 0], [0.66, 0.073, 0], [0.62, 0.0705, 0], [0.59, 0.069, 0.001], [0.565, 0.0685, 0.002], [0.545, 0.0685, 0.003], [0.525, 0.0685, 0.004], [0.51, 0.068, 0.004], [0.495, 0.067, 0.003], [0.475, 0.066, 0.001], [0.45, 0.0655, -0.003], [0.42, 0.0665, -0.007], [0.38, 0.0675, -0.01], [0.34, 0.066, -0.01], [0.3, 0.063, -0.008], [0.26, 0.0605, -0.006], [0.225, 0.0595, -0.004], [0.195, 0.061, -0.003], [0.17, 0.0605, -0.002], [0.145, 0.0625, -0.001], [0.125, 0.064, 0], [0.112, 0.0635, 0.001], [0.108, 0.056, 0.001]];
    A.loft((lod > 0 ? LG : LG.filter((_, i) => (lod ? i % 4 === 0 : i % 2 === 0) || i > 28)).map(([y, r, cz]) => { const e = sst(0.455, 0.565, y), hp = sst(0.9, 1.0, y) * 0.55, rr = r * (fem ? 0.95 : 1); return { y, cx: X * (1 - 0.1 * (1 - y)), cz, w: rr * 0.96, f: rr, b: rr, v: (1 - y) / 0.9, sh: 1 - 0.18 * bump(y - 0.93, 0.04), bw: [th, e * (1 - hp), sh, 1 - e, 'hips', hp] }; }), sg(20), R.leg, {
      down: true, mirror: s < 0,
      mod: (x, y, z, a, r) => { const w = 0.003 * Math.sin(y * 200 + Math.sin(a * 2) * 2.4) * bump(y - 0.5, 0.06) * (1.2 - sst(-0.02, 0.05, z)) + 0.0034 * Math.sin(y * 230 + Math.sin(a) * 1.4) * bump(y - 0.165, 0.05) + 0.0018 * Math.sin(y * 120 + a * 2) * bump(y - 0.88, 0.07), dx = x - r.cx, dz = z - r.cz, l = Math.hypot(dx, dz) || 1; return [r.cx + dx * (1 + w / l), y, r.cz + dz * (1 + w / l), dx * s < 0 && y > 0.7 ? 0.8 : 1]; },
    });
    if (work) A.geo(new THREE.SphereGeometry(1, sg(14), sg(10), 0, PI), 'strap', sh, X * 0.95, 0.492, 0.02, { sx: 0.05, sy: 0.062, sz: 0.066, sh: (x, y) => 0.9 + 0.35 * bump(Math.abs(y) - 0.02, 0.008) });
    // boot: shaft, then the foot from heel to toe, on a treaded sole
    A.loft([[0.2, 0.052], [0.165, 0.0525], [0.13, 0.0525], [0.1, 0.052], [0.07, 0.05], [0.045, 0.047]].map(([y, r]) => ({ y, cx: X * 0.91, cz: -0.002 - (0.2 - y) * 0.02, w: r * 0.92, f: r * 1.06, b: r * 1.08, v: 0.5 - (y - 0.04) * 2.6, bw: y > 0.12 ? [sh, 0.75, ft, 0.25] : y > 0.085 ? [sh, 0.3, ft, 0.7] : [ft, 1] })), sg(14), R.boot, { down: true });
    const f0 = A.count, FT = [[-0.082, 0.012, 0.045], [-0.077, 0.031, 0.062], [-0.062, 0.0405, 0.078], [-0.035, 0.0425, 0.094], [0, 0.0425, 0.108], [0.035, 0.044, 0.103], [0.065, 0.0475, 0.086], [0.095, 0.0505, 0.072], [0.125, 0.051, 0.066], [0.15, 0.0475, 0.0625], [0.17, 0.038, 0.054], [0.182, 0.023, 0.041], [0.187, 0.006, 0.03]], n = sg(14);
    FT.forEach(([z, w, h], j) => { for (let i = 0; i <= n; i++) { const a = -0.15 + (i / n) * (PI + 0.3), x = Math.cos(a), y = Math.sin(a), toe = sst(0.09, 0.16, z); A.v(X * 0.91 + s * 0.006 * sst(0, 0.14, z) + w * spow(x, 0.75), 0.014 + (h - 0.014) * Math.max(0, spow(y, 0.72)), z, ...uvIn(R.boot, i / n, 0.52 + j / FT.length * 0.46), [ft, 1], 1 - 0.1 * toe); } });
    for (let j = 0; j < FT.length - 1; j++) for (let i = 0; i < n; i++) { const a = f0 + j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; A.ix.push(a, b, c, b, d, c); } A.smooth(f0);
    const f1 = A.count, m = sg(24), out = (t) => { const a = t * 2 * PI, z = 0.0525 - Math.cos(a) * 0.1395, w = prof(FT.map(([q2, w2]) => [q2, w2 + 0.0035, 0, 0]), z)[0]; return [X * 0.91 + s * 0.006 * sst(0, 0.14, z) + Math.sign(Math.sin(a) || 1) * Math.min(w, Math.abs(Math.sin(a)) * 0.2), z]; };
    const sole = [[0.024, 0.93, 0.8], [0.0215, 1, 1], [0.004, 1.0, 0.9], [-0.002, 0.97, 0.7]].map(([y, k2, c]) => Array.from({ length: m + 1 }, (_, i) => { const [x, z] = out(i / m); return A.v(X * 0.91 + (x - X * 0.91) * k2, y + (z > 0.12 ? (z - 0.12) * 0.12 : 0), 0.05 + (z - 0.05) * k2, ...uvIn(SW.sole, 0.5, 0.5), [ft, 1], c); }));
    for (let j = 0; j < sole.length - 1; j++) for (let i = 0; i < m; i++) A.ix.push(sole[j][i], sole[j][i + 1], sole[j + 1][i], sole[j][i + 1], sole[j + 1][i + 1], sole[j + 1][i]);
    const mid = A.v(X * 0.91, -0.002, 0.05, ...uvIn(SW.sole, 0.5, 0.5), [ft, 1], 0.6); for (let i = 0; i < m; i++) A.ix.push(sole[3][i], sole[3][i + 1], mid); A.smooth(f1);
  }
  // ---- belt gear, radio, pens
  const bx = (w, h, d, r = 0.004) => new RoundedBoxGeometry(w, h, d, lod > 1 ? 2 : 1, Math.min(r, w / 2 - 0.0005, h / 2 - 0.0005, d / 2 - 0.0005));
  S.geo(bx(0.046, 0.036, 0.012), 'metal', 'hips', 0, 1.063, 0.108);
  if (work && lod >= 0) {
    A.geo(bx(0.06, 0.09, 0.045, 0.012), 'leather', 'hips', 0.166, 1.0, 0.045, { ry: 0.9 }); A.geo(bx(0.064, 0.03, 0.05, 0.01), 'leather', 'hips', 0.167, 1.045, 0.046, { ry: 0.9, sh: () => 0.8 });
    A.geo(bx(0.05, 0.075, 0.042, 0.012), 'leather', 'hips', -0.17, 1.005, 0.03, { ry: -1.1 });
    S.geo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.13, 7), 'metal', 'hips', 0.178, 1.045, 0.055, { rx: 0.1, rz: -0.1 }); S.geo(bx(0.02, 0.05, 0.02, 0.006), 'red', 'hips', 0.166, 1.075, 0.066, { rx: 0.1 });
    // radio on the chest with its curly lead
    A.geo(bx(0.04, 0.066, 0.024, 0.005), 'black', 'chest', -0.093, 1.385, 0.122, { rx: -0.12, ry: -0.18 }); A.geo(new THREE.CylinderGeometry(0.0028, 0.0035, 0.06, 6), 'black', 'chest', -0.106, 1.44, 0.108); S.geo(bx(0.02, 0.012, 0.004, 0.001), 'tape', 'chest', -0.093, 1.4, 0.1345, { rx: -0.12, ry: -0.18 });
    A.geo(new THREE.TorusGeometry(0.042, 0.0026, 5, 14, PI * 0.9), 'black', 'chest', -0.055, 1.42, 0.112, { rz: 0.35, rx: -0.25 });
  }
  const out = { a: A.build(), s: S.build() }; cache.set(key, out); return out;
}
// where a beard grows, 0..1
function beardAt(x, y, z) {
  const ax = Math.abs(x), jaw = 1 - sst(0.045, 0.085, y - ax * 0.42 + 0.012), lip = bump(ax, 0.024) * bump(y - 0.0805, 0.0065), mouth = bump(ax, 0.021) * bump(y - 0.0645, 0.0095);
  return clamp(Math.max(jaw * sst(-0.02, 0.03, z), lip) - mouth * 1.25, 0, 1);
}

// ---------------------------------------------------------------- the painted sheet
const rgb = (h) => { const c = new THREE.Color(h || '#888888'); c.convertLinearToSRGB(); return [c.r * 255, c.g * 255, c.b * 255]; };
const css = (c, k = 1, a = 1) => `rgba(${Math.round(clamp(c[0] * k, 0, 255))},${Math.round(clamp(c[1] * k, 0, 255))},${Math.round(clamp(c[2] * k, 0, 255))},${a})`;
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
let grain = null;
const grainTile = () => { if (grain) return grain; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), d = x.createImageData(128, 128), r = seeded(8); for (let i = 0; i < 128 * 128; i++) { const v = r() < 0.5 ? 0 : 255; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = r() * 26; } x.putImageData(d, 0, 0); return (grain = c); };
// both sheets (colour and relief) are drawn with the same moves; H true paints heights in grey
function paintSheet(k, S, H) {
  const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), rnd = seeded(H ? 3 : 7), work = !!k.vest && !!k.helmet;
  const reg = (r) => [r[0] * S, r[1] * S, (r[2] - r[0]) * S, (r[3] - r[1]) * S], fill = (r, col) => { const [a, b, w, h] = reg(r); x.fillStyle = col; x.fillRect(a, b, w, h); };
  const clip = (r, fn) => { const [a, b, w, h] = reg(r); x.save(); x.beginPath(); x.rect(a, b, w, h); x.clip(); fn(a, b, w, h); x.restore(); };
  const px = S / 512, skin = rgb(k.skin), shirt = rgb(k.shirt), pants = rgb(k.pants), vest = rgb(k.vest), hair = rgb(k.hair);
  const line = (pts, w, col) => { x.strokeStyle = col; x.lineWidth = w * px; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); };
  const soft = (cx, cy, rx, ry, col, a) => { x.save(); x.translate(cx, cy); x.scale(rx, ry); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, col(a)); g.addColorStop(1, col(0)); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); };
  const dk = (a) => `rgba(8,8,14,${a})`, lt = (a) => `rgba(255,255,255,${a})`, base = H ? '#808080' : null;
  x.fillStyle = base || '#888'; x.fillRect(0, 0, S, S);
  // folds in cloth: a dark crease with a light ridge beside it
  const folds = (r, n, len, tilt, str, y0 = 0, y1 = 1) => clip(r, (a, b, w, h) => { for (let i = 0; i < n; i++) { const fx = a + rnd() * w, fy = b + lerp(y0, y1, rnd()) * h, l = len * (0.5 + rnd()) * px, t = tilt * (rnd() - 0.5), dx = Math.cos(t) * l, dy = Math.sin(t) * l, cx2 = fx + dx * 0.5 + (rnd() - 0.5) * 12 * px, cy2 = fy + dy * 0.5 + (rnd() - 0.5) * 12 * px; for (const [o, col, ww] of [[0, dk(str), 3.4], [2.6 * px, lt(str * 0.7), 2.4]]) { x.strokeStyle = col; x.lineWidth = ww * px; x.lineCap = 'round'; x.beginPath(); x.moveTo(fx, fy + o); x.quadraticCurveTo(cx2, cy2 + o, fx + dx, fy + dy + o); x.stroke(); } } });
  // ---- trunk
  clip(R.torso, (a, b, w, h) => {
    const X = (u) => a + inset * S + u * (w - 2 * inset * S), Y = (y) => b + inset * S + ((1.58 - y) / 0.74) * (h - 2 * inset * S), U = (mx, y, back) => { const d = around(mx, prof(TORSO, y)[0], NT); return X(back ? (d > 0 ? 1 - d : -d) : 0.5 + d); };
    x.fillStyle = base || css(shirt); x.fillRect(a, b, w, Y(1.06) - b); x.fillStyle = base || css(pants); x.fillRect(a, Y(1.06), w, h);
    folds(R.torso, 16, 34, 1.4, H ? 0.3 : 0.13, 0.02, 0.62); folds(R.torso, 10, 30, 1.2, H ? 0.3 : 0.14, 0.72, 0.98);
    const seam = (pts, s = 1) => { line(pts, 2.2 * s, H ? dk(0.55) : dk(0.4)); if (!H) line(pts.map(([p, q]) => [p + 2.4 * px, q]), 0.8, lt(0.16)); };
    if (work) {
      const vc = base ? '#b4b4b4' : css(vest);
      x.fillStyle = vc; x.fillRect(a, Y(1.535), w, Y(1.036) - Y(1.535));
      if (!H) { folds(R.torso, 14, 40, 1.0, 0.1, 0.08, 0.7); for (const u of [0.25, 0.75]) soft(X(u), Y(1.2), w * 0.1, h * 0.4, dk, 0.16); }
      else folds(R.torso, 12, 40, 1.0, 0.18, 0.08, 0.7);
      // arm holes and the neck
      const hole = (u, g) => { x.beginPath(); x.ellipse(X(u), Y(1.515), w * (0.088 + g), h * (0.232 + g * 1.6), 0, 0, 7); };
      for (const u of [0.25, 0.75]) { hole(u, 0.011); x.fillStyle = H ? '#d0d0d0' : css(vest, 0.72); x.fill(); hole(u, 0); x.fillStyle = base || css(shirt); x.fill(); if (!H) soft(X(u), Y(1.33), w * 0.075, h * 0.06, dk, 0.35); }
      const V2 = (g) => { x.beginPath(); x.moveTo(U(-0.064 - g, 1.52), Y(1.56)); x.lineTo(X(0.5), Y(1.36 - g * 1.6)); x.lineTo(U(0.064 + g, 1.52), Y(1.56)); x.closePath(); };
      V2(0.009); x.fillStyle = H ? '#d0d0d0' : css(vest, 0.72); x.fill(); V2(0); x.fillStyle = base || css(shirt); x.fill();
      x.fillStyle = base || css(shirt); x.fillRect(X(0), b, U(0.06, 1.5, false) - X(0.5), Y(1.515) - b); x.fillRect(X(1) - (U(0.06, 1.5) - X(0.5)), b, U(0.06, 1.5) - X(0.5) + 2, Y(1.515) - b);
      if (!H) { V2(0); x.save(); x.clip(); soft(X(0.5), Y(1.5), w * 0.07, h * 0.12, dk, 0.35); line([[X(0.5), Y(1.55)], [X(0.5), Y(1.36)]], 1.2, dk(0.35)); for (const y of [1.46, 1.41]) { x.fillStyle = css(shirt, 1.6); x.beginPath(); x.arc(X(0.5) + 3 * px, Y(y), 1.7 * px, 0, 7); x.fill(); } x.restore(); }
      // reflective tape: silver between two bands
      const tape = (draw, vert) => { draw(1.34, H ? '#d8d8d8' : 'rgba(250,250,190,0.9)'); draw(1, H ? '#ececec' : '#c3cad2'); };
      const band = (y) => tape((g, col) => { const t = 0.0215 * g; x.fillStyle = col; x.fillRect(a, Y(y + t), w, Y(y - t) - Y(y + t)); });
      band(1.115); band(1.235);
      for (const back of [0, 1]) for (const s of [-1, 1]) tape((g, col) => { const t = 0.0165 * g, P = []; for (const y of steps(1.25, 1.5, 6)) P.push([U(s * (0.094 - t), y, back), Y(y)]); for (const y of steps(1.5, 1.25, 6)) P.push([U(s * (0.094 + t), y, back), Y(y)]); x.fillStyle = col; x.beginPath(); P.forEach(([p, q], i) => (i ? x.lineTo(p, q) : x.moveTo(p, q))); x.fill(); });
      if (!H) { x.save(); x.globalAlpha = 0.5; for (const y of [1.115, 1.235]) for (let i = 0; i < 90; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,0.5)' : 'rgba(110,120,135,0.35)'; x.fillRect(a + (i / 90) * w, Y(y + 0.0215), w / 180, Y(y - 0.0215) - Y(y + 0.0215)); } x.restore(); }
      // zip, hem, pockets, badge, name on the back
      line([[X(0.5), Y(1.36)], [X(0.5), Y(1.036)]], 4.2, H ? '#dcdcdc' : dk(0.55)); if (!H) for (let y = 1.355; y > 1.04; y -= 0.006) { x.fillStyle = 'rgba(200,205,212,0.85)'; x.fillRect(X(0.5) - 1.3 * px, Y(y), 2.6 * px, 1.1 * px); }
      seam([[a, Y(1.044)], [a + w, Y(1.044)]]);
      for (const s of [-1, 1]) { const y0 = 1.205, y1 = 1.14; const p = [[U(s * 0.045, y0), Y(y0)], [U(s * 0.045, y1), Y(y1)], [U(s * 0.128, y1), Y(y1)], [U(s * 0.128, y0), Y(y0)]]; if (H) { x.fillStyle = '#c4c4c4'; x.beginPath(); p.forEach(([u, v], i) => (i ? x.lineTo(u, v) : x.moveTo(u, v))); x.fill(); } seam([...p, p[0]], 0.8); seam([[p[0][0], Y(y0 - 0.014)], [p[3][0], Y(y0 - 0.014)]], 0.7); }
      { const bx = U(0.128, 1.33) - 2 * px, by = Y(1.345), bw = 21 * px, bh = 29 * px; x.fillStyle = H ? '#dedede' : '#f3f5f7'; x.fillRect(bx - bw / 2, by, bw, bh); if (!H) { x.fillStyle = '#1d5fae'; x.fillRect(bx - bw / 2, by, bw, 6 * px); x.fillStyle = css(skin); x.fillRect(bx - 4.5 * px, by + 8 * px, 9 * px, 10 * px); x.fillStyle = css(hair); x.fillRect(bx - 4.5 * px, by + 8 * px, 9 * px, 3 * px); x.fillStyle = '#9aa3ad'; x.fillRect(bx - 7 * px, by + 21 * px, 14 * px, 1.6 * px); x.fillRect(bx - 7 * px, by + 24.5 * px, 10 * px, 1.6 * px); } }
      if (!H) for (const o of [0, w]) { x.save(); x.font = `bold ${Math.round(25 * px)}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = css(mixc(vest, [20, 22, 28], 0.86), 1, 0.9); x.fillText('ایمنی', a + o, Y(1.365)); x.restore(); }
    } else {
      // a jacket or a shirt: collar, front opening, buttons, pockets
      if (k.vest) { x.fillStyle = base || css(vest); x.fillRect(a, Y(1.56), w, Y(1.036) - Y(1.56)); folds(R.torso, 18, 38, 1.2, H ? 0.24 : 0.12, 0.04, 0.7); x.beginPath(); x.moveTo(U(-0.05, 1.53), Y(1.57)); x.lineTo(X(0.5), Y(1.3)); x.lineTo(U(0.05, 1.53), Y(1.57)); x.closePath(); x.fillStyle = base || css(shirt, 1.25); x.fill(); for (const s of [-1, 1]) { x.beginPath(); x.moveTo(U(s * 0.05, 1.53), Y(1.57)); x.lineTo(X(0.5), Y(1.3)); x.lineTo(U(s * 0.052, 1.38), Y(1.38)); x.lineTo(U(s * 0.083, 1.44), Y(1.45)); x.closePath(); x.fillStyle = H ? '#c0c0c0' : css(vest, 0.82); x.fill(); } }
      else for (const s of [-1, 1]) { x.beginPath(); x.moveTo(X(0.5), Y(1.5)); x.lineTo(U(s * 0.055, 1.53), Y(1.57)); x.lineTo(U(s * 0.075, 1.48), Y(1.485)); x.closePath(); x.fillStyle = H ? '#c0c0c0' : css(shirt, 1.2); x.fill(); }
      const top = k.vest ? 1.3 : 1.5; seam([[X(0.5), Y(top)], [X(0.5), Y(1.04)]]); for (let y = top - 0.04; y > 1.06; y -= 0.065) { x.fillStyle = H ? '#e0e0e0' : css(k.vest ? vest : shirt, 0.5); x.beginPath(); x.arc(X(0.5) - 4 * px, Y(y), 2 * px, 0, 7); x.fill(); }
      for (const s of [-1, 1]) seam([[U(s * 0.06, 1.17), Y(1.19)], [U(s * 0.135, 1.13), Y(1.11)]], 0.9);
    }
    // belt, fly and pockets of the trousers
    x.fillStyle = H ? '#d2d2d2' : '#19191c'; x.fillRect(a, Y(1.082), w, Y(1.045) - Y(1.082)); if (!H) { line([[a, Y(1.079)], [a + w, Y(1.079)]], 0.8, lt(0.22)); line([[a, Y(1.048)], [a + w, Y(1.048)]], 0.8, lt(0.14)); }
    for (const u of [0.12, 0.33, 0.42, 0.58, 0.67, 0.88]) { x.fillStyle = H ? '#e4e4e4' : css(pants, 0.86); x.fillRect(X(u) - 3 * px, Y(1.09), 6 * px, Y(1.036) - Y(1.09)); }
    seam([[X(0.5), Y(1.04)], [X(0.5), Y(0.92)]]); for (const s of [-1, 1]) seam([[U(s * 0.09, 1.03), Y(1.04)], [U(s * 0.15, 0.98), Y(0.965)]]);
    for (const u of [0.13, 0.87]) { x.strokeStyle = H ? dk(0.5) : dk(0.34); x.lineWidth = 1.6 * px; x.strokeRect(X(u) - 17 * px, Y(1.0), 34 * px, 28 * px); }
  });
  // ---- sleeves
  clip(R.arm, (a, b, w, h) => {
    const jacket = !work && k.vest, col = jacket ? vest : shirt, Y = (y) => b + ((1.558 - y) / 0.58) * h; x.fillStyle = base || css(col); x.fillRect(a, b, w, h);
    folds(R.arm, 9, 20, 0.9, H ? 0.34 : 0.16, 0.08, 0.4); folds(R.arm, 13, 24, 0.9, H ? 0.42 : 0.2, 0.46, 0.7); folds(R.arm, 8, 22, 0.6, H ? 0.36 : 0.17, 0.8, 0.95);
    if (!H) soft(a + w * 0.5, Y(1.21), w * 0.4, h * 0.05, dk, 0.12);
    if (work) { for (const [g, cc] of [[1.36, H ? '#d0d0d0' : 'rgba(250,250,190,0.9)'], [1, H ? '#e8e8e8' : '#c3cad2']]) { x.fillStyle = cc; x.fillRect(a, Y(1.345 + 0.016 * g), w, Y(1.345 - 0.016 * g) - Y(1.345 + 0.016 * g)); } }
    x.fillStyle = H ? '#c8c8c8' : css(col, 0.8); x.fillRect(a, Y(1.018), w, h); line([[a, Y(1.018)], [a + w, Y(1.018)]], 1.6, dk(0.4)); line([[a + 2 * px, b], [a + 2 * px, b + h]], 1.6, dk(0.3));
  });
  // ---- trousers: knee patches, cargo pockets, dirt towards the hem
  clip(R.leg, (a, b, w, h) => {
    const Y = (y) => b + ((1 - y) / 0.9) * h; x.fillStyle = base || css(pants); x.fillRect(a, b, w, h);
    folds(R.leg, 9, 26, 1.1, H ? 0.34 : 0.18, 0.04, 0.3); folds(R.leg, 13, 26, 0.9, H ? 0.42 : 0.22, 0.46, 0.62); folds(R.leg, 14, 26, 0.7, H ? 0.46 : 0.22, 0.84, 0.99);
    if (!H) { const g = x.createLinearGradient(0, Y(0.35), 0, Y(0.1)); g.addColorStop(0, 'rgba(120,104,80,0)'); g.addColorStop(1, 'rgba(120,104,80,0.34)'); x.fillStyle = g; x.fillRect(a, Y(0.35), w, h); }
    line([[a + w * 0.25, b], [a + w * 0.25, b + h]], 1.6, dk(H ? 0.5 : 0.36)); if (!H) line([[a + w * 0.25 + 2.4 * px, b], [a + w * 0.25 + 2.4 * px, b + h]], 0.7, lt(0.13)); line([[a + w * 0.72, b], [a + w * 0.72, b + h]], 1.4, dk(H ? 0.45 : 0.26));
    if (work) { x.fillStyle = H ? '#c2c2c2' : css(pants, 0.86); x.fillRect(a + w * 0.66, Y(0.74), w * 0.22, Y(0.6) - Y(0.74)); x.strokeStyle = dk(0.45); x.lineWidth = 1.5 * px; x.strokeRect(a + w * 0.66, Y(0.74), w * 0.22, Y(0.6) - Y(0.74)); line([[a + w * 0.66, Y(0.71)], [a + w * 0.88, Y(0.71)]], 1.4, dk(0.4)); for (const [g, cc] of [[1.36, H ? '#d0d0d0' : 'rgba(250,250,190,0.9)'], [1, H ? '#e8e8e8' : '#c3cad2']]) { x.fillStyle = cc; x.fillRect(a, Y(0.285 + 0.018 * g), w, Y(0.285 - 0.018 * g) - Y(0.285 + 0.018 * g)); } }
    line([[a, Y(0.128)], [a + w, Y(0.128)]], 1.5, dk(0.4));
  });
  // ---- hair, skin, helmet, gloves, boots, plain colours
  fill(R.hair, base || css(hair)); clip(R.hair, (a, b, w, h) => { for (let i = 0; i < 260; i++) { const hx = a + rnd() * w, y0 = b + rnd() * h * 0.8, l = h * (0.15 + rnd() * 0.35); line([[hx, y0], [hx + (rnd() - 0.5) * 5 * px, y0 + l]], 0.8 + rnd(), i % 2 ? dk(H ? 0.4 : 0.22) : H ? lt(0.3) : css(hair, 1.7, 0.35)); } });
  fill(R.skin, base || css(skin, 0.97)); fill(R.helmet, base || css(rgb(k.helmet || '#ffffff'))); if (!H) clip(R.helmet, (a, b, w, h) => { for (let i = 0; i < 16; i++) line([[a + rnd() * w, b + rnd() * h], [a + rnd() * w, b + rnd() * h]], 0.5, i % 2 ? dk(0.09) : lt(0.16)); });
  const gl = rgb(k.gloves || k.skin); fill(R.glove, base || css(gl)); clip(R.glove, (a, b, w, h) => { folds(R.glove, 12, 18, 1.4, H ? 0.32 : 0.15, 0.1, 1); x.fillStyle = H ? '#c8c8c8' : css(gl, 0.62); x.fillRect(a, b, w, h * 0.13); line([[a, b + h * 0.13], [a + w, b + h * 0.13]], 1.4, dk(0.4)); if (!H) soft(a + w * 0.5, b + h * 0.4, w * 0.6, h * 0.25, dk, 0.1); });
  const bt = rgb(k.boots); fill(R.boot, base || css(bt)); clip(R.boot, (a, b, w, h) => {
    folds(R.boot, 10, 16, 1.2, H ? 0.3 : 0.16, 0.2, 0.8); if (!H) { const g = x.createLinearGradient(0, b + h * 0.6, 0, b + h); g.addColorStop(0, 'rgba(130,112,86,0)'); g.addColorStop(1, 'rgba(130,112,86,0.35)'); x.fillStyle = g; x.fillRect(a, b, w, h); }
    // laces up the front of the shaft and over the instep
    for (let i = 0; i < 6; i++) { const y = b + h * (0.13 + i * 0.062); line([[a + w * 0.43, y], [a + w * 0.57, y + 4 * px]], 1.8, H ? '#e0e0e0' : '#d9c7a0'); line([[a + w * 0.57, y], [a + w * 0.43, y + 4 * px]], 1.8, H ? '#d0d0d0' : '#c4b089'); }
    for (let i = 0; i < 4; i++) { const y = b + h * (0.68 + i * 0.045); line([[a + w * 0.4, y], [a + w * 0.6, y + 2 * px]], 1.8, H ? '#e0e0e0' : '#d9c7a0'); }
    line([[a, b + h * 0.86], [a + w, b + h * 0.86]], 1.6, dk(0.5)); line([[a, b + h * 0.52], [a + w, b + h * 0.52]], 1.4, dk(0.35));
  });
  if (!H) { fill(SW.white, '#f2f4f5'); fill(SW.black, '#17181b'); fill(SW.strap, '#2a2b2f'); fill(SW.metal, '#b9bec6'); fill(SW.leather, '#6a4a2c'); fill(SW.sole, '#191919'); fill(SW.red, '#d02a22'); fill(SW.tape, '#ffd23a'); }
  // ---- the eye
  if (!H) clip(R.eye, (a, b, w, h) => {
    const cx = a + w / 2, cy = b + h / 2, r = w * 0.5, ir = mixc([58, 36, 20], [92, 70, 44], ((skin[0] * 7) % 10) / 10); x.fillStyle = '#eceae4'; x.fillRect(a, b, w, h); soft(cx, cy, r, r, (q) => `rgba(255,255,255,${q})`, 0.6);
    for (let i = 0; i < 14; i++) { const t = rnd() * 6.28; line([[cx + Math.cos(t) * r * 0.98, cy + Math.sin(t) * r * 0.98], [cx + Math.cos(t + 0.15) * r * 0.62, cy + Math.sin(t + 0.15) * r * 0.62]], 0.4, 'rgba(190,60,50,0.28)'); }
    x.fillStyle = css(ir, 0.45); x.beginPath(); x.arc(cx, cy, r * 0.47, 0, 7); x.fill(); for (let i = 0; i < 44; i++) { const t = (i / 44) * 6.28; line([[cx + Math.cos(t) * r * 0.18, cy + Math.sin(t) * r * 0.18], [cx + Math.cos(t) * r * 0.42, cy + Math.sin(t) * r * 0.42]], 0.7, css(ir, 0.9 + rnd() * 0.9, 0.8)); }
    x.fillStyle = '#070505'; x.beginPath(); x.arc(cx, cy, r * 0.2, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,0.95)'; x.beginPath(); x.arc(cx + r * 0.15, cy - r * 0.17, r * 0.075, 0, 7); x.fill();
  });
  // ---- the face
  clip(R.face, (a, b, w, h) => {
    const Y = (y) => b + inset * S + ((0.236 - y) / 0.25) * (h - 2 * inset * S), X = (mx, y) => a + inset * S + (0.5 + around(mx, prof(HEAD, y)[0], NH) * PI / FACE) * (w - 2 * inset * S), fem = k.female, sp = (mx, y, rx, ry, col, al) => soft(X(mx, y), Y(y), rx * 1150 * px, ry * 1020 * px, col, al);
    x.fillStyle = base || css(skin); x.fillRect(a, b, w, h);
    if (H) { for (let i = 0; i < 900; i++) { x.fillStyle = i % 2 ? lt(0.07) : dk(0.08); x.fillRect(a + rnd() * w, b + rnd() * h, 1.5 * px, 1.5 * px); } }
    else {
      const red = (q) => `rgba(196,62,44,${q})`, sha = (q) => css(mixc(skin, [60, 20, 16], 0.62), 1, q), hi = (q) => `rgba(255,240,220,${q})`;
      for (const s of [-1, 1]) { sp(s * 0.042, 0.094, 0.026, 0.02, red, 0.17); sp(s * 0.0315, 0.128, 0.022, 0.014, sha, 0.42); sp(s * 0.032, 0.1135, 0.017, 0.007, sha, 0.16); sp(s * 0.05, 0.062, 0.016, 0.026, sha, 0.14); sp(s * 0.02, 0.085, 0.004, 0.012, sha, 0.24); }
      sp(0, 0.102, 0.013, 0.01, red, 0.2); sp(0, 0.122, 0.005, 0.02, hi, 0.2); sp(0, 0.168, 0.035, 0.014, hi, 0.12); sp(0, 0.047, 0.018, 0.0045, sha, 0.3); sp(0, 0.03, 0.018, 0.01, red, 0.07); sp(0, 0.004, 0.06, 0.014, sha, 0.4);
      for (const s of [-1, 1]) sp(s * 0.0068, 0.0935, 0.0042, 0.003, (q) => `rgba(40,12,8,${q})`, 0.85); sp(0, 0.0915, 0.014, 0.003, sha, 0.4);
      // lips
      const lip = fem ? mixc(skin, [186, 48, 56], 0.62) : mixc(skin, [150, 62, 54], 0.5), L = (up) => { x.beginPath(); x.moveTo(X(-0.0225, 0.065), Y(0.0652)); if (up) { x.quadraticCurveTo(X(-0.012, 0.072), Y(0.0745), X(-0.0045, 0.074), Y(0.0757)); x.quadraticCurveTo(X(0, 0.072), Y(0.0735), X(0.0045, 0.074), Y(0.0757)); x.quadraticCurveTo(X(0.012, 0.072), Y(0.0745), X(0.0225, 0.065), Y(0.0652)); } else x.bezierCurveTo(X(-0.012, 0.055), Y(0.0525), X(0.012, 0.055), Y(0.0525), X(0.0225, 0.065), Y(0.0652)); x.closePath(); };
      L(true); x.fillStyle = css(lip, 0.84); x.fill(); L(false); x.fillStyle = css(lip, 1.02); x.fill(); sp(0, 0.0585, 0.011, 0.0025, hi, 0.24);
      line([[X(-0.0235, 0.066), Y(0.0658)], [X(-0.01, 0.0655), Y(0.0648)], [X(0, 0.0655), Y(0.0655)], [X(0.01, 0.0655), Y(0.0648)], [X(0.0235, 0.066), Y(0.0658)]], 1.9, 'rgba(48,14,14,0.85)');
      // stubble or beard, sideburns, brows
      if (!fem) for (let i = 0; i < (k.beard ? 5200 : 1500); i++) { const mx = (rnd() - 0.5) * 0.136, my = rnd() * 0.112 - 0.008, z = Math.abs(mx) < 0.05 ? 0.06 : 0.02, m = beardAt(mx, my, z); if (rnd() > m) continue; const p = X(mx, my), q = Y(my); line([[p, q], [p + (rnd() - 0.5) * 2.4 * px, q + (k.beard ? 5 : 1) * px * (0.6 + rnd())]], k.beard ? 1.1 : 0.9, css(hair, 0.75 + rnd() * 0.6, k.beard ? 0.8 : 0.24)); }
      for (const s of [-1, 1]) for (let i = 0; i < 70; i++) { const t = rnd(), mx = s * lerp(0.0125, 0.0515, t), my = 0.1455 + 0.0065 * Math.sin(t * 2.2) - (t > 0.6 ? (t - 0.6) * 0.012 : 0) + (rnd() - 0.5) * (fem ? 0.0028 : 0.0058) * (1.15 - t * 0.6), p = X(mx, my), q = Y(my); line([[p, q], [p + s * 4.4 * px, q - (1.6 - t * 2.4) * px]], 1.1, css(hair, 0.8, 0.8)); }
      if (fem) for (const s of [-1, 1]) line([[X(s * 0.019, 0.131), Y(0.1325)], [X(s * 0.031, 0.136), Y(0.1385)], [X(s * 0.046, 0.132), Y(0.1335)]], 2.2, 'rgba(30,16,14,0.55)');
      for (let i = 0; i < 60; i++) { x.fillStyle = css(mixc(skin, [90, 40, 24], 0.5), 1, 0.1); x.fillRect(a + rnd() * w, b + rnd() * h, 1.6 * px, 1.6 * px); }
    }
  });
  if (!H) { x.save(); x.fillStyle = x.createPattern(grainTile(), 'repeat'); x.globalAlpha = 0.5; x.fillRect(0, 0, S, S * 0.5); x.fillRect(S * 0.5, S * 0.5, S * 0.125, S * 0.25); x.fillRect(S * 0.5, S * 0.75, S * 0.25, S * 0.25); x.globalAlpha = 0.12; x.fillRect(0, S * 0.5, S * 0.5, S * 0.5); x.restore(); }
  return c;
}
let relief = {};
function reliefTex(work, S) {
  const key = work + '_' + S; if (relief[key]) return relief[key];
  const c = paintSheet({ skin: '#888888', shirt: '#888888', pants: '#888888', vest: work ? '#888888' : null, helmet: work ? '#888888' : null, hair: '#888888', boots: '#888888', gloves: '#888888' }, S, true), d = c.getContext('2d').getImageData(0, 0, S, S).data;
  let a = new Float32Array(S * S), b = new Float32Array(S * S); for (let i = 0; i < a.length; i++) a[i] = d[i * 4] / 255;
  // softened, so edges are rounded folds and not cuts, then a trace of weave on top
  for (let it = 0; it < 2; it++) { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x; b[i] = (a[i] * 2 + a[y * S + Math.min(S - 1, x + 1)] + a[y * S + Math.max(0, x - 1)] + a[Math.min(S - 1, y + 1) * S + x] + a[Math.max(0, y - 1) * S + x]) / 6; } [a, b] = [b, a]; }
  const o = new Uint8Array(S * S * 4), str = 5.5 * (S / 512);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, weave = y < S / 2 ? ((x + y) & 1 ? 0.05 : -0.05) : 0, nx = (a[y * S + Math.max(0, x - 1)] - a[y * S + Math.min(S - 1, x + 1)]) * str + weave, ny = (a[Math.min(S - 1, y + 1) * S + x] - a[Math.max(0, y - 1) * S + x]) * str + (y < S / 2 && x & 1 ? 0.04 : 0), l = Math.hypot(nx, ny, 1), j = ((S - 1 - y) * S + x) * 4;
    o[j] = (nx / l * 0.5 + 0.5) * 255; o[j + 1] = (ny / l * 0.5 + 0.5) * 255; o[j + 2] = (1 / l * 0.5 + 0.5) * 255; o[j + 3] = 255;
  }
  const t = new THREE.DataTexture(o, S, S); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return (relief[key] = t);
}
// the two materials of a look: cloth and skin, and the shiny things. Kept while somebody wears them
const looks = new Map();
export function bodyMats(k, big) {
  const S = G.quality === 'low' ? 256 : big ? (G.quality === 'med' ? 512 : 1024) : G.quality === 'med' ? 256 : 512, work = !!k.vest && !!k.helmet;
  const key = [S, k.skin, k.shirt, k.pants, k.vest, k.helmet, k.hair, k.boots, k.gloves, k.beard, k.female].join('|');
  let e = looks.get(key);
  if (!e) {
    const map = new THREE.CanvasTexture(paintSheet(k, S, false)); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = big ? 8 : 4;
    const nm = G.quality === 'low' ? null : reliefTex(work, 512);
    const a = new THREE.MeshStandardMaterial({ map, normalMap: nm, normalScale: new THREE.Vector2(0.85, 0.85), vertexColors: true, roughness: 0.82, metalness: 0 }), s = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.2, metalness: 0.05 });
    a.userData.own = s.userData.own = true; a.userData.srf = s.userData.srf = [0, 0, 0, 0.8];
    e = { key, a, s, map, n: 0 }; looks.set(key, e);
  }
  e.n++; e.t = performance.now(); return e;
}
export function dropMats(e) {
  if (!e) return; e.n--;
  if (looks.size > 60) for (const [k2, q] of looks) if (q.n <= 0 && looks.size > 40) { q.a.dispose(); q.s.dispose(); q.map.dispose(); looks.delete(k2); }
}
