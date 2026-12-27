// Electronic image stabilization from the gyroscope.
// The phone's rotation (angles around its x, y and z axes) comes from the Android app's native
// gyroscope when available (CameraBridge.motion), otherwise from DeviceMotion events. A smoothed
// "intended" camera path follows it (Holt filter: no lag during steady pans) and the difference
// — the shake — is what the page cancels. Gravity tells which way is up (horizon lock).
//
// What makes it hold the picture still is timing: each frame is corrected with the gyroscope
// reading of the moment that frame was captured (its capture time from the camera), and the
// remaining delay of this phone's camera pipeline is measured from the picture itself
// (MotionCalibrator, below) instead of being guessed.
const D2R = Math.PI / 180;
const AXES = ['x', 'y', 'z'];
export const DEFAULT_LAG_MS = 90; // typical camera-to-page delay when a frame carries no capture time

export class Stabilizer {
  constructor() {
    this.on = false;
    this.gotData = false;
    this.smoothing = 1.0; // seconds
    this.offsetMs = 0;    // measured extra delay of this camera pipeline (MotionCalibrator)
    this.native = null;
    this.handler = (e) => this.onMotion(e);
    this.reset();
  }

  reset() {
    this.last = 0;
    this.lastFeed = 0;
    this.angle = { x: 0, y: 0, z: 0 };
    this.level = null;
    this.trend = { x: 0, y: 0, z: 0 };
    this.raw = []; // DeviceMotion: integrated angles over time, for reading them at a frame's capture time
    this.gravity = null;
    this.lastShake = null;
  }

  start() {
    if (this.on) return;
    this.on = true;
    this.reset();
    const bridge = window.CameraBridge;
    this.native = bridge && bridge.motionStart && bridge.motion && bridge.motionStart() ? bridge : null;
    if (!this.native && typeof window.DeviceMotionEvent !== 'undefined') window.addEventListener('devicemotion', this.handler);
  }

  stop() {
    if (!this.on) return;
    this.on = false;
    window.removeEventListener('devicemotion', this.handler);
    if (this.native) { try { this.native.motionStop(); } catch { /* gone */ } }
    this.native = null;
    this.reset();
  }

  get source() { return this.native ? 'native' : this.raw.length ? 'web' : 'none'; }

  // Holt smoothing of the camera path; returns the shake (angle minus smoothed path).
  feed(t, x, y, z) {
    this.angle = { x, y, z };
    this.gotData = true;
    if (!this.level) {
      this.level = { x, y, z };
      this.lastFeed = t;
      return { x: 0, y: 0, z: 0 };
    }
    const dt = Math.min(0.1, Math.max(0.001, (t - this.lastFeed) / 1000));
    this.lastFeed = t;
    const a = 1 - Math.exp(-dt / this.smoothing);
    const b = a * a * 0.5;
    for (const k of AXES) {
      const predicted = this.level[k] + this.trend[k] * dt;
      const err = this.angle[k] - predicted;
      this.level[k] = predicted + a * err;
      this.trend[k] += (b * err) / dt;
    }
    return { x: x - this.level.x, y: y - this.level.y, z: z - this.level.z };
  }

  // Angles (radians) `lags` milliseconds ago, one [x, y, z] per lag; null without data.
  anglesAt(lags) {
    if (this.native) {
      let raw = '';
      try {
        raw = this.native.motionLags ? this.native.motionLags(lags.map((l) => Math.max(0, Math.round(l))).join(','))
          : this.native.motion(Math.max(0, Math.round(lags[0])));
      } catch { raw = ''; }
      if (!raw) {
        try { this.native.motionStart(); } catch { /* restarted after the app was in the background */ }
        return null;
      }
      const rows = raw.split(';').map((r) => r.split(',').map(Number));
      if (rows[0].length >= 6) this.gravity = [rows[0][3], rows[0][4], rows[0][5]];
      return lags.map((_, i) => rows[Math.min(i, rows.length - 1)]);
    }
    const h = this.raw;
    if (!h.length) return null;
    const now = performance.now();
    return lags.map((lag) => {
      const t = now - lag;
      if (t <= h[0].t) return [h[0].x, h[0].y, h[0].z];
      for (let i = h.length - 1; i > 0; i--) {
        if (h[i - 1].t <= t) {
          const p = h[i - 1];
          const q = h[i];
          const f = q.t > p.t ? Math.min(1, (t - p.t) / (q.t - p.t)) : 1;
          return [p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f, p.z + (q.z - p.z) * f];
        }
      }
      const e = h[h.length - 1];
      return [e.x, e.y, e.z];
    });
  }

