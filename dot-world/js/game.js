'use strict';
// منطق بازی: بازیکن، مردم، ماشین‌ها، ماموریت‌ها
const TOTAL = 400; // امتیازی که دنیا را کامل واضح می‌کند
const G0 = { mode: 'load', t: 0, hour: 16.4, form: 0, pulse: [0, 0, 0, 999], pulseK: 0, shake: 0, score: 0, size: 1, sens: 1, tasks: 0, goals: 0, wx: { k: 0, t: 150, cloud: 0, wet: 0, snow: 0, fall: 0, kind: 0 } };
const cam = { p: [0, 3, 30], yaw: PI, pitch: -.12, dist: 4.6, fp: false, idle: 9 };
const input = { k: new Set(), jx: 0, jy: 0, lx: 0, ly: 0, jump: false, up: false };
const SKIN = ['#f3cba4', '#dfab7c', '#c08a5c', '#93603f'].map(hex), HAIR = ['#33222a', '#4d2f26', '#7a482c', '#8f8a92', '#2a2036'].map(hex), SHIRT = ['#d8344f', '#1c9f98', '#f0a637', '#5a6fc0', '#e9e2d2', '#7fae4a', '#c06aa8', '#ef7f4d'].map(hex), PANTS = ['#3c3f66', '#5b4a5e', '#8b7a66', '#2e4a55', '#7a3f4e'].map(hex);
const CARC = ['#f4f0e6', '#ef7a2f', '#c8324a', '#2f8fa8', '#f0c04a', '#8d94a8', '#4a4f86', '#6aa56a'].map(hex);
const player = { x: 0, y: 0, z: 91.4, vy: 0, yaw: PI, ph: 0, spd: 0, car: null, swarm: 0, sw: false, en: 1, burst: 0, bt: -1, kind: 0, pal: [SHIRT[1], PANTS[0], HAIR[0], SKIN[1]], ang: new Float32Array(20), hold: false, vel: [0, 0, 0], air: 0 };
let peds = [], cars = [], orbs = [], ball = null, cat = null, objs = [], parts = [], mission = null, offers = [], nextOffer = 0, orbN = 0;
const partArr = new Float32Array(5000 * 7);
const UI = {}; // ui.js پرش می‌کند

const HELLO = ['سلام! تو هم نقطه‌ای شدی؟', 'مواظب باش باد نبردت!', 'امروز نقطه‌هام خیلی مرتبن.', 'سلام همسایه!', 'از نزدیک که نگاه کنی، همه‌مون نقطه‌ایم.', 'نون تازه از نانوایی گرفتی؟', 'قله رو دیدی؟ برفش هم نقطه‌ست.', 'دیشب ستاره‌ها رو شمردم، تموم نشد.', 'کت‌وشلوارم ۴۸۰۰ نقطه داره!', 'یه بستنی نقطه‌ای بزنیم؟', 'خونه‌ها درشون بازه، بفرما تو.', 'شنیدم بعضی‌ها می‌تونن پخش بشن و پرواز کنن.', 'هوا عالیه برای قدم زدن.', 'روی پشت‌بوم‌ها هم نقطه‌ی نورانی هست.'];
const HELLO_PARK = ['ترن هوایی رو سوار شدی؟ من سه بار رفتم!', 'از بالای چرخ‌وفلک خونه‌مون پیداست.', 'سقوط آزاد؟ نه ممنون، نقطه‌هام می‌ریزه.', 'پشمکش محشره.', 'شب که بشه همه‌ی چراغ‌ها روشن می‌شن.', 'نمایش فواره رو دیدی؟', 'کشتی صبا دلم رو آورد تو دهنم!', 'من با پتک زنگ رو زدم، باور کن!'];
const OUCH = ['آخ! نقطه‌هام!', 'وای، پخش شدم!', 'یواش‌تر بابا!', 'صبر کن… الان جمع می‌شم.', 'یه نقطه‌م گم شد!'];

function boom(o, sfx = 'burst') { if (o.bt >= 0 && o.bt < .5) return; o.bt = 0; Sound.fx(sfx); }
function tickBoom(o, dt) { if (o.bt < 0) return; o.bt += dt / 1.7; if (o.bt >= 1) { o.bt = -1; o.burst = 0; return; } o.burst = o.bt < .14 ? o.bt / .14 : (1 - (o.bt - .14) / .86) ** 2; }
function puff(x, y, z, n, col, sp = 3, up = 3, life = 1, size = .06) { for (let i = 0; i < n && parts.length < 4500; i++) { const a = Math.random() * TAU, q = Math.random() * sp; parts.push({ x, y, z, vx: Math.cos(a) * q, vy: up * (.3 + Math.random()), vz: Math.sin(a) * q, c: Array.isArray(col[0]) ? pick(col) : col, l: life * (.5 + Math.random() * .6), s: size, g: 9 }); } }
const CONF = [[1, .36, .48], [1, .8, .33], [.25, .82, .77], [1, 1, .97]];
function wave(x, y, z, k = 1) { G0.pulse = [x, y, z, 0]; G0.pulseK = k; }
function addScore(n, x, y, z) { const was = clamp(G0.score / TOTAL); G0.score = Math.max(0, G0.score + n); UI.score(n); save(); if (was < 1 && G0.score >= TOTAL) finale(); }
const clarity = () => clamp(G0.score / TOTAL);
function finale() { UI.toast('دنیا کامل شد! هر نقطه سر جای خودشه. شهر مال توئه، هر چقدر خواستی بگرد.', 8); Sound.fx('win'); G0.party = 14; }
function save() { try { localStorage.setItem('noghteh-abad-1', JSON.stringify({ score: G0.score, hour: G0.hour, size: G0.size, sens: G0.sens, snd: Sound.on, kind: player.kind, shirt: SHIRT.indexOf(player.pal[0]), tasks: G0.tasks, goals: G0.goals, park: [...Park.done] })); } catch { } }
function load() { try { const s = JSON.parse(localStorage.getItem('noghteh-abad-1')); if (!s) return; G0.score = +s.score || 0; G0.size = clamp(+s.size || 1, .6, 1.8); G0.sens = clamp(+s.sens || 1, .4, 2.2); G0.tasks = +s.tasks || 0; G0.goals = +s.goals || 0; for (const q of Array.isArray(s.park) ? s.park : []) if (Park.ALL.includes(q)) Park.done.add(q); Sound.on = s.snd !== false; player.kind = clamp(s.kind | 0, 0, 4); player.pal[0] = SHIRT[s.shirt] || SHIRT[1]; } catch { } }

