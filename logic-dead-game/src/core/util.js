import * as THREE from 'three';
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const TAU = Math.PI * 2;
export function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
export function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function hash2(x, y, s = 0) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function hash3(x, y, z, s = 0) { return hash2(x * 31 + z * 7919, y, s); }
const fade = t => t * t * (3 - 2 * t);
export function vnoise2(x, y, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  const u = fade(xf), v = fade(yf);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}
export function vnoise3(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = fade(x - xi), yf = fade(y - yi), zf = fade(z - zi);
  const h = (i, j, k) => hash3(xi + i, yi + j, zi + k, s);
  const x00 = lerp(h(0, 0, 0), h(1, 0, 0), xf), x10 = lerp(h(0, 1, 0), h(1, 1, 0), xf);
  const x01 = lerp(h(0, 0, 1), h(1, 0, 1), xf), x11 = lerp(h(0, 1, 1), h(1, 1, 1), xf);
  return lerp(lerp(x00, x10, yf), lerp(x01, x11, yf), zf) * 2 - 1;
}
export function fbm2(x, y, oct = 4, s = 0) { let a = 0, amp = 1, f = 1, n = 0; for (let i = 0; i < oct; i++) { a += vnoise2(x * f, y * f, s + i * 17) * amp; n += amp; amp *= 0.5; f *= 2.03; } return a / n; }
export function ridge2(x, y, oct = 5, s = 0) { let a = 0, amp = 1, f = 1, n = 0; for (let i = 0; i < oct; i++) { a += (1 - Math.abs(vnoise2(x * f, y * f, s + i * 31))) * amp; n += amp; amp *= 0.5; f *= 2.1; } return a / n; }
const FA = '۰۱۲۳۴۵۶۷۸۹';
export const fa = v => String(v).replace(/[0-9]/g, d => FA[d]).replace(/\./g, '٫');
export const faInt = n => fa(Math.round(n).toLocaleString('en-US').replace(/,/g, '٬'));
export function fromFa(s) { return String(s).replace(/[۰-۹]/g, d => FA.indexOf(d)).replace(/[٫]/g, '.').replace(/[٬,]/g, ''); }
export function disposeTree(obj) {
  obj.traverse(o => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { if (m.userData.shared) return; for (const k in m) { const v = m[k]; if (v && v.isTexture && !v.userData.shared) v.dispose(); } m.dispose(); }); }
  });
  if (obj.parent) obj.parent.remove(obj);
}
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
