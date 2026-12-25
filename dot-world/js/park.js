'use strict';
// شهربازی: جای هر چیز، حرکت دستگاه‌ها، و سوار شدن با یک دکمه (تعامل)
const PARK_LIGHTS = [[0, -9, 17, 210], [-14, 75, 12, 230], [-13.5, 54, 13, 200], [17, 70, 12, 200], [9.5, 48, 9, 210], [17.5, 52, 10, 210], [-14.5, 13, 13, 230], [11.2, 12.5, 9, 180], [11, 25, 9, 220], [21.5, 12, 10, 220], [0, 34, 12, 230], [-16, 34, 10, 170], [16, 34, 10, 170], [0, 85, 12, 230], [0, 90, 11, 180], [0, 70, 10, 200], [0, 58, 10, 190], [0, 47, 9, 190], [0, 15, 10, 200], [0, 4, 9, 180], [-8, 43, 7, 200], [8.2, 43, 7, 200], [-9.5, -2, 7, 160], [-12, 88, 8, 160], [12, 88, 8, 160]];
function layPark(g, m, both, R, disc, put, tree, r) {
  const NONE = '#000', P = World.P, B = { big: 1 };
  both('#f1dcc0', NONE, R(-25.5, -25.5, 25.5, 93.5)); both('#f1dcc0', NONE, R(-28.5, 28.5, 28.5, 39.5));
  for (let x = -25.5; x < 25.5; x += 1.5) for (let z = -25.5; z < 93.4; z += 1.5) { const k = (Math.round(x / 1.5) + Math.round(z / 1.5)) & 1; g.fillStyle = r() < .05 ? pick(['#f3a9b8', '#8fd6cd', '#ffd56b', '#b7a4e6'], r) : k ? '#f4e2c9' : '#e6c8ab'; g.fillRect(x + .04, z + .04, 1.42, 1.42); }
  // بولوار وسط و گذرگاه
  for (let z = -3; z < 93.5; z += 1.2) { const k = Math.round(z / 1.2); for (const s of [-1, 1]) { g.fillStyle = ['#f7efe0', '#ef8fa6', '#f7efe0', '#7fcfc6', '#f7efe0', '#ffd15c'][((k % 6) + 6) % 6]; g.beginPath(); g.moveTo(0, z); g.lineTo(s * 4.4, z + 2.4); g.lineTo(s * 4.4, z + 3.6); g.lineTo(0, z + 1.2); g.fill(); } }
  for (const x of [-4.9, 4.4]) { g.fillStyle = '#6a4fb0'; g.fillRect(x, -3, .5, 96.5); g.fillStyle = '#ffd15c'; for (let z = -3; z < 93; z += .8) g.fillRect(x + .1, z, .3, .4); }
  for (let x = -28.5; x < 28.5; x += 1.5) { g.fillStyle = ['#f7efe0', '#8fd6cd', '#f7efe0', '#f3a9b8'][(((x / 1.5) % 4) + 4) % 4 | 0]; g.fillRect(x, 28.5, 1.5, 11); } g.fillStyle = '#6a4fb0'; g.fillRect(-28.5, 28.3, 57, .4); g.fillRect(-28.5, 39.3, 57, .4);
  const sun = (x, z, q, a, b, n = 24) => { for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? a : b; g.beginPath(); g.moveTo(x, z); g.arc(x, z, q, TAU * i / n, TAU * (i + 1) / n + .01); g.fill(); } g.strokeStyle = '#ffd15c'; g.lineWidth = .4; g.beginPath(); g.arc(x, z, q, 0, TAU); g.stroke(); };
  sun(0, 34, 9, '#f7efe0', '#7fcfc6', 32); both('#3aa5b8', '#0f0', disc(0, 34, 4.2)); sun(-14, 75, 8.6, '#f3a9b8', '#fbe6c8'); sun(-13.5, 54, 9.4, '#b7a4e6', '#fbe6c8'); sun(17.5, 52, 6.6, '#ffd15c', '#f7efe0'); sun(9.5, 48, 4.2, '#ef8fa6', '#f7efe0'); sun(17, 70, 7.6, '#8ccbe0', '#f7efe0'); sun(0, -9, 14, '#b7a4e6', '#f7efe0', 32); sun(0, 89.4, 3.4, '#ef8fa6', '#f7efe0', 16);
  g.fillStyle = '#4b3f78'; g.fillRect(-22, 6.5, 15, 13); g.fillStyle = '#584b8a'; for (let a = 0; a < 10; a++) for (let b = 0; b < 9; b++) if ((a + b) % 2) g.fillRect(-22 + a * 1.5, 6.5 + b * 1.45, 1.5, 1.45); g.fillStyle = '#8a6a58'; g.fillRect(20.7, 3, 1.6, 18);
  const bed = (x0, z0, x1, z1) => { both('#7fb04c', '#c00', R(x0, z0, x1, z1)); for (let i = 0; i < (x1 - x0) * (z1 - z0) * 5; i++) { g.fillStyle = pick(['#f2708f', '#ffd65c', '#fff', '#c86bd0', '#f0484f', '#7fb04c'], r); g.fillRect(lerp(x0, x1 - .4, r()), lerp(z0, z1 - .4, r()), .45, .45); } g.strokeStyle = '#fff3dd'; g.lineWidth = .3; g.strokeRect(x0, z0, x1 - x0, z1 - z0); };
  bed(-25, 89.6, -15, 93); bed(15, 89.6, 25, 93); bed(-25, 63.5, -21.5, 66); bed(-20, -21, -13, -17); bed(13, -21, 18, -17); bed(6.4, 61, 9.2, 69); bed(-9, 64, -6.4, 67);
  // دستگاه‌ها
  put(P.coaster, 0, 0, 0, B); put(P.fBase, 0, -9, 0, B); put(P.sBase, -13.5, 54, 0, B); put(P.pBase, 17, 70, 0, B); put(P.dBase, 9.5, 48, 0, B); put(P.bBase, -14.5, 13, 0, B); put(P.trampo, 11.2, 12.5, 0, B); put(P.shoot, 11, 23.2, 0, B); put(P.hammer, -8, 43.9, PI, B); put(P.candyCart, 8.2, 43.6, PI, B); put(P.balloons, -8.2, 88.6, 0, B); put(P.rocket, -9.5, -1.4, 0, B); put(P.basin, 0, 34, 0, B);
  put(P.gate, 0, 85, 0, B); put(P.sg_gate, 0, 85.5, 0, { y: 6.2, det: 1.6, hit: false, ...B }); put(P.sg_gate, 0, 84.5, PI, { y: 6.2, det: 1.6, hit: false, ...B }); put(P.booth, 12, 87.6, 0, B); put(P.booth, -13, 87.6, 0, B);
  for (const s of [-1, 1]) { for (const x of [9.6, 13.6, 17.6, 21.6, 23.4]) put(P.fence, s * x, 85, 0, B); for (let z = 83; z > 44; z -= 4) put(P.fence, s * 25.4, z, PI / 2, B); for (let z = 23; z > -25; z -= 4) put(P.fence, s * 25.4, z, PI / 2, B); for (let x = 5; x < 25; x += 4) put(P.fence, s * x, -25.4, 0, B); }
  for (const z of [80, 71, 62, 53, 45, 21, 12, 3]) put(P.garland, 0, z, 0, B); for (const x of [-21, -12, 12, 21]) put(P.garland, x, 34, PI / 2, B);
  for (const s of [-1, 1]) for (const z of [84, 75.5, 66.5, 57.5, 49, 16.5, 7.5]) put(P.pot, s * 5.3, z, 0, B);
  for (const [n, x, z, a] of [['carousel', -7.2, 82.4, .6], ['ship', 9.4, 75.5, -.6], ['swing', -7.4, 62.8, .6], ['cups', 10.6, 59, -.6], ['drop', 6.9, 52.6, -.6], ['hammer', -11.8, 43.2, PI], ['candy', 11.6, 43.2, PI], ['shoot', 5.9, 24.6, 0], ['trampo', 7.2, 18, -.6], ['bumper', -8.2, 21.8, 0], ['coaster', 16.2, 8, -PI / 2], ['ferris', 7.4, -1.6, 0], ['fire', -9.5, .6, 0], ['balloon', -10.8, 88.2, 0]]) put(P['sg_' + n], x, z, a, { det: 1.25, ...B });
  for (const [x, z, a] of [[-6.9, 70, PI / 2], [6.7, 80, -PI / 2], [7, 38.6, PI], [-7, 38.6, PI], [7, 29.4, 0], [-7, 29.4, 0], [-17, 29.4, 0], [17, 38.6, PI], [6.4, 4, -PI / 2], [-6.4, 25, 0]]) World.benches.push([x, z, a]), put(P.bench, x, z, a, B);
  for (const [x, z] of [[-23, 91.5], [23, 91.5], [-18, 91.6], [18, 91.6], [-23.2, 65], [-17, -19], [15.4, -19]]) tree(x, z, x * z > 0 ? 2 : 0, .62);
  const ring = (x, z, q, h) => { for (let i = 0; i < 9; i++) { const a = -1 + (i + .5) * 2 / 9, w = Math.sqrt(1 - a * a) * q; World.hits.push([x - w, 0, z + (a - 1 / 9) * q, x + w, h, z + (a + 1 / 9) * q]); } }; ring(-14, 75, 6.7, 3); ring(17.5, 52, 5.5, 1.3); World.hits.push([15.3, 0, 65.6, 18.7, 2.6, 74.4], [-4.5, .3, -10.4, 4.5, 2.5, -7.6], [-16, 0, 19.5, -13, 1.4, 19.75], [20.6, 0, 3.5, 22.4, .6, 20.5]);
  World.places.push({ name: 'شهربازی', x: 0, z: 90 });
}

