// Electronic image stabilization from the gyroscope.
// The phone's rotation is integrated from DeviceMotion rotation rates; a smoothed "intended"
// camera path follows it (Holt filter: no lag during steady pans), and the difference — the
// shake — is cancelled by moving and rotating the crop the opposite way inside a small margin.
const D2R = Math.PI / 180;
const AXES = ['x', 'y', 'z'];

export class Stabilizer {
  constructor() {
    this.on = false;
    this.gotData = false;
    this.handler = (e) => this.onMotion(e);
    this.reset();
  }

  reset() {
    this.last = 0;
    this.angle = { x: 0, y: 0, z: 0 };
    this.level = { x: 0, y: 0, z: 0 };
    this.trend = { x: 0, y: 0, z: 0 };
    this.hist = [];
  }

  start() {
    if (this.on || typeof window.DeviceMotionEvent === 'undefined') return;
    this.on = true;
    this.reset();
    window.addEventListener('devicemotion', this.handler);
  }

  stop() {
    this.on = false;
    window.removeEventListener('devicemotion', this.handler);
    this.reset();
  }

  onMotion(e) {
    const r = e.rotationRate;
    if (!r || (r.alpha == null && r.beta == null && r.gamma == null)) return;
    this.gotData = true;
    const t = performance.now();
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 0;
    this.last = t;
    if (!dt) return;
    this.angle.x += (r.beta || 0) * D2R * dt;   // around the device x axis (tilt up/down)
    this.angle.y += (r.gamma || 0) * D2R * dt;  // around the device y axis (turn left/right)
    this.angle.z += (r.alpha || 0) * D2R * dt;  // around the screen axis (roll)
    // Holt smoothing, ~0.35 s: follows deliberate moves (including steady pans) but not shake.
    const a = 1 - Math.exp(-dt / 0.35);
    const b = a * a * 0.5;
    for (const k of AXES) {
      const predicted = this.level[k] + this.trend[k] * dt;
      const err = this.angle[k] - predicted;
      this.level[k] = predicted + a * err;
      this.trend[k] += (b * err) / dt;
    }
    this.hist.push({ t, x: this.angle.x - this.level.x, y: this.angle.y - this.level.y, z: this.angle.z - this.level.z });
    while (this.hist.length > 2 && t - this.hist[0].t > 600) this.hist.shift();
  }

  // Shake (radians) at the time the frame now on screen was captured: camera frames arrive
  // a little after the motion that shook them.
  shake(lagMs = 60) {
    const h = this.hist;
    if (!h.length) return null;
    const t = performance.now() - lagMs;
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
}