  onMotion(e) {
    const g = e.accelerationIncludingGravity;
    if (g && g.x != null) {
      const now = [g.x, g.y || 0, g.z || 0];
      this.gravity = this.gravity ? this.gravity.map((p, i) => p + (now[i] - p) * 0.2) : now;
    }
    const r = e.rotationRate;
    if (!r || (r.alpha == null && r.beta == null && r.gamma == null)) return;
    const t = performance.now();
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 0;
    this.last = t;
    if (!dt) return;
    const p = this.raw.length ? this.raw[this.raw.length - 1] : { x: 0, y: 0, z: 0 };
    this.raw.push({
      t,
      x: p.x + (r.beta || 0) * D2R * dt,  // around the device x axis (tilt up/down)
      y: p.y + (r.gamma || 0) * D2R * dt, // around the device y axis (turn left/right)
      z: p.z + (r.alpha || 0) * D2R * dt, // around the screen axis (roll)
    });
    while (this.raw.length > 2 && t - this.raw[0].t > 1000) this.raw.shift();
  }

  // Shake (radians) of the frame being drawn. `lag`: how long ago that frame was captured (ms),
  // from its own capture time; the measured pipeline delay is added on top.
  shake(lag) {
    const a = this.anglesAt([lag + this.offsetMs]);
    if (!a) return this.lastShake;
    this.lastShake = this.feed(performance.now() - lag, a[0][0], a[0][1], a[0][2]);
    return this.lastShake;
  }

  // Absolute angles of the frame being drawn (for lining up the frames of a burst).
  currentAngles(lag) {
    const a = this.anglesAt([lag + this.offsetMs]);
    if (a) this.angle = { x: a[0][0], y: a[0][1], z: a[0][2] };
    return { ...this.angle };
  }
}

// ------------------------------------------------------------------ calibration
// Measures, from the camera picture itself, how the gyroscope lines up with the image on this
// particular phone: the delay between the gyroscope and the frames (to a few milliseconds), and
// the direction and amount the picture moves per degree of turn. For every frame the global
// image shift against the previous frame is measured (Lucas-Kanade); it is compared with the
// shift the gyroscope predicts at each candidate delay, and the delay and 2x2 mapping that fit
// best are kept. Runs for a few seconds of normal handheld movement, then stops.
const OFFSETS = [];
for (let o = -60; o <= 140; o += 10) OFFSETS.push(o);
const GW = 96;