// ───── مردم
const nodeP = n => [bc(n[0]) + n[2] * 27, bc(n[1]) + n[3] * 27];
function nextNode(n, pv) { const [i, j, a, b] = n, o = [[i, j, -a, b], [i, j, a, -b]]; if (i + a >= 0 && i + a < NB) o.push([i + a, j, -a, b]); if (j + b >= 0 && j + b < NB) o.push([i, j + b, a, -b]); const f = o.filter(q => !pv || q.join() !== pv.join()); return pick(f); }
function newPed(x, z) { // um: چتر دارد
  const kind = pick([0, 0, 1, 1, 2, 2, 3, 4]), n = [Math.random() * NB | 0, Math.random() * NB | 0, pick([-1, 1]), pick([-1, 1])], to = nextNode(n), a = nodeP(n), b = nodeP(to), t = Math.random();
  const p = { kind, x: x ?? lerp(a[0], b[0], t), y: 0, z: z ?? lerp(a[1], b[1], t), yaw: 0, ph: Math.random() * 6, v: 0, max: kind === 3 ? .95 : 1.3 + Math.random() * .5, s: kind === 4 ? .7 : .95 + Math.random() * .09, pal: [pick(SHIRT), pick(PANTS), kind === 2 ? pick(SHIRT) : kind === 3 ? [196, 192, 198] : pick(HAIR), pick(SKIN)], ang: new Float32Array(20), um: Math.random() < .6, from: n, to, off: Math.random() * 1.6 - 1, st: 'walk', wait: 0, cd: 2 + Math.random() * 6, bt: -1, burst: 0 };
  if (x !== undefined) p.to = nearNode(x, z); peds.push(p); return p;
}
function nearNode(x, z) { let best, bd = 1e9; for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) for (const a of [-1, 1]) for (const b of [-1, 1]) { const q = nodeP([i, j, a, b]), d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; best = [i, j, a, b]; } } return best; }
function walkPose(a, ph, v, run) { const A = clamp(v / 3.2, 0, 1) * (run ? 1.05 : .62), s = Math.sin(ph), k = Math.max(0, Math.cos(ph)); a[6] = -s * A; a[8] = s * A; a[7] = A * (.25 + 1.15 * Math.max(0, -Math.cos(ph) * .8 + .1)); a[9] = A * (.25 + 1.15 * Math.max(0, k * .8 + .1)); a[2] = s * A * .85; a[4] = -s * A * .85; a[3] = a[5] = -(run ? 1.25 : .28) * clamp(v); a[1] = run ? .08 : Math.abs(s) * .05 * clamp(v); a[10] = Math.sin(ph) * .035 * clamp(v); a[11] = -a[10] * .8; a[12] = .07 + (run ? .1 : 0); a[14] = -a[12]; a[16] = a[18] = 0; }
// رقص: دست‌ها باز و موج‌دار، تنه می‌چرخد
function dancePose(a, t) { a.fill(0); const s = Math.sin(t * 5), c = Math.cos(t * 5); a[2] = -1.5 + s * .5; a[4] = -1.5 - s * .5; a[12] = -.75 + c * .3; a[14] = .75 + c * .3; a[3] = -.7 - c * .5; a[5] = -.7 + c * .5; a[6] = -.18 - Math.max(0, s) * .5; a[7] = .3 + Math.max(0, s) * .8; a[8] = -.18 - Math.max(0, -s) * .5; a[9] = .3 + Math.max(0, -s) * .8; a[10] = s * .07; a[11] = -s * .16; a[1] = Math.abs(c) * .1; }
function sitPose(a, drive) { a.fill(0); a[6] = a[8] = -1.42; a[7] = a[9] = 1.15; if (drive) { a[2] = a[4] = -1.12; a[3] = a[5] = -.3; } else { a[2] = a[4] = -.5; a[3] = a[5] = -.75; } }
function tickPed(p, dt) {
  tickBoom(p, dt); p.cd -= dt; if (p.st === 'ride') return;
  const dx = player.x - p.x, dz = player.z - p.z, d = Math.hypot(dx, dz); let tx = 0, tz = 0, v = 0; p.y = p.y || 0;
  if (p.burst > .25) v = 0;
  else if (p.st === 'walk') {
    const q = nodeP(p.to), ox = p.to[2] * p.off, oz = p.to[3] * p.off; tx = q[0] + ox - p.x; tz = q[1] + oz - p.z; v = p.max;
    if (Math.hypot(tx, tz) < .6) { const n = nextNode(p.to, p.from); p.from = p.to; p.to = n; if (Math.random() < .15) p.wait = 1 + Math.random() * 4; }
    if (d < 1.3 && !player.car) v = 0;
  } else if (p.st === 'park') {
    const q = parkNodes[p.nd]; tx = q[0] + p.off * .7 - p.x; tz = q[1] + p.off * .7 - p.z; v = p.max * .8; if (p.act) { v = 0; if ((p.at -= dt) < 0) p.act = null; } else if (Math.hypot(tx, tz) < .7) { p.nd = pick(q.e.length ? q.e : [p.nd]); if (Math.random() < .5) { p.act = pick(Park.show > 0 && Math.hypot(p.x, p.z - 34) < 16 ? ['dance', 'dance', 'cheer'] : ['look', 'photo', 'cheer', 'look']); p.at = 4 + Math.random() * 7; let b = null, bd = 99; for (const r of Park.rides) { const e = Math.hypot(r.x - p.x, r.z - p.z); if (e < bd) { bd = e; b = r; } } p.fy = Math.atan2(b.x - p.x, b.z - p.z); } } if (p.act && p.act !== 'dance') p.yaw += angDiff(p.yaw, p.fy) * Math.min(1, dt * 4); if (d < 1 && Park.on === null) v *= .2;
  } else if (p.st === 'follow') { tx = dx; tz = dz; v = d > 6 ? 5.4 : d > 2 ? 2.6 : 0; if (player.car) { tx = player.car.x - p.x; tz = player.car.z - p.z; } }
  if (p.wait > 0) { p.wait -= dt; v = 0; if (d < 6) p.yaw += angDiff(p.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 5); }
  p.v += (v - p.v) * Math.min(1, dt * 6); if (v > 0) p.yaw += angDiff(p.yaw, Math.atan2(tx, tz)) * Math.min(1, dt * 7);
  if (p.st === 'offer' && d < 9) p.yaw += angDiff(p.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 5);
  p.x += Math.sin(p.yaw) * p.v * dt; p.z += Math.cos(p.yaw) * p.v * dt; if (p.st === 'follow' || (p.st === 'park' && p.v > .1)) pushOut(p, .25, 1.6); p.y = floorAt(p.x, p.z, .4);
  p.ph += p.v * dt * 3.6 / p.s; walkPose(p.ang, p.ph, p.v * 1.5, p.v > 3);
  p.tw = p.v > .2 ? Math.sin(p.ph) * .16 * clamp(p.v) : Math.sin(G0.t * .6 + p.off * 9) * .2; const T = G0.t + p.off * 5, A = p.ang; if (p.v < .15 && !p.act) { A[2] = .04 + Math.sin(T * 1.7) * .03; A[4] = A[2]; A[3] = A[5] = -.2; if (p.wait > 0 && d < 6) { A[4] = -2.5; A[14] = .3; A[5] = -.3 + Math.sin(T * 9) * .4; } }
  if (p.act === 'photo') { A[2] = -1.35; A[4] = -1.45; A[3] = -.95; A[5] = -.85; A[12] = -.3; A[14] = .3; } else if (p.act === 'cheer') { const j = Math.abs(Math.sin(T * 6)); A[2] = A[4] = -2.7 + j * .3; A[12] = -.3; A[14] = .3; p.y += j * .12; } else if (p.act === 'look') { A[4] = -1.5 + Math.sin(T * .8) * .1; A[5] = -.1; A[1] = -.22; A[2] = -.1; } else if (p.act === 'dance') { dancePose(A, T); p.yaw += dt * .9; p.y += Math.abs(Math.sin(T * 5)) * .05; } else if (p.st === 'vendor') { A[2] = -.7 + Math.sin(T * 1.6) * .2; A[3] = -.9; A[4] = -.8 - Math.max(0, Math.sin(T * .5)) * 1.6; A[5] = -.6 + Math.sin(T * 7) * .25 * Math.max(0, Math.sin(T * .5)); }
  if (p.item && !p.act) { A[4] = -.55; A[5] = p.item === 'balloon' ? -1.3 : -1.7; } if (G0.wx.fall > .3 && G0.wx.kind < .5 && p.um && !p.act && p.st !== 'offer') { A[4] = -.6; A[5] = -1.7; }
  if (p.st === 'offer') { p.ang[4] = -2.7; p.ang[5] = -.25 + Math.sin(G0.t * 7) * .35; }
  if ((p.st === 'walk' || p.st === 'park') && d < 3.4 && p.cd < 0 && !player.car && !Park.on && player.sw === false) { p.cd = 22 + Math.random() * 30; p.wait = 2.6; UI.say(p, pick(p.st === 'park' ? HELLO_PARK : HELLO), 3.6); }
}

