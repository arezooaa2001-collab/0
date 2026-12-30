// Small maths, random and DOM helpers shared by every module.
export const TAU = Math.PI * 2, PI = Math.PI;
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const sat = x => x < 0 ? 0 : x > 1 ? 1 : x;
export const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; };
export const dampAng = (a, b, k, dt) => a + angDiff(a, b) * (1 - Math.exp(-k * dt));
export const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// Deterministic generator: the same seed gives every player in a world the same terrain and schedule.
export class RNG {
  constructor(seed = 1) { this.s = (typeof seed === 'string' ? hashStr(seed) : seed) >>> 0 || 1; }
  next() { let t = this.s += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(a) { return a[Math.floor(this.next() * a.length)]; }
  sign() { return this.next() < .5 ? -1 : 1; }
  shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
}
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// 2D gradient noise with a seedable permutation, plus the fractal sums used for terrain.
export function makeNoise(seed = 1) {
  const r = new RNG(seed), p = new Uint8Array(512), base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  const gx = new Float32Array(256), gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const a = i / 256 * TAU; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  const n2 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = p[p[X] + Y], b = p[p[X + 1] + Y], c = p[p[X] + Y + 1], d = p[p[X + 1] + Y + 1];
    const g0 = gx[a] * fx + gy[a] * fy, g1 = gx[b] * (fx - 1) + gy[b] * fy, g2 = gx[c] * fx + gy[c] * (fy - 1), g3 = gx[d] * (fx - 1) + gy[d] * (fy - 1);
    return 1.5 * (g0 + (g1 - g0) * u + (g2 - g0 + (g0 - g1 - g2 + g3) * u) * v);
  };
  const fbm = (x, y, o = 5, g = .5, l = 2.03) => { let s = 0, a = 1, t = 0; for (let i = 0; i < o; i++) { s += a * n2(x, y); t += a; a *= g; const nx = x * l * .8 - y * l * .6, ny = x * l * .6 + y * l * .8; x = nx + 7.3; y = ny - 3.1; } return s / t; };
  const ridge = (x, y, o = 5, g = .5, l = 2.03) => { let s = 0, a = 1, t = 0, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(n2(x, y)); n *= n; s += a * n * w; t += a; w = sat(n * 1.6); a *= g; const nx = x * l * .8 - y * l * .6, ny = x * l * .6 + y * l * .8; x = nx + 7.3; y = ny - 3.1; } return s / t; };
  const cell = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y); let f1 = 9, f2 = 9, id = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const h = p[p[(xi + i) & 255] + ((yi + j) & 255)], cx = i + .5 + .45 * gx[h] - (x - xi), cy = j + .5 + .45 * gy[h] - (y - yi), d = Math.hypot(cx, cy); if (d < f1) { f2 = f1; f1 = d; id = h; } else if (d < f2) f2 = d; } return [f1, f2, id / 255]; };
  return { n2, fbm, ridge, cell };
}

export class Emitter {
  constructor() { this.m = new Map(); }
  on(k, f) { (this.m.get(k) ?? this.m.set(k, new Set()).get(k)).add(f); return () => this.m.get(k)?.delete(f); }
  emit(k, ...a) { for (const f of [...(this.m.get(k) ?? [])]) { try { f(...a); } catch (e) { console.error(k, e); } } }
}

export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'style') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list' && k !== 'role') { try { e[k] = v; } catch { e.setAttribute(k, v); } } else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
  return e;
}
// one mistake must not stop a whole world: tell it a few times and go on
const told = new Map(); export function oops(what, e) { const n = (told.get(what) ?? 0) + 1; told.set(what, n); if (n < 4) console.error(what, e); return n; }
export const wait = ms => new Promise(r => setTimeout(r, ms));
export const store = {
  get(k, d) { try { const v = localStorage.getItem('wonders.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('wonders.' + k, JSON.stringify(v)); } catch { /* storage can be off */ } }
};
// the shape of the worlds: counts up whenever hills, places or rules change, so that somebody whose page is still an
// older one plays on in a corner of their own instead of walking through hills that others do not have
export const LAND = 3;
