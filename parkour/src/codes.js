// کدهای متنی: «کد مسیر» کوتاه، کدهای بزرگ‌تر (روح، مرحلهٔ ساخته‌شده) و ابزار کپی/اشتراک/ذخیره
// کد مسیر = همان ورودی‌های سازندهٔ مرحله؛ سازنده قطعی است پس دوستت دقیقاً همان مسیر را می‌گیرد.

const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // کراکفورد (بدون I L O U)
const MODES = ['forward', 'down', 'up'];
const FLAG_KEYS = ['moves', 'shortcuts', 'powerups', 'boss'];

function crc8(str) {
  let c = 0x5a;
  for (let i = 0; i < str.length; i++) {
    c ^= str.charCodeAt(i);
    for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff;
  }
  return c;
}

// {level, mode, salt, grapple, flags} -> "K7Q2-9XMP-4TZ"
export function encodeCourse(c) {
  const mode = Math.max(0, MODES.indexOf(c.mode || 'forward'));
  const level = Math.max(1, Math.min(1000, c.level | 0));
  let fl = 0;
  FLAG_KEYS.forEach((k, i) => { if (!c.flags || c.flags[k] !== false) fl |= 1 << i; });
  const hi = (1 << 17) | (mode << 15) | ((level - 1) << 5) | ((c.grapple ? 1 : 0) << 4) | fl; // ۲۰ بیت
  const lo = c.salt >>> 0; // ۳۲ بیت
  // ۵۲ بیت -> ۱۱ نویسه + ۱ نویسهٔ کنترل (۵ بیت)
  const bits = [];
  for (let i = 19; i >= 0; i--) bits.push((hi >>> i) & 1);
  for (let i = 31; i >= 0; i--) bits.push((lo >>> i) & 1);
  while (bits.length % 5) bits.push(0);
  let s = '';
  for (let i = 0; i < bits.length; i += 5) s += B32[(bits[i] << 4) | (bits[i + 1] << 3) | (bits[i + 2] << 2) | (bits[i + 3] << 1) | bits[i + 4]];
  s += B32[crc8(s) & 31];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹', AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function normalizeCode(str) {
  let s = String(str || '').trim().toUpperCase();
  s = s.replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d))).replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
  s = s.replace(/^OUJ[-:\s]*/, '').replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return s;
}

export function decodeCourse(str) {
  const s = normalizeCode(str).split('~')[0];
  if (s.length !== 12) return null;
  const body = s.slice(0, 11);
  if (B32[crc8(body) & 31] !== s[11]) return null;
  const bits = [];
  for (const ch of body) {
    const v = B32.indexOf(ch);
    if (v < 0) return null;
    for (let i = 4; i >= 0; i--) bits.push((v >>> i) & 1);
  }
  let hi = 0, lo = 0;
  for (let i = 0; i < 20; i++) hi = (hi << 1) | bits[i];
  for (let i = 20; i < 52; i++) lo = ((lo << 1) | bits[i]) >>> 0;
  if ((hi >>> 17) !== 1) return null;
  const mode = MODES[(hi >>> 15) & 3];
  if (!mode) return null;
  const level = ((hi >>> 5) & 1023) + 1;
  const flags = {};
  FLAG_KEYS.forEach((k, i) => (flags[k] = !!(hi & (1 << i))));
  return { level, mode, salt: lo >>> 0, grapple: !!(hi & 16), flags };
}

// بخش اختیاری «مسابقهٔ زمانی سفارشی»: کد~شروع-پایان (ترتیب سکوها)
export function encodeTrial(course, from, to) {
  return `${encodeCourse(course)}~${from}-${to}`;
}
export function decodeTrial(str) {
  const c = decodeCourse(str);
  if (!c) return null;
  const m = /~(\d+)-(\d+)/.exec(String(str));
  if (m) { c.trialFrom = +m[1]; c.trialTo = +m[2]; }
  return c;
}

// ---------- کدهای بزرگ: پیشوند + base64url(JSON فشرده‌شده) ----------
function b64urlFromBytes(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function bytesFromB64url(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function deflate(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  const cs = new CompressionStream('deflate-raw');
  const buf = await new Response(new Blob([bytes]).stream().pipeThrough(cs)).arrayBuffer();
  return new Uint8Array(buf);
}
async function inflate(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(buf);
}
// prefix مثل 'OUJG' (روح) یا 'OUJL' (مرحلهٔ ساخته‌شده)
export async function packData(prefix, obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  let z = null;
  try { z = await deflate(raw); } catch (e) { z = null; }
  return z && z.length < raw.length ? `${prefix}Z:${b64urlFromBytes(z)}` : `${prefix}J:${b64urlFromBytes(raw)}`;
}
export async function unpackData(prefix, str) {
  const s = String(str || '').trim().replace(/\s+/g, '');
  const m = new RegExp(`^${prefix}([ZJ]):(.+)$`).exec(s);
  if (!m) return null;
  try {
    let bytes = bytesFromB64url(m[2]);
    if (m[1] === 'Z') bytes = await inflate(bytes);
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    return null;
  }
}

// ---------- کپی، اشتراک، ذخیرهٔ فایل ----------
export async function copyText(text) {
  try {
    const AB = window.AndroidBridge;
    if (AB && AB.copyText && AB.copyText(text)) return true;
  } catch (e) { /* ادامه */ }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) { /* ادامه */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}
export async function shareText(text) {
  try {
    const AB = window.AndroidBridge;
    if (AB && AB.shareText && AB.shareText(text)) return true;
  } catch (e) { /* ادامه */ }
  try {
    if (navigator.share) { await navigator.share({ text }); return true; }
  } catch (e) { /* ادامه */ }
  return copyText(text);
}
// ذخیرهٔ تصویر یا فایل: اندروید ← قابلیت downloads در Claude ← لینک دانلود مرورگر
export async function saveDataUrl(dataUrl, fileName) {
  try {
    const AB = window.AndroidBridge;
    if (AB && AB.saveImage && AB.saveImage(dataUrl, fileName)) return 'android';
  } catch (e) { /* ادامه */ }
  try {
    if (window.claude && window.claude.use) {
      const dl = await Promise.race([window.claude.use('downloads'), new Promise((r) => setTimeout(() => r(null), 1500))]);
      if (dl) {
        const blob = await (await fetch(dataUrl)).blob();
        await dl.save({ filename: fileName, data: blob });
        return 'claude';
      }
    }
  } catch (e) { /* ادامه */ }
  try {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return 'browser';
  } catch (e) {
    return null;
  }
}
