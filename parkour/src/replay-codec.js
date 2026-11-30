// قالب فشردهٔ «اجرا»: ضبط مسیر بازیکن و رقبا برای روح، بازپخش و کد روح
// بدون وابستگی به DOM و three تا در Node هم آزموده شود (tests/replay-codec.mjs).
//
// یک اجرا (run) = { seed, time, t0, origin{x,y,z}, tracks[], events[] }
//   tracks[0] مسیر بازیکن است (۲۰ هرتز) و بقیه رقبا (۱۰ هرتز). هر track روی یک شبکهٔ زمانی یکنواخت است:
//   فریم i در زمان i*dt. ستون‌ها: x y z (متر، جهان) · yaw · flags (بیت‌های ژست) · spd (۰٫۱ متر بر ثانیه) · ex (پیشرفت حرکت ویژه)
//   events: [{ i, type, v }] برای حرکت نمایشی، پشتک، پرچم و سقوط (i = اندیس فریم بازیکن)
// رمزگذاری باینری: مکان به سانتی‌متر نسبت به مبدأ با تفاضل مرتبهٔ دوم، yaw ده‌بیتی، بیت‌ها با XOR، همه با varint.

export const F = {
  GROUND: 1, SLIDE: 2, KNOCK: 4, WALL_L: 8, WALL_R: 16, CELE: 32, HIDDEN: 64, // پرکاربردها در بایت اول
  LEAN: 128, HANG: 256, ZIP: 512, GRAPPLE: 1024, JET: 2048, SWING: 4096, MANTLE: 8192, VAULT: 16384, ROLL: 32768,
  CUT: 65536, // پرش ناگهانی (برگشت به پرچم): بین این فریم و قبلی درون‌یابی نشود
};
// فقط یکی از این‌ها مقدار ex دارد؛ ترتیب همان اولویت Character.update است
const PROG = [F.HANG, F.SWING, F.VAULT, F.ROLL, F.MANTLE];
export const PROG_MASK = F.HANG | F.SWING | F.VAULT | F.ROLL | F.MANTLE;
export const EV = { FRONT: 0, BACK: 1, SPIN: 2, SIDE: 3, FLIP: 4, CHECKPOINT: 5, FALL: 6 };
export const TRICK_KINDS = ['front', 'back', 'spin', 'side'];

const VERSION = 1;
const MAX_FRAMES = 40000; // ۳۳ دقیقه با ۲۰ هرتز
const MAX_TRACKS = 16;
const MAX_EVENTS = 6000;
const MAX_CM = 2e7;
const TAU = Math.PI * 2;
const COLS = ['x', 'y', 'z', 'yaw', 'flags', 'spd', 'ex'];
const TYPES = { x: Float32Array, y: Float32Array, z: Float32Array, yaw: Float32Array, flags: Uint32Array, spd: Uint8Array, ex: Uint8Array };

// ---------- ساخت و پر کردن track (آرایه‌های تایپ‌شده که تکه‌تکه بزرگ می‌شوند) ----------
export function makeTrack(dt, maxSpeed = 7.4, cap = 512) {
  const tr = { dt, maxSpeed, n: 0 };
  for (const k of COLS) tr[k] = new TYPES[k](Math.max(4, cap));
  return tr;
}
function grow(tr, need) {
  let cap = tr.x.length;
  while (cap < need) cap *= 2;
  for (const k of COLS) {
    const a = new TYPES[k](cap);
    a.set(tr[k].subarray(0, tr.n));
    tr[k] = a;
  }
}
export function pushFrame(tr, x, y, z, yaw, flags, spd, ex) {
  if (tr.n >= tr.x.length) grow(tr, tr.n + 1);
  const i = tr.n++;
  tr.x[i] = x; tr.y[i] = y; tr.z[i] = z; tr.yaw[i] = yaw;
  tr.flags[i] = flags; tr.spd[i] = spd; tr.ex[i] = ex;
}

