'use strict';
// چیدن شهر: ۵×۵ بلوک. H خانه، A برج، S مغازه، P پارک، M میدان، F زمین فوتبال، R شهربازی (دو بلوک، وسط شهر)
const PITCH = 68, RW = 5.5, LOT = 25.5, NB = 5, WORLD = 512;
const MAP = ['HAHHA', 'HSMPH', 'ASRSH', 'HPRFA', 'HHAHS'];
const inPark = (x, z, m = 0) => Math.abs(x) < 25.4 + m && z > -25.4 - m && z < 93.5 + m; // خیابان وسطش بسته است
const roadOpen = (n, d) => !(n[1] === 3 && (d === 0 && n[0] === 2 || d === 2 && n[0] === 3));
const bc = i => (i - 2) * PITCH, EDGE = 2.5 * PITCH;
const World = { insts: [], lamps: [], hits: [], grid: new Map(), houses: [], shops: [], places: [], fountains: [], benches: [], trees: [], chims: [], roofs: [], spots: [], parks: [], P: {} };

const proto = () => World.P;
async function buildProtos(step) {
  const P = World.P;
  { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d', { willReadFrequently: true }); drawCarpet(g, 256); carpetPx = g.getImageData(0, 0, 256, 256).data; }
  const jobs = [
    ...[0, 1, 2, 3].map(k => () => P['house' + k] = houseModel(k)), ...[0, 1, 2, 3, 4].map(k => () => P['shop' + k] = shopModel(k)),
    ...[0, 1].map(k => () => P['tower' + k] = towerModel(k)), () => P.monument = monument(), () => P.deck = deckModel(),
    ...[0, 1, 2, 3].map(k => () => P['tree' + k] = treeModel(k)), ...[0, 1, 2].map(k => () => P['car' + k] = carModel(k)),
    ...[0, 1, 2, 3, 4].map(k => () => P['man' + k] = personModel(k)), () => P.cat = catModel(), () => Object.assign(P, smallModels()), () => P.hills = mountains(), ...PARK_JOBS.map(j => () => j(P))
  ];
  for (let i = 0; i < jobs.length; i++) { jobs[i](); await step((i + 1) / jobs.length); }
}

function buildWorld() {
  const P = World.P, r = rng(77);
  const ground = document.createElement('canvas'), mask = document.createElement('canvas');
  ground.width = ground.height = 2048; mask.width = mask.height = 1024;
  const g = ground.getContext('2d', { willReadFrequently: true }), m = mask.getContext('2d');
  for (const [c, s] of [[g, 4], [m, 2]]) c.setTransform(s, 0, 0, s, WORLD / 2 * s, WORLD / 2 * s);
  const both = (col, mk, f) => { g.fillStyle = col; f(g); m.fillStyle = mk; f(m); };
  const GRASS = '#f00', NONE = '#000', WATER = '#0f0';
  const R = (x0, z0, x1, z1) => c => c.fillRect(Math.min(x0, x1), Math.min(z0, z1), Math.abs(x1 - x0), Math.abs(z1 - z0));
  const disc = (x, z, q) => c => { c.beginPath(); c.arc(x, z, q, 0, TAU); c.fill(); };

  // دشت بیرون شهر
  both('#9fb35c', '#a00', R(-256, -256, 256, 256));
  for (let i = 0; i < 150; i++) { const x = (r() - .5) * 500, z = (r() - .5) * 500, w = 14 + r() * 40, h = 14 + r() * 40; g.fillStyle = pick(['#d8b95a', '#b9b04e', '#86a64f', '#c9a24c', '#94b85a'], r); g.fillRect(x, z, w, h); }
  // خیابان‌ها
  both('#77717f', NONE, R(-EDGE - RW, -EDGE - RW, EDGE + RW, EDGE + RW));
  for (let i = 0; i <= NB; i++) {
    const c = -EDGE + i * PITCH; g.fillStyle = '#f7efe0';
    for (let t = -EDGE; t < EDGE; t += 4) { if (Math.abs(((t + 2 + EDGE) % PITCH + PITCH) % PITCH) < 10 || Math.abs(((t + EDGE) % PITCH)) > PITCH - 10) continue; g.fillRect(c - .14, t, .28, 2.2); g.fillRect(t, c - .14, 2.2, .28); }
  }
  for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) {
    const x = bc(i), z = bc(j); both('#dccabb', NONE, R(x - 28.5, z - 28.5, x + 28.5, z + 28.5));
    g.fillStyle = '#b9a59c'; for (let t = -28.5; t < 28.5; t += 1.5) { g.fillRect(x + t, z - 28.5, .14, 57); g.fillRect(x - 28.5, z + t, 57, .14); }
    g.fillStyle = '#a08d94'; for (const s of [-1, 1]) { g.fillRect(x - 28.5, z + s * 28.4 - .2, 57, .4); g.fillRect(x + s * 28.4 - .2, z - 28.5, .4, 57); }
  }
  g.fillStyle = '#fbf6ea'; // خط عابر
  for (let i = 0; i <= NB; i++) for (let j = 0; j < NB; j++) for (const s of [-1, 1]) { const c = -EDGE + i * PITCH, q = bc(j) + s * 27; for (let t = -4.6; t < 5; t += 1.35) { g.fillRect(c + t, q - 1.4, .7, 2.8); g.fillRect(q - 1.4, c + t, 2.8, .7); } }

  const put = (p, x, z, yaw = 0, o = {}) => {
    const it = { p, x, y: o.y || 0, z, yaw, s: o.s || 1, pal: o.pal || null, int: o.int || null, num: o.num, door: null, det: o.det || 1, big: o.big };
    World.insts.push(it);
    if (o.hit !== false) for (const b of p.col) {
      const [a, c] = rotY(b[0], b[2], yaw), [d, e] = rotY(b[3], b[5], yaw);
      World.hits.push([Math.min(a, d) * it.s + x, b[1] * it.s + it.y, Math.min(c, e) * it.s + z, Math.max(a, d) * it.s + x, b[4] * it.s + it.y, Math.max(c, e) * it.s + z]);
    }
    return it;
  };
  const tree = (x, z, k = r() * 4 | 0, s = .85 + r() * .4) => { if (k !== 1) World.trees.push([x, 4.6 * s, z, s, [[.5, .72, .3], 0, [1, .66, .78], [.96, .6, .24]][k]]); return put(P['tree' + k], x, z, 0, { s }); };
  const lamp = (x, z, yaw) => { put(P.lamp, x, z, yaw); const [a, b] = rotY(0, 1.25, yaw); World.lamps.push([x + a, z + b]); };
  const wallC = ['#fbe9cf', '#f3c9b4', '#f7dd9a', '#cfe3dc', '#f2b9a5', '#d9d3ec', '#fff3df'].map(hex), roofC = ['#c4574a', '#a8475e', '#3d8f92', '#8a5a7a', '#d77b45', '#5a6aa5'].map(hex), brickC = ['#cf8f6a', '#d9a878', '#b9705c', '#dcb58c'].map(hex), mudC = ['#e8bf8c', '#e2b07c', '#efcf9f'].map(hex), trimC = ['#1f9e98', '#c9354f', '#3b4c9b', '#8b5636', '#e0962f'].map(hex);
  let num = 1;
  for (let j = 0; j < NB; j++) for (let i = 0; i < NB; i++) {
    const bx = bc(i), bz = bc(j), t = MAP[j][i], B = r() < .5 ? 0 : PI / 2;
    const L = (x, z) => { const q = rotY(x, z, B); return [bx + q[0], bz + q[1]]; };
    const LR = (x0, z0, x1, z1) => { const a = L(x0, z0), b = L(x1, z1); return R(a[0], a[1], b[0], b[1]); };
    if ('HPA'.includes(t)) both('#7fb04c', GRASS, R(bx - LOT, bz - LOT, bx + LOT, bz + LOT));
    if (t === 'H') for (const s of [1, -1]) for (let q = -1; q <= 1; q++) {
      const k = (r() * 4) | 0, [x, z] = L(q * 17, s * 12.75), yaw = B + (s > 0 ? 0 : PI), h = P['house' + k];
      both('#cbb7ab', NONE, LR(q * 17 - 1, s * 19.4, q * 17 + 1, s * 25.5)); both('#cfc0b4', NONE, LR(q * 17 - h.X, s * (12.75 + h.z0), q * 17 + h.X, s * (12.75 + h.z1)));
      const it = put(h.ext, x, z, yaw, { int: h.int, num: num++, pal: [pick([wallC, brickC, mudC, wallC][k], r), pick(k === 1 ? brickC : roofC, r), pick(trimC, r), [255, 255, 255]] });
      const d = rotY(0, h.door[1] + .6, yaw), f = rotY(0, 14, yaw); it.door = [x + d[0], z + d[1]]; it.gate = [x + f[0], z + f[1]]; it.box = [h.X, h.z0, h.z1]; World.houses.push(it); if (P['house' + k].chim) { const [a, b, c] = P['house' + k].chim, e = rotY(a, c, yaw); World.chims.push([x + e[0], b, z + e[1]]); }
      for (const [a, b] of [[-6.6, 10], [6.3, 9.2], [r() * 10 - 5, -8.5]]) if (r() < .8) { const e = rotY(a, b, yaw); tree(x + e[0], z + e[1], r() < .55 ? 2 + (r() * 2 | 0) : r() * 2 | 0, .55 + r() * .3); }
      for (let n = 0; n < 26; n++) { const e = rotY((r() - .5) * 15, 7.5 + r() * 4, yaw); g.fillStyle = pick(['#f2708f', '#ffd65c', '#fff', '#c86bd0'], r); g.fillRect(x + e[0], z + e[1], .4, .4); }
    }
    if (t === 'A') {
      both('#cdbcb2', NONE, R(bx - 2, bz - LOT, bx + 2, bz + LOT)); both('#cdbcb2', NONE, R(bx - LOT, bz - 2, bx + LOT, bz + 2));
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { both('#cdbcb2', NONE, R(bx + a * 14 - 7.4, bz + b * 14 - 7.4, bx + a * 14 + 7.4, bz + b * 14 + 7.4)); const tw = i === 2 && j === 4 && a > 0 && b < 0; if (tw) { World.roof = [bx + 14, P.tower0.occH, bz - 14]; put(P.deck, bx + 14, bz - 14, 0, { y: P.tower0.occH }); } put(P['tower' + (tw || r() < .5 ? 0 : 1)], bx + a * 14, bz + b * 14, b > 0 ? 0 : PI, { pal: [pick([...wallC, ...brickC], r), pick([...brickC, ...roofC], r), pick(trimC, r), [255, 255, 255]] }); }
      for (const [a, b] of [[0, 6], [0, -6], [6, 0], [-6, 0]]) tree(bx + a + (a ? 0 : 3.6), bz + b + (b ? 0 : 3.6), 1, .9); World.parks.push([bx + 3, bz]);
    }
    if (t === 'S') {
      both('#e6d6c4', NONE, R(bx - LOT, bz - LOT, bx + LOT, bz + LOT)); g.fillStyle = '#c98f7a'; for (let a = -24; a < 25; a += 3) for (let b = -24; b < 25; b += 3) if ((a + b) / 3 % 2) g.fillRect(bx + a - .75, bz + b - .75, 1.5, 1.5);
      const o = (r() * 5) | 0;
      for (const s of [1, -1]) for (let q = 0; q < 4; q++) { const k = (o + q + (s > 0 ? 0 : 3)) % 5, h = P['shop' + k], [x, z] = L((q - 1.5) * 12.3, s * 13.5), yaw = B + (s > 0 ? 0 : PI), it = put(h.ext, x, z, yaw, { int: h.int }), sg = rotY(0, h.z1 + .28, yaw); put(P['sign' + k], x + sg[0], z + sg[1], yaw, { y: 4.6, det: 2.2 }); const d = rotY(0, h.door[1] + .5, yaw); it.door = [x + d[0], z + d[1]]; it.box = [h.X, h.z0, h.z1]; it.k = k; World.shops.push(it); World.places.push({ name: SHOPS[k].name, x: it.door[0], z: it.door[1] }); }
      for (let q = -2; q <= 2; q++) { const [x, z] = L(q * 10, 0); tree(x, z, q % 2 ? 0 : 2, .8); }
    }
    if (t === 'P') {
      both('#e4cfae', NONE, R(bx - 1.6, bz - LOT, bx + 1.6, bz + LOT)); both('#e4cfae', NONE, R(bx - LOT, bz - 1.6, bx + LOT, bz + 1.6));
      both('#f0e2cc', NONE, disc(bx - 12, bz + 12, 8.6)); both('#3f9fc0', WATER, disc(bx - 12, bz + 12, 7.4)); World.fountains.push([bx - 12, bz + 12, 5]);
      both('#e4cfae', NONE, disc(bx + 12, bz - 12, 6)); put(P.gazebo, bx + 12, bz - 12);
      for (let n = 0; n < 200; n++) { g.fillStyle = pick(['#f2708f', '#ffd65c', '#fff', '#c86bd0', '#f0484f'], r); const a = r() * TAU, q = 3 + r() * 5; g.fillRect(bx + 13 + Math.cos(a) * q, bz + 14 + Math.sin(a) * q, .45, .45); }
      for (let n = 0; n < 17; n++) { const a = (r() - .5) * 46, b = (r() - .5) * 46; if (Math.abs(a) < 3 || Math.abs(b) < 3 || Math.hypot(a + 12, b - 12) < 10.5 || Math.hypot(a - 12, b + 12) < 7) continue; tree(bx + a, bz + b); }
      for (const [a, b, y] of [[-2.6, -8, PI / 2], [2.6, 9, -PI / 2], [-12, 2.6, 0], [10, 2.6, 0], [-9, -2.6, PI]]) World.benches.push([bx + a, bz + b, y]), put(P.bench, bx + a, bz + b, y);
      World.parks.push([bx, bz]); World.places.push({ name: 'پارک', x: bx, z: bz + 23 });
    }
    if (t === 'M') { // میدان؛ کف میدان یک قالی بزرگ است
      m.fillStyle = NONE; g.save(); g.translate(bx - LOT, bz - LOT); g.scale(LOT * 2 / 512, LOT * 2 / 512); drawCarpet(g, 512); g.restore();
      put(P.monument, bx, bz, 0); for (const s of [-1, 1]) { both('#f6e9d2', NONE, R(bx + s * 19 - 3, bz - 7, bx + s * 19 + 3, bz + 7)); both('#3aa5b8', WATER, R(bx + s * 19 - 2.4, bz - 6.4, bx + s * 19 + 2.4, bz + 6.4)); World.fountains.push([bx + s * 19, bz - 3.5, 3.4], [bx + s * 19, bz + 3.5, 3.4]); }
      for (const [a, b] of [[-23, -23], [23, -23], [-23, 23], [23, 23]]) tree(bx + a, bz + b, 1, 1.1); World.places.push({ name: 'میدان برج', x: bx, z: bz + 22 });
    }
    if (t === 'F') {
      both('#5fa24a', '#500', R(bx - LOT, bz - LOT, bx + LOT, bz + LOT)); g.fillStyle = '#74b555'; for (let q = -3; q < 3; q++) g.fillRect(bx - 16, bz + q * 7.5, 32, 3.75);
      g.strokeStyle = '#fff'; g.lineWidth = .35; g.strokeRect(bx - 16, bz - 22, 32, 44); g.beginPath(); g.moveTo(bx - 16, bz); g.lineTo(bx + 16, bz); g.stroke(); g.beginPath(); g.arc(bx, bz, 4.5, 0, TAU); g.stroke(); for (const s of [-1, 1]) g.strokeRect(bx - 7, bz + s * 18.5 - 3.5, 14, 7);
      put(P.goal, bx, bz - 22, 0); put(P.goal, bx, bz + 22, PI); for (const s of [-1, 1]) for (const b of [-12, 0, 12]) World.benches.push([bx + s * 19.5, bz + b, -s * PI / 2]), put(P.bench, bx + s * 19.5, bz + b, -s * PI / 2); for (const a of [-1, 1]) for (const b of [-1, 1]) tree(bx + a * 22.5, bz + b * 22.5, 0, .9);
      World.pitch = [bx, bz]; World.places.push({ name: 'زمین فوتبال', x: bx, z: bz + 24.6 });
    }
    if (t === 'R') { for (const s of [-1, 1]) for (const a of [-15, 15]) { lamp(bx + s * 28.05, bz + a, s * PI / 2); if (j === 3 ? s > 0 : s < 0) lamp(bx + a, bz + s * 28.05, s > 0 ? 0 : PI); } continue; }
    // چراغ و درخت لبه‌ی پیاده‌رو
    for (const s of [-1, 1]) { for (const a of [-15, 15]) { lamp(bx + a, bz + s * 28.05, s > 0 ? 0 : PI); lamp(bx + s * 28.05, bz + a, s * PI / 2); } if (t !== 'S') for (const a of [-7, 7]) { tree(bx + a, bz + s * 28, r() < .8 ? 0 : 3, .62); tree(bx + s * 28, bz + a, r() < .8 ? 0 : 3, .62); } }
  }
  for (let i = 0; i < 150; i++) { const a = r() * TAU, q = 190 + r() * 55, x = clamp(Math.sin(a) * q * 1.2, -236, 236), z = clamp(Math.cos(a) * q * 1.2, -236, 236); if (Math.max(Math.abs(x), Math.abs(z)) > EDGE + 12) tree(x, z, r() * 4 | 0, .9 + r() * .8); }
  layPark(g, m, both, R, disc, put, tree, r);
  // نور چراغ‌ها در کانال آبی
  m.globalCompositeOperation = 'lighter';
  for (const [x, z] of World.lamps) { const q = m.createRadialGradient(x, z, 0, x, z, 10); q.addColorStop(0, '#00f'); q.addColorStop(.4, '#007'); q.addColorStop(1, '#000'); m.fillStyle = q; m.fillRect(x - 10, z - 10, 20, 20); }
  for (const s of World.shops) { const [x, z] = s.door, q = m.createRadialGradient(x, z, 0, x, z, 8); q.addColorStop(0, '#00c'); q.addColorStop(1, '#000'); m.fillStyle = q; m.fillRect(x - 8, z - 8, 16, 16); }

  for (const [x, z, q, k] of PARK_LIGHTS) { const w = m.createRadialGradient(x, z, 0, x, z, q); w.addColorStop(0, `rgb(0,0,${k})`); w.addColorStop(.6, `rgb(0,0,${k * .5 | 0})`); w.addColorStop(1, '#000'); m.fillStyle = w; m.fillRect(x - q, z - q, q * 2, q * 2); }

  // شبکه‌ی برخورد
  for (const b of World.hits) for (let i = Math.floor(b[0] / 8 - .1); i <= Math.floor(b[3] / 8 + .1); i++) for (let k = Math.floor(b[2] / 8 - .1); k <= Math.floor(b[5] / 8 + .1); k++) { const q = i * 1000 + k; (World.grid.get(q) || World.grid.set(q, []).get(q)).push(b); }

  // پوشش نامرئی همه‌ی اجسام ثابت، بلوک به بلوک
  const chunks = new Map();
  for (const it of World.insts) { const i = clamp(Math.floor((it.x + EDGE) / PITCH), -1, NB), j = clamp(Math.floor((it.z + EDGE) / PITCH), -1, NB), q = it.big ? 'R' : i * 10 + j; (chunks.get(q) || chunks.set(q, { x: it.big ? 0 : bc(i), z: it.big ? 34 : bc(j), r: it.big ? 92 : 0, l: [] }).get(q)).l.push(it); }
  let total = 0; for (const it of World.insts) total += (it.p.occ.length + (it.int ? it.int.occ.length : 0)) / 4;
  const occ = new Float32Array(total * 3); let o = 0; World.chunks = [];
  for (const c of chunks.values()) { const start = o / 3; for (const it of c.l) for (const p of [it.p, it.int]) if (p) { const v = p.occ, cs = Math.cos(it.yaw), sn = Math.sin(it.yaw); for (let i = 0; i < v.length; i += 4) { occ[o++] = (v[i] * cs + v[i + 2] * sn) * it.s + it.x; occ[o++] = v[i + 1] * it.s + it.y; occ[o++] = (-v[i] * sn + v[i + 2] * cs) * it.s + it.z; } } World.chunks.push({ x: c.x, z: c.z, r: c.r, start, n: o / 3 - start }); }
  World.occ = occ; World.ground = ground; World.mask = mask;
  for (const l of [World.houses, World.shops]) for (const h of l) { const [a, b] = rotY(-h.box[0], h.box[1], h.yaw), [c, d] = rotY(h.box[0], h.box[2], h.yaw); World.roofs.push([h.x + Math.min(a, c), h.z + Math.min(b, d), h.x + Math.max(a, c), h.z + Math.max(b, d), h.k === undefined ? h.p.h - 1.5 : h.p.h]); } World.roofs.push([-22.5, 6, -6.5, 20, 4.5], [17.7, 2.8, 25, 21.2, 5.6]);
  // جاهای خوب برای نقطه‌های نورانی
  const free = (x, y, z) => !hitsNear(x, z).some(b => x > b[0] - .5 && x < b[3] + .5 && z > b[2] - .5 && z < b[5] + .5 && y + .6 > b[1] && y - .6 < b[4]);
  for (const h of World.houses) { const y = h.p.h; if (r() < .35) World.spots.push([h.x, y + 1.2, h.z]); const [a, b] = rotY(0, 3, h.yaw); if (r() < .5) World.spots.push([h.x + a, 1.6, h.z + b]); }
  for (const s of World.shops) { const [a, b] = rotY(0, 4, s.yaw); World.spots.push([s.x + a, 1.2, s.z + b]); }
  for (let i = 0; i < 400 && World.spots.length < 230; i++) { const x = (r() - .5) * 330, z = (r() - .5) * 330; if (free(x, 1.1, z)) World.spots.push([x, r() < .25 ? 3.5 + r() * 9 : 1.1, z]); }
  World.gpix = g.getImageData(0, 0, 2048, 2048).data;
}
const hitsNear = (x, z) => World.grid.get(Math.floor(x / 8) * 1000 + Math.floor(z / 8)) || [];
const groundPx = (x, z) => { const i = clamp((x + 256) * 4 | 0, 0, 2047), k = clamp((z + 256) * 4 | 0, 0, 2047); return (k * 2048 + i) * 4; };
// بلندترین سطح زیر پا
function floorAt(x, z, y, r = .12) { let f = 0; for (const b of hitsNear(x, z)) if (x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r && b[4] <= y + .5 && b[4] > f) f = b[4]; return f; }
// هل‌دادن دایره به بیرون از جعبه‌ها
function pushOut(o, r, h, step = .5) {
  let hit = 0;
  for (let k = 0; k < 2; k++) for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) for (const b of hitsNear(o.x + dx, o.z + dz)) {
    if (o.y + h <= b[1] || o.y + step >= b[4]) continue;
    const cx = clamp(o.x, b[0], b[3]), cz = clamp(o.z, b[2], b[5]); let ex = o.x - cx, ez = o.z - cz, d = Math.hypot(ex, ez);
    if (d >= r) continue;
    if (d < 1e-5) { const q = [[o.x - b[0], -1, 0], [b[3] - o.x, 1, 0], [o.z - b[2], 0, -1], [b[5] - o.z, 0, 1]].sort((p, s) => p[0] - s[0])[0]; o.x += q[1] * (q[0] + r); o.z += q[2] * (q[0] + r); hit = Math.max(hit, 1); continue; }
    ex /= d; ez /= d; o.x += ex * (r - d); o.z += ez * (r - d); hit = 1; o.hx = ex; o.hz = ez;
  }
  return hit;
}
const blocked = (x, y, z, r = .15) => hitsNear(x, z).some(b => x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r && y > b[1] - r && y < b[4] + r);
const houseAt = (x, y, z) => { for (const l of [World.houses, World.shops]) for (const h of l) { const dx = x - h.x, dz = z - h.z; if (dx * dx + dz * dz > 150) continue; const [a, b] = rotY(dx, dz, -h.yaw); if (Math.abs(a) < h.box[0] && b > h.box[1] && b < h.box[2] && y < 3.4) return h; } return null; };
