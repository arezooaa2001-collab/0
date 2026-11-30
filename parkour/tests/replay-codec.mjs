// آزمون قالب فشردهٔ اجرا (روح و بازپخش)
// اجرا: node tests/replay-codec.mjs
import { F, EV, makeTrack, pushFrame, poseBits, poseEx, sampleTrack, encodeRun, decodeRun, packRun, unpackRun, toB64, fromB64, PROG_MASK } from '../src/replay-codec.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const TAU = Math.PI * 2;
const wrap = (a) => { a %= TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU; return a; };

// اجرای مصنوعی شبیه بازی: دویدن با پیچ، پرش سهمی، دیواردوی، تاب، برگشت به پرچم
function synthRun(seconds = 60) {
  const dt = 0.05, N = Math.round(seconds / dt) + 1;
  const origin = { x: 123.456, y: 37.891, z: -845.12 };
  const tr = makeTrack(dt, 7.4, 64); // کوچک تا بزرگ شدن تکه‌ای هم آزموده شود
  let x = origin.x, y = origin.y, z = origin.z, yaw = 0.3, vy = 0, ground = y;
  for (let i = 0; i < N; i++) {
    const t = i * dt;
    yaw += Math.sin(t * 0.7) * 0.04;
    const sp = 8 + Math.sin(t * 0.3) * 2;
    x += Math.sin(yaw) * sp * dt; z += Math.cos(yaw) * sp * dt;
    const phase = t % 6;
    if (phase < dt && t > 1) vy = 9; // پرش
    let S = { grounded: true, speed: sp, slide: false, wall: 0, mantle: -1, vault: -1, roll: -1, swing: null, hang: false, zip: false, grapple: false, jet: false, knock: false, cele: false, lean: 0 };
    if (vy !== 0 || y > ground + 1e-6) {
      y += vy * dt; vy -= 30 * dt;
      if (y <= ground) { y = ground; vy = 0; } else S.grounded = false;
    }
    if (phase > 2 && phase < 2.8) { S.wall = t % 12 < 6 ? 1 : -1; S.grounded = false; }
    if (phase > 3 && phase < 3.6) S.swing = Math.sin((phase - 3) * 5) * 1.8;
    if (phase > 4 && phase < 4.4) S.mantle = (phase - 4) / 0.4;
    if (phase > 4.5 && phase < 4.9) { S.hang = true; S.shimmy = 0.5; }
    if (phase > 5.0 && phase < 5.3) S.roll = (phase - 5) / 0.3;
    if (phase > 5.4 && phase < 5.6) S.slide = true;
    if (t > 40 && t < 44) S.lean = 0.12;
    let f = poseBits(S, false);
    if (Math.abs(t - 30) < dt / 2) { x -= 40; z += 25; f |= F.CUT; } // پرش ناگهانی
    pushFrame(tr, x, y, z, wrap(yaw), f, Math.min(255, Math.round(S.speed * 10)), poseEx(S, f));
  }
  const tracks = [tr];
  for (let b = 0; b < 6; b++) {
    const r = makeTrack(0.1, 6 + b * 0.3, 16);
    for (let i = 0; i < N / 2; i++) {
      const t = i * 0.1;
      const S = { grounded: i % 17 > 3, speed: 7, wall: i % 40 === 5 ? 1 : 0, zip: i % 50 === 7, knock: false, cele: t > 55 };
      pushFrame(r, origin.x + t * 7 + b, origin.y + Math.sin(t) * 2, origin.z - t * 3 + b * 1.5, wrap(t * 0.2 + b), poseBits(S, i % 97 < 4), 70, 0);
    }
    tracks.push(r);
  }
  const events = [{ i: 25, type: EV.FRONT, v: 0 }, { i: 140, type: EV.FLIP, v: 0 }, { i: 300, type: EV.CHECKPOINT, v: 17 }, { i: 600, type: EV.FALL, v: 0 }, { i: 600, type: EV.BACK, v: 0 }, { i: 1100, type: EV.SPIN, v: 0 }];
  return { seed: 0xdeadbeef, time: seconds - 0.013, t0: 12.345, origin, tracks, events };
}

function compareTrack(a, b, label) {
  let pos = 0, yaw = 0, spd = 0, flags = 0, ex = 0;
  for (let i = 0; i < a.n; i++) {
    pos = Math.max(pos, Math.abs(a.x[i] - b.x[i]), Math.abs(a.y[i] - b.y[i]), Math.abs(a.z[i] - b.z[i]));
    yaw = Math.max(yaw, Math.abs(wrap(a.yaw[i] - b.yaw[i])));
    spd = Math.max(spd, Math.abs(a.spd[i] - b.spd[i]));
    if (a.flags[i] !== b.flags[i]) flags++;
    if ((a.flags[i] & PROG_MASK) && a.ex[i] !== b.ex[i]) ex++;
  }
  ok(a.n === b.n && Math.abs(a.dt - b.dt) < 1e-9 && Math.abs(a.maxSpeed - b.maxSpeed) < 0.051, `${label}: n/dt/maxSpeed`);
  ok(pos < 0.02, `${label}: position error ${(pos * 100).toFixed(3)} cm < 2 cm`);
  ok(yaw < 0.01, `${label}: yaw error ${yaw.toFixed(4)} rad`);
  ok(spd === 0 && flags === 0 && ex === 0, `${label}: speed/flags/ex exact (${spd}/${flags}/${ex})`);
}