// ژست انیمیشن (همان شیء Character.update) -> بیت‌ها و یک بایت پیشرفت
export function poseBits(S, hidden) {
  let f = 0;
  if (S.grounded) f |= F.GROUND;
  if (S.slide) f |= F.SLIDE;
  if (S.knock) f |= F.KNOCK;
  if (S.wall > 0) f |= F.WALL_L;
  else if (S.wall < 0) f |= F.WALL_R;
  if (S.cele) f |= F.CELE;
  if (hidden) f |= F.HIDDEN;
  if (S.lean > 0) f |= F.LEAN;
  if (S.hang) f |= F.HANG;
  if (S.zip) f |= F.ZIP;
  if (S.grapple) f |= F.GRAPPLE;
  if (S.jet) f |= F.JET;
  if (S.swing != null && S.swing !== false) f |= F.SWING;
  if (S.mantle >= 0) f |= F.MANTLE;
  if (S.vault >= 0) f |= F.VAULT;
  if (S.roll >= 0) f |= F.ROLL;
  return f;
}
const q01 = (v) => Math.max(0, Math.min(255, Math.round((v || 0) * 255)));
export function poseEx(S, f) {
  if (f & F.HANG) return q01(S.shimmy);
  if (f & F.SWING) return Math.max(0, Math.min(255, Math.round(S.swing * 66 + 128)));
  if (f & F.VAULT) return q01(S.vault);
  if (f & F.ROLL) return q01(S.roll);
  if (f & F.MANTLE) return q01(S.mantle);
  return 0;
}
// کدام بیت پیشرفت مقدار ex را دارد
export function progFlag(f) {
  for (const b of PROG) if (f & b) return b;
  return 0;
}

// ---------- نمونه‌برداری با درون‌یابی ----------
const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d < -Math.PI) d += TAU;
  return a + d * t;
}
// o: { x y z yaw flags spd ex vy i a } — بدون ساختن شیء تازه
export function sampleTrack(tr, t, o) {
  const n = tr.n;
  if (!n) return false;
  let f = t / tr.dt;
  if (!(f > 0)) f = 0;
  let i = Math.floor(f), a = f - i;
  if (i >= n - 1) { i = n - 1; a = 0; }
  const j = i + 1 < n ? i + 1 : i;
  if (tr.flags[j] & F.CUT) a = 0; // تا خود فریم بعدی همین‌جا بمان
  o.x = lerp(tr.x[i], tr.x[j], a);
  o.y = lerp(tr.y[i], tr.y[j], a);
  o.z = lerp(tr.z[i], tr.z[j], a);
  o.yaw = lerpAngle(tr.yaw[i], tr.yaw[j], a);
  const k = a < 0.5 ? i : j;
  o.flags = tr.flags[k];
  o.spd = lerp(tr.spd[i], tr.spd[j], a) / 10;
  o.ex = progFlag(tr.flags[i]) === progFlag(tr.flags[j]) ? lerp(tr.ex[i], tr.ex[j], a) : tr.ex[k];
  const i0 = Math.max(0, Math.min(i, n - 2));
  o.vy = n > 1 && !(tr.flags[i0 + 1] & F.CUT) ? (tr.y[i0 + 1] - tr.y[i0]) / tr.dt : 0;
  o.i = i;
  o.a = a;
  return true;
}

// ---------- نوشتن و خواندن بایت‌ها ----------
class Writer {
  constructor(n = 4096) { this.b = new Uint8Array(n); this.p = 0; }
  byte(v) {
    if (this.p >= this.b.length) { const nb = new Uint8Array(this.b.length * 2); nb.set(this.b); this.b = nb; }
    this.b[this.p++] = v & 255;
  }
  uv(v) {
    while (v >= 128) { this.byte((v % 128) | 128); v = Math.floor(v / 128); }
    this.byte(v);
  }
  sv(v) { this.uv(v < 0 ? -2 * v - 1 : 2 * v); }
  u32(v) { for (let k = 0; k < 4; k++) this.byte((v >>> (k * 8)) & 255); }
  out() { return this.b.slice(0, this.p); }
}
class Reader {
  constructor(b) { this.b = b; this.p = 0; }
  byte() {
    if (this.p >= this.b.length) throw new Error('eof');
    return this.b[this.p++];
  }
  uv() {
    let v = 0, m = 1;
    for (let k = 0; k < 6; k++) {
      const c = this.byte();
      v += (c & 127) * m;
      if (c < 128) return v;
      m *= 128;
    }
    throw new Error('varint');
  }
  sv() { const u = this.uv(); return u % 2 ? -(u + 1) / 2 : u / 2; }
  u32() { let v = 0; for (let k = 0; k < 4; k++) v += this.byte() * 2 ** (k * 8); return v >>> 0; }
}
function check(ok) { if (!ok) throw new Error('bad'); }

