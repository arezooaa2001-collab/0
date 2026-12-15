// BigInt helpers for the absurd economy
import { fa } from './util.js';

export const UNITS = [
  [3, 'هزار'], [6, 'میلیون'], [9, 'میلیارد'], [12, 'تریلیون'], [15, 'کوادریلیون'], [18, 'کوینتیلیون'],
  [21, 'سکستیلیون'], [24, 'سپتیلیون'], [27, 'اکتیلیون'], [30, 'نانیلیون'], [33, 'دسیلیون'],
  [36, 'قابلمه‌لیون'], [42, 'جادولیون'], [48, 'هفت‌آسمان‌لیون'], [57, 'کهکشان‌لیون'], [66, 'بی‌منطق‌لیون'],
  [78, 'نوراسیون'], [90, 'هندوانه‌لیون'], [100, 'گوگول'], [120, 'گوگول‌قابلمه'],
];
export const P10 = n => 10n ** BigInt(n);
export const B = v => typeof v === 'bigint' ? v : BigInt(typeof v === 'number' ? Math.floor(v) : String(v).split('.')[0] || '0');

/** parse "1e15", "2.5e9", "۳ میلیارد", "12" into BigInt */
export function parseBig(str) {
  let s = String(str).trim().replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٫]/g, '.').replace(/[٬,\s]/g, ' ').trim();
  if (!s) return 0n;
  if (/^(∞|بی‌نهایت|بینهایت|نامحدود)$/.test(s)) return P10(150);
  for (const [e, name] of [...UNITS].reverse()) {
    if (s.includes(name)) { const num = parseFloat(s.replace(name, '').replace(/\s/g, '')) || 1; return mulFloat(P10(e), num); }
  }
  s = s.replace(/\s/g, '');
  const m = s.match(/^([0-9.]+)(?:e\+?([0-9]+))?$/i);
  if (!m) return 0n;
  const exp = m[2] ? parseInt(m[2]) : 0;
  return mulFloat(P10(exp), parseFloat(m[1]) || 0);
}
export function mulFloat(big, f) {
  if (f === 0) return 0n;
  const scale = 1000000;
  return big * BigInt(Math.round(f * scale)) / BigInt(scale);
}
export function digits(b) { return b < 0n ? (-b).toString().length : b.toString().length; }

/** Persian human-readable money */
export function fmt(b, infinite = false) {
  if (infinite) return '∞ نامحدود';
  b = B(b);
  const neg = b < 0n; if (neg) b = -b;
  const d = digits(b);
  let out;
  if (d <= 3) out = b.toString();
  else if (d > 140) { const s = b.toString(); out = s[0] + '.' + s.slice(1, 3) + '×۱۰^' + (d - 1); }
  else {
    let unit = UNITS[0];
    for (const u of UNITS) if (d - 1 >= u[0]) unit = u;
    const e = unit[0];
    const s = b.toString();
    const intLen = d - e;
    if (intLen > 6) { // too many digits for the unit, add multiplier
      out = s.slice(0, 3)[0] + '.' + s.slice(1, 3) + '×۱۰^' + (d - 1 - e) + ' ' + unit[1];
    } else {
      const intPart = s.slice(0, intLen);
      const frac = s.slice(intLen, intLen + (intLen >= 3 ? 1 : 2)).replace(/0+$/, '');
      out = intPart + (frac ? '.' + frac : '') + ' ' + unit[1];
    }
  }
  return (neg ? '-' : '') + fa(out);
}
export const fmtCoins = (b, inf) => fmt(b, inf) + (inf ? '' : ' سکه');
