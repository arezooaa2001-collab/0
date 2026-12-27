'use strict';
/* ---------- the forest: 4 km x 4 km, grown from one seed and streamed around the camera ---------- */
const HALF = 2000, LAT = 4, LN = HALF * 2 / LAT + 1, CELL = 7;
const CAMP = { x: 0, z: 0 }, BASE = { x: 40, z: -330 }, LAKE = { x: 105, z: 62, r: 40 };
const MINE = { x: -112, z: 58 }, VILLAGE = { x: 150, z: -130 }, VALLEY = { x: -235, z: -165 };
/* where the seven pieces of the talisman lie, and what stands there */
const SHARDS = [{ x: -70, z: -62, k: 'swing' }, { x: 83, z: 165, k: 'candles' }, { x: -250, z: 20, k: 'well' }, { x: 236, z: 44, k: 'stones' }, { x: -87, z: -239, k: 'eyes' }, { x: 253, z: -269, k: 'straw' }, { x: -268, z: -338, k: 'den' }];
const START = { x: -21, z: 26 };

const World = (() => {
  /** weather, set by Nature: rain, wind, mist and how dark the clouds are, each 0..1 */
  const WX = { rain: 0, wind: 0, mist: 0, dark: 0, rainU: { value: 0 } };
  /* winding footpaths between the places people live in */
  const PATHS = [[CAMP, MINE, 7], [CAMP, { x: 62, z: 42 }, 4], [CAMP, VILLAGE, 11], [CAMP, BASE, 14], [MINE, VALLEY, 16]].map(([a, b, w], i) => { const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz); return { a, l, ux: dx / l, uz: dz / l, w, i }; });
  function pathD(x, z) { let m = 99; for (const p of PATHS) { const dx = x - p.a.x, dz = z - p.a.z, f = dx * p.ux + dz * p.uz; if (f < -3 || f > p.l + 3) continue; const o = Math.sin(clamp(f / p.l) * Math.PI) * Math.sin(f / 31 + p.i) * p.w, s = Math.abs(dx * p.uz - dz * p.ux - o); if (s < m) m = s; } return m; }
  const lattice = new Float32Array(LN * LN).fill(NaN);
  function rawH(x, z) {
    let h = 3.6 + 15 * (vnoise(x / 190, z / 190, 1) - .42) + 4.5 * (vnoise(x / 70, z / 70, 2) - .5) + 1.1 * (vnoise(x / 24, z / 24, 3) - .5);
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z); h = lerp(-2.6, h, smooth((dl - 14) / (LAKE.r - 8)));
    h = lerp(2.4, h, smooth((Math.hypot(x - CAMP.x, z - CAMP.z) - 20) / 42));
    h = lerp(4, h, smooth((Math.hypot(x - BASE.x, z - BASE.z) - 30) / 46));
    h = lerp(4.6, h, smooth((Math.hypot(x - MINE.x, z - MINE.z) - 13) / 24));
    h = lerp(4.4, h, smooth((Math.hypot(x - VILLAGE.x, z - VILLAGE.z) - 25) / 34));
    const dv = Math.hypot(x - VALLEY.x, z - VALLEY.z); if (dv < 90) { h = lerp(1.5, h, smooth((dv - 20) / 30)); const gate = smooth(Math.abs(angDiff(Math.atan2(x - VALLEY.x, z - VALLEY.z), .5)) / .8 - .3); h += 8.5 * Math.exp(-(((dv - 35) / 8.5) ** 2)) * gate * (.55 + .9 * vnoise(x / 9, z / 9, 4)); }
    const e = Math.max(Math.abs(x), Math.abs(z)) - (HALF - 150); if (e > 0) h += e * e * .012;
    return h;
  }
  function lat(i, j) {
    if (i < 0 || j < 0 || i >= LN || j >= LN) return 60;
    const k = j * LN + i; let h = lattice[k];
    if (h !== h) h = lattice[k] = rawH(i * LAT - HALF, j * LAT - HALF);
    return h;
  }
  /** exact height of the drawn ground */
  function ground(x, z) {
    const u = (x + HALF) / LAT, v = (z + HALF) / LAT, i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
    const b = lat(i + 1, j), c = lat(i, j + 1);
    if (fx + fz < 1) { const a = lat(i, j); return a + (b - a) * fx + (c - a) * fz; }
    const d = lat(i + 1, j + 1); return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  }

  /* ----- tree species ----- */
  const col = h => new THREE.Color(h);
  const shade = (lo, mid, hi, y0, y1) => { const a = col(lo), b = col(mid), d = col(hi); return (c, x, y, z) => { const t = clamp((y - y0) / (y1 - y0)) + (hash(x * 9, z * 9 + y * 13) - .5) * .16; t < .5 ? c.copy(a).lerp(b, clamp(t * 2)) : c.copy(b).lerp(d, clamp(t * 2 - 1)); }; };
  function trunkR(T, y) { return T.r * (1 - .62 * clamp(y / T.H)) + T.r * T.flare * Math.exp(-y * 2.4); }
  function tubeTrunk(T, seg, rings) {
    const P = [], N = [], C = [], F = [], I = [], X = [], a = col(T.bark[0]), b = col(T.bark[1]);
    for (let j = 0; j <= rings; j++) {
      const y = T.H * Math.pow(j / rings, 1.5);
      for (let i = 0; i <= seg; i++) {
        const an = i / seg * TAU, r = trunkR(T, y) * lobes(T, an, y);
        P.push(Math.cos(an) * r, y, Math.sin(an) * r); N.push(Math.cos(an), .1, Math.sin(an)); barkColor(T, an, y, _c, a, b); C.push(_c.r, _c.g, _c.b); F.push(y > 2 ? (y / T.H) ** 2 * .25 : 0); X.push(2 + i / seg * .999, y);
        if (j < rings && i < seg) { const k = j * (seg + 1) + i; I.push(k, k + seg + 1, k + 1, k + 1, k + seg + 1, k + seg + 2); }
      }
    }
    const g = new THREE.BufferGeometry();
    for (const [n, d, s] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['flex', F, 1], ['uv', X, 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(d, s));
    g.setIndex(I); return g;
  }
  const lobes = (T, a, y) => 1 + T.lobe * Math.cos(a * 5 + 1) * Math.exp(-y * 1.5);
  function barkColor(T, a, y, c, lo, hi) {
    if (T.birch) { const s = vnoise(a * 2.2 + 9, y * 5.5, 5); c.copy(hi); if (s > .7) c.copy(lo); else c.multiplyScalar(.9 + .1 * Math.cos(a)); return; }
    const s = vnoise(a * 4.5 + 20, y * 1.1, 8); c.copy(lo).lerp(hi, s * .9 + .1); if (y < .5) c.lerp(_moss, (1 - y * 2) * .45);
  }
  const _moss = col('#5f8a35');
  function crown(list, det, cols, y0, y1, flex = .16) {
    return list.map(([x, y, z, r, sy = .82], i) => paint(blob(r, det, i + 1), shade(...cols, y0, y1), { p: [x, y, z], s: [1, sy, 1], flex }));
  }
  /** leaf cards all over a crown, shaded like the crown itself; d = detail (1 phone, 2 computer) */
  const cards = (list, d, cols, y0, y1, size = .52, flex = .2) => leafCards(list, d > 1 ? 13 : 6, size * (d > 1 ? 1 : 1.35), shade(...cols, y0 - .4, y1), flex);
  function branch(x, y, z, r0, len, tilt, yaw, bark) { return paint(Cyl(r0 * .45, r0, len, 6), bark, { p: [x + Math.sin(yaw) * Math.sin(tilt) * len / 2, y + Math.cos(tilt) * len / 2, z + Math.cos(yaw) * Math.sin(tilt) * len / 2], r: [tilt * Math.cos(yaw), 0, -tilt * Math.sin(yaw)], flex: .08 }); }
  function pineCrown(seg, tiers, cols) {
    const out = [];
    for (let t = 0; t < tiers; t++) {
      const k = t / (tiers - 1 || 1), y = lerp(2.5, 9.6, k), r = lerp(2.75, .75, k), h = lerp(2.9, 2.3, k);
      const P = [0, y + h, 0], I = [];
      for (let ring = 1; ring <= 2; ring++) for (let i = 0; i < seg; i++) {
        const a = (i + t * .5) / seg * TAU, z = ring === 2 ? (i % 2 ? .74 : 1.04) : .52, rr = r * z;
        P.push(Math.cos(a) * rr, y + (ring === 2 ? (i % 2 ? .28 : -.12) : h * .42), Math.sin(a) * rr);
      }
      for (let i = 0; i < seg; i++) { const n = (i + 1) % seg; I.push(0, 1 + n, 1 + i, 1 + i, 1 + n, 1 + seg + i, 1 + n, 1 + seg + n, 1 + seg + i); }
      P.push(0, y + h * .3, 0); const c = 1 + seg * 2; for (let i = 0; i < seg; i++) I.push(c, 1 + seg + i, 1 + seg + (i + 1) % seg);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
      const lo = col(cols[0]), mid = col(cols[1]), hi = col(cols[2]);
      out.push(paint(g, (c2, x, yy, z, i) => { if (i === 0) c2.copy(mid); else if (i <= seg) c2.copy(lo).lerp(mid, .55); else if (i <= seg * 2) c2.copy(mid).lerp(hi, .55 + .45 * k); else c2.copy(lo); }, { flex: .06 + .16 * k }));
    }
    return out;
  }
  const BROWN = ['#5b3a22', '#96683d'], RED = ['#6b3f26', '#a86a41'];
  const SPECIES = {
    pine: { name: 'کاج', H: 11.4, r: .33, flare: .5, lobe: .1, bark: RED, hp: 5, wood: 6, near: d => { const b = []; for (let t = 0; t < 6; t++) { const k = t / 5, y = lerp(2.5, 9.6, k), r = lerp(2.75, .75, k), n = Math.round(r * (d > 1 ? 4.4 : 2.6)); for (let i = 0; i < n; i++) { const a = i / n * TAU + t; b.push([Math.cos(a) * r * .74, y + .42, Math.sin(a) * r * .74, .5, .5]); } } return [...pineCrown(14, 6, ['#123c28', '#28683a', '#6db050']), leafCards(b, d > 1 ? 11 : 7, .56, shade('#174a30', '#2f7a42', '#8acb62', 2.4, 11), .16, 1)]; }, far: () => pineCrown(6, 3, ['#174a30', '#2f7a42', '#6fb354']), rad: 1.5 },
    oak: { name: 'بلوط', H: 7.2, r: .4, flare: .6, lobe: .16, bark: BROWN, hp: 6, wood: 7, cols: ['#1f5a2c', '#469a3a', '#a4d65a'] , rad: 2.4 },
    maple: { name: 'افرا', H: 6.6, r: .34, flare: .55, lobe: .14, bark: BROWN, hp: 5, wood: 6, cols: ['#a63a1e', '#e8782a', '#ffc74a'], rad: 2.2 },
    birch: { name: 'توس', H: 9.2, r: .21, flare: .4, lobe: .05, bark: ['#3b3a38', '#f1ece0'], birch: true, hp: 4, wood: 4, rad: 1.4 },
    kapok: { name: 'غول‌درخت', H: 15.5, r: .7, flare: 1.15, lobe: .34, bark: ['#6d5a45', '#b09a78'], hp: 9, wood: 14, rad: 3.4 }
  };
  const dim = (c, k) => '#' + col(c).multiplyScalar(k).getHexString();
  const oakBlobs = [[0, 7.4, 0, 2.25], [1.75, 6.3, .5, 1.6], [-1.6, 6.4, -.6, 1.65], [.2, 6.1, 1.85, 1.45], [-.3, 6.2, -1.8, 1.5], [.9, 8.4, -.6, 1.35], [-.9, 8.2, .8, 1.3]];
  SPECIES.oak.near = SPECIES.maple.near = function (d) { return [branch(.1, 3.6, 0, .17, 2.7, .75, 1.3, this.bark), branch(-.1, 4, 0, .15, 2.4, .7, 4.3, this.bark), branch(0, 4.4, 0, .14, 2.1, .7, 2.9, this.bark), ...crown(oakBlobs.map(([x, y, z, r]) => [x, y, z, r * .93]), d, this.cols.map(c => dim(c, .8)), 4.8, 9.4), cards(oakBlobs, d, this.cols, 4.8, 9.4)]; };
  SPECIES.oak.far = SPECIES.maple.far = function () { return crown([[0, 7.3, 0, 2.55], [1.5, 6.3, .5, 1.75], [-1.5, 6.4, -.6, 1.8]], 1, this.cols, 4.6, 9.4); };
  SPECIES.birch.near = d => { const b = [[0, 8.6, 0, 1.35, 1.25], [.7, 7, .3, 1.15, 1], [-.65, 6.6, -.3, 1.15, 1], [.1, 5.5, .75, .95, .9], [-.1, 5.7, -.85, .9, .9]], c = ['#5c9a2e', '#a8cf45', '#f0e86a']; return [...crown(b.map(([x, y, z, r, s]) => [x, y, z, r * .9, s]), d, c.map(q => dim(q, .8)), 4.6, 10.2, .22), cards(b, d, c, 4.6, 10.2, .42, .26)]; };
  SPECIES.birch.far = () => crown([[0, 8.3, 0, 1.4, 1.3], [0, 6.2, 0, 1.4, 1]], 1, ['#5c9a2e', '#a8cf45', '#f0e86a'], 4.6, 10.2, .22);
  const kap = ['#14532f', '#2f8a45', '#8bcf6a'];
  const kb = [[0, 16, 0, 3.1, .62], [3, 14.6, 1, 2.3, .6], [-2.6, 14.8, 1.8, 2.3, .6], [-1.6, 14.5, -2.7, 2.2, .6], [1.9, 14.9, -2.4, 2.1, .6]];
  SPECIES.kapok.near = function (d) {
    const v = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 2.2 + (i % 3) * .9, l = 3 + (i * 1.7 % 4); v.push(paint(Cyl(.035, .05, l, 4, true), ['#4d8f3a', '#2f6b33'], { p: [Math.cos(a) * r, 13.6 - l / 2, Math.sin(a) * r], flex: (x, y) => clamp((13.6 - y) * .1) })); }
    return [branch(.2, 10.6, 0, .3, 4, .95, 1.2, this.bark), branch(-.2, 11, 0, .28, 3.8, .9, 3.4, this.bark), branch(0, 11.4, .2, .26, 3.6, .9, 5.4, this.bark), ...v, ...crown(kb.map(([x, y, z, r, s]) => [x, y, z, r * .94, s]), d, kap.map(c => dim(c, .8)), 13, 18, .2), leafCards(kb, d > 1 ? 9 : 4, d > 1 ? .7 : 1, shade(...kap, 12.6, 18), .2)];
  };
  SPECIES.kapok.far = () => crown([[0, 15.6, 0, 3.6, .6], [2.4, 14.6, 1, 2.6, .55], [-2.4, 14.7, -1, 2.7, .55]], 1, kap, 13, 18, .2);
  const KEYS = Object.keys(SPECIES);

  /* ----- which trees stand where ----- */
  const trees = new Map(), cut = new Set();
  function clearing(x, z) { return Math.hypot(x - CAMP.x, z - CAMP.z) < 17 || Math.hypot(x - BASE.x, z - BASE.z) < 33 || Math.hypot(x - START.x, z - START.z) < 4 || Math.hypot(x - MINE.x, z - MINE.z) < 14 || Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 29 || Math.hypot(x - VALLEY.x, z - VALLEY.z) < 27 || SHARDS.some(s => Math.abs(x - s.x) < 7.5 && Math.abs(z - s.z) < 7.5); }
  function treeAt(cx, cz) {
    const key = (cx + 400) * 1000 + cz + 400; let t = trees.get(key); if (t !== undefined) return t;
    const x = (cx + .16 + .68 * hash(cx, cz, 11)) * CELL, z = (cz + .16 + .68 * hash(cx, cz, 12)) * CELL;
    const d = .5 + .68 * vnoise(x / 46, z / 46, 13);
    t = null;
    if (hash(cx, cz, 14) < d && !clearing(x, z) && pathD(x, z) > 2.3 && Math.max(Math.abs(x), Math.abs(z)) < HALF - 40) {
      const y = ground(x, z);
      if (y > .7) {
        const b = vnoise(x / 110, z / 110, 71), h = hash(cx, cz, 16); let type;
        if (h > .93) type = 'kapok'; else if (b < .36) type = h < .72 ? 'pine' : 'birch'; else if (b < .5) type = h < .5 ? 'oak' : h < .8 ? 'pine' : 'maple'; else if (b < .63) type = h < .7 ? 'oak' : h < .84 ? 'birch' : 'kapok'; else type = h < .5 ? 'maple' : h < .75 ? 'birch' : 'oak';
        const s = .82 + .5 * hash(cx, cz, 17), T = SPECIES[type];
        t = { key, x, z, y: y - .08, type, s, rot: hash(cx, cz, 18) * TAU, tint: .86 + .2 * hash(cx, cz, 19), r: T.r * s * 1.1, hp: Math.max(3, Math.round(T.hp * s)), max: 0, cut: cut.has(key), live: null };
        t.max = t.hp;
      }
    }
    trees.set(key, t); return t;
  }
  function eachTree(x, z, r, f) {
    const a = Math.floor((x - r) / CELL), b = Math.floor((x + r) / CELL), c = Math.floor((z - r) / CELL), d = Math.floor((z + r) / CELL);
    for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const t = treeAt(i, j); if (t && Math.hypot(t.x - x, t.z - z) <= r) f(t); }
  }
  function nearestTree(x, z, r, ok = t => true) { let best = null, bd = r; eachTree(x, z, r, t => { const d = Math.hypot(t.x - x, t.z - z); if (!t.cut && d < bd && ok(t)) { bd = d; best = t; } }); return best; }

  /* ----- instanced drawing ----- */
  const scene = new THREE.Scene(), inst = {}, decor = {};
  function pool(geo, mat, n, shadow) { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.castShadow = !!shadow; m.receiveShadow = false; m.count = 0; if (mat === treeMat || mat === bushMat) m.customDepthMaterial = leafDepth; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; }
  function put(m, x, y, z, s, rot, tint, sy = s) {
    if (m.count >= m.instanceMatrix.count) return; const k = m.count++ * 16, a = m.instanceMatrix.array, c = Math.cos(rot), n = Math.sin(rot);
    a[k] = c * s; a[k + 1] = 0; a[k + 2] = -n * s; a[k + 3] = 0; a[k + 4] = 0; a[k + 5] = sy; a[k + 6] = 0; a[k + 7] = 0; a[k + 8] = n * s; a[k + 9] = 0; a[k + 10] = c * s; a[k + 11] = 0; a[k + 12] = x; a[k + 13] = y; a[k + 14] = z; a[k + 15] = 1;
    if (tint !== undefined) { if (tint.isColor) _c.copy(tint); else _c.setRGB(tint, tint, tint); m.setColorAt(m.count - 1, _c); }
  }
  const sunDir = new THREE.Vector3(); let grim = 0;
  let sun, hemi, sky, water, gmesh, clouds, flies, R_TREE = 150;
  const gN = 88, grid = { i: 1e9, j: 1e9 };
  function init() {
    const lowEnd = G.touch;
    for (const k of KEYS) {
      const T = SPECIES[k]; T.key = k;
      T.canopy = merge(T.near(lowEnd ? 1 : 2)); T.trunkNear = tubeTrunk(T, 9, 9);
      const near = merge([T.trunkNear, T.canopy]), far = merge([tubeTrunk(T, 5, 3), ...T.far()]);
      inst[k] = [pool(near, treeMat, 420, true), pool(far, treeMat, 1500)];
    }
    // stumps left behind by finished cuts
    inst.stump = pool(merge([paint(Cyl(.36, .5, .85, 10), BROWN, { p: [0, .42, 0] }), paint(Cyl(.33, .33, .02, 12), '#e8c48a', { p: [0, .86, 0] }), paint(Cyl(.2, .2, .02, 12), '#cf9f5e', { p: [0, .87, 0] }), paint(Cyl(.1, .1, .02, 10), '#e8c48a', { p: [0, .88, 0] })]), solidMat, 300, true);
    // undergrowth
    const tuft = (() => { const P = [], C = [], F = [], N = [], X = []; // blades are painted by the ground below them, brighter toward the tip
      for (let i = 0; i < (lowEnd ? 7 : 10); i++) { const an = i * 2.4, r = .05 + .06 * (i % 4), h = .2 + .075 * (i % 4), w = .019, x = Math.cos(an) * r, z = Math.sin(an) * r, dx = Math.cos(an + 1.5) * w, dz = Math.sin(an + 1.5) * w, at = (k, e) => [x + Math.cos(an) * h * .55 * k * k + dx * e, h * k * (1 - .12 * k), z + Math.sin(an) * h * .55 * k * k + dz * e], q = [at(0, -1), at(0, 1), at(.55, .8), at(.55, -.8), at(1, 0)], v = [.62, .62, 1.05, 1.05, 1.55]; for (const j of [0, 1, 2, 0, 2, 3, 3, 2, 4]) { P.push(...q[j]); const c = v[j] * (.88 + .05 * (i % 5)); C.push(c, c * 1.04, c * .86); F.push([0, 0, .055, .055, .17][j]); N.push(0, 1, 0); X.push(-1, -1); } }
      const g = new THREE.BufferGeometry(); for (const [n, d, s] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['flex', F, 1], ['uv', X, 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(d, s)); return g; })();
    decor.grass = pool(tuft, leafMat2, lowEnd ? 2600 : 9000);
    const bb = [[0, .7, 0, 1.05, .85], [.8, .55, .25, .75, .85], [-.75, .55, -.2, .8, .85], [.1, .5, .8, .7, .85], [-.1, .5, -.8, .72, .85]]; decor.bush = pool(merge([...crown(bb.map(([x, y, z, r, s]) => [x, y, z, r * .92, s]), 1, ['#174a26', '#2f7230', '#7db04a'], 0, 1.6, .07), leafCards(bb, lowEnd ? 12 : 24, .27, shade('#1d5a2e', '#3d8f3c', '#a9dd64', 0, 1.6), .08)]), bushMat, 260, true);
    const fern = []; for (let i = 0; i < 8; i++) { const g = Cone(.13, 1, 3); fern.push(paint(g, ['#2c7a3a', '#8fd05c'], { s: [1, 1, .3], r: [1.05, i / 8 * TAU, 0], p: [Math.sin(i / 8 * TAU) * .42, .3, Math.cos(i / 8 * TAU) * .42], flex: .05 })); }
    decor.fern = pool(merge(fern), leafMat2, 420);
    decor.rock = pool(paint(blob(.7, 1, 9, .3), ['#6f7568', '#b9bfae'], { s: [1, .7, .85], p: [0, .15, 0] }), solidMat, 220, true);
    decor.shroom = pool(merge([paint(Cyl(.05, .07, .26, 7), '#fff1d6', { p: [0, .13, 0] }), paint(new THREE.SphereGeometry(.2, 12, 6, 0, TAU, 0, 1.6), ['#c8261e', '#f0503a'], { p: [0, .22, 0], s: [1, .8, 1] }), ...[0, 1.6, 3.2, 4.6].map(a => paint(Ball(.035, 6, 4), '#fff', { p: [Math.cos(a) * .13, .31, Math.sin(a) * .13] })), paint(Ball(.035, 6, 4), '#fff', { p: [0, .385, 0] })]), solidMat, 200);
    const petal = c => merge([paint(Cyl(.012, .015, .3, 4), '#4f9a3c', { p: [0, .15, 0], flex: .03 }), ...[0, 1, 2, 3, 4].map(i => paint(Ball(.06, 6, 4), c, { s: [1, .4, 1], p: [Math.cos(i * TAU / 5) * .075, .31, Math.sin(i * TAU / 5) * .075], flex: .06 })), paint(Ball(.045, 6, 4), '#ffd23f', { p: [0, .33, 0], flex: .06 })]);
    decor.f1 = pool(petal('#ffffff'), leafMat, 300); decor.f2 = pool(petal('#ff7fb0'), leafMat, 300); decor.f3 = pool(petal('#7aa8ff'), leafMat, 300);

    // ground
    const g = new THREE.BufferGeometry(), n = gN + 1, I = [];
    for (const [k, s] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * n * s), s));
    for (let j = 0; j < gN; j++) for (let i = 0; i < gN; i++) { const a = j * n + i; I.push(a, a + n, a + 1, a + n + 1, a + 1, a + n); }
    g.setIndex(I);
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d'); x.fillStyle = '#e6e6e6'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1500; i++) { const v = 205 + Math.floor(Math.random() * 50); x.strokeStyle = `rgba(${v},${v},${v - 10},.55)`; x.lineWidth = rnd(1, 2.6); const px = rnd(256), py = rnd(256), l = rnd(4, 12), a = rnd(-.6, .6); for (const ox of [0, -256, 256]) for (const oy of [0, -256, 256]) { x.beginPath(); x.moveTo(px + ox, py + oy); x.lineTo(px + ox + Math.sin(a) * l, py + oy - l); x.stroke(); } }
    const tx = new THREE.CanvasTexture(cv); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.anisotropy = 4; tx.colorSpace = THREE.SRGBColorSpace;
    const gm = new THREE.MeshLambertMaterial({ vertexColors: true, map: tx });
    gm.onBeforeCompile = s => { s.uniforms.uTime = U.time; s.uniforms.uWet = U.wet; s.uniforms.uSky = { value: sky.material.uniforms.b.value }; s.uniforms.uRain = WX.rainU; s.vertexShader = 'varying vec3 vGw;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGw=(modelMatrix*vec4(position,1.)).xyz;'); s.fragmentShader = 'varying vec3 vGw;uniform float uTime,uWet,uRain;uniform vec3 uSky;\n' + NOISE + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 gp=vGw.xz; float gd=length(vViewPosition); float n1=vn(gp*.55),n2=vn(gp*2.7),n3=vn(gp*9.); float nr=smoothstep(60.,8.,gd);
      diffuseColor.rgb*=.8+.3*n1+(.26*(n2-.5)+.3*(n3-.5))*nr; diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.28,1.02,.62),smoothstep(.66,.85,vn(gp*1.3+7.))*.55);
      float peb=smoothstep(.86,.93,vn(gp*5.3+3.))*nr; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.35,.31),peb*.55);
      diffuseColor.rgb*=.84+.2*smoothstep(.35,.62,vn(gp*.013+uTime*.018)); diffuseColor.rgb*=1.-.4*uWet;`).replace('#include <opaque_fragment>', `
      float pu=smoothstep(.6,.74,vn(gp*.17))*uWet; if(pu>.01){ vec3 vd=normalize(vViewPosition); float fr=pow(1.-abs(dot(vd,normalize(vNormal))),2.); float rp=0.; vec2 rq=gp*3.; vec2 ri=floor(rq),rf=fract(rq)-.5; float rt=fract(uTime*1.4+h2(ri)); rp=smoothstep(.07,0.,abs(length(rf)-rt*.5))*(1.-rt)*uRain; outgoingLight=mix(outgoingLight,uSky*(.35+fr*.6)+rp*.35,pu*.72); }
      #include <opaque_fragment>`); };
    gmesh = new THREE.Mesh(g, gm); gmesh.receiveShadow = true; gmesh.frustumCulled = false; scene.add(gmesh);

    // water: a grid that knows how deep the ground below is, so the shore gets clear shallows and foam
    const wg = new THREE.PlaneGeometry(76 * LAT, 76 * LAT, 76, 76).rotateX(-Math.PI / 2); wg.setAttribute('deep', new THREE.BufferAttribute(new Float32Array(77 * 77), 1));
    water = new THREE.Mesh(wg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.time, uRain: WX.rainU, a: { value: null }, b: { value: null }, s: { value: sunDir }, sc: { value: col('#fff') }, lit: { value: 1 }, fogC: { value: null }, fogN: { value: 40 }, fogF: { value: 150 } },
      vertexShader: 'attribute float deep;varying float vD;varying vec3 vW;uniform float uTime;void main(){vD=deep;vec4 w=modelMatrix*vec4(position,1.);w.y+=sin(w.x*.35+uTime*.9)*.03+sin(w.z*.42-uTime*.7)*.03;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: NOISE + `varying float vD;varying vec3 vW;uniform float uTime,uRain,lit,fogN,fogF;uniform vec3 a,b,s,sc,fogC;
        void main(){ if(vD<-.12) discard; vec2 p=vW.xz; vec3 v=cameraPosition-vW; float dist=length(v); v/=dist;
        vec2 g=vec2(0.); g+=vec2(1.,.4)*cos(dot(p,vec2(1.,.4))*.9+uTime*1.1)*.05; g+=vec2(-.5,1.)*cos(dot(p,vec2(-.5,1.))*1.5+uTime*1.4)*.045; g+=vec2(.8,-.9)*cos(dot(p,vec2(.8,-.9))*2.7+uTime*2.1)*.03;
        float e=.07; vec2 q=p*1.6+vec2(uTime*.28,-uTime*.2); float n0=vn(q); g+=vec2(vn(q+vec2(e,0.))-n0,vn(q+vec2(0.,e))-n0)*1.6;
        if(uRain>.02){ vec2 rq=p*4.; vec2 ri=floor(rq); vec2 rf=fract(rq)-.5; float rt=fract(uTime*1.3+h2(ri)); float rr=length(rf); g+=rf*sin((rr-rt*.6)*38.)*smoothstep(.12,.0,abs(rr-rt*.6))*(1.-rt)*1.4*uRain; }
        vec3 n=normalize(vec3(-g.x,1.,-g.y)); float F=.03+.97*pow(1.-max(dot(n,v),0.),4.); vec3 r=reflect(-v,n); r.y=abs(r.y);
        vec3 sky=mix(b,a,pow(clamp(r.y*1.35,0.,1.),.62)); vec3 deepC=mix(vec3(.03,.42,.46),vec3(.012,.13,.22),smoothstep(.3,2.6,vD))*lit;
        vec3 c=mix(deepC,sky,F*.9); float sp=pow(max(dot(r,normalize(s)),0.),220.); c+=sc*sp*3.; c+=sc*pow(max(dot(r,normalize(s)),0.),18.)*.12;
        float ca=pow(1.-abs(vn(p*1.3+uTime*.35)-vn(p*1.3-uTime*.3+9.)),14.); c+=ca*.22*lit*smoothstep(1.8,.2,vD);
        float al=mix(.42,.93,smoothstep(.0,1.5,vD)); float fo=smoothstep(.34,.0,vD-.1*sin(uTime*1.2+vn(p*.8)*6.)-.12*vn(p*3.+uTime*.4)); c=mix(c,vec3(1.)*lit,fo*.7); al=max(al,fo*.85);
        c=mix(c,fogC,smoothstep(fogN,fogF,dist)); gl_FragColor=vec4(c,al);
        #include <colorspace_fragment>
        }` })); water.position.y = .15; water.frustumCulled = false; water.renderOrder = 1; scene.add(water);

    // sky: thin clouds, a cratered moon, stars, and now and then northern lights
    sky = new THREE.Mesh(new THREE.SphereGeometry(700, 24, 14), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: col('#3fa7e8') }, b: { value: col('#cdeee6') }, s: { value: new THREE.Vector3(0, 1, 0) }, sc: { value: col('#fff') }, st: { value: 0 }, uTime: U.time, storm: { value: 0 }, flash: U.flash, au: { value: 0 }, red: { value: 0 } },
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: NOISE + `varying vec3 d;uniform vec3 a,b,s,sc;uniform float st,uTime,storm,flash,au,red;
        float h(vec3 p){return fract(sin(dot(p,vec3(12.98,78.23,37.72)))*43758.54);}
        float fb(vec2 p){return vn(p)*.5+vn(p*2.1+3.)*.27+vn(p*4.3+7.)*.15+vn(p*8.9)*.08;}
        void main(){vec3 n=normalize(d),sn=normalize(s);float t=pow(clamp(n.y*1.35+.06,0.,1.),.62);vec3 c=mix(b,a,t);float k=max(dot(n,sn),0.);
        c+=sc*(pow(k,6.)*.16+pow(k,40.)*.25)*(1.-storm*.8);
        if(st>.5){ float m=smoothstep(.9972,.9976,k); vec3 u=normalize(cross(sn,vec3(0.,1.,0.))),w=cross(u,sn); vec2 q=vec2(dot(n,u),dot(n,w))*46.; float cr=.72+.38*vn(q*1.4+4.)-.22*smoothstep(.5,.75,vn(q*3.+1.)); c=mix(c,mix(vec3(1.25,1.22,1.1),vec3(1.5,.32,.2),red)*cr,m*(1.-storm*.85)); }
        else c=mix(c,sc*2.6,smoothstep(.9975,.9983,k)*(1.-storm));
        vec3 g=floor(n*110.);float r=h(g);c+=st*step(.9935,r)*(.5+.5*h(g+3.))*(.7+.3*sin(uTime*3.+r*900.))*smoothstep(.02,.3,n.y)*smoothstep(.5,.1,length(fract(n*110.)-.5))*(1.-storm);
        if(n.y>.02){ vec2 cp=n.xz/(n.y+.14); float f=fb(cp*1.15+vec2(uTime*.006,uTime*.003)); float cv=smoothstep(mix(.56,.22,storm),mix(.86,.62,storm),f)*smoothstep(.02,.22,n.y); vec3 cc=mix(mix(b,vec3(1.),.55*(1.-st)),b*.55,storm)+sc*pow(k,8.)*.35*(1.-storm); c=mix(c,cc,cv*mix(.62,.95,storm));
          if(au>.01){ float x=cp.x*.9+sin(cp.y*1.4+uTime*.08)*.6; float ra=pow(vn(vec2(x*2.6+uTime*.05,uTime*.07)),2.4); float cu=smoothstep(.12,.34,n.y)*smoothstep(.95,.45,n.y); c+=au*ra*cu*mix(vec3(.12,.95,.5),vec3(.5,.2,.95),smoothstep(.25,.7,n.y))*1.1; } }
        c+=flash*vec3(.55,.6,.8)*(.5+.5*t); gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        }` })); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
    const wu = water.material.uniforms, su = sky.material.uniforms; wu.a.value = su.a.value; wu.b.value = su.b.value; wu.sc.value = su.sc.value;
    clouds = new THREE.Group(); const cm = new THREE.MeshLambertMaterial({ color: '#fff', emissive: '#9fc4d6', emissiveIntensity: .35, fog: false, transparent: true, opacity: .93 }); clouds.userData.m = cm;
    const cg = [0, 1, 2].map(i => merge([[0, 0, 0, 11], [11, -1, 2, 8], [-11, -1.5, -1, 8.5], [4, 3, -3, 8], [19, -3, 0, 5], [-19, -3, 1, 5.5]].map(([x, y, z, r], k) => paint(blob(r, 2, k + i * 9, .1), '#fff', { p: [x, y, z], s: [1, .62, 1] }))));
    for (let i = 0; i < 13; i++) { const m = new THREE.Mesh(cg[i % 3], cm), a = i / 13 * TAU + rnd(.3), r = rnd(260, 500); m.position.set(Math.cos(a) * r, rnd(120, 190), Math.sin(a) * r); m.scale.setScalar(rnd(1, 2)); m.rotation.y = rnd(TAU); clouds.add(m); } scene.add(clouds);

    // light
    hemi = new THREE.HemisphereLight('#cfeaff', '#6f8a45', 1.6); scene.add(hemi);
    sun = new THREE.DirectionalLight('#fff2cf', 3); sun.castShadow = true; const sh = sun.shadow; sh.mapSize.set(lowEnd ? 1024 : 2048, lowEnd ? 1024 : 2048);
    Object.assign(sh.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 190 }); sh.bias = -.0006; sh.normalBias = .06; scene.add(sun, sun.target);
    scene.fog = new THREE.Fog('#bfe6d8', 40, 150);

    // fireflies / pollen
    const fp = new Float32Array(150 * 3); for (let i = 0; i < fp.length; i++) fp[i] = rnd(-24, 24);
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    const dc = document.createElement('canvas'); dc.width = dc.height = 32; const dx = dc.getContext('2d'), rg = dx.createRadialGradient(16, 16, 1, 16, 16, 15); rg.addColorStop(0, '#fff'); rg.addColorStop(.35, '#ffffffcc'); rg.addColorStop(1, '#ffffff00'); dx.fillStyle = rg; dx.fillRect(0, 0, 32, 32);
    flies = new THREE.Points(fg, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dc), color: '#fff3a0', size: .16, transparent: true, opacity: .8, depthWrite: false, fog: false })); flies.frustumCulled = false; scene.add(flies);
  }

  /* ----- streaming ----- */
  const gc = { grass: col('#6fb043'), grass2: col('#8cc64e'), dark: col('#4a8a3a'), sand: col('#e6d08c'), mud: col('#8a7a4a'), dirt: col('#b98f55'), rock: col('#98a08d'), pad: col('#a9a08a'), path: col('#c2a06a'), slate: col('#5d6f8c') };
  function groundColor(x, z, h, slope, c) {
    c.copy(gc.grass).lerp(gc.grass2, vnoise(x / 17, z / 17, 21)).lerp(gc.dark, vnoise(x / 38, z / 38, 22) * .65);
    if (slope > .5) c.lerp(gc.rock, clamp((slope - .5) * 2.5));
    if (h < 1.5) c.lerp(gc.sand, smooth((1.5 - h) / 1)); if (h < -.2) c.lerp(gc.mud, clamp(-h * .5));
    const d = Math.hypot(x - CAMP.x, z - CAMP.z) + (vnoise(x / 5, z / 5, 23) - .5) * 9; if (d < 15) c.lerp(gc.dirt, smooth((15 - d) / 7) * .85);
    const e = Math.hypot(x - BASE.x, z - BASE.z) + (vnoise(x / 5, z / 5, 23) - .5) * 9; if (e < 34) c.lerp(gc.dirt, smooth((34 - e) / 8) * .8);
    const w = pathD(x, z); if (w < 3.4) c.lerp(gc.path, smooth((3.4 - w) / 2.2) * .85);
    const m = Math.hypot(x - MINE.x, z - MINE.z); if (m < 17) c.lerp(gc.pad, smooth((17 - m) / 7) * .85); const v = Math.hypot(x - VILLAGE.x, z - VILLAGE.z) + (vnoise(x / 5, z / 5, 23) - .5) * 9; if (v < 24) c.lerp(gc.path, smooth((24 - v) / 12) * .7);
    for (const s of SHARDS) if (Math.abs(x - s.x) < 8 && Math.abs(z - s.z) < 8) { const q = Math.hypot(x - s.x, z - s.z) + (vnoise(x / 2.5, z / 2.5, 23) - .5) * 3; c.lerp(gc.slate, smooth((6.5 - q) / 3.5) * .72); }
    const u = Math.hypot(x - VALLEY.x, z - VALLEY.z); if (u < 50) c.lerp(gc.slate, smooth((50 - u) / 14) * .9);
  }
  function streamGround(fx, fz) {
    const i0 = Math.round((fx + HALF) / LAT / 4) * 4 - gN / 2, j0 = Math.round((fz + HALF) / LAT / 4) * 4 - gN / 2; if (i0 === grid.i && j0 === grid.j) return; grid.i = i0; grid.j = j0;
    const a = gmesh.geometry.attributes, n = gN + 1; let k = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
      const gi = i0 + i, gj = j0 + j, x = gi * LAT - HALF, z = gj * LAT - HALF, h = lat(gi, gj);
      const nx = lat(gi - 1, gj) - lat(gi + 1, gj), nz = lat(gi, gj - 1) - lat(gi, gj + 1), l = Math.hypot(nx, 2 * LAT, nz);
      a.position.setXYZ(k, x, h, z); a.normal.setXYZ(k, nx / l, 2 * LAT / l, nz / l); a.uv.setXY(k, x / 7, z / 7);
      groundColor(x, z, h, Math.hypot(nx, nz) / (2 * LAT), _c); a.color.setXYZ(k, _c.r, _c.g, _c.b);
    }
    for (const n2 in a) a[n2].needsUpdate = true;
  }
  const last = { x: 1e9, z: 1e9, gx: 1e9, gz: 1e9 }; let dirty = true, total = 0;
  function flush(m) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  function streamTrees(fx, fz) {
    if (!dirty && Math.hypot(fx - last.x, fz - last.z) < 6) return; dirty = false; last.x = fx; last.z = fz;
    for (const k of KEYS) inst[k][0].count = inst[k][1].count = 0; inst.stump.count = 0;
    eachTree(fx, fz, R_TREE, t => {
      if (t.live) return; const d = Math.hypot(t.x - fx, t.z - fz);
      if (t.cut) { if (d < 80) put(inst.stump, t.x, t.y, t.z, t.r * 2.3, t.rot, undefined, 1); return; }
      put(inst[t.type][d < (G.quality ? 46 : 26) ? 0 : 1], t.x, t.y, t.z, t.s, t.rot, t.tint);
    });
    for (const k of KEYS) inst[k].forEach(flush); flush(inst.stump);
    if (trees.size > 60000) for (const [k, t] of trees) if (!t || (!t.live && t.hp === t.max && Math.hypot(t.x - fx, t.z - fz) > 400)) trees.delete(k);
  }
  const bushes = [], _g = new THREE.Color();
  function streamDecor(fx, fz) {
    if (Math.hypot(fx - last.gx, fz - last.gz) < 5) return; last.gx = fx; last.gz = fz;
    for (const k in decor) decor[k].count = 0; bushes.length = 0;
    const C = 5.5, R = 62, a = Math.floor((fx - R) / C), b = Math.floor((fx + R) / C), c = Math.floor((fz - R) / C), d = Math.floor((fz + R) / C);
    for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) {
      const h = hash(i, j, 31), x = (i + hash(i, j, 32)) * C, z = (j + hash(i, j, 33)) * C; if (Math.hypot(x - fx, z - fz) > R || clearing(x, z) || pathD(x, z) < 2.2 || G.taken?.(x, z, 1)) continue;
      const y = ground(x, z); if (y < .55) continue; const s = .75 + .55 * hash(i, j, 34), r = hash(i, j, 35) * TAU;
      if (h < .11) { const bs = s * 1.15; put(decor.bush, x, y - .1, z, bs, r, .85 + .25 * hash(i, j, 36)); bushes.push({ x, z, r: 1.45 * bs }); }
      else if (h < .33) put(decor.fern, x, y, z, s, r); else if (h < .39) put(decor.rock, x, y, z, s * 1.1, r, .85 + .3 * hash(i, j, 36));
      else if (h < .47) for (let q = 0; q < 3; q++) put(decor.shroom, x + hash(i, j, 40 + q) - .5, ground(x, z), z + hash(i, j, 50 + q) - .5, .7 + hash(i, j, 60 + q), r);
      else if (h < .66) { const f = decor['f' + (1 + Math.floor(hash(i, j, 37) * 3))]; for (let q = 0; q < 5; q++) { const px = x + (hash(i, j, 40 + q) - .5) * 2.6, pz = z + (hash(i, j, 50 + q) - .5) * 2.6; put(f, px, ground(px, pz), pz, .9 + .6 * hash(i, j, 60 + q), q); } }
    }
    const GC = G.quality > 1 ? .64 : G.quality >= 1 ? (G.touch ? 1.05 : .82) : 1.3, GR = G.quality > 1 ? 34 : G.quality >= 1 ? 28 : 21, ga = Math.floor((fx - GR) / GC), gb = Math.floor((fx + GR) / GC), gc2 = Math.floor((fz - GR) / GC), gd = Math.floor((fz + GR) / GC), bare = SHARDS.filter(s => Math.abs(s.x - fx) < 42 && Math.abs(s.z - fz) < 42);
    for (let i = ga; i <= gb; i++) for (let j = gc2; j <= gd; j++) { const x = (i + hash(i, j, 41)) * GC, z = (j + hash(i, j, 42)) * GC, q = Math.hypot(x - fx, z - fz); if (q > GR || vnoise(x / 6, z / 6, 43) < .33) continue; if (Math.hypot(x, z) < 13 || Math.hypot(x - BASE.x, z - BASE.z) < 30 || Math.hypot(x - VALLEY.x, z - VALLEY.z) < 34 || Math.hypot(x - MINE.x, z - MINE.z) < 13 || pathD(x, z) < 1.7) continue; if (G.taken?.(x, z, 0) || bare.some(s => Math.hypot(x - s.x, z - s.z) < 4.3 + vnoise(x, z, 5))) continue; const y = ground(x, z); if (y < .9) continue; groundColor(x, z, y, 0, _g); _g.multiplyScalar(1.02 + .3 * hash(i, j, 46)); put(decor.grass, x, y - .02, z, (.75 + .6 * hash(i, j, 44)) * smooth((GR - q) / 6 + .1), hash(i, j, 45) * TAU, _g); }
    for (const k in decor) flush(decor[k]);
  }

  /* ----- day and night ----- */
  const KEY = [ // time, sky top, horizon, light, light power, ambient, ground bounce, ambient power, stars
    [0, '#5a7fc4', '#ffcfa0', '#ffc27a', 1.7, '#cfd8ff', '#6f7a45', 1.25, .15], [.07, '#4aa5ea', '#d8f0dc', '#fff0c8', 3, '#d5ecff', '#7c9a4a', 1.55, 0], [.55, '#3f9fe6', '#cfeedd', '#fff4d6', 3.1, '#d5ecff', '#7c9a4a', 1.6, 0],
    [.65, '#4a58a8', '#ffab6b', '#ff9d54', 2.3, '#c3b8ea', '#7a6a45', 1.25, .05], [.72, '#1b2a63', '#7a5c9a', '#8fa8ff', .9, '#7f94d8', '#3a4a4a', 1.15, .6], [.78, '#0c1a42', '#2f5580', '#9fc0ff', 1.15, '#7c9ae0', '#34504a', 1.15, 1], [.93, '#0f1f4c', '#35608a', '#9fc0ff', 1.1, '#7c9ae0', '#34504a', 1.15, 1], [1, '#5a7fc4', '#ffcfa0', '#ffc27a', 1.7, '#cfd8ff', '#6f7a45', 1.25, .15]];
  const _a = col(0), _b = col(0);
  function setTime(t) {
    let i = 0; while (i < KEY.length - 2 && KEY[i + 1][0] <= t) i++; const A = KEY[i], B = KEY[i + 1], k = clamp((t - A[0]) / (B[0] - A[0])), mix = (o, n) => o.set(A[n]).lerp(_b.set(B[n]), k);
    const u = sky.material.uniforms; mix(u.a.value, 1); mix(u.b.value, 2); mix(sun.color, 3); sun.intensity = lerp(A[4], B[4], k); mix(hemi.color, 5); mix(hemi.groundColor, 6); hemi.intensity = lerp(A[7], B[7], k); u.st.value = lerp(A[8], B[8], k);
    scene.fog.color.copy(u.b.value).lerp(_a.set('#8fbf9a').multiplyScalar(lerp(.25, 1, clamp(sun.intensity / 3))), .3); u.sc.value.copy(sun.color);
    // clouds, storms, and the cold gloom of the frightening look
    const ni = u.st.value, dk = WX.dark, gr = grim = G.scary ? 1 : 0; const grey = v => { const l = v.r * .3 + v.g * .55 + v.b * .15; return _a.setRGB(l * .82, l * .92, l); };
    if (dk > .01) { for (const v of [u.a.value, u.b.value]) v.lerp(grey(v).multiplyScalar(.62), dk * .85); sun.intensity *= 1 - .72 * dk; hemi.intensity *= 1 - .22 * dk; }
    if (gr) { u.a.value.lerp(grey(u.a.value).multiplyScalar(.55), .62); u.b.value.lerp(grey(u.b.value).multiplyScalar(.72), .55); sun.intensity *= .68; hemi.intensity *= lerp(.78, .68, ni); hemi.color.lerp(_a.set('#8fa6b5'), .5); }
    const ey = G.nightEyes || 0; if (ey > .01) { hemi.intensity += ey * ni * 1.5; hemi.color.lerp(_a.set('#b9c6ff'), ey * ni * .5); u.b.value.lerp(_a.set('#6a78b8'), ey * ni * .3); }
    const fl = U.flash.value; hemi.intensity += fl * 2.6; u.storm.value = dk; u.au.value = (G.day % 3 === 1 ? 1 : 0) * smooth((ni - .7) * 3.3) * (1 - dk) * (1 - gr); u.red.value = G.red || 0; if (G.red > .01) { u.a.value.lerp(_a.set('#2a0510'), G.red * .75); u.b.value.lerp(_a.set('#7a1a1c'), G.red * .7); sun.color.lerp(_a.set('#ff6a4a'), G.red * .7); hemi.color.lerp(_a.set('#ff9a86'), G.red * .4); }
    U.rim.value.copy(u.b.value).multiplyScalar(.9); U.wind.value = 1 + WX.wind * 1.9 + gr * .2;
    const near = Math.hypot(lerp(R_TREE * .2, 5, clamp(WX.mist + gr * .28)), (G.alt || 0) * .9), farF = Math.hypot(lerp(R_TREE * .97, 46, clamp(WX.mist * .9 + gr * .2)), G.alt || 0); scene.fog.near = near; scene.fog.far = farF;
    const day = t < .7, p = day ? (t + .06) / .76 : (t - .7) / .32, a = lerp(.32, 2.8, clamp(p)); sunDir.set(Math.cos(a) * .85, Math.max(.28, Math.sin(a)), .42).normalize(); u.s.value.copy(sunDir);
    const wu = water.material.uniforms; wu.lit.value = clamp(sun.intensity / 3 + .22, .2, 1); wu.fogC.value = scene.fog.color; wu.fogN.value = near; wu.fogF.value = farF;
    clouds.userData.m.emissiveIntensity = lerp(.35, .05, ni) * (1 - dk); clouds.userData.m.opacity = .93 * (1 - dk * .5); clouds.userData.m.color.copy(u.b.value).lerp(_a.set('#fff'), .55 * (1 - ni));
    flies.material.opacity = lerp(.25, .95, ni); flies.material.color.set(ni > .4 ? '#f6ff8a' : '#fffbe0');
    G.night = U.nite.value = ni; WX.rainU.value = WX.rain;
  }
  function update(fx, fz, dt) {
    streamGround(fx, fz); streamTrees(fx, fz); streamDecor(fx, fz);
    const wx = Math.round(fx / 20) * 20, wz = Math.round(fz / 20) * 20; if (water.position.x !== wx || water.position.z !== wz || !water.userData.on) { water.userData.on = 1; water.position.x = wx; water.position.z = wz; const p = water.geometry.attributes.position, d = water.geometry.attributes.deep; let low = 9; for (let i = 0; i < p.count; i++) { const h = ground(wx + p.getX(i), wz + p.getZ(i)); d.setX(i, .15 - h); if (h < low) low = h; } d.needsUpdate = true; water.visible = low < .3; }
    sky.position.copy(G.cam.position); clouds.position.set(G.cam.position.x, 0, G.cam.position.z); clouds.rotation.y += dt * .004;
    const sx = Math.round(fx / 2) * 2, sz = Math.round(fz / 2) * 2, y = ground(sx, sz); sun.target.position.set(sx, y, sz); sun.position.set(sx, y, sz).addScaledVector(sunDir, 90);
    flies.position.set(fx, ground(fx, fz) + 2, fz); const p = flies.geometry.attributes.position; for (let i = 0; i < p.count; i++) { p.setY(i, Math.sin(G.t * .5 + i * 1.7) * 1.8 + 1); p.setX(i, p.getX(i) + Math.sin(G.t * .7 + i) * dt * .5); } p.needsUpdate = true;
  }
  function setQuality(q) { G.quality = q; R_TREE = q > 1 ? 185 : q === 1 ? 145 : q > 0 ? 118 : 100; sun.castShadow = q > 0; dirty = true; last.gx = 1e9; }
  function count() { if (total) return total; let n = 0; for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) { const cx = -270 + i * 13, cz = -270 + j * 13; const x = (cx + .5) * CELL, z = (cz + .5) * CELL; if (rawH(x, z) > .7 && hash(cx, cz, 14) < .5 + .68 * vnoise(x / 46, z / 46, 13)) n++; } return total = Math.round(n / 1600 * (HALF * 2 / CELL) ** 2 / 1000) * 1000; }
  return { WX, pathD, get sky() { return sky; }, get hemi() { return hemi; }, scene, init, update, setTime, setQuality, ground, treeAt, eachTree, nearestTree, trunkR, lobes, barkColor, SPECIES, cut, trees, bushes, count, sunDir, touch: () => { dirty = true; }, touchDecor: () => { last.gx = 1e9; }, get sun() { return sun; }, get radius() { return R_TREE; } };
})();
const groundY = World.ground, scene = World.scene;