// ───── ماشین‌ها
const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]], jn = i => -EDGE + i * PITCH, LANE = 2.1, TZ = 9;
function lanePt(n, d, s) { const [dx, dz] = DIR[d]; return [jn(n[0]) + dx * s - dz * LANE, jn(n[1]) + dz * s + dx * LANE]; } // راستِ جهت حرکت
function newCar(k, col) { const p = World.P['car' + k], c = { k, p, x: 0, y: 0, z: 0, yaw: 0, v: 0, st: 0, roll: 0, vx: 0, vz: 0, mode: 'parked', pal: [col || pick(CARC), WHITE3, WHITE3, WHITE3], ang: new Float32Array(20), bt: -1, burst: 0, drv: null, tilt: 0 }; cars.push(c); return c; }
const WHITE3 = [255, 255, 255];
function toTraffic(c) {
  let best = null; for (let q = 0; q < 14; q++) { const n = [Math.random() * 6 | 0, Math.random() * 6 | 0], d = Math.random() * 4 | 0, m = [n[0] + DIR[d][0], n[1] + DIR[d][1]]; if (m[0] < 0 || m[0] > 5 || m[1] < 0 || m[1] > 5 || !roadOpen(n, d)) continue; const s = TZ + 4 + Math.random() * 40, pt = lanePt(n, d, s), pd = Math.hypot(pt[0] - player.x, pt[1] - player.z); if (cars.some(o => o !== c && Math.hypot(o.x - pt[0], o.z - pt[1]) < 9) || (G0.mode === 'play' && pd < 70)) continue; best = { n, d, s, pt }; break; }
  if (!best) return false; Object.assign(c, { mode: 'ai', n: best.n, d: best.d, at: best.s, x: best.pt[0], z: best.pt[1], yaw: Math.atan2(DIR[best.d][0], DIR[best.d][1]), turn: null, v: 6, max: 7 + Math.random() * 3.5, stuck: 0, ghost: 0, drv: { kind: pick([0, 1, 2, 3]), pal: [pick(SHIRT), pick(PANTS), pick(HAIR), pick(SKIN)] } }); return true;
}
function ahead(c, reach, wide = 1.7) {
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); let best = 99, who = null;
  const test = (o, r, w) => { const dx = o.x - c.x, dz = o.z - c.z; if (Math.abs(dx) > 16 || Math.abs(dz) > 16) return; const lon = dx * fx + dz * fz - r, lat = Math.abs(dx * fz - dz * fx); if (lon + r > .5 && lon < reach && lat < w && lon < best) { best = lon; who = o; } };
  if (c.ghost <= 0) for (const o of cars) if (o !== c) test(o, 2.4, wide); for (const p of peds) if (p.st !== 'ride' && p.burst < .1) test(p, .4, 1.25); if (!player.car && player.y < 2) test(player, .4, 1.3); if (cat && !cat.held) test(cat, .3, 1.2); return [best, who];
}
function tickAI(c, dt) {
  c.ghost -= dt; const [d] = ahead(c, 5 + c.v * 1.1); const cap = d < 90 ? clamp((d - 2.9) * 1.3, 0, c.max) : c.turn ? 4.6 : c.at > PITCH - TZ - 9 ? 5.5 : c.max;
  c.v += clamp(cap - c.v, -14 * dt, 4.5 * dt); if (c.v < .15) { c.v = 0; c.stuck += dt; if (c.stuck > 4) { c.ghost = 2.4; c.stuck = 0; if (Math.hypot(c.x - player.x, c.z - player.z) < 25) Sound.fx('horn'); } } else c.stuck = 0;
  const go = c.v * dt, yaw0 = c.yaw;
  if (!c.turn) {
    c.at += go; if (c.at >= PITCH - TZ) {
      const m = [c.n[0] + DIR[c.d][0], c.n[1] + DIR[c.d][1]], o = [0, 1, 3].map(q => (c.d + q) % 4).filter(q => { const e = [m[0] + DIR[q][0], m[1] + DIR[q][1]]; return e[0] >= 0 && e[0] <= 5 && e[1] >= 0 && e[1] <= 5 && roadOpen(m, q); }), nd = pick(o), a = lanePt(c.n, c.d, PITCH - TZ), b = lanePt(m, nd, TZ), [dx, dz] = DIR[c.d], q = (b[0] - a[0]) * dx + (b[1] - a[1]) * dz, h = nd === c.d ? q / 2 : q;
      c.turn = { a, b, h: [a[0] + dx * h, a[1] + dz * h], t: 0, L: nd === c.d ? 2 * TZ : Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.12, m, nd };
    } else { const p = lanePt(c.n, c.d, c.at); c.x = p[0]; c.z = p[1]; c.yaw += angDiff(c.yaw, Math.atan2(DIR[c.d][0], DIR[c.d][1])) * Math.min(1, dt * 8); }
  }
  if (c.turn) { const T = c.turn; T.t += go / T.L; const t = Math.min(T.t, 1), u = 1 - t, P = i => u * u * T.a[i] + 2 * u * t * T.h[i] + t * t * T.b[i], D = i => 2 * u * (T.h[i] - T.a[i]) + 2 * t * (T.b[i] - T.h[i]); c.x = P(0); c.z = P(1); c.yaw = Math.atan2(D(0), D(1)); if (t >= 1) { c.n = T.m; c.d = T.nd; c.at = TZ; c.turn = null; } }
  c.st += (clamp(angDiff(yaw0, c.yaw) / Math.max(dt, .001) * .5, -.5, .5) - c.st) * Math.min(1, dt * 6); c.roll += go / .33;
}
function carHits(c, dt) { // برخورد ماشین با دیوار
  let hit = 0; const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), sp = c.mode === 'player' ? c.v : 0;
  for (const o of [1.25, 0, -1.25]) { const q = { x: c.x + fx * o, y: 0, z: c.z + fz * o, hx: 0, hz: 0 }, x0 = q.x, z0 = q.z; if (pushOut(q, .92, 1.3, .3)) { c.x += q.x - x0; c.z += q.z - z0; const k = Math.abs(fx * q.hx + fz * q.hz); hit = Math.max(hit, k * Math.abs(sp) + Math.hypot(c.vx, c.vz) * .5); if (o) c.yaw += (q.hx * fz - q.hz * fx) * Math.sign(o) * Math.min(Math.abs(sp) * .012, .06); c.v *= 1 - .85 * k; c.vx *= .4; c.vz *= .4; } }
  if (hit > 6.5) { boom(c, 'crash'); c.bt = Math.max(c.bt, 0); G0.shake = Math.min(.5, hit * .03); puff(c.x + fx * 2 * Math.sign(sp || 1), .7, c.z + fz * 2 * Math.sign(sp || 1), 40, CONF, 5, 4, .9); } return hit;
}
function tickCar(c, dt) {
  tickBoom(c, dt); if (c.burst > .5) c.burst = .5;
  if (c.mode === 'ai') tickAI(c, dt);
  else if (c.mode === 'player') driveCar(c, dt);
  else { c.v = 0; const s = Math.hypot(c.vx, c.vz); if (s > .05) { c.x += c.vx * dt; c.z += c.vz * dt; const f = Math.max(0, 1 - dt * 2.6); c.vx *= f; c.vz *= f; c.yaw += (c.spin || 0) * dt; c.spin = (c.spin || 0) * f; carHits(c, dt); } if (c.lost && Math.hypot(c.x - player.x, c.z - player.z) > 95 && toTraffic(c)) c.lost = false; }
  c.x = clamp(c.x, -238, 238); c.z = clamp(c.z, -238, 238); for (const i of [2, 4, 6, 8]) c.ang[i] = c.roll;
}
function driveCar(c, dt) {
  const k = input.k, gas = clamp((k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - input.jy, -1, 1), st = clamp((k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - input.jx, -1, 1), hb = k.has('Space') || input.jump;
  const top = 23; if (gas > 0) c.v += gas * (c.v < 0 ? 18 : 9.5 * (1 - c.v / top)) * dt; else if (gas < 0) c.v += gas * (c.v > 0 ? 20 : 7 * (1 + c.v / 7)) * dt; else c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 2.4 * dt); if (hb) c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 15 * dt);
  c.st += (st * lerp(.6, .16, clamp(Math.abs(c.v) / top)) - c.st) * Math.min(1, dt * 7); c.yaw += c.v / 2.7 * Math.tan(c.st) * (hb ? 1.7 : 1) * dt; const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); c.x += fx * c.v * dt; c.z += fz * c.v * dt; c.roll += c.v * dt / .33; c.tilt = 0;
  carHits(c, dt);
  for (const o of cars) if (o !== c) { const dx = o.x - c.x, dz = o.z - c.z; if (dx * dx + dz * dz > 25) continue; for (const a of [1.2, -1.2]) for (const b of [1.2, -1.2]) { const ex = o.x + Math.sin(o.yaw) * b - c.x - fx * a, ez = o.z + Math.cos(o.yaw) * b - c.z - fz * a, d = Math.hypot(ex, ez) || .01; if (d < 1.85) { const nx = ex / d, nz = ez / d, pw = 1.85 - d, im = Math.max(0, (c.v * fx) * nx + (c.v * fz) * nz); c.x -= nx * pw * .6; c.z -= nz * pw * .6; if (o.mode === 'ai' && im > 3) { o.mode = 'parked'; o.lost = true; UI.say(o, pick(['ماشینم! تازه نقطه‌کاریش کرده بودم!', 'حواست کجاست؟!']), 3); } if (o.mode === 'parked') { o.x += nx * pw * .4; o.z += nz * pw * .4; o.vx += nx * im * .5; o.vz += nz * im * .5; o.spin = (nx * Math.cos(o.yaw) - nz * Math.sin(o.yaw)) * im * .14 * Math.sign(b); } if (im > 6) { boom(o, 'crash'); boom(c, 'crash'); G0.shake = .25; puff((o.x + c.x) / 2, .8, (o.z + c.z) / 2, 40, CONF, 5, 4); } c.v *= 1 - clamp(im * .06, 0, .5); } } }
  for (const p of peds) if (p.st !== 'ride' && p.burst < .05) { const dx = p.x - c.x, dz = p.z - c.z, lon = dx * fx + dz * fz, lat = dx * fz - dz * fx; if (Math.abs(lon) < 2.5 && Math.abs(lat) < 1.15) { if (Math.abs(c.v) > 3) { boom(p); puff(p.x, 1, p.z, 30, p.pal.slice(0, 2).map(q => q.map(v => v / 255)), 4 + Math.abs(c.v) * .3, 5, 1.2, .05); UI.say(p, pick(OUCH), 2.6); c.v *= .75; } p.x += fz * Math.sign(lat || 1) * .5; p.z -= fx * Math.sign(lat || 1) * .5; } }
}
function enterCar(c) { if (c.mode === 'ai') { const d = c.drv, p = newPed(c.x + Math.cos(c.yaw) * 1.9, c.z - Math.sin(c.yaw) * 1.9); p.kind = d.kind; p.s = 1; p.pal = d.pal; p.wait = 3.5; UI.say(p, pick(['بفرما، ماشین مال تو! من پیاده می‌رم.', 'یواش برون، ترمزش نقطه‌ایه!', 'باشه، ببرش. ورزش هم خوبه.']), 3.6); } c.drv = null; c.lost = false; c.mode = 'player'; c.v = 0; player.car = c; player.sw = false; player.swarm = 0; Sound.fx('door'); cam.idle = 9; UI.carMode(true); }
function exitCar() { const c = player.car; c.mode = 'parked'; c.lost = true; c.vx = Math.sin(c.yaw) * c.v; c.vz = Math.cos(c.yaw) * c.v; for (const s of [1, -1]) { player.x = c.x + Math.cos(c.yaw) * 1.7 * s; player.z = c.z - Math.sin(c.yaw) * 1.7 * s; if (!blocked(player.x, 1, player.z, .3)) break; } player.y = floorAt(player.x, player.z, .4); player.vy = 0; player.yaw = c.yaw; player.car = null; pushOut(player, .3, 1.7); Sound.fx('door'); UI.carMode(false); }

