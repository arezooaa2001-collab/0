// Electronic image stabilization from the gyroscope.
// The phone's rotation (angles around its x, y and z axes) comes from the Android app's native
// gyroscope when available (CameraBridge.motion), otherwise from DeviceMotion events. A smoothed
// "intended" camera path follows it (Holt filter: no lag during steady pans) and the difference
// — the shake — is what the page cancels. Gravity tells which way is up (horizon lock).
const D2R = Math.PI / 180;
const AXES = ['x', 'y', 'z'];
const LAG_MS = 60; // camera frames reach the screen about this long after the motion that shook them

export class Stabilizer {
  constructor() {
    this.on = false;
    this.gotData = false;
    this.smoothing = 0.6; // seconds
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
    this.hist = [];
    this.gravity = null;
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

  // Holt smoothing of the camera path; records the shake (angle minus smoothed path).
  feed(t, x, y, z) {
    this.angle = { x, y, z };
    this.gotData = true;
    if (!this.level) {
      this.level = { x, y, z };
      this.lastFeed = t;
      return;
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
    this.hist.push({ t, x: x - this.level.x, y: y - this.level.y, z: z - this.level.z });
    while (this.hist.length > 2 && t - this.hist[0].t > 600) this.hist.shift();
  }

  // Native source: angles as they were LAG_MS ago (when the frame on screen was captured).
  poll() {
    if (!this.native) return false;
    let raw = '';
    try { raw = this.native.motion(LAG_MS); } catch { raw = ''; }
    if (!raw) {
      try { this.native.motionStart(); } catch { /* restarted after the app was in the background */ }
      return false;
    }
    const v = raw.split(',').map(Number);
    this.gravity = [v[3], v[4], v[5]];
    this.feed(performance.now(), v[0], v[1], v[2]);
    return true;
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
    this.feed(t,
      this.angle.x + (r.beta || 0) * D2R * dt,   // around the device x axis (tilt up/down)
      this.angle.y + (r.gamma || 0) * D2R * dt,  // around the device y axis (turn left/right)
      this.angle.z + (r.alpha || 0) * D2R * dt); // around the screen axis (roll)
  }

  // Shake (radians) for the frame now on screen.
  shake() {
    if (this.native) {
      if (!this.poll()) return null;
      const h = this.hist[this.hist.length - 1];
      return h || null;
    }
    const h = this.hist;
    if (!h.length) return null;
    const t = performance.now() - LAG_MS;
    if (t <= h[0].t) return h[0];
    for (let i = h.length - 1; i > 0; i--) {
      if (h[i - 1].t <= t) {
        const p = h[i - 1];
        const q = h[i];
        const f = q.t > p.t ? Math.min(1, (t - p.t) / (q.t - p.t)) : 1;
        return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, z: p.z + (q.z - p.z) * f };
      }
    }
    return h[h.length - 1];
  }

  // Absolute angles now (for lining up the frames of a burst).
  currentAngles() {
    if (this.native) this.poll();
    return { ...this.angle };
  }
}
