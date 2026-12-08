import * as THREE from 'three';
export { THREE };

// collider list that counts its changes, so physics can keep a spatial index of the static ones
export class ColList extends Array {
  static get [Symbol.species]() { return Array; }
  push(...a) { this.ver = (this.ver || 0) + 1; return super.push(...a); }
  splice(...a) { this.ver = (this.ver || 0) + 1; return super.splice(...a); }
  clear() { this.ver = (this.ver || 0) + 1; this.length = 0; }
}

// Shared game context. Every module reads and writes through this object.
export const G = {
  t: 0, dt: 0, frame: 0,
  scene: null, camera: null, renderer: null,
  colliders: new ColList(), emitters: [], updaters: [],
  zone: null, zoneIndex: 0, player: null, npcs: [], vehicle: null,
  night: 0, quality: 'high', maxAniso: 4,
  save: null, state: 'menu',
};

export const PI = Math.PI, TAU = Math.PI * 2;
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));
export function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > PI) d -= TAU;
  if (d < -PI) d += TAU;
  return d;
}
export const dampAngle = (a, b, l, dt) => a + angDiff(a, b) * (1 - Math.exp(-l * dt));
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const faNum = (n) => Math.round(n).toLocaleString('fa-IR');
export const fa1 = (n) => n.toLocaleString('fa-IR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const faTime = (sec) => {
  sec = Math.max(0, Math.ceil(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return (m < 10 ? '۰' : '') + faNum(m) + ':' + (s < 10 ? '۰' : '') + faNum(s);
};
export function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
export function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// world <-> local helpers for yaw-rotated frames (three.js rotation.y convention)
export function rotY(x, z, yaw, out) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  out.x = x * c + z * s; out.z = -x * s + z * c;
  return out;
}

export const PERSIAN_NAMES = ['علی', 'رضا', 'مهدی', 'حسین', 'محمد', 'امیر', 'سارا', 'مریم', 'نرگس', 'جواد', 'کاوه', 'بهرام', 'فرهاد', 'زهرا', 'لیلا', 'سعید', 'مجید', 'ناصر', 'یاسین', 'پویا', 'آرش', 'شیرین', 'داوود', 'هادی'];
export const CHAT_LINES = ['خسته نباشی همکار!', 'سلام! کار چطوره؟', 'مواظب باش، اینجا لیزه.', 'کلاه ایمنی یادت نره!', 'امروز کار زیاده!', 'دمت گرم!', 'یه چای بعد از کار؟', 'سرکارگر دنبالت بود.', 'اون ملقت عالی بود!', 'ماشین اعزام کی میاد؟'];