// ───── بازیکن
function toggleSwarm() { if (Park.on) { UI.toast('اول با تعامل پیاده شو.', 2); return; } if (player.car) { Sound.fx('horn'); for (const p of peds) if (Math.hypot(p.x - player.car.x, p.z - player.car.z) < 9 && p.st === 'walk') p.wait = 0; return; } if (player.sw) { player.sw = false; Sound.fx('form'); } else if (player.en > .15) { player.sw = true; player.vy = 0; Sound.fx('burst'); wave(player.x, player.y + 1, player.z, .35); puff(player.x, player.y + 1, player.z, 24, CONF, 3, 2, .8, .04); } else UI.toast('هنوز نقطه‌هات کامل جمع نشدن، چند ثانیه صبر کن.', 2.5); }
function tickPlayer(dt) {
  const p = player; tickBoom(p, dt); p.swarm += ((p.sw ? 1 : 0) - p.swarm) * Math.min(1, dt * 6); if (!p.sw && p.swarm < .01) p.swarm = 0;
  if (Park.on) { const q = Park.on.r.seat(Park.on.i).p; p.x = q[0]; p.y = q[1] - .5; p.z = q[2]; p.spd = 0; return; }
  if (p.car) { const c = p.car; p.x = c.x; p.y = 0; p.z = c.z; p.yaw = c.yaw; p.spd = c.v; return; }
  const k = input.k; let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + input.jx, mz = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - input.jy; const L = Math.hypot(mx, mz); if (L > 1) { mx /= L; mz /= L; } const mag = Math.min(L, 1), run = k.has('ShiftLeft') || k.has('ShiftRight') || (input.jx || input.jy ? mag > .92 : false), s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
  let vx = s * mz - c * mx, vz = c * mz + s * mx; const jump = k.has('Space') || input.jump;
  if (p.sw) {
    p.en -= dt / 8; const sp = 13, vy = (mz * Math.sin(cam.pitch) * 1.25 + (jump ? .8 : 0) + (mag < .05 && !jump ? -.12 : 0)) * sp; vx *= sp; vz *= sp; p.vel = [lerp(p.vel[0], vx, dt * 5), lerp(p.vel[1], vy, dt * 5), lerp(p.vel[2], vz, dt * 5)]; p.x += p.vel[0] * dt; p.y = clamp(p.y + p.vel[1] * dt, 0, 60); p.z += p.vel[2] * dt; p.spd = Math.hypot(p.vel[0], p.vel[2]); if (mag > .1) p.yaw += angDiff(p.yaw, Math.atan2(vx, vz)) * Math.min(1, dt * 8);
    p.tilt = lerp(p.tilt || 0, clamp(p.spd / 13) * 1.25, dt * 4); p.ang.fill(0); p.ang[2] = p.ang[4] = .5 * p.tilt; p.vy = 0; if (p.en <= 0) { p.en = 0; p.sw = false; Sound.fx('form'); }
  } else {
    p.en = Math.min(1, p.en + dt / 5); const it = p.item?.k, pad = Park.onPad(p.x, p.z), top = p.burst > .2 || Park.ham.st ? 0 : (run ? 7.2 : 3.1) * mag * (it === 'candy' ? 1.3 : 1); if (mag > .1) p.dance = 0; p.spd += (top - p.spd) * Math.min(1, dt * 10); if (mag > .08) p.yaw += angDiff(p.yaw, Math.atan2(vx, vz)) * Math.min(1, dt * 12);
    p.x += Math.sin(p.yaw) * p.spd * dt; p.z += Math.cos(p.yaw) * p.spd * dt; pushOut(p, .3, 1.7);
    const f = floorAt(p.x, p.z, p.y); p.vy -= (it === 'balloon' ? (p.vy < 0 ? 5 : 13) : pad && p.y > .7 ? 15 : 22) * dt; if (it === 'balloon') p.vy = Math.max(p.vy, -2.6); p.y += p.vy * dt; p.air += dt;
    if (p.y <= f) { if (p.vy < -19) { boom(p); puff(p.x, f + .3, p.z, 50, CONF, 6, 3); wave(p.x, f, p.z, .5); G0.shake = .2; } const bn = pad && f > .7 && f < .9 ? clamp(-p.vy * .94 + (jump ? 2.6 : 1.1), 6, 13.5) : 0; p.y = f; p.vy = bn; p.air = bn ? .2 : 0; if (bn) { Sound.fx('spring'); puff(p.x, .85, p.z, 6, CONF, 2, 1, .4, .04); } else if (jump && !p.jl && p.burst < .2) { p.vy = it === 'balloon' ? 10.5 : 8; Sound.fx('jump'); } } else if (p.y - f < .5 && p.vy <= 0 && p.air < .12) { p.y = f; p.vy = 0; p.air = 0; }
    p.jl = jump; const oph = p.ph; p.ph += p.spd * dt * (run ? 1.95 : 2.7); if (p.air < .1 && p.spd > .5 && Math.floor(oph / PI) !== Math.floor(p.ph / PI)) Sound.fx('step'); walkPose(p.ang, p.ph, p.spd, p.spd > 4.5); p.tilt = lerp(p.tilt || 0, p.spd > 4.5 ? .16 : 0, dt * 8);
    if (p.air > .12) { p.ang[6] = -.7; p.ang[7] = 1; p.ang[8] = .25; p.ang[9] = .7; p.ang[2] = p.ang[4] = -.9; } else if (p.dance > 0) { p.dance -= dt; dancePose(p.ang, G0.t); p.yaw += dt * .8; } else if (p.spd < .3) { const b = Math.sin(G0.t * 1.8) * .03; p.ang[2] = .05 + b; p.ang[4] = .05 + b; p.ang[3] = p.ang[5] = -.16; }
    p.tw = p.spd > .3 ? Math.sin(p.ph) * (p.spd > 4.5 ? .26 : .15) : Math.sin(G0.t * .55) * .14; if (it) { p.ang[4] = -.6; p.ang[5] = it === 'balloon' ? -1.2 : -1.55 - (it !== 'teddy' ? Math.max(0, Math.sin(G0.t * 1.2) - .6) * 1.1 : 0); }
    if (p.flip) { p.flip += dt * 1.25; if (p.flip >= 1 || !pad) { p.flip = 0; p.tilt = 0; } else { p.tilt = -ss(0, 1, p.flip) * TAU; p.ang[6] = p.ang[8] = -1.5; p.ang[7] = p.ang[9] = 1.7; } }
    if (Park.ham.st === 1 || Park.ham.st === 2) { const u = Park.ham.st === 1 ? -2.7 : lerp(-2.7, -.9, clamp(Park.ham.t / .28)); p.yaw = 0; p.ang[2] = p.ang[4] = u; p.ang[12] = -.25; p.ang[14] = .25; }
    for (const o of cars) { const dx = p.x - o.x, dz = p.z - o.z; if (dx * dx + dz * dz > 12 || p.y > 1.2) continue; const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), lon = dx * fx + dz * fz, lat = dx * fz - dz * fx, hw = o.p.half[0] + .28, hl = o.p.half[1] + .28; if (Math.abs(lon) < hl && Math.abs(lat) < hw) { if (Math.abs(o.v) > 3.5 && p.burst < .05) { boom(p); puff(p.x, 1, p.z, 40, CONF, 5, 5); UI.toast('پخش شدی! نگران نباش، نقطه‌ها خودشون برمی‌گردن.', 3); } if (hw - Math.abs(lat) < hl - Math.abs(lon)) { const q = (hw - Math.abs(lat)) * Math.sign(lat || 1); p.x += fz * q; p.z -= fx * q; } else { const q = (hl - Math.abs(lon)) * Math.sign(lon || 1); p.x += fx * q; p.z += fz * q; } } }
    for (const o of peds) { if (o.st === 'ride') continue; const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz); if (d < .55 && d > .01 && p.y < 1) { p.x += dx / d * (.55 - d) * .5; p.z += dz / d * (.55 - d) * .5; o.x -= dx / d * (.55 - d) * .5; o.z -= dz / d * (.55 - d) * .5; } }
  }
  if (cam.fp && !p.sw && p.spd > 4.5) { p.ang[2] -= .55; p.ang[4] -= .55; }
  if (p.hold) { p.ang[2] = p.ang[4] = -.75; p.ang[3] = p.ang[5] = -.8; }
  p.x = clamp(p.x, -238, 238); p.z = clamp(p.z, -238, 238);
}
function tickCam(dt) {
  if (Park.on) { if (input.lx || input.ly) cam.idle = 0; else cam.idle += dt; Park.cam(dt); if (G0.shake > 0) { G0.shake -= dt; const q = G0.shake * .3; cam.p = cam.p.map(v => v + (Math.random() - .5) * q); } return; }
  const p = player, c = p.car; if (input.lx || input.ly) cam.idle = 0; else cam.idle += dt; cam.yaw -= input.lx; cam.pitch = clamp(cam.pitch - input.ly, cam.fp ? -1.45 : -1.15, cam.fp ? 1.3 : .95); input.lx = input.ly = 0;
  if (c) { if (cam.idle > .9 && Math.abs(c.v) > 1.5) { cam.yaw += angDiff(cam.yaw, c.yaw + (c.v < -1 && !cam.fp ? PI : 0)) * Math.min(1, dt * 2.6); cam.pitch += ((cam.fp ? -.05 : -.2) - cam.pitch) * Math.min(1, dt * 1.6); } }
  else if (cam.idle > 1 && UI.touch && !cam.fp && p.spd > 1 && !p.sw) { const d = angDiff(cam.yaw, p.yaw); if (Math.abs(d) < 2.4) cam.yaw += d * Math.min(1, dt * .9); }
  const cp = Math.cos(cam.pitch), f = [Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp];
  let h;
  if (c) { const [a, b] = rotY(c.p.seat[0], c.p.seat[1], c.yaw); h = cam.fp ? [c.x + a, 1.24, c.z + b] : [c.x, 1.5, c.z]; } else { const s = PSCALE[p.kind]; h = cam.fp ? [p.x + Math.sin(p.yaw) * .1, p.y + 1.64 * s, p.z + Math.cos(p.yaw) * .1] : [p.x, p.y + 1.5 * s + (p.sw ? .3 : 0), p.z]; }
  if (cam.sy === undefined || Math.abs(cam.sy - h[1]) > 3) cam.sy = h[1]; cam.sy += (h[1] - cam.sy) * Math.min(1, dt * 14); h[1] = cam.sy;
  if (cam.fp) { cam.p = h; } else {
    const inn = !c && !p.sw && houseAt(p.x, p.y, p.z); const want = c ? 7.2 : inn ? 2.7 : p.sw ? 6.5 : 4.4; let d = want; for (let s = .3; s <= want; s += .2) if (blocked(h[0] - f[0] * s, h[1] - f[1] * s, h[2] - f[2] * s, .14) || h[1] - f[1] * s < .22) { d = Math.max(.45, s - .25); break; }
    cam.dist = d < cam.dist ? lerp(cam.dist, d, Math.min(1, dt * 16)) : lerp(cam.dist, d, Math.min(1, dt * 3)); const side = c ? 0 : inn ? .3 : .42; cam.p = [h[0] - f[0] * cam.dist - Math.cos(cam.yaw) * side * (cam.dist / want), Math.max(.2, h[1] - f[1] * cam.dist + (c ? .5 : .12)), h[2] - f[2] * cam.dist + Math.sin(cam.yaw) * side * (cam.dist / want)];
  }
  if (G0.shake > 0) { G0.shake -= dt; const q = G0.shake * .3; cam.p = cam.p.map(v => v + (Math.random() - .5) * q); }
}
const PSCALE = [1, .97, .97, .97, .72];