const cm = (v, o) => Math.round((v - o) * 100);
const yawQ = (y) => ((Math.round((y / TAU) * 1024) % 1024) + 1024) % 1024;

function writeTrack(w, tr, origin) {
  const n = tr.n;
  w.uv(Math.round(tr.dt * 1000));
  w.uv(n);
  w.uv(Math.max(0, Math.round((tr.maxSpeed || 0) * 10)));
  for (const [k, o] of [['x', origin.x], ['y', origin.y], ['z', origin.z]]) {
    const a = tr[k];
    let p1 = 0, p2 = 0;
    for (let i = 0; i < n; i++) {
      const q = cm(a[i], o);
      w.sv(i === 0 ? q : i === 1 ? q - p1 : q - 2 * p1 + p2);
      p2 = p1; p1 = q;
    }
  }
  let py = 0;
  for (let i = 0; i < n; i++) {
    const q = yawQ(tr.yaw[i]);
    w.sv(i === 0 ? q : ((q - py + 1536) % 1024) - 512);
    py = q;
  }
  let pf = 0;
  for (let i = 0; i < n; i++) { w.uv(tr.flags[i] ^ pf); pf = tr.flags[i]; }
  let ps = 0;
  for (let i = 0; i < n; i++) { w.sv(tr.spd[i] - ps); ps = tr.spd[i]; }
  for (let i = 0; i < n; i++) if (tr.flags[i] & PROG_MASK) w.byte(tr.ex[i]);
}
function readTrack(r, origin) {
  const dt = r.uv() / 1000, n = r.uv(), maxSpeed = r.uv() / 10;
  check(dt >= 0.01 && dt <= 1 && n <= MAX_FRAMES && maxSpeed <= 100);
  const tr = makeTrack(dt, maxSpeed, n);
  tr.n = n;
  for (const [k, o] of [['x', origin.x], ['y', origin.y], ['z', origin.z]]) {
    const a = tr[k];
    let p1 = 0, p2 = 0;
    for (let i = 0; i < n; i++) {
      const d = r.sv();
      const q = i === 0 ? d : i === 1 ? p1 + d : d + 2 * p1 - p2;
      check(Math.abs(q) < MAX_CM);
      a[i] = o + q / 100;
      p2 = p1; p1 = q;
    }
  }
  let py = 0;
  for (let i = 0; i < n; i++) {
    const d = r.sv();
    py = i === 0 ? d : (py + d + 1024) % 1024;
    check(py >= 0 && py < 1024 && Number.isInteger(py));
    const y = (py / 1024) * TAU;
    tr.yaw[i] = y > Math.PI ? y - TAU : y;
  }
  let pf = 0;
  for (let i = 0; i < n; i++) {
    pf = (pf ^ r.uv()) >>> 0;
    check(pf < F.CUT * 2);
    tr.flags[i] = pf;
  }
  let ps = 0;
  for (let i = 0; i < n; i++) {
    ps += r.sv();
    check(ps >= 0 && ps <= 255);
    tr.spd[i] = ps;
  }
  for (let i = 0; i < n; i++) if (tr.flags[i] & PROG_MASK) tr.ex[i] = r.byte();
  return tr;
}

