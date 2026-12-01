// آزمون «کد مسیر»: رفت‌وبرگشت نسخهٔ ۲ (با پرچم مانع‌های تازه) و خواندن کدهای قدیمی نسخهٔ ۱
import { encodeCourse, decodeCourse, decodeTrial, encodeTrial } from '../src/codes.js';
let bad = 0;
for (let i = 0; i < 3000; i++) {
  const c = { level: 1 + Math.floor(Math.random() * 1000), mode: ['forward', 'down', 'up'][i % 3], salt: (Math.random() * 2 ** 32) >>> 0, grapple: i % 2 === 0, flags: { moves: i % 3 !== 0, shortcuts: i % 5 !== 0, powerups: true, boss: i % 7 !== 0, mechanics: i % 4 !== 0 } };
  const d = decodeCourse(encodeCourse(c));
  if (!d || d.level !== c.level || d.mode !== c.mode || d.salt !== c.salt || d.grapple !== c.grapple || ['moves', 'shortcuts', 'powerups', 'boss', 'mechanics'].some((k) => d.flags[k] !== c.flags[k])) bad++;
}
// یک کد نسخهٔ ۱ (ساخته‌شده با قالب قدیمی) باید همچنان خوانده شود و مانع‌های تازه را خاموش کند
const old = '64QF-0XDW-T58D';
const o = decodeCourse(old);
const okOld = o && o.level === 152 && o.mode === 'up' && o.salt === 123456789 && o.flags.mechanics === false;
const tr = decodeTrial(encodeTrial({ level: 5, mode: 'forward', salt: 9 }, 3, 12));
const okTrial = tr && tr.trialFrom === 3 && tr.trialTo === 12;
const okBad = decodeCourse('ZZZZ-ZZZZ-ZZZZ') === null && decodeCourse('') === null;
console.log(`v2 round-trip mismatches=${bad} old-v1=${okOld} trial=${okTrial} rejects=${okBad}`);
process.exit(!bad && okOld && okTrial && okBad ? 0 : 1);