// ───── ماموریت‌ها
const TASKS = {
  box: { t: 'رساندن بسته', ask: 'این بسته رو زود برسون!', go: m => `بسته رو ببر دم در پلاک ${fa(m.h.num)}` },
  taxi: { t: 'مسافر', ask: 'من رو با ماشین می‌رسونی؟', go: m => m.on ? `مسافر رو برسون به ${m.pl.name}` : 'یه ماشین پیدا کن و سوار شو؛ مسافر دنبالت میاد' },
  cat: { t: 'گربه‌ی گم‌شده', ask: 'گربه‌م رو ندیدی؟ نارنجیه!', go: m => m.on ? 'گربه رو به صاحبش برگردون' : 'همین اطراف دنبال گربه‌ی نارنجی بگرد؛ به صدای میو گوش کن' }
};
function newOffer() {
  const used = offers.map(o => o.type), type = pick(['box', 'taxi', 'cat'].filter(t => !used.includes(t))); if (!type) return; const c = peds.filter(p => p.st === 'walk' && p.kind !== 4 && !offers.some(o => o.p === p)).map(p => [Math.hypot(p.x - player.x, p.z - player.z), p]).filter(q => q[0] > (offers.length ? 45 : 10)).sort((a, b) => a[0] - b[0]); if (!c.length) return; const p = c[Math.min(c.length - 1, offers.length * 3)][1]; p.st = 'offer'; offers.push({ p, type });
}
function take(o) {
  offers.splice(offers.indexOf(o), 1); const p = o.p, m = mission = { type: o.type, p, on: false, t: 0 }; p.st = 'stay'; Sound.fx('take');
  if (o.type === 'box') { const c = World.houses.filter(h => { const d = Math.hypot(h.door[0] - p.x, h.door[1] - p.z); return d > 60 && d < 190; }); m.h = pick(c); m.x = m.h.door[0]; m.z = m.h.door[1]; m.t = Math.round(Math.hypot(m.x - p.x, m.z - p.z) / 4.2 + 28); player.hold = true; p.st = 'walk'; }
  if (o.type === 'taxi') { m.pl = pick(World.places.filter(q => Math.hypot(q.x - p.x, q.z - p.z) > 80)); m.x = m.pl.x; m.z = m.pl.z; p.st = 'follow'; }
  if (o.type === 'cat') { let x, z, q = 0; do { const a = Math.random() * TAU, r = 25 + Math.random() * 30; x = clamp(p.x + Math.cos(a) * r, -EDGE, EDGE); z = clamp(p.z + Math.sin(a) * r, -EDGE, EDGE); } while ((hitsNear(x, z).some(b => x > b[0] - 1 && x < b[3] + 1 && z > b[2] - 1 && z < b[5] + 1 && b[1] < 1) || houseAt(x, 0, z)) && q++ < 60); cat = { x, y: 0, z, yaw: 0, ph: 0, v: 0, ang: new Float32Array(20), held: false, mw: 2, tx: x, tz: z, hx: x, hz: z }; m.cx = x + (Math.random() - .5) * 22; m.cz = z + (Math.random() - .5) * 22; }
  UI.say(p, TASKS[o.type].ask, 3.5); UI.mission(m);
}
function endTask(ok, msg) {
  const m = mission; mission = null; player.hold = false; if (m.type === 'cat') cat = ok ? cat : null; if (m.p.st !== 'walk') { m.p.st = 'walk'; m.p.to = nearNode(m.p.x, m.p.z); m.p.from = m.p.to; m.p.wait = ok ? 4 : 0; } nextOffer = 6; UI.mission(null);
  if (ok) { const n = { box: 25, taxi: 35, cat: 30 }[m.type] + (m.t > 15 ? 10 : 0); G0.tasks++; addScore(n); Sound.fx('win'); wave(player.x, 1, player.z, 1); puff(player.x, 1.6, player.z, 160, CONF, 5, 7, 1.8, .07); UI.toast(`${msg} +${fa(n)} نقطه`, 4); } else { Sound.fx('fail'); UI.toast(msg, 3.5); }
}
function tickMission(dt) {
  if (offers.length < 3 && (nextOffer -= dt) < 0) { newOffer(); nextOffer = 2; }
  for (const o of [...offers]) if (o.p.burst > .3) o.p.st = 'offer';
  const m = mission; if (!m) return; const dx = m.x - player.x, dz = m.z - player.z, d = Math.hypot(dx, dz);
  if (m.type === 'box') { m.t -= dt; if (d < 2.4 && !player.car && player.y < 1) endTask(true, 'بسته رسید!'); else if (m.t <= 0) endTask(false, 'دیر شد؛ بسته پخش شد! یه ماموریت دیگه بگیر.'); }
  if (m.type === 'taxi') { const p = m.p, c = player.car; if (!m.on && c && Math.hypot(p.x - c.x, p.z - c.z) < 4.2 && Math.abs(c.v) < 3) { m.on = true; p.st = 'ride'; p.car = c; Sound.fx('door'); UI.say(p, 'بزن بریم!', 2.5); UI.mission(m); } if (m.on && c && d < 11 && Math.abs(c.v) < 2) { p.x = c.x - Math.cos(c.yaw) * 1.9; p.z = c.z + Math.sin(c.yaw) * 1.9; p.st = 'stay'; UI.say(p, 'دستت درد نکنه!', 3); endTask(true, 'مسافر رسید!'); } if (m.on && c !== p.car && c) p.car = c; }
  if (m.type === 'cat' && m.on && Math.hypot(m.p.x - player.x, m.p.z - player.z) < 3 && !player.car) { cat.held = false; cat.done = 8; cat.x = m.p.x + .8; cat.z = m.p.z; cat.hx = cat.x; cat.hz = cat.z; UI.say(m.p, 'وای عزیزم! نقطه به نقطه‌ت رو دلم تنگ شده بود!', 4); endTask(true, 'گربه برگشت خونه!'); }
}
function tickCat(dt) {
  const c = cat; if (!c) return; if (c.done !== undefined && (c.done -= dt) < 0) { cat = null; return; } if (c.held) { c.x = player.x; c.z = player.z; return; }
  const d = Math.hypot(player.x - c.x, player.z - c.z); if ((c.mw -= dt) < 0) { c.mw = 3 + Math.random() * 3; if (d < 32) { Sound.fx('meow'); if (d < 20) UI.say(c, 'میو!', 1.6); } }
  const dx = c.tx - c.x, dz = c.tz - c.z, q = Math.hypot(dx, dz); if (q < .3) { c.v = 0; if (Math.random() < dt * .4) { c.tx = c.hx + (Math.random() - .5) * 5; c.tz = c.hz + (Math.random() - .5) * 5; } } else if (d > 2) { c.v = 1.1; c.yaw += angDiff(c.yaw, Math.atan2(dx, dz)) * dt * 5; c.x += Math.sin(c.yaw) * c.v * dt; c.z += Math.cos(c.yaw) * c.v * dt; if (pushOut(c, .2, .4)) { c.tx = c.x; c.tz = c.z; } } else c.v = 0; c.ph += c.v * dt * 9; const s = Math.sin(c.ph) * .5 * clamp(c.v); c.ang[2] = c.ang[8] = s; c.ang[4] = c.ang[6] = -s;
}
function tickBall(dt) {
  const b = ball, n = [player, ...peds.filter(p => Math.abs(p.x - b.x) < 3 && Math.abs(p.z - b.z) < 3)]; b.cd -= dt;
  for (const p of n) { const r = p === player && p.car ? 1.7 : .55, dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz) || .01; if (d < r && Math.abs(b.y - p.y) < 1.4 && b.cd < 0 && !player.sw) { const v = Math.abs(p.spd ?? p.v), k = 3.4 + v * 1.55; b.vx = (dx / d * .45 + Math.sin(p.yaw) * .55) * k; b.vz = (dz / d * .45 + Math.cos(p.yaw) * .55) * k; b.vy = 1.4 + v * .5; b.cd = .28; Sound.fx('kick'); } }
  b.vy -= 14 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const q = { x: b.x, y: b.y - .1, z: b.z, hx: 0, hz: 0 }; if (pushOut(q, .24, .3, .1)) { const k = b.vx * q.hx + b.vz * q.hz; if (k < 0) { b.vx -= 1.6 * k * q.hx; b.vz -= 1.6 * k * q.hz; } b.x = q.x; b.z = q.z; }
  const f = floorAt(b.x, b.z, b.y - .24, 0) + .24; if (b.y < f) { b.y = f; b.vy = Math.abs(b.vy) > 1 ? -b.vy * .58 : 0; } const fr = Math.max(0, 1 - dt * (b.y - f < .05 ? .75 : .08)); b.vx *= fr; b.vz *= fr; b.ang[0] += Math.hypot(b.vx, b.vz) * dt / .24; if (Math.hypot(b.vx, b.vz) > .3) b.yaw = Math.atan2(b.vx, b.vz);
  const [px, pz] = World.pitch, gx = b.x - px, gz = Math.abs(b.z - pz); if (gz > 22.2 && gz < 23.6 && Math.abs(gx) < 2.9 && b.y < 2.2 && !b.g) { b.g = 2; G0.goals++; addScore(8); Sound.fx('win'); wave(b.x, 1, b.z, 1); puff(b.x, 1.5, b.z, 150, CONF, 6, 7, 1.6); UI.toast(`گُل! +${fa(8)} نقطه`, 3); } if (b.g && (b.g -= dt) <= 0) { b.g = 0; resetBall(); } if (Math.hypot(gx, b.z - pz) > 70) resetBall();
}
const resetBall = () => { ball = { x: World.pitch[0], y: 1.5, z: World.pitch[1], vx: 0, vy: 0, vz: 0, yaw: 0, ang: new Float32Array(20), cd: 0, g: 0 }; };