const run = synthRun(60);
const full = encodeRun(run);
const back = decodeRun(full);
ok(!!back, 'decode full run');
ok(back.seed === run.seed && Math.abs(back.time - run.time) < 0.001 && Math.abs(back.t0 - run.t0) < 0.001, 'header: seed/time/t0');
ok(back.tracks.length === 7, 'all 7 tracks (player + 6 rivals)');
compareTrack(run.tracks[0], back.tracks[0], 'player');
for (let b = 1; b < 7; b++) compareTrack(run.tracks[b], back.tracks[b], `rival ${b}`);
ok(JSON.stringify(back.events) === JSON.stringify(run.events), 'events exact');

const ghost = encodeRun(run, { rivals: false });
const g2 = decodeRun(ghost);
ok(g2 && g2.tracks.length === 1, 'player-only encode');
console.log(`size: 60 s full=${full.length} B, player-only=${ghost.length} B`);
ok(ghost.length < 10000, `60 s ghost is a few KB (${(ghost.length / 1024).toFixed(1)} KB)`);

const packed = await packRun(run, { rivals: false });
const unpacked = await unpackRun(packed);
console.log(`packed text: ${packed.length} chars (${packed[0]})`);
ok(packed.length < 9000, 'packed ghost text is compact');
ok(unpacked && unpacked.tracks[0].n === run.tracks[0].n, 'packRun/unpackRun round-trip');
compareTrack(run.tracks[0], unpacked.tracks[0], 'packed player');

// درون‌یابی
const s = {};
sampleTrack(back.tracks[0], 0.025, s);
const t0 = back.tracks[0];
ok(Math.abs(s.x - (t0.x[0] + t0.x[1]) / 2) < 1e-4, 'sample midpoint interpolates');
const cutI = Array.from(t0.flags).findIndex((f) => f & F.CUT);
sampleTrack(t0, (cutI - 0.5) * t0.dt, s);
ok(cutI > 0 && Math.abs(s.x - t0.x[cutI - 1]) < 1e-4, 'no interpolation across a CUT frame');
sampleTrack(t0, 1e9, s);
ok(s.i === t0.n - 1 && s.x === t0.x[t0.n - 1], 'sample clamps after end');
sampleTrack(t0, -5, s);
ok(s.i === 0, 'sample clamps before start');

// base64
const rnd = new Uint8Array(1000).map((_, i) => (i * 37 + 11) & 255);
ok(toB64(rnd) && fromB64(toB64(rnd)).every((v, i) => v === rnd[i]), 'base64url round-trip');
ok(fromB64('ab+c') === null && fromB64(42) === null, 'base64 rejects bad input');

// کدهای خراب یا دست‌کاری‌شده: هرگز استثنا نمی‌دهد
let threw = 0, accepted = 0;
let seed = 1;
const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
for (let k = 0; k < 3000; k++) {
  const b = ghost.slice();
  const m = 1 + Math.floor(rand() * 6);
  for (let j = 0; j < m; j++) b[Math.floor(rand() * b.length)] = Math.floor(rand() * 256);
  const cut = rand() < 0.3 ? b.slice(0, Math.floor(rand() * b.length)) : b;
  try {
    const r = decodeRun(cut);
    if (r) {
      accepted++;
      for (const tr of r.tracks) if (!(tr.n <= 40000 && tr.x.length >= tr.n)) threw++;
    }
  } catch (e) { threw++; }
}
ok(threw === 0, `fuzz: 3000 corrupted codes, no exceptions (${accepted} still decodable, bounded)`);
ok(decodeRun(new Uint8Array(0)) === null && decodeRun(null) === null && decodeRun(new Uint8Array(50)) === null, 'empty/zero input rejected');
const huge = encodeRun(run, { rivals: false });
huge[huge.length - 1] ^= 0xff;
ok(decodeRun(new Uint8Array([...huge, 1, 2, 3])) === null, 'trailing garbage rejected');
ok((await unpackRun('zAAAA')) === null && (await unpackRun('x' + toB64(ghost))) === null && (await unpackRun(null)) === null, 'unpackRun rejects bad text');
// بمب فشرده‌سازی: ۳ مگابایت صفر که به چند کیلوبایت فشرده می‌شود
const zeros = new Uint8Array(3 << 20);
const z = new Uint8Array(await new Response(new Blob([zeros]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
ok((await unpackRun('z' + toB64(z))) === null, `decompression bomb rejected (${z.length} B -> 3 MB)`);

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