export class MotionCalibrator {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.ctx.imageSmoothingQuality = 'high'; // filtered, not skipped pixels: a real shift stays a shift
    this.reset();
  }

  reset() {
    this.prev = null;
    this.prevAngles = null;
    this.n = 0;
    this.frames = 0;
    this.acc = OFFSETS.map(() => ({ dpxx: 0, dpxy: 0, dpyx: 0, dpyy: 0, ppxx: 0, ppxy: 0, ppyy: 0 }));
    this.dd = 0;
  }

  get offsets() { return OFFSETS; }

  // One camera frame: `el` (vw x vh) and the gyroscope angles at each candidate delay
  // (`angles[i]` for OFFSETS[i]); `predict(ax, ay)` maps an angle change to the expected image
  // shift (normalized frame units). Returns a result once enough movement was seen.
  add(el, vw, vh, angles, predict) {
    const w = GW;
    const h = Math.max(24, Math.round((GW * vh) / vw));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.ctx.imageSmoothingQuality = 'high';
      this.prev = null;
    }
    let data;
    try {
      this.ctx.drawImage(el, 0, 0, vw, vh, 0, 0, w, h);
      data = this.ctx.getImageData(0, 0, w, h).data;
    } catch { return null; }
    const g = new Float32Array(w * h);
    let mean = 0;
    for (let i = 0, j = 0; i < g.length; i++, j += 4) { g[i] = data[j] * 0.3 + data[j + 1] * 0.59 + data[j + 2] * 0.11; mean += g[i]; }
    mean /= g.length;
    const prev = this.prev;
    const prevAngles = this.prevAngles;
    this.prev = { g, w, h, mean };
    this.prevAngles = angles;
    if (!prev || !prevAngles || mean < 8) return null;
    // Exposure changes: compare at the same brightness.
    const k = prev.mean / mean;
    for (let i = 0; i < g.length; i++) g[i] *= k;
    const d = globalShift(prev.g, g, w, h);
    if (!d) return null;
    if (Math.hypot(d.x, d.y) > 5) return null; // too fast: motion blur, unreliable
    const mx = d.x / w;
    const my = d.y / h;
    this.frames++;
    for (let i = 0; i < OFFSETS.length; i++) {
      const p = predict(angles[i][0] - prevAngles[i][0], angles[i][1] - prevAngles[i][1]);
      const a = this.acc[i];
      a.dpxx += mx * p.x; a.dpxy += mx * p.y; a.dpyx += my * p.x; a.dpyy += my * p.y;
      a.ppxx += p.x * p.x; a.ppxy += p.x * p.y; a.ppyy += p.y * p.y;
    }
    this.dd += mx * mx + my * my;
    this.n++;
    if (this.n >= 45 && this.n % 15 === 0) return this.solve();
    return null;
  }

  solve() {
    const fits = this.acc.map((a) => {
      const det = a.ppxx * a.ppyy - a.ppxy * a.ppxy;
      if (det <= 1e-18) return null;
      // A = Sdp * Spp^-1
      const ix = a.ppyy / det;
      const ixy = -a.ppxy / det;
      const iy = a.ppxx / det;
      const A = [a.dpxx * ix + a.dpxy * ixy, a.dpxx * ixy + a.dpxy * iy, a.dpyx * ix + a.dpyy * ixy, a.dpyx * ixy + a.dpyy * iy];
      const explained = A[0] * a.dpxx + A[1] * a.dpxy + A[2] * a.dpyx + A[3] * a.dpyy;
      return { A, r2: this.dd > 0 ? explained / this.dd : 0 };
    });
    let best = -1;
    for (let i = 0; i < fits.length; i++) if (fits[i] && (best < 0 || fits[i].r2 > fits[best].r2)) best = i;
    if (best < 0) return null;
    const rms = Math.sqrt(this.dd / this.n);
    const f = fits[best];
    const det = f.A[0] * f.A[3] - f.A[1] * f.A[2];
    // Sub-step delay from the shape of the fit around the best delay.
    let offset = OFFSETS[best];
    if (best > 0 && best < fits.length - 1 && fits[best - 1] && fits[best + 1]) {
      const l = fits[best - 1].r2;
      const c = f.r2;
      const r = fits[best + 1].r2;
      const den = l - 2 * c + r;
      if (den < 0) offset += clampN(((l - r) / (2 * den)) * 10, -5, 5);
    }
    const ok = f.r2 >= 0.6 && rms > 0.0012 && Math.abs(det) > 0.3 && Math.abs(det) < 3 && best > 0 && best < fits.length - 1;
    return { ok, offset, A: f.A, r2: f.r2, n: this.n, motion: rms, final: ok || this.n >= 600 };
  }
}

const clampN = (v, a, b) => Math.min(b, Math.max(a, v));

// Global translation (pixels) of `b` against `a`: b(x) ~ a(x - d). Two-level Lucas-Kanade on
// slightly smoothed pictures (sharp pixel detail makes the linear model, and so the shift, wrong).
function globalShift(a0, b0, w, h) {
  const a = blur5(a0, w, h);
  const b = blur5(b0, w, h);
  const a2 = half(a, w, h);
  const b2 = half(b, w, h);
  const w2 = w >> 1;
  const h2 = h >> 1;
  const d0 = lk(a2, b2, w2, h2, 0, 0, 3);
  if (!d0) return null;
  return lk(a, b, w, h, d0.x * 2, d0.y * 2, 3);
}