const GOODS = [['bread', 'نون سنگک بگیر', 'نون داغ! بوش کل کوچه رو برداشته.'], ['fruit', 'یه سبد میوه بگیر', 'میوه‌ی تازه، نقطه به نقطه شیرین.'], ['book', 'یه کتاب بردار', 'کتاب «هزار و یک نقطه» رو برداشتی.'], ['tea', 'چای بخور', 'چای کمرباریک! حالا کلی جون داری برای پرواز.'], ['flower', 'یه دسته گل بگیر', 'چه گل‌های قشنگی!']];
// کاری که دکمه‌ی تعامل الان انجام می‌دهد
function context() {
  const p = player; if (Park.on) return Park.context(); if (p.car) return Math.abs(p.car.v) < 5 ? { l: 'پیاده شو', f: exitCar } : null; if (p.sw || p.burst > .3) return null; const near = (o, r) => Math.hypot(o.x - p.x, o.z - p.z) < r && p.y < 2;
  if (!mission) for (const o of offers) if (near(o.p, 3)) return { l: 'کمکش کن', f: () => take(o) };
  if (cat && mission && !cat.held && near(cat, 2.2)) return { l: 'بغلش کن', f: () => { cat.held = true; mission.on = true; mission.x = mission.p.x; mission.z = mission.p.z; player.hold = true; Sound.fx('meow'); UI.mission(mission); } };
  { const c = Park.bench(1.2) || Park.context(); if (c) return c; }
  let b = null, bd = 3.4; for (const c of cars) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd && p.y < 1) { bd = d; b = c; } } if (b) return { l: 'سوار شو', f: () => enterCar(b) };
  { const c = Park.bench(); if (c) return c; }
  const h = houseAt(p.x, p.y, p.z); if (h) { if (h.k !== undefined) { const [k, l, m] = GOODS[h.k]; return p.item?.k === k ? null : { l, f: () => { if (p.item?.k === 'balloon') Park.release(); p.item = { k, t: 50 }; p.en = 1; Sound.fx('take'); UI.toast(m, 3); } }; } const nt = G0.hour > 18.5 || G0.hour < 6; return { l: nt ? 'بخواب تا صبح' : 'چرت بزن تا شب', f: () => { G0.hour = nt ? 7 : 20; p.en = 1; wave(p.x, 1, p.z, 1); boom(p, 'form'); UI.toast(nt ? 'صبح شد! همه‌ی نقطه‌ها بیدار شدن.' : 'شب شد. برو چراغ‌های شهربازی رو ببین!', 3.5); } }; }
  for (const q of peds) if ((q.st === 'walk' || q.st === 'park' || q.st === 'vendor') && near(q, 2.4)) return { l: 'سلام کن', f: () => { q.wait = 3; q.cd = 20; UI.say(q, pick(q.st === 'walk' ? HELLO : HELLO_PARK), 3.6); } }; return null;
}

// ───── نور و ساعت
const KEYS = [ // ساعت، بالای آسمان، افق، خورشید/ماه، نور محیط، شب
  [0, [20, 20, 62], [58, 50, 112], [.2, .24, .44], [.27, .27, .47], 1], [5, [26, 26, 74], [76, 60, 120], [.2, .24, .44], [.29, .28, .48], 1], [6.6, [116, 142, 214], [255, 190, 170], [.95, .62, .46], [.55, .5, .66], .15], [9, [70, 148, 226], [206, 230, 240], [.98, .9, .74], [.5, .54, .68], 0], [15, [70, 148, 226], [214, 232, 236], [1, .92, .74], [.5, .53, .68], 0], [17, [92, 150, 216], [255, 220, 172], [1.16, .84, .5], [.5, .46, .68], 0], [18.6, [88, 84, 166], [250, 150, 128], [.9, .46, .36], [.46, .39, .64], .3], [19.8, [36, 32, 92], [116, 74, 136], [.2, .24, .44], [.32, .3, .52], .95], [24, [20, 20, 62], [58, 50, 112], [.2, .24, .44], [.27, .27, .47], 1]];
function env() {
  const h = G0.hour, i = Math.max(1, KEYS.findIndex(k => k[0] >= h)), a = KEYS[i - 1], b = KEYS[i], t = (h - a[0]) / (b[0] - a[0] || 1), mix = (j, s = 1) => a[j].map((v, q) => lerp(v, b[j][q], t) / s), day = h > 6 && h < 19.2, g = day ? (h - 5.6) / 13.8 * PI : ((h < 12 ? h + 24 : h) - 18.8) / 11.6 * PI, y = Math.max(Math.sin(g), .2), v = [Math.cos(g) * -.85, y, .5], l = Math.hypot(...v), hor = mix(2, 255), top = mix(1, 255);
  const W = G0.wx, c = W.cloud, nt = lerp(a[5], b[5], t), gr = [.6, .63, .7].map(q => q * lerp(1, .28, nt)); for (let q = 0; q < 3; q++) { hor[q] = lerp(hor[q], gr[q] * (W.kind > .5 ? 1.18 : 1), c * .7); top[q] = lerp(top[q], gr[q] * .72, c * .65); }
  return { sun: v.map(q => q / l), sunC: mix(3).map(q => q * (1 - .55 * c)), amb: mix(4).map(q => q * (1 + .12 * c)), night: Math.max(nt, W.fall * .22), hor, top, fog: hor, wet: W.wet, snow: W.snow, cloud: c, fall: W.fall, kind: W.kind, paper: [.075 + top[0] * .13, .065 + top[1] * .17, .15 + top[2] * .19], fogD: lerp(330, 150, W.fall) };
}
// هوا: آفتابی، ابری، بارانی، برفی؛ خودش آرام عوض می‌شود
const WX = ['آفتابی', 'ابری', 'بارانی', 'برفی'];
function setWx(k) { const W = G0.wx; W.k = k; W.t = 110 + Math.random() * 120; if (k > 1) W.kind = k - 2; }
function tickWx(dt) { const W = G0.wx, to = (n, v, r) => W[n] += clamp(v - W[n], -r * dt, r * dt); if ((W.t -= dt) < 0) setWx(pick(W.k ? [0, 0, 0, 2, 3] : [0, 1, 2, 3])); to('cloud', W.k ? (W.k === 1 ? .75 : 1) : 0, .12); to('fall', W.k > 1 && W.cloud > .6 ? 1 : 0, .14); to('wet', W.k === 2 && W.fall > .3 ? 1 : 0, W.k === 2 ? .09 : .025); to('snow', W.k === 3 && W.fall > .3 ? 1 : 0, W.k === 3 ? .035 : .05); }
const roofs = () => { const x = cam.p[0], z = cam.p[2], l = World.roofs.map(b => [Math.hypot((b[0] + b[2]) / 2 - x, (b[1] + b[3]) / 2 - z), b]).sort((a, b) => a[0] - b[0]).slice(0, 10), bx = new Float32Array(40), bh = new Float32Array(10); l.forEach(([, b], i) => { bx.set(b.slice(0, 4), i * 4); bh[i] = b[4]; }); return { bx, bh }; };