// اجرا -> بایت‌ها. opts.rivals=false فقط مسیر بازیکن (برای روح و کد روح)
export function encodeRun(run, opts = {}) {
  const tracks = opts.rivals === false ? run.tracks.slice(0, 1) : run.tracks;
  const w = new Writer(256 + tracks.reduce((s, t) => s + t.n * 8, 0));
  const o = run.origin;
  w.byte(0x4f); w.byte(0x52); w.byte(VERSION);
  w.uv(Math.max(0, Math.round(run.time * 1000)));
  w.uv(Math.max(0, Math.round((run.t0 || 0) * 1000)));
  w.u32(run.seed >>> 0);
  // مبدأ هم به سانتی‌متر؛ مکان‌ها نسبت به مبدأ گردشده نوشته می‌شوند
  const oq = { x: Math.round(o.x * 100) / 100, y: Math.round(o.y * 100) / 100, z: Math.round(o.z * 100) / 100 };
  w.sv(Math.round(oq.x * 100)); w.sv(Math.round(oq.y * 100)); w.sv(Math.round(oq.z * 100));
  w.uv(tracks.length);
  for (const tr of tracks) writeTrack(w, tr, oq);
  const ev = run.events || [];
  w.uv(ev.length);
  let pi = 0;
  for (const e of ev) {
    w.uv(Math.max(0, e.i - pi));
    pi = Math.max(pi, e.i);
    w.byte(e.type);
    if (e.type === EV.CHECKPOINT) w.uv(Math.max(0, e.v | 0));
  }
  return w.out();
}

// بایت‌ها -> اجرا، یا null اگر خراب/دست‌کاری‌شده باشد (کدهای دیگران قابل اعتماد نیستند)
export function decodeRun(bytes) {
  try {
    check(bytes && bytes.length >= 12);
    const r = new Reader(bytes);
    check(r.byte() === 0x4f && r.byte() === 0x52 && r.byte() === VERSION);
    const time = r.uv() / 1000, t0 = r.uv() / 1000, seed = r.u32();
    check(time > 0 && time <= 3600 && t0 <= 1e6);
    const ox = r.sv(), oy = r.sv(), oz = r.sv();
    check(Math.abs(ox) < MAX_CM && Math.abs(oy) < MAX_CM && Math.abs(oz) < MAX_CM);
    const origin = { x: ox / 100, y: oy / 100, z: oz / 100 };
    const nt = r.uv();
    check(nt >= 1 && nt <= MAX_TRACKS);
    const tracks = [];
    for (let k = 0; k < nt; k++) tracks.push(readTrack(r, origin));
    check(tracks[0].n >= 1);
    const ne = r.uv();
    check(ne <= MAX_EVENTS);
    const events = [];
    let i = 0;
    for (let k = 0; k < ne; k++) {
      i += r.uv();
      const type = r.byte();
      check(i < tracks[0].n && type <= EV.FALL);
      events.push({ i, type, v: type === EV.CHECKPOINT ? r.uv() : 0 });
    }
    check(r.p === bytes.length);
    return { seed, time, t0, origin, tracks, events };
  } catch (e) {
    return null;
  }
}

// ---------- متن: base64url، با فشرده‌سازی deflate در صورت وجود ----------
export function toB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromB64(s) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    let t = s.replace(/-/g, '+').replace(/_/g, '/');
    while (t.length % 4) t += '=';
    const bin = atob(t);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch (e) {
    return null;
  }
}
async function pipe(bytes, stream, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = [];
  let len = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    len += value.length;
    if (len > limit) { reader.cancel(); throw new Error('too big'); }
    parts.push(value);
  }
  const out = new Uint8Array(len);
  let p = 0;
  for (const v of parts) { out.set(v, p); p += v.length; }
  return out;
}
const MAX_RAW = 2 << 20;
// اجرا -> متن کوتاه ('z…' فشرده یا 'r…' خام)
export async function packRun(run, opts) {
  const raw = encodeRun(run, opts);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const z = await pipe(raw, new CompressionStream('deflate-raw'), MAX_RAW);
      if (z.length < raw.length) return 'z' + toB64(z);
    } catch (e) { /* خام */ }
  }
  return 'r' + toB64(raw);
}
export async function unpackRun(str) {
  if (typeof str !== 'string' || str.length < 4 || str.length > 1.5e6) return null;
  let bytes = fromB64(str.slice(1));
  if (!bytes) return null;
  if (str[0] === 'z') {
    if (typeof DecompressionStream === 'undefined') return null;
    try { bytes = await pipe(bytes, new DecompressionStream('deflate-raw'), MAX_RAW); } catch (e) { return null; }
  } else if (str[0] !== 'r') return null;
  return decodeRun(bytes);
}