// 5-tap binomial blur (1 4 6 4 1) in x and y.
function blur5(g, w, h) {
  const t = new Float32Array(g.length);
  const o = new Float32Array(g.length);
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < w; x++) {
      const x1 = x > 0 ? x - 1 : 0;
      const x2 = x > 1 ? x - 2 : 0;
      const x3 = x < w - 1 ? x + 1 : w - 1;
      const x4 = x < w - 2 ? x + 2 : w - 1;
      t[r + x] = (g[r + x2] + 4 * g[r + x1] + 6 * g[r + x] + 4 * g[r + x3] + g[r + x4]) * 0.0625;
    }
  }
  for (let y = 0; y < h; y++) {
    const y1 = (y > 0 ? y - 1 : 0) * w;
    const y2 = (y > 1 ? y - 2 : 0) * w;
    const y3 = (y < h - 1 ? y + 1 : h - 1) * w;
    const y4 = (y < h - 2 ? y + 2 : h - 1) * w;
    const r = y * w;
    for (let x = 0; x < w; x++) o[r + x] = (t[y2 + x] + 4 * t[y1 + x] + 6 * t[r + x] + 4 * t[y3 + x] + t[y4 + x]) * 0.0625;
  }
  return o;
}

function half(src, w, h) {
  const w2 = w >> 1;
  const h2 = h >> 1;
  const out = new Float32Array(w2 * h2);
  for (let y = 0; y < h2; y++) {
    for (let x = 0; x < w2; x++) {
      const i = y * 2 * w + x * 2;
      out[y * w2 + x] = (src[i] + src[i + 1] + src[i + w] + src[i + w + 1]) * 0.25;
    }
  }
  return out;
}

function lk(a, b, w, h, dx, dy, iters) {
  const m = 3;
  let gxx = 0;
  let gxy = 0;
  let gyy = 0;
  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);
  for (let y = m; y < h - m; y++) {
    for (let x = m; x < w - m; x++) {
      const i = y * w + x;
      // Gradient of both pictures (their mean stands for the half-way picture: much less bias).
      const u = (a[i + 1] - a[i - 1] + b[i + 1] - b[i - 1]) * 0.25;
      const v = (a[i + w] - a[i - w] + b[i + w] - b[i - w]) * 0.25;
      gx[i] = u;
      gy[i] = v;
      gxx += u * u; gxy += u * v; gyy += v * v;
    }
  }
  const det = gxx * gyy - gxy * gxy;
  const count = (w - 2 * m) * (h - 2 * m);
  // Too little texture (a plain wall, darkness) or texture in one direction only.
  if (det <= 0 || gxx / count < 4 || gyy / count < 4 || det / (gxx * gyy) < 0.15) return null;
  const mg = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))) + m + 1;
  if (2 * mg >= w - 4 || 2 * mg >= h - 4) return null;
  for (let it = 0; it < iters; it++) {
    let bx = 0;
    let by = 0;
    for (let y = mg; y < h - mg; y++) {
      const sy = y - dy;
      const y0 = Math.floor(sy);
      const fy = sy - y0;
      for (let x = mg; x < w - mg; x++) {
        const sx = x - dx;
        const x0 = Math.floor(sx);
        const fx = sx - x0;
        const j = y0 * w + x0;
        const s = (a[j] * (1 - fx) + a[j + 1] * fx) * (1 - fy) + (a[j + w] * (1 - fx) + a[j + w + 1] * fx) * fy;
        const i = y * w + x;
        const e = b[i] - s;
        bx += gx[i] * e;
        by += gy[i] * e;
      }
    }
    const ddx = -(gyy * bx - gxy * by) / det;
    const ddy = -(-gxy * bx + gxx * by) / det;
    dx += ddx;
    dy += ddy;
    if (Math.abs(ddx) + Math.abs(ddy) < 0.01) break;
  }
  return { x: dx, y: dy };
}