// ───── ساختن اولیه و هر فریم
function initGame() {
  for (let i = 0; i < 52; i++) newPed(); for (let i = 0; i < 20; i++) { const c = newCar(pick([0, 0, 1, 1, 2]), i % 4 === 0 ? CARC[1] : null); if (c.k === 2) c.pal[0] = pick([hex('#2f6fc4'), hex('#2f6fc4'), CARC[0]]); toTraffic(c); }
  const r = rng(9); for (let i = 0; i < 26; i++) { const ax = r() < .5, line = -EDGE + (r() * 6 | 0) * PITCH, a = bc(r() * 5 | 0) + (r() * 34 - 17), s = r() < .5 ? -1 : 1, c = newCar(r() * 3 | 0); if (c.k === 2) c.pal[0] = hex('#2f6fc4'); c.x = ax ? a : line + s * 4.5; c.z = ax ? line + s * 4.5 : a; c.yaw = (ax ? PI / 2 : 0) + (r() < .5 ? PI : 0); if (inPark(c.x, c.z, 4) || cars.some(o => o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 5.5)) cars.splice(cars.indexOf(c), 1); }
  { const c = newCar(0, CARC[1]); c.x = 14; c.z = 97.6; c.yaw = PI / 2; const d = newCar(2, hex('#2f6fc4')); d.x = -13; d.z = 97.6; d.yaw = -PI / 2; }
  const sp = [...World.spots]; for (let i = 0; i < 64; i++) { const q = sp.splice(Math.random() * sp.length | 0, 1)[0]; orbs.push({ x: q[0], y: q[1], z: q[2], w: 0, ph: Math.random() * 9 }); } for (const q of [[2.6, 1.1, 81], [-2, 1.1, 70], [1, 1.1, 56]]) orbs.push({ x: q[0], y: q[1], z: q[2], w: 0, ph: q[0] }); World.free = sp; resetBall();
  const guide = peds[0]; Object.assign(guide, { kind: 2, x: 3.6, z: 88.2, yaw: 0, s: .97, st: 'offer', pal: [SHIRT[0], PANTS[0], SHIRT[2], SKIN[0]] }); offers.push({ p: guide, type: 'box' }); nextOffer = 3;
  Park.init(); Park.birdInit(); parkInit();
}
const parkNodes = [];
function parkInit() { // آدم‌های شهربازی
  const N = parkNodes; for (const s of [-1, 1]) { for (const z of [90, 81, 73, 65, 57, 49, 42.6, 25.6, 18, 10, 2]) N.push([s * 2.9, z]); for (const x of [8.6, 15, 22]) for (const z of [30.6, 37.4]) N.push([s * x, z]); } N.push([-6.2, 73.5], [-5.4, 57], [6.6, 57.5], [6.4, 72], [-9, 24], [15.6, 17], [-10, 91], [9, 91], [6, 8], [-6, 4]);
  const clear = (a, b) => { const L = Math.hypot(a[0] - b[0], a[1] - b[1]); for (let s = 0; s <= L; s += .4) if (blocked(lerp(a[0], b[0], s / L), .8, lerp(a[1], b[1], s / L), .4)) return false; return true; }; N.forEach((a, i) => { a.e = N.map((b, j) => j).filter(j => j !== i && Math.hypot(N[j][0] - a[0], N[j][1] - a[1]) < 17 && clear(a, N[j])); });
  const ok = N.map((q, i) => i).filter(i => N[i].e.length); for (let i = 0; i < 34; i++) { const k = pick(ok), q = N[k], p = newPed(q[0] + Math.random() - .5, q[1] + Math.random() - .5); p.st = 'park'; p.nd = pick(q.e.length ? q.e : [k]); p.item = Math.random() < .5 ? pick(['candy', 'balloon', 'balloon']) : null; p.ip = [pick(RB)]; }
  for (const [x, z, a, k] of [[8.4, 45, PI, 1], [-7.1, 89.4, .3, 3], [9.4, 23.6, 0, 0], [-10.8, -1.6, .5, 0]]) { const p = newPed(x, z); Object.assign(p, { st: 'vendor', yaw: a, kind: k, wait: 0, off: Math.random() }); }
}
function tickOrbs(dt) { for (const o of orbs) { if (o.w > 0) { if ((o.w -= dt) <= 0) { const q = World.free.splice(Math.random() * World.free.length | 0, 1)[0]; if (q) { World.free.push([o.x, o.y, o.z]); o.x = q[0]; o.y = q[1]; o.z = q[2]; } } continue; } const dx = o.x - player.x, dy = o.y - player.y - 1, dz = o.z - player.z, d = Math.hypot(dx, dy * .8, dz); if (d < (player.car ? 2.6 : player.sw ? 2.4 : 1.5)) { o.w = 75; orbN++; wave(o.x, o.y, o.z, .8); puff(o.x, o.y, o.z, 46, CONF, 3.4, 4, 1, .05); Sound.fx('orb'); addScore(5); if (orbN === 1) UI.toast('آفرین! با هر نقطه‌ی نورانی، دنیا ریزنقش‌تر و واضح‌تر می‌شه.', 4.5); } } }
// ریزه‌کاری‌های زنده: برگ و شکوفه، دود دودکش و اگزوز، پروانه
function ambient(dt) {
  const near = (l, r) => { const o = l[Math.random() * l.length | 0]; return o && Math.hypot(o[0] - cam.p[0], o[2] - cam.p[2]) < r ? o : null; }, wind = .5 + G0.wx.wet;
  for (let q = 0; q < 14; q++) { const t = near(World.trees, 45); if (t && Math.random() < dt * 9) parts.push({ x: t[0] + (Math.random() - .5) * 3 * t[3], y: t[1] * (.7 + Math.random() * .3), z: t[2] + (Math.random() - .5) * 3 * t[3], vx: wind * (.4 + Math.random()), vy: -.4, vz: (Math.random() - .5) * wind, c: t[4], l: 3.6, s: -.075, g: .12 }); }
  for (let q = 0; q < 6; q++) { const t = near(World.chims, 70); if (t && Math.random() < dt * 14) parts.push({ x: t[0] + (Math.random() - .5) * .3, y: t[1], z: t[2] + (Math.random() - .5) * .3, vx: wind * .5, vy: .9, vz: .2, c: [.8, .78, .84], l: 3.4, s: -.13, g: -.12 }); }
  for (const c of cars) if (c.mode !== 'parked' && Math.hypot(c.x - cam.p[0], c.z - cam.p[2]) < 40 && Math.random() < dt * (c.mode === 'player' ? 16 : 5)) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), sl = c.mode === 'player' && Math.abs(c.st) > .12 && Math.abs(c.v) > 11; parts.push({ x: c.x - s * 2.2 + k * .5, y: .3, z: c.z - k * 2.2 - s * .5, vx: -s * .5 + Math.random() * .4, vy: .5, vz: -k * .5, c: G0.wx.wet > .4 ? [.75, .85, .95] : [.7, .66, .72], l: sl ? 1.6 : .9, s: sl ? -.16 : -.09, g: -.3 }); }
  if (!G0.wx.fall && G0.hour > 7 && G0.hour < 18) for (let q = 0; q < 3; q++) { const t = near(World.trees, 26); if (t && Math.random() < dt * 1.4) { const c = pick([[1, .8, .3], [1, .5, .6], [.6, .8, 1]]), x = t[0] + (Math.random() - .5) * 5, z = t[2] + (Math.random() - .5) * 5; for (let i = 0; i < 5; i++) parts.push({ x: x + i % 2 * .08, y: .8 + Math.random() * .1, z: z + (i > 2 ? .07 : 0), vx: .7, vy: .35, vz: .3, c, l: 2.6, s: .05, g: .02 }); } }
}
function tickParts(dt) {
  ambient(dt);
  for (const f of World.fountains) if (Math.hypot(f[0] - cam.p[0], f[1] - cam.p[2]) < 75) for (let i = 0; i < 3; i++) if (Math.random() < dt * 60 && parts.length < 2400) { const a = Math.random() * TAU, q = .5 + Math.random() * .7; parts.push({ x: f[0], y: .3, z: f[1], vx: Math.cos(a) * q, vy: f[2] * 1.7 * (.86 + Math.random() * .2), vz: Math.sin(a) * q, c: pick([[.8, .95, 1], [.6, .86, .95], [1, 1, 1]]), l: f[2] * .38, s: -.075, g: 9 }); }
  if (G0.party > 0) { G0.party -= dt; if (Math.random() < dt * 2.2) { const a = Math.random() * TAU, r = 14 + Math.random() * 26, x = player.x + Math.sin(a) * r, z = player.z + Math.cos(a) * r, y = 18 + Math.random() * 14, c = pick(CONF); for (let i = 0; i < 170; i++) { const v = Math.random() * 2 - 1, b = Math.random() * TAU, q = Math.sqrt(1 - v * v), s = 8 + Math.random() * 2; parts.push({ x, y, z, vx: Math.cos(b) * q * s, vy: v * s, vz: Math.sin(b) * q * s, c, l: 1.7, s: .16, g: 3 }); } Sound.fx('orb'); } }
  let n = 0; parts = parts.filter(p => (p.l -= dt) > 0 && p.y > -.1); if (parts.length > 4990) parts.length = 4990; for (const p of parts) { p.vy -= p.g * dt; if (p.dr) { const f = 1 - p.dr * dt; p.vx *= f; p.vy *= f; p.vz *= f; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < .04 && p.s > 0) { p.y = .04; p.vx *= .8; p.vz *= .8; p.vy = 0; } partArr.set([p.x, p.y, p.z, p.c[0], p.c[1], p.c[2], p.s * clamp(p.l * 3)], n++ * 7); } return n;
}
function gather() { // فهرست اجسام متحرک برای رندر
  const P = World.P, l = [], p = player, person = (o, k, x) => ({ twist: o.tw || 0, p: P['man' + k], x: o.x, y: o.y, z: o.z, yaw: o.yaw, s: o.s, pal: o.pal, ang: o.ang, burst: o.burst, ...x }), seat = (c, sd, k, pal, drive, x) => { const [a, b] = rotY(c.p.seat[0] * sd, c.p.seat[1], c.yaw), g = (c['g' + sd] ||= new Float32Array(20)); sitPose(g, drive); return { p: P['man' + k], x: c.x + a, y: c.k === 2 ? -.2 : -.3, z: c.z + b, yaw: c.yaw, s: (k === 4 ? .75 : .92), pal, ang: g, burst: c.burst, ...x }; };
  for (const c of cars) { c.mine = cam.fp && c === p.car; c.ind = c.mine ? .45 : 0; l.push(c); if (c.mode === 'ai' && c.drv) l.push(seat(c, 1, c.drv.kind, c.drv.pal, true)); }
  const rain = G0.wx.fall > .3 && G0.wx.kind < .5;
  for (const q of peds) { if (Math.hypot(q.x - cam.p[0], q.z - cam.p[2]) > 170) continue; l.push(q.st === 'ride' ? seat(q.car, -1, q.kind, q.pal, false) : person(q, q.kind, { ind: 0 })); if (q.st === 'ride' || q.burst > .1 || Math.hypot(q.x - cam.p[0], q.z - cam.p[2]) > 70) continue; const [a, b] = rotY(-.24, .34, q.yaw), h = q.act ? null : q.item; if (rain && q.um && !q.act && q.st !== 'offer') l.push({ p: P.umbrella, x: q.x + a, y: q.y + 1.22 * q.s, z: q.z + b, yaw: q.yaw, pal: [q.pal[0]], s: 1.15 }); else if (q.item === 'balloon') { const [c, d] = rotY(-.3, .3, q.yaw); l.push({ p: P.balloon, x: q.x + c, y: q.y + 2.65 * q.s, z: q.z + d, m: R3.z(Math.sin(G0.t * 1.6 + q.off * 9) * .14), pal: q.ip }); } else if (h) l.push({ p: P[h], x: q.x + a, y: q.y + 1.3 * q.s, z: q.z + b, yaw: q.yaw }); if (q.act === 'photo') { const [c, d] = rotY(0, .5, q.yaw); l.push({ p: P.phone, x: q.x + c, y: q.y + 1.62 * q.s, z: q.z + d, yaw: q.yaw, s: 1.3 }); } }
  const ind = !p.car && houseAt(p.x, p.y, p.z) ? .8 : 0;
  Park.draw(l); if (Park.on) Park.drawMe(l); else l.push(p.car ? seat(p.car, 1, p.kind, p.pal, true, { self: cam.fp, hide: cam.fp ? 2 : 0 }) : person(p, p.kind, { s: PSCALE[p.kind], tilt: p.tilt, swarm: p.swarm, vel: p.vel, self: cam.fp || cam.dist < .8, hide: cam.fp || cam.dist < .8 ? 2 : 0, ind, det: 1.5 }));
  if (p.hold && !p.car && p.swarm < .5) { const [a, b] = rotY(0, .42, p.yaw), s = PSCALE[p.kind]; if (mission?.type === 'box') l.push({ p: P.box, x: p.x + a, y: p.y + 1.02 * s, z: p.z + b, yaw: p.yaw, ind }); else if (cat?.held) l.push({ p: P.cat, x: p.x + a * .8, y: p.y + .98 * s, z: p.z + b * .8, yaw: p.yaw + PI / 2, ang: cat.ang, ind }); }
  if (cat && !cat.held) l.push({ p: P.cat, x: cat.x, y: 0, z: cat.z, yaw: cat.yaw, ang: cat.ang, s: 1.25 }); l.push({ p: P.ball, x: ball.x, y: ball.y, z: ball.z, yaw: ball.yaw, ang: ball.ang });
  for (const o of orbs) if (o.w <= 0) l.push({ p: P.orb, x: o.x, y: o.y + Math.sin(G0.t * 2 + o.ph) * .12, z: o.z, yaw: G0.t * 1.6 + o.ph, s: 1.15 });
  if (G0.mode === 'play' && !mission) for (const o of offers) l.push({ p: P.mark, x: o.p.x, y: 2.6 + Math.sin(G0.t * 3) * .1, z: o.p.z, yaw: Math.atan2(cam.p[0] - o.p.x, cam.p[2] - o.p.z), s: 1 });
  if (mission && mission.x !== undefined && (mission.type !== 'taxi' || mission.on)) l.push({ p: P.beam, x: mission.x, y: 0, z: mission.z, yaw: 0 }); return l;
}
function step(dt) {
  G0.t += dt; G0.hour = (G0.hour + dt / (G0.hour > 19.5 || G0.hour < 5.5 ? 14 : 30)) % 24; if (G0.form < 999) { G0.form += dt * (G0.mode === 'load' ? 0 : 46); if (G0.form > 330) G0.form = 999; } G0.pulse[3] += dt * 42; G0.pulseK *= Math.exp(-dt * 1.5);
  tickWx(dt); Park.tick(dt); if (G0.mode === 'play') { tickPlayer(dt); tickMission(dt); tickOrbs(dt); } for (const p of peds) tickPed(p, dt); for (const c of cars) tickCar(c, dt); if (player.car) { player.x = player.car.x; player.z = player.car.z; } tickCat(dt); tickBall(dt); if (G0.mode === 'play') tickCam(dt);
}
function drawFrame(dt) {
  const n = tickParts(dt), e = env(), H = new Float32Array(16).fill(0), near = cars.filter(c => c.mode !== 'parked').map(c => [c === player.car ? -1 : Math.hypot(c.x - cam.p[0], c.z - cam.p[2]), c]).sort((a, b) => a[0] - b[0]).slice(0, 4); for (let i = 0; i < 4; i++) { const c = near[i]?.[1]; H.set(c ? [c.x + Math.sin(c.yaw) * 1.8, c.z + Math.cos(c.yaw) * 1.8, Math.sin(c.yaw), Math.cos(c.yaw)] : [9999, 9999, 0, 1], i * 4); }
  Render.S.px = lerp(2.5, 1.8, clarity()) * G0.size; const l = gather(); if (UI.title) UI.title(l);
  Render.frame({ ...e, ...roofs(), cam, t: G0.t, form: G0.form, org: [player.x, 0, player.z], focus: G0.mode === 'play' ? [player.x, 0, player.z] : [cam.p[0], 0, cam.p[2]], pulse: G0.pulse, pulseK: G0.pulseK, heads: H, near: Park.on && !Park.on.r.game ? (cam.fp ? 1.25 : 2.6) : 0, fov: Park.on ? (cam.fp ? 1.25 : 1.08) + Math.min(Park.wind(), 21) * .009 : player.car ? 1.12 + Math.abs(player.car.v) * .006 : cam.fp ? 1.2 : 1.05 }, l, partArr, n);
}
