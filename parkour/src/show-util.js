// ابزارهای مشترک ماژول نمایش (show-*): ترجمهٔ متن‌های بوم (canvas)، رقم‌ها، رنگ و ذخیرهٔ تنظیمات کوچک
import * as THREE from 'three';
import { fa } from './util.js';

export const FONT = 'Vazirmatn, Tahoma, sans-serif';

// لایهٔ ترجمه فقط متن DOM را عوض می‌کند؛ متنی که روی بوم کشیده می‌شود باید خودمان ترجمه کنیم
export const isEn = (game) => !!(game.i18n && game.i18n.lang === 'en');
export const tr = (game, s) => (game.i18n && game.i18n.lang === 'en' ? game.i18n.t(s) : s);
export const num = (game, n) => (isEn(game) ? String(n) : fa(n));

// تنظیمات کوچک این ماژول در save.data.show (همیشه با احتیاط خوانده می‌شود)
export function showStore(save) {
  const d = save.data;
  if (!d.show || typeof d.show !== 'object' || Array.isArray(d.show)) d.show = {};
  return d.show;
}

// رنگ hex → شیء THREE.Color (فضای خطی)
const _c = new THREE.Color();
export function linColor(hex, mul = 1, out = new THREE.Color()) {
  return out.set(hex).multiplyScalar(mul);
}
// ترکیب دو رنگ CSS → رنگ CSS (برای بوم)
export function mixCss(a, b, t) {
  _c.set(a);
  const r = _c.r, g = _c.g, bl = _c.b;
  _c.set(b);
  _c.setRGB(r + (_c.r - r) * t, g + (_c.g - g) * t, bl + (_c.b - bl) * t);
  return '#' + _c.getHexString();
}
// رنگ ساختگی رأس‌ها برای ادغام چند هندسه با یک ماده (یک فراخوان رسم)
export function paint(geo, color) {
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = color.r; a[i * 3 + 1] = color.g; a[i * 3 + 2] = color.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
// مستطیل گرد روی بوم
export function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