// ماتریس ۳×۳ ستونی
const R3 = {
  y: a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 1, 0, s, 0, c]; }, x: a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, s, 0, -s, c]; }, z: a => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, -s, c, 0, 0, 0, 1]; },
  mul: (a, b) => { const o = []; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o.push(a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2]); return o; },
  at: (p, m, v) => [p[0] + m[0] * v[0] + m[3] * v[1] + m[6] * v[2], p[1] + m[1] * v[0] + m[4] * v[1] + m[7] * v[2], p[2] + m[2] * v[0] + m[5] * v[1] + m[8] * v[2]]
};
// حالت‌های بدن؛ خانه‌ی b چرخش جلو/عقب و خانه‌ی b+۱۰ باز و بسته شدن به پهلو است
const POSE = {
  sit(a, e, t, sd = 0) { // e: هیجان؛ دست‌ها کم‌کم بالا می‌رود
    a.fill(0); a[6] = a[8] = -1.45; a[7] = a[9] = 1.35 - e * .25; const w = Math.sin(t * 9 + sd * 2) * .16 * e; a[2] = lerp(-.85, -2.75, e) + w; a[4] = lerp(-.85, -2.75, e) - w; a[3] = a[5] = lerp(-.55, -.18, e); a[12] = -.24 * e; a[14] = .24 * e; a[1] = -.12 * e + Math.sin(t * 2 + sd) * .04; a[16] = .05; a[18] = -.05; },
  horse(a, t) { a.fill(0); a[6] = a[8] = -1.05; a[16] = .42; a[18] = -.42; a[7] = a[9] = 1.25; a[2] = a[4] = -1.05; a[3] = a[5] = -.7; a[1] = Math.sin(t * 2.2) * .08; },
  drive(a, st) { a.fill(0); a[6] = a[8] = -1.35; a[7] = a[9] = .8; a[2] = -1.0 + st * .3; a[4] = -1.0 - st * .3; a[3] = a[5] = -.45; },
  bench(a, t) { a.fill(0); a[6] = a[8] = -1.5; a[7] = a[9] = 1.5; a[2] = a[4] = -.42; a[3] = a[5] = -.75; a[1] = Math.sin(t * .7) * .1; a[11] = Math.sin(t * .4) * .12; }
};
const Park = { rides: [], on: null, done: new Set(), props: [], fx: {}, ducks: [], balls: [], flock: [] };
{
  const rider = () => { const kind = pick([0, 0, 1, 1, 2, 2, 4]); return { kind, s: kind === 4 ? .72 : .95, pal: [pick(SHIRT), pick(PANTS), kind === 2 ? pick(SHIRT) : pick(HAIR), pick(SKIN)], ang: new Float32Array(20), ph: Math.random() * 9 }; };
  const crowd = (n, fill = .7) => Array.from({ length: n }, () => Math.random() < fill ? rider() : null);
  const RIDES = Park.rides, add = o => { o.cam ||= {}; o.need ||= 10; o.r ||= 4; RIDES.push(o); return o; };
  const near2 = (o, d) => Math.hypot(o.x - cam.p[0], o.z - cam.p[2]) < d;
  // آدمی که روی صندلی نشسته: S جای باسن است
  const sitOn = (l, q, S, m, pose, x) => { const s = q === player ? PSCALE[q.kind] : q.s, o = R3.at(S, m, [0, -.86 * s, 0]); l.push({ p: World.P['man' + q.kind], x: o[0], y: o[1], z: o[2], m, s, pal: q.pal, ang: q.ang, ...x }); if (q === player) { q.x = S[0]; q.y = S[1] - .5; q.z = S[2]; } };
  // موتور دستگاه‌های چرخان: کم‌کم راه می‌افتد، می‌چرخد، می‌ایستد تا مسافرها عوض شوند
  const cycle = (o, dt, up, run, stop) => { o.t += dt; const T = up + run + up; let k = o.t < up ? ss(0, 1, o.t / up) : o.t < up + run ? 1 : o.t < T ? 1 - ss(0, 1, (o.t - up - run) / up) : 0; if (o.t > T + stop) { if (Park.on?.r === o && o.once) return k; o.t = 0; if (o.n) o.n = o.n.map((q, i) => Math.random() < .5 ? q : Math.random() < .72 ? rider() : null); } return k; };

  // ۱) چرخ‌وفلک
  add({ id: 'ferris', name: 'چرخ‌وفلک', x: 0, z: -7, r: 9, exit: [0, -1], n: crowd(FN, .75), a: 0, t: 0, need: 20, cam: { d: 5.2, y: .5 }, say: 'از اون بالا کل شهر پیداست!',
    board() { let b = 0, bd = 9; for (let i = 0; i < FN; i++) { const d = Math.abs(angDiff(this.a + TAU * i / FN, -PI / 2)); if (d < bd) { bd = d; b = i; } } this.w = 0; return b; },
    tick(dt) { this.w = lerp(this.w ?? .13, .14, Math.min(1, dt * .4)); this.a += this.w * dt; },
    seat(i) { const a = this.a + TAU * i / FN, sw = Math.sin(G0.t * 1.3 + i * 2) * .05, m = R3.mul(R3.x(sw * .6), R3.z(sw)); this.c = [Math.cos(a) * FR, FH + Math.sin(a) * FR, -9]; return { p: R3.at(this.c, m, [0, -1.5, -.3]), m, e: clamp(Math.sin(a) * .5 - .1) }; },
    draw(l) { const P = World.P; l.push({ p: P.fRotor, x: 0, y: FH, z: -9, m: R3.z(this.a), det: 1.15 }); for (let i = 0; i < FN; i++) { const s = this.seat(i); l.push({ p: P.fCab, x: this.c[0], y: this.c[1], z: this.c[2], m: s.m, pal: [RB[i % 6]], mine: Park.on?.r === this && Park.on.i === i && cam.fp }); } } });

  // ۲) ترن هوایی
  add({ id: 'coaster', name: 'ترن هوایی', x: 20.5, z: 12, r: 6.6, exit: [15.8, 12], n: crowd(8, .8), s: 0, t: 0, hold: 0, need: 1e9, cam: { d: 6.5, y: 1, follow: 3.2 }, say: 'محکم بشین!',
    board() { this.s = 10; this.hold = 2.2; this.lap = 0; return 0; },
    tick(dt) {
      const on = Park.on?.r === this; if (this.hold > 0) { this.hold -= dt; this.v = 0; if (this.hold <= 0) Sound.fx('door'); return; } const i = (this.s / Track.ds | 0) % Track.N, v = Track.V[i]; this.v = lerp(this.v || 3, v, Math.min(1, dt * 5)); const o = this.s; this.s += this.v * dt;
      if (i > Track.lift && i < Track.crest) { if ((this.ck = (this.ck || 0) - dt) < 0 && near2(this, 60)) { this.ck = .24; Sound.fx('clack'); } } if (i > Track.crest + 8 && this.v > 11 && (this.yl = (this.yl || 0) - dt) < 0) { this.yl = 2.6 + Math.random() * 2; const p = trackAt(this.s).p; if (Math.hypot(p[0] - cam.p[0], p[2] - cam.p[2]) < 45) Sound.fx('scream'); }
      if (this.s >= Track.L) this.s -= Track.L; if (o < 10 && this.s >= 10) { this.hold = on ? 1e9 : 5; if (on) Park.finish(this); else this.n = crowd(8, .85); }
    },
    seat(i) { const f = trackAt(this.s - (i >> 1) * 2.25 + 3.4), v = this.v || 0; return { p: R3.at(f.p, f.m, [i % 2 ? -.31 : .31, .56, -.32]), m: f.m, e: clamp((v - 7) / 7) }; },
    draw(l) { for (let i = 0; i < 4; i++) { const f = trackAt(this.s - i * 2.25 + 3.4); l.push({ p: World.P[i ? 'cCar1' : 'cCar0'], x: f.p[0], y: f.p[1], z: f.p[2], m: f.m, pal: [[C_R, C_Y, C_T, C_V][i]], det: 1.2, mine: Park.on?.r === this && cam.fp && i === 0 }); } } });

  // ۳) اسب گردان
  add({ id: 'carousel', name: 'اسب گردان', x: -14, z: 75, r: 10.5, exit: [-6, 75], n: crowd(14, .7), a: 0, t: 12, cam: { d: 4.2, y: .9, follow: 1.2 }, say: 'اسبت رو سفت بگیر!', music: 1,
    board() { this.t = 0; return 0; }, tick(dt) { this.k = cycle(this, dt, 5, 45, 5); this.a -= this.k * .62 * dt; },
    seat(i) { const o = i % 2, a = this.a + TAU * (i >> 1) / 7 + o * .45, r = o ? 3.3 : 5.2, y = 1.62 + Math.sin(G0.t * 2.6 + i * 2.1) * .28 * this.k + (o ? .05 : 0), m = R3.y(-a + PI); this.h = [-14 + Math.cos(a) * r, y, 75 + Math.sin(a) * r]; return { p: this.h, m: R3.mul(m, R3.x(Math.cos(G0.t * 2.6 + i * 2.1) * .1 * this.k)), pose: 'horse', e: 0 }; },
    draw(l) { l.push({ p: World.P.cRotor, x: -14, y: 0, z: 75, yaw: -this.a, det: 1.1 }); for (let i = 0; i < 14; i++) { const s = this.seat(i); l.push({ p: World.P.horse, x: this.h[0], y: this.h[1], z: this.h[2], m: s.m, pal: [[C_W, [246, 200, 150], [120, 96, 110], C_P, [150, 206, 226], C_W, [236, 176, 90]][i % 7], RB[i % 6], RB[(i + 2) % 6]] }); } } });

  // ۴) تاب زنجیری
  add({ id: 'swing', name: 'تاب زنجیری', x: -13.5, z: 54, r: 10, exit: [-5.6, 54.6], n: crowd(16, .65), a: 0, t: 20, need: 14, cam: { d: 6, y: 1.2, follow: 1.6 }, say: 'پاهات از زمین جدا شد!',
    board() { this.t = 0; return 0; }, tick(dt) { this.k = cycle(this, dt, 9, 30, 4); this.a -= this.k * 1.18 * dt; this.wind = this.k * 9; },
    seat(i) { const a = this.a + TAU * i / 16, k = this.k || 0, y = lerp(5.1, 9.5, k), tilt = k * .1, f = .06 + k * k * .86 + Math.sin(G0.t * 2 + i) * .02, h = Math.sin(a + G0.t * .4) * tilt * 4.7; this.h = [-13.5 + Math.cos(a) * 4.75, y + .72 + h, 54 + Math.sin(a) * 4.75]; const m = R3.mul(R3.y(-a + PI), R3.z(-f)); this.m = m; return { p: R3.at(this.h, m, [0, -5.02, 0]), m, e: k * .8 }; },
    draw(l) { const k = this.k || 0, P = World.P, t = k * .1, g = G0.t * .4; l.push({ p: P.sTop, x: -13.5, y: lerp(5.1, 9.5, k), z: 54, m: R3.mul(R3.mul(R3.x(-Math.cos(g) * t), R3.z(Math.sin(g) * t)), R3.y(-this.a)), det: 1.1 }); for (let i = 0; i < 16; i++) { this.seat(i); l.push({ p: P.sChair, x: this.h[0], y: this.h[1], z: this.h[2], m: this.m, pal: [RB[i % 6]] }); } } });

  // ۵) کشتی صبا
  add({ id: 'ship', name: 'کشتی صبا', x: 17, z: 70, r: 9.5, exit: [10.6, 70], n: crowd(18, .75), t: 9, ph: 0, need: 16, cam: { d: 8, y: 1 }, say: 'دل‌وروده‌ت رو نگه دار!',
    board() { this.t = 0; this.ph = 0; return 1; }, tick(dt) { const k = this.k = cycle(this, dt, 11, 22, 4); this.ph += dt * 1.12 * (1 - k * .12); const o = this.a || 0; this.a = Math.sin(this.ph) * k * 1.24; this.wind = Math.abs(this.a - o) / Math.max(dt, .001) * 7; if (o * this.a < 0 && k > .6 && near2(this, 34)) Sound.fx('whoosh'); },
    seat(i) { const row = i / 3 | 0, z = [-3.1, -1.95, -.8, .8, 1.95, 3.1][row], m = R3.x(this.a || 0), y = -7.2 + z * z * .1; return { p: R3.at([17, 9.4, 70], m, [(i % 3 - 1) * .72, y + .4, z]), m: z > 0 ? R3.mul(m, R3.y(PI)) : m, e: clamp((Math.abs(this.a || 0) - .35) * 1.6) }; },
    draw(l) { l.push({ p: World.P.pShip, x: 17, y: 9.4, z: 70, m: R3.x(this.a || 0), det: 1.15 }); } });

  // ۶) سقوط آزاد
  add({ id: 'drop', name: 'سقوط آزاد', x: 9.5, z: 48, r: 5.6, exit: [5.4, 48], n: crowd(12, .7), y: 1.05, st: 0, t: 0, need: 1e9, cam: { d: 6, y: 1 }, say: 'آماده‌ای؟ پایین رو نگاه نکن…',
    board() { this.st = 0; this.t = 2.4; this.y = 1.05; this.v = 0; return 3; },
    tick(dt) { this.wind = Math.max(0, -(this.v || 0)) * .8; this.a = (this.a || 0) + (this.st === 1 ? dt * .22 : 0);
      if (this.st === 0) { if ((this.t -= dt) < 0) { this.st = 1; this.n = this.n.map(q => q || (Math.random() < .3 ? rider() : null)); } }
      else if (this.st === 1) { this.y = Math.min(27.6, this.y + 3.4 * dt); if (this.y >= 27.6) { this.st = 2; this.t = 1.6 + Math.random() * 2.4; } }
      else if (this.st === 2) { if ((this.t -= dt) < 0) { this.st = 3; this.v = 0; if (near2(this, 46)) Sound.fx('scream'); } }
      else if (this.st === 3) { this.v -= 13.5 * dt; this.y += this.v * dt; if (this.y < 9) this.st = 4; }
      else { this.v = Math.min(-.9, this.v + 27 * dt); this.y += this.v * dt; if (this.y <= 1.05) { this.y = 1.05; this.v = 0; this.st = 0; this.t = 6; if (Park.on?.r === this) { this.t = 1e9; Park.finish(this); } } } },
    seat(i) { const a = TAU * i / 12 - (this.a || 0), m = R3.y(-a + PI / 2); return { p: [9.5 + Math.cos(a) * 1.86, this.y, 48 + Math.sin(a) * 1.86], m, e: this.st === 3 ? 1 : this.st === 2 ? .3 : 0 }; },
    draw(l) { l.push({ p: World.P.dRing, x: 9.5, y: this.y, z: 48, yaw: this.a || 0, pal: [C_T], det: 1.15 }); } });

  // ۷) ماشین برقی: خودت می‌رانی
  add({ id: 'bumper', name: 'ماشین برقی', x: -14.5, z: 13, r: 10.5, exit: [-14.5, 21.4], n: crowd(7, 1), cars: [], need: 15, drive: 1, cam: { d: 4.6, y: 1.1, follow: 2.4 }, say: 'با دسته بران و بکوب به بقیه!',
    init() { for (let i = 0; i < 7; i++) this.cars.push({ x: -20 + (i % 4) * 3.6, z: 9 + (i >> 2) * 7, yaw: i, vx: 0, vz: 0, st: 0, tx: 0, tz: 0, t: 0, cd: 0, bt: 0 }); }, board() { this.cars[0].yaw = PI; return 0; },
    tick(dt) {
      this.cars.forEach((c, i) => {
        let g, s; if (Park.on?.r === this && i === 0) { const k = input.k; g = clamp((k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - input.jy, -1, 1); s = clamp((k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - input.jx, -1, 1); }
        else { if ((c.t -= dt) < 0) { c.t = 1.5 + Math.random() * 3; const q = Math.random() < .55 ? this.cars[Math.random() * 7 | 0] : null; c.tx = q && q !== c ? q.x : -14.5 + (Math.random() - .5) * 12; c.tz = q && q !== c ? q.z : 13 + (Math.random() - .5) * 10; } const d = angDiff(c.yaw, Math.atan2(c.tx - c.x, c.tz - c.z)); s = clamp(d * 1.6, -1, 1); g = .85; }
        c.st = lerp(c.st, s, Math.min(1, dt * 7)); c.cd -= dt; c.bt = Math.max(0, c.bt - dt * 3); const f = c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw); c.yaw += c.st * 2.5 * dt * (Math.abs(g) > .1 ? 1 : .35) * (g < -.1 ? -1 : 1); c.vx += Math.sin(c.yaw) * g * 9 * dt; c.vz += Math.cos(c.yaw) * g * 9 * dt; const lx = c.vx * Math.cos(c.yaw) - c.vz * Math.sin(c.yaw); c.vx -= Math.cos(c.yaw) * lx * Math.min(1, dt * 3); c.vz += Math.sin(c.yaw) * lx * Math.min(1, dt * 3); const fr = Math.max(0, 1 - dt * 1.7); c.vx *= fr; c.vz *= fr; c.x += c.vx * dt; c.z += c.vz * dt; c.f = f;
        for (const [k, v, lo, hi] of [['x', 'vx', -21.2, -7.8], ['z', 'vz', 7.3, 18.7]]) if (c[k] < lo || c[k] > hi) { const w = Math.abs(c[v]); c[k] = clamp(c[k], lo, hi); c[v] *= -.75; if (w > 1.5) this.hit(c, w, i === 0); }
      });
      const C = this.cars; for (let i = 0; i < 7; i++) for (let j = i + 1; j < 7; j++) { const a = C[i], b = C[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || .01; if (d > 1.5) continue; const nx = dx / d, nz = dz / d, p = (1.5 - d) / 2, v = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; a.x -= nx * p; a.z -= nz * p; b.x += nx * p; b.z += nz * p; if (v > 0) { const k = v * 1.05 + .8; a.vx -= nx * k; a.vz -= nz * k; b.vx += nx * k; b.vz += nz * k; if (v > 1.2) { this.hit(a, v, i === 0, (a.x + b.x) / 2, (a.z + b.z) / 2); b.bt = 1; if (i === 0 && Park.on?.r === this) { this.hits = (this.hits || 0) + 1; addScore(1); } } } }
    },
    hit(c, v, me, x = c.x, z = c.z) { if (c.cd > 0) return; c.cd = .25; c.bt = 1; const on = Park.on?.r === this; if (near2(this, on ? 40 : 22)) { Sound.fx('bump'); puff(x, .5, z, on && me ? 26 : 8, CONF, 3, 3, .6, .05); if (on && me) G0.shake = .16; } },
    seat(i) { const c = this.cars[i], m = R3.mul(R3.y(c.yaw), R3.x(-c.bt * .12)); return { p: R3.at([c.x, .02, c.z], m, [0, .6, -.2]), m, pose: 'drive', st: c.st, e: 0 }; },
    draw(l) { this.cars.forEach((c, i) => { l.push({ p: World.P.bCar, x: c.x, y: .02, z: c.z, m: this.seat(i).m, pal: [RB[i % 6]], det: 1.2, mine: Park.on?.r === this && cam.fp && i === 0 }); if (Math.random() < .02 && near2(this, 30)) puff(c.x, 4.2, c.z, 3, [[.7, .9, 1], [1, 1, .8]], 1, -1, .35, .04); }); } });

  // ۸) فنجون چرخون
  add({ id: 'cups', name: 'فنجون چرخون', x: 17.5, z: 52, r: 7.6, exit: [11, 55.6], n: crowd(12, .7), a: 0, t: 5, sp: 0, cs: 0, need: 12, spin: 1, cam: { d: 4.2, y: 1 }, say: 'چپ و راست بزن تا فنجونت تندتر بچرخه!',
    board() { this.t = 0; return 0; }, tick(dt) { const k = this.k = cycle(this, dt, 4, 34, 4); this.a += k * .75 * dt; const on = Park.on?.r === this, i = on ? clamp((input.k.has('KeyA') || input.k.has('ArrowLeft') ? 1 : 0) - (input.k.has('KeyD') || input.k.has('ArrowRight') ? 1 : 0) - input.jx, -1, 1) : 0; this.sp = lerp(this.sp, on ? 1.4 + Math.abs(i) * 5 : 2, dt * 1.5); this.dir = i ? Math.sign(i) : this.dir || 1; this.cs += this.sp * this.dir * k * dt; this.wind = on ? this.sp * k * 2 : 0; },
    cup(c) { const a = this.a + TAU * c / 6; return [17.5 + Math.cos(a) * 3.6, .32, 52 + Math.sin(a) * 3.6, c ? this.cs * .6 * (c % 2 ? 1 : -1) + G0.t * .9 * (this.k || 0) * (c % 2 ? 1 : -1) + c : this.cs]; },
    seat(i) { const c = this.cup(i >> 1), y = c[3] + (i % 2) * PI, m = R3.y(y); return { p: R3.at([c[0], c[1], c[2]], m, [0, .66, -.44]), m, e: 0 }; },
    draw(l) { l.push({ p: World.P.tDisc, x: 17.5, y: 0, z: 52, yaw: -this.a }); for (let c = 0; c < 6; c++) { const q = this.cup(c); l.push({ p: World.P.tCup, x: q[0], y: q[1], z: q[2], yaw: q[3], pal: [RB[c]], det: 1.1 }); } } });

  // ── چیزهای کوچک‌تر
  Park.shop = [];
  const thing = o => Park.shop.push(o);
  // ترامپولین
  thing({ id: 'trampo', name: 'ترامپولین', x: 11.2, z: 12.5, r: 5.6, l: 'بپر روی ترامپولین', f() { const p = player; p.x = p.x < 11.2 ? 9.25 : 13.15; p.z = p.z < 12.5 ? 10.55 : 14.45; p.y = 1; p.vy = 8; p.spd = 0; Sound.fx('jump'); puff(p.x, .9, p.z, 20, CONF, 3, 2, .6, .05); } });
  Park.onPad = (x, z) => Math.abs(x - 11.2) < 3.75 && Math.abs(z - 12.5) < 3.75 && Math.abs(x - 11.2) > .1 && Math.abs(z - 12.5) > .1;
  Park.kids = [[9.25, 14.45], [13.15, 10.55]].map(([x, z], i) => ({ ...rider(), kind: 4, s: .72, x, z, y: 1, vy: 4 + i * 2, yaw: i * 2, fl: 0 }));
  // پتک
  const ham = Park.ham = { st: 0, t: 0, y: 0, pw: 0 };
  thing({ id: 'hammer', name: 'پتک زور', x: -8, z: 42, r: 2.8, l() { return ham.st === 1 ? 'بکوب!' : ham.st ? null : 'پتک رو بردار'; }, f() { if (ham.st === 0) { ham.st = 1; ham.t = 0; Object.assign(player, { x: -8, z: 41.5, yaw: 0, spd: 0 }); cam.yaw = 0; cam.pitch = .14; UI.toast('وقتی چراغ رسید بالای بالا، دوباره تعامل رو بزن!', 3); Sound.fx('take'); } else if (ham.st === 1) { ham.pw = ham.y; ham.st = 2; ham.t = 0; } } });
  // پشمک، بادکنک، آتش‌بازی، فواره
  thing({ id: 'candy', name: 'پشمک', x: 8.2, z: 42.3, r: 2.8, l: 'پشمک بگیر', f() { player.item = { k: 'candy', t: 45, pal: null }; Sound.fx('take'); puff(8, 2, 42.8, 30, [[1, .7, .85], [1, 1, 1]], 1.6, 2, .8, .05); UI.toast('پشمک خوردی! تا تموم نشده تندتر می‌دوی.', 3); Park.stamp('candy', 'پشمک'); } });
  thing({ id: 'balloon', name: 'بادکنک', x: -8.2, z: 88.6, r: 2.6, l: 'بادکنک بگیر', f() { if (player.item?.k === 'balloon') Park.release(); player.item = { k: 'balloon', t: 1e9, pal: [pick(RB)] }; Sound.fx('take'); UI.toast('با بادکنک بالاتر می‌پری و آروم پایین میای. بپر!', 3.5); Park.stamp('balloon', 'بادکنک'); } });
  thing({ id: 'fire', name: 'آتش‌بازی', x: -9.5, z: -.4, r: 3, l() { return Park.fire > 0 ? null : 'فیتیله رو روشن کن'; }, f() { Park.fire = 15; Park.stamp('fire', 'آتش‌بازی'); Sound.fx('whoosh'); cam.pitch = Math.max(cam.pitch, .25); } });
  thing({ id: 'show', name: 'فواره‌ی رقصان', x: 0, z: 34, r: 7, l() { return Park.show > 0 ? 'برقص!' : 'نمایش فواره رو شروع کن'; }, f() { if (Park.show > 0) { player.dance = 6; return; } Park.show = 32; Sound.fx('win'); Park.stamp('show', 'فواره‌ی رقصان'); } });
  // اردک‌زنی
  const gal = Park.gal = add({ id: 'shoot', name: 'اردک‌زنی', x: 11, z: 25.4, r: 3.2, exit: [11, 26.6], n: [], game: 1, need: 1e9, say: 'نشونه بگیر و با تعامل توپ رو پرت کن!', left: 0, got: 0, cam: {},
    init() { for (let i = 0; i < 15; i++) Park.ducks.push({ r: i % 3, u: (i / 3 | 0) * 1.42 + (i % 3) * .5, dn: 0 }); }, board() { this.left = 10; this.got = 0; cam.yaw = PI; cam.pitch = -.02; return 0; },
    tick(dt) { for (const d of Park.ducks) { d.u += dt * [.55, -.8, 1.05][d.r]; d.x = 11 - 3.3 + ((d.u % 7.1) + 7.1) % 7.1 - .25; d.y = [1.15, 1.8, 2.45][d.r]; d.z = 23.2 - [.5, .8, 1.1][d.r]; if (d.dn > 0) d.dn -= dt; } if (Park.on?.r === this && this.left === 0 && !Park.balls.length && (this.end -= dt) < 0) { const g = this.got; Park.off(); if (g >= 5) { player.item = { k: 'teddy', t: 60 }; addScore(g * 2); Sound.fx('win'); UI.toast(`${fa(g)} تا اردک زدی! این خرس مال تو. +${fa(g * 2)} نقطه`, 4); } else UI.toast(`${fa(g)} تا زدی. با ۵ تا خرس می‌بری؛ دوباره امتحان کن.`, 4); Park.stamp('shoot', 'اردک‌زنی'); } },
    seat() { return { p: [11, .9, 25.35], m: R3.y(PI), stand: 1, e: 0 }; },
    shoot() { if (!this.left) return; this.left--; this.end = .8; const cp = Math.cos(cam.pitch), f = [Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp]; Park.balls.push({ x: cam.p[0], y: cam.p[1] - .12, z: cam.p[2], vx: f[0] * 17, vy: f[1] * 17 + .5, vz: f[2] * 17, l: 1.2 }); this.thr = .3; Sound.fx('jump'); },
    draw(l) { for (const d of Park.ducks) l.push({ p: World.P.duck, x: d.x, y: d.y - (d.dn > 0 ? .12 : 0), z: d.z, m: R3.mul(R3.x(d.dn > 0 ? -1.5 : 0), R3.y([0, PI, 0][d.r])), s: 1.15, det: 1.2, ind: .55 }); for (const b of Park.balls) l.push({ p: World.P.ball, x: b.x, y: b.y, z: b.z, yaw: 0, s: .4 }); } });
  // نیمکت‌های کل شهر
  const bench = { id: 'bench', name: 'نیمکت', n: [], quiet: 1, need: 1e9, cam: { d: 3.4, y: .9 }, tick() { }, draw() { }, seat() { const b = this.b, [x, z] = rotY(0, .02, b[2]); return { p: [b[0] + x, .52, b[1] + z], m: R3.y(b[2]), pose: 'bench', e: 0 }; } };

  // ── سوار و پیاده
  Park.board = (r, extra) => {
    const p = player; if (player.item?.k === 'balloon' && !r.quiet) Park.release(); p.hold = p.hold && r.quiet; Park.on = { r, i: r.board ? r.board() : 0, t: 0, oy: 0, op: 0, fp: cam.fp, ...extra }; p.sw = false; p.swarm = 0; p.spd = 0; p.vy = 0; p.dance = 0; p.flip = 0; cam.oy = 0; cam.op = 0; const s = r.seat(Park.on.i); cam.yaw = Math.atan2(s.m[6], s.m[8]) + (r.quiet ? PI : 0); if (r.game) cam.yaw = PI; else cam.pitch = -.15;
    if (!r.quiet) { p.bt = .3; p.burst = .6; puff(s.p[0], s.p[1], s.p[2], 60, CONF, 3, 3, .9, .05); wave(s.p[0], s.p[1], s.p[2], .5); Sound.fx('form'); if (r.say) UI.toast(r.say, 3); } UI.rideMode(r);
  };
  Park.off = () => { const o = Park.on; if (!o) return; const p = player, r = o.r; if (r.quiet) { const [x, z] = rotY(0, .75, o.r.b[2]); p.x = o.r.b[0] + x; p.z = o.r.b[1] + z; p.yaw = o.r.b[2]; } else { p.x = r.exit[0]; p.z = r.exit[1]; p.yaw = Math.atan2(-p.x * .2, .3); p.bt = .3; p.burst = .5; puff(p.x, 1, p.z, 40, CONF, 3, 3, .8, .05); Sound.fx('form'); } Park.on = null; p.y = floorAt(p.x, p.z, .4); p.vy = 0; p.tilt = 0; p.ang.fill(0); pushOut(p, .3, 1.7); if (r.hold > 1e8) r.hold = 3; if (r.t > 1e8) r.t = 4; cam.roll = 0; cam.sy = undefined; cam.pitch = -.12; if (r.game) cam.fp = o.fp; UI.rideMode(null); };
  Park.finish = r => { Park.stamp(r.id, r.name); Park.on.bye = 1; };
  Park.ALL = ['ferris', 'coaster', 'carousel', 'swing', 'ship', 'drop', 'bumper', 'cups', 'trampo', 'shoot', 'hammer', 'candy', 'balloon', 'fire', 'show'];
  Park.stamp = (id, name) => { if (Park.done.has(id)) return; Park.done.add(id); const n = Park.done.size, N = Park.ALL.length; addScore(10); UI.stamps(); Park.msg = () => (UI.toast(n < N ? `مهر «${name}» خورد! ${fa(n)} از ${fa(N)}، +${fa(10)} نقطه` : 'همه‌ی مهرهای شهربازی کامل شد! تو قهرمان شهربازی هستی.', 3.6)); Park.mt = .7; if (n === N) { Park.fire = 25; G0.party = 20; addScore(60); Sound.fx('win'); } };
  Park.release = () => { const it = player.item; if (it?.k !== 'balloon') return; Park.props.push({ k: 'balloon', pal: it.pal, x: player.x, y: player.y + 2.4, z: player.z, vy: 1.6, l: 14, ph: Math.random() * 6 }); player.item = null; };
  Park.init = () => { for (const r of RIDES) r.init?.(); for (const r of RIDES) r.tick(.01); };

  // کاری که دکمه‌ی تعامل این‌جا می‌کند
  Park.context = () => {
    const p = player, o = Park.on; if (o) { if (o.r.game) return o.r.left ? { l: `پرتاب کن، ${fa(o.r.left)} توپ مانده`, f: () => o.r.shoot() } : null; return { l: o.r.quiet ? 'بلند شو' : 'پیاده شو', f: Park.off }; }
    if (p.sw || p.burst > .3) return null; if (p.y > .9 && Park.onPad(p.x, p.z)) return { l: 'پشتک بزن!', f: () => { if (!p.flip) { p.flip = .001; Sound.fx('jump'); Park.stamp('trampo', 'ترامپولین'); } } };
    if (p.y > 2 || !inPark(p.x, p.z, 4)) return null; let b = null, bd = 0; for (const q of [...RIDES, ...Park.shop]) { const d = Math.hypot(q.x - p.x, q.z - p.z) - q.r; if (d < bd) { bd = d; b = q; } } if (!b) return null;
    if (b.f) { const l = typeof b.l === 'function' ? b.l() : b.l; return l ? { l, f: () => b.f() } : null; } return { l: b.game ? 'اردک‌زنی بازی کن' : `سوار ${b.name} شو`, f: () => Park.board(b) };
  };
  Park.bench = (r = 1.7) => { const p = player; for (const b of World.benches) if (Math.hypot(b[0] - p.x, b[1] - p.z) < r && p.y < 1) return { l: 'بنشین', f: () => { bench.b = b; Park.board(bench); } }; return null; };

  Park.tick = dt => {
    if (Park.msg && (Park.mt -= dt) < 0) { Park.msg(); Park.msg = null; }
    for (const r of RIDES) r.tick(dt); const o = Park.on, p = player;
    if (o) { o.t += dt; if (o.bye && (o.bye -= dt) <= 0) Park.off(); if (o.r.need < 1e8 && o.t > o.r.need) Park.stamp(o.r.id, o.r.name); if (o.r.game) { if (gal.thr > 0) gal.thr -= dt; const k = input.k; if (k.has('KeyS') || k.has('ArrowDown') || input.jy > .75) { Park.off(); UI.toast('بازی رو ول کردی.', 2); } } if (o.r.quiet && (Math.hypot(input.jx, input.jy) > .6 || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].some(q => input.k.has(q)))) Park.off(); }
    for (const b of [...Park.balls]) { b.vy -= 5 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.l -= dt; let hit = b.l < 0 || b.z < 21.8 || b.y < .1; for (const d of Park.ducks) if (d.dn <= 0 && Math.abs(b.z - d.z) < .32 && Math.hypot(b.x - d.x, b.y - d.y - .2) < .42) { d.dn = 5; gal.got++; hit = true; Sound.fx('orb'); puff(d.x, d.y + .2, d.z + .1, 40, [[1, .8, .3], [1, 1, .9]], 2.4, 3, .8, .05); break; } if (hit) Park.balls.splice(Park.balls.indexOf(b), 1); }
    // پتک
    if (ham.st === 1 && (p.sw || Math.hypot(p.x + 8, p.z - 41.5) > 3)) { ham.st = 0; ham.y = 0; }
    if (ham.st === 1) { ham.t += dt; ham.y = .5 - .5 * Math.cos(ham.t * 3.1); p.x = -8; p.z = 41.5; if (Math.hypot(input.jx, input.jy) > .7 || (ham.t > .4 && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some(q => input.k.has(q)))) { ham.st = 0; ham.y = 0; } }
    else if (ham.st === 2) { ham.t += dt; ham.y = ham.t < .28 ? 0 : ham.pw * Math.sin(Math.min(1, (ham.t - .28) / .7) * PI / 2); if (ham.t >= .28 && !ham.b) { ham.b = 1; Sound.fx('bump'); G0.shake = .2; puff(-8, .5, 42.9, 40, CONF, 4, 3, .8, .05); } if (ham.t > 1.05) { ham.st = 3; ham.t = 0; const g = Math.round(ham.pw * 100); if (g >= 92) { Sound.fx('bell'); puff(-8, 6.8, 44, 160, CONF, 5, 5, 1.6, .06); wave(-8, 6.8, 44, 1); addScore(15); UI.toast(`زنگ رو زدی! زور ${fa(g)} از ۱۰۰، +${fa(15)} نقطه`, 3.5); } else UI.toast(`زور ${fa(g)} از ۱۰۰. زنگ از ۹۲ به بالا می‌خوره.`, 3); Park.stamp('hammer', 'پتک زور'); } }
    else if (ham.st === 3) { ham.t += dt; if (ham.t > 1.2) { ham.y = Math.max(0, ham.y - dt * 1.4); if (!ham.y) { ham.st = 0; ham.b = 0; } } }
    for (const k of Park.kids) { k.vy -= 16 * dt; k.y += k.vy * dt; if (k.y < .82) { k.y = .82; k.vy = 5.5 + Math.random() * 3; k.yaw += (Math.random() - .5) * 2; k.fl = Math.random() < .25 ? .001 : 0; } if (k.fl) { k.fl += dt * 1.35; if (k.fl > 1) k.fl = 0; } const u = clamp(k.vy / 6, -1, 1); k.ang.fill(0); k.ang[2] = k.ang[4] = -1.6 - u; k.ang[12] = .5; k.ang[14] = -.5; k.ang[6] = k.ang[8] = -.5 * (1 - Math.abs(u)); k.ang[7] = k.ang[9] = .9 * (1 - Math.abs(u)); }
    // چیزی که در دست است
    if (p.item) { p.item.t -= dt; if (p.item.k === 'candy') { p.en = 1; if (Math.random() < dt * 2) { const [a, b] = rotY(-.12, .4, p.yaw); puff(p.x + a, p.y + 1.4, p.z + b, 2, [[1, .75, .88]], .5, .6, .6, .03); } } if (p.item.t < 0) p.item = null; }
    for (const q of [...Park.props]) { q.l -= dt; q.y += q.vy * dt; q.x += Math.sin(G0.t * .8 + q.ph) * .5 * dt; q.z += .4 * dt; if (q.l < 0) { puff(q.x, q.y, q.z, 40, q.pal.map(c => c.map(v => v / 255)), 4, 3, 1, .06); Park.props.splice(Park.props.indexOf(q), 1); } }
    // آتش‌بازی و فواره
    if (Park.fire > 0) { Park.fire -= dt; if ((Park.ft = (Park.ft || 0) - dt) < 0 && Park.fire > 1) { Park.ft = .55; Park.shells.push({ x: -9.5 + (Math.random() - .5) * 1.4, y: 1.5, z: -1.4, vx: (Math.random() - .5) * 7, vy: 21 + Math.random() * 6, vz: Math.random() * 7, l: 1.5 + Math.random() * .35, c: pick(CONF) }); Sound.fx('whoosh'); } }
    for (const s of [...Park.shells]) { s.l -= dt; s.vy -= 9 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (parts.length < 4800) parts.push({ x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, c: [1, .85, .5], l: .5, s: .09, g: 2 }); if (s.l < 0) { Park.shells.splice(Park.shells.indexOf(s), 1); Park.burst(s); } }
    if (Park.show > 0) Park.show -= dt; Park.jets(dt); Park.birds(dt);
  };
  Park.shells = []; Park.fire = 0; Park.show = 0;
  Park.burst = s => { const n = 330, ty = Math.random() * 3 | 0, c2 = pick(CONF); Sound.fx('boom'); for (let i = 0; i < n && parts.length < 4900; i++) { const v = 1 - 2 * (i + .5) / n, a = i * 2.39996, q = Math.sqrt(1 - v * v), k = ty === 1 ? 6 + (i % 2) * 5 : ty === 2 ? 11 * Math.abs(Math.sin(a * 2.5)) + 2 : 10; parts.push({ x: s.x, y: s.y, z: s.z, vx: Math.cos(a) * q * k, vy: v * k + 1, vz: Math.sin(a) * q * k, c: i % 2 && ty ? c2 : s.c, l: 1.5 + Math.random() * .7, s: .17, g: 3.2, dr: .9 }); } };
  Park.jets = dt => { if (!near2({ x: 0, z: 34 }, 70)) return; const t = G0.t, sh = Park.show > 0; for (let i = 0; i < 16; i++) { if (Math.random() > dt * (sh ? 40 : 14)) continue; const a = TAU * i / 16, r = 2.9, k = sh ? 4 + 4.5 * (.5 + .5 * Math.sin(t * 2.2 + i * [PI / 2, PI / 4, PI][(t / 5 | 0) % 3])) : 3.6, inw = sh ? Math.sin(t * .9) * 1.6 : -1.1; const c = sh ? RB[(i + (t * 1.5 | 0)) % 6].map(v => v / 210) : pick([[.8, .95, 1], [.6, .86, .95]]); if (parts.length < 3600) parts.push({ x: Math.cos(a) * r, y: .3, z: 34 + Math.sin(a) * r, vx: Math.cos(a) * inw + (Math.random() - .5) * .3, vy: k, vz: Math.sin(a) * inw + (Math.random() - .5) * .3, c, l: k * .2, s: sh ? .075 : -.075, g: 9 }); } if (sh && parts.length < 3400) for (let i = 0; i < 3; i++) parts.push({ x: 0, y: 1.3, z: 34, vx: (Math.random() - .5) * 1.2, vy: 11 + Math.sin(t * 3) * 3, vz: (Math.random() - .5) * 1.2, c: [1, 1, 1], l: 2.4, s: .08, g: 9 }); };
  // کبوترها: دانه می‌خورند، نزدیک که شوی می‌پرند
  Park.birdInit = () => { for (const [x, z] of [[0, 92], [3, -46], [-3, 64], [68, 23], [-68, 5]]) for (let i = 0; i < 9; i++) Park.flock.push({ hx: x, hz: z, x: x + (Math.random() - .5) * 7, y: 0, z: z + (Math.random() - .5) * 5, yaw: Math.random() * 6, st: 0, t: Math.random() * 4, ph: Math.random() * 6, ang: new Float32Array(20), a: Math.random() * TAU }); };
  Park.birds = dt => { for (const b of Park.flock) { const d = Math.hypot(b.x - player.x, b.z - player.z); b.t -= dt; if (b.st === 0) { if (d < 3.6 && player.y < 4) { b.st = 1; b.t = 7 + Math.random() * 5; b.vy = 4 + Math.random() * 2; if (Math.random() < .3) Sound.fx('flap'); } if (b.t < 0) { b.t = .5 + Math.random() * 3; b.w = Math.random() < .5 ? Math.random() * .9 : 0; b.yaw += (Math.random() - .5) * 2.4; if (Math.hypot(b.x - b.hx, b.z - b.hz) > 5) b.yaw = Math.atan2(b.hx - b.x, b.hz - b.z); } b.x += Math.sin(b.yaw) * (b.w || 0) * dt; b.z += Math.cos(b.yaw) * (b.w || 0) * dt; b.pk = b.w ? 0 : Math.max(0, Math.sin(G0.t * 5 + b.ph)); b.ang.fill(0); b.ang[12] = -1.35; b.ang[14] = 1.35; b.tilt = b.pk * .55; }
    else { const R = 9 + (b.ph % 3) * 2, a = b.a += dt * .9, land = b.t < 0, tx = land ? b.hx + Math.cos(b.ph) * 2.5 : b.hx + Math.cos(a) * R, tz = land ? b.hz + Math.sin(b.ph) * 2 : b.hz + Math.sin(a) * R, ty = land ? 0 : 7 + (b.ph % 2) * 1.6, L = Math.hypot(tx - b.x, tz - b.z), v = Math.min(9, 2 + L * 1.5); if (L > .05) { const w = Math.atan2(tx - b.x, tz - b.z); b.yaw += angDiff(b.yaw, w) * Math.min(1, dt * 6); b.x += (tx - b.x) / L * v * dt; b.z += (tz - b.z) / L * v * dt; } b.y += clamp(ty - b.y, -4, b.vy || 5) * Math.min(1, dt * 1.6); const f = Math.sin(G0.t * 22 + b.ph) * .95; b.ang.fill(0); b.ang[12] = f; b.ang[14] = -f; b.tilt = 0; if (land && b.y < .12 && L < .6) { b.y = 0; b.st = 0; b.t = 2; if (d < 5) b.t = -1, b.st = 1, b.t = 6; } } } };

  Park.draw = l => {
    const P = World.P, t = G0.t, o = Park.on, p = player, far = Math.hypot(cam.p[0], cam.p[2] - 34) > 190; if (far && !o) return;
    for (const r of RIDES) { r.draw(l); r.n.forEach((q, i) => { if (!q || (o?.r === r && o.i === i)) return; const s = r.seat(i); if (Math.hypot(s.p[0] - cam.p[0], s.p[2] - cam.p[2]) > 110) return; POSE[s.pose || 'sit'](q.ang, s.pose === 'drive' ? s.st : s.pose === 'horse' ? t + q.ph : s.e, t, q.ph); sitOn(l, q, s.p, s.m, null, {}); }); }
    for (const k of Park.kids) l.push({ p: P['man' + k.kind], x: k.x, y: k.y, z: k.z, yaw: k.yaw, s: k.s, pal: k.pal, ang: k.ang, tilt: k.fl ? -ss(0, 1, k.fl) * TAU : 0 });
    l.push({ p: P.puck, x: -8, y: .75 + ham.y * 5.6, z: 43.86, yaw: PI, s: 1.5 });
    if (ham.st === 1 || ham.st === 2) { const u = ham.st === 1 ? -2.6 + Math.sin(ham.t * 3) * .1 : lerp(-2.6, -.95, clamp(ham.t / .28)); l.push({ p: P.mallet, x: p.x, y: p.y + 1.4 * PSCALE[p.kind], z: p.z + .05, m: R3.mul(R3.y(0), R3.x(u)), s: 1.15 }); }
    for (const q of Park.props) l.push({ p: P.balloon, x: q.x, y: q.y, z: q.z, yaw: q.ph, pal: q.pal });
    for (const b of Park.flock) if (Math.hypot(b.x - cam.p[0], b.z - cam.p[2]) < 60) l.push({ p: P.pigeon, x: b.x, y: b.y, z: b.z, yaw: b.yaw, ang: b.ang, tilt: b.tilt, s: 1.25, det: 1.2 });
    for (const [x, y, z, c, a] of [[-6, 9.8, 85, C_R, .5], [6, 9.8, 85, C_T, .5], [-14, 7.9, 75, C_Y, .4], [9.5, 33.2, 48, C_R, .6]]) l.push({ p: P.flag, x, y: y + .4, z, yaw: a + Math.sin(t * .6) * .3, wave: 1, pal: [c], s: 1.25 });
    if (p.item && !p.car && p.swarm < .4) { const it = p.item, k = PSCALE[p.kind]; if (it.k === 'balloon') l.push({ p: P.balloon, x: p.x + rotY(-.3, .2, p.yaw)[0], y: p.y + 2.45 * k + Math.sin(t * 2) * .05, z: p.z + rotY(-.3, .2, p.yaw)[1], m: R3.mul(R3.x(Math.sin(t * 1.7) * .1 - p.spd * .05 * Math.cos(p.yaw)), R3.z(Math.cos(t * 1.3) * .1 + p.spd * .05 * Math.sin(p.yaw))), pal: it.pal }); else if (!o || o.r.quiet) { const [a, b] = rotY(-.24, .36, p.yaw); l.push({ p: P[it.k], x: p.x + a, y: p.y + (it.k === 'teddy' ? .95 : 1.28) * k, z: p.z + b, yaw: p.yaw, s: it.k === 'candy' ? clamp(it.t / 30, .45, 1) : 1 }); } }
  };
  // بازیکنِ سوار
  Park.drawMe = l => {
    const o = Park.on, p = player, s = o.r.seat(o.i); o.s = s; const fp = cam.fp || o.r.game; if (s.stand) { p.x = s.p[0]; p.y = 0; p.z = s.p[2]; p.yaw = cam.yaw; p.ang.fill(0); p.ang[4] = gal.thr > 0 ? lerp(-.6, -2.6, gal.thr / .3) : -1.2; p.ang[5] = -.4; l.push({ p: World.P['man' + p.kind], x: p.x, y: 0, z: p.z, yaw: p.yaw, s: PSCALE[p.kind], pal: p.pal, ang: p.ang, burst: p.burst, self: 1, hide: 2, det: 1.5 }); return; }
    const pose = s.pose || 'sit'; POSE[pose](p.ang, pose === 'drive' ? s.st : pose === 'horse' || pose === 'bench' ? G0.t : s.e, G0.t); if (fp && pose === 'sit') { p.ang[2] = Math.max(p.ang[2], -1.9); p.ang[4] = Math.max(p.ang[4], -1.9); } sitOn(l, p, s.p, s.m, null, { burst: p.burst, self: fp, hide: fp ? 2 : 0, det: 1.5 }); p.yaw = Math.atan2(s.m[6], s.m[8]);
  };
  Park.cam = dt => { // دوربین سواری
    const o = Park.on, r = o.r, s = r.seat(o.i), m = s.m, k = PSCALE[player.kind]; cam.dist = 3; if (r.game) { cam.fp = true; cam.yaw = PI + clamp(angDiff(PI, cam.yaw - input.lx), -.75, .75); cam.pitch = clamp(cam.pitch - input.ly, -.5, .5); input.lx = input.ly = 0; cam.p = [11, 1.72, 25.2]; cam.roll = 0; return; }
    if (cam.fp) { // چشمِ خودت، همراه با کج‌شدن دستگاه
      cam.oy -= input.lx; cam.op = clamp(cam.op - input.ly, -1.2, 1.2); if (r.cam.follow && cam.idle > 1.6) { cam.oy *= 1 - Math.min(1, dt * 1.4); cam.op *= 1 - Math.min(1, dt * 1.4); } const M = R3.mul(m, R3.mul(R3.y(cam.oy), R3.x(-cam.op + .06))), f = [M[6], M[7], M[8]], u = [M[3], M[4], M[5]]; cam.p = R3.at(s.p, m, [0, .74 * k, .06]); cam.yaw = Math.atan2(f[0], f[2]); cam.pitch = Math.asin(clamp(f[1], -.9999, .9999)); const S = [-Math.cos(cam.yaw), 0, Math.sin(cam.yaw)], U = [S[1] * f[2] - S[2] * f[1], S[2] * f[0] - S[0] * f[2], S[0] * f[1] - S[1] * f[0]]; cam.roll = Math.atan2(u[0] * S[0] + u[2] * S[2], u[0] * U[0] + u[1] * U[1] + u[2] * U[2]);
    } else {
      cam.roll = 0; cam.yaw -= input.lx; cam.pitch = clamp(cam.pitch - input.ly, -1.15, .9); if (r.cam.follow && cam.idle > 1.2) { const h = Math.atan2(m[6], m[8]); if (Math.abs(m[7]) < .8) cam.yaw += angDiff(cam.yaw, h) * Math.min(1, dt * r.cam.follow); cam.pitch += (clamp(m[7] * .6, -.7, .5) - .16 - cam.pitch) * Math.min(1, dt * 1.6); }
      const cp = Math.cos(cam.pitch), f = [Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp], h = [s.p[0], s.p[1] + (r.cam.y || 1) * .6, s.p[2]]; let d = r.cam.d || 5; if (h[1] - f[1] * d < .3 && f[1] > 0) d = Math.max(.8, (h[1] - .3) / f[1]); cam.p = [h[0] - f[0] * d, h[1] - f[1] * d + .25, h[2] - f[2] * d];
    }
    input.lx = input.ly = 0;
  };
  Park.wind = () => Park.on ? Park.on.r.id === 'coaster' ? Park.on.r.v || 0 : Park.on.r.wind || 0 : 0;
}
