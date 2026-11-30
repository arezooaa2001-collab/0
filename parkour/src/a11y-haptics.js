// الگوهای لرزش: برای هر رویداد یک الگوی جدا (پرش، پرش دوبل، فرود سخت، ضربه، پرچم، پایان، فرود عالی)
// و شدت «خاموش / ملایم / قوی». game.haptic با یک نسخهٔ هماهنگ جایگزین می‌شود:
// - همهٔ درخواست‌های یک لحظه (یک فریم) با هم ادغام می‌شوند و الگوی این ماژول بر لرزش‌های قدیمیِ کد اولویت دارد،
//   پس فرود سخت یا پرش دوبل دو بار نمی‌لرزد؛
// - الگوی مهم‌تر (پایان، ضربه) تا تمام نشده با لرزش کوچک قطع نمی‌شود.
// قالب الگو مثل navigator.vibrate است: [لرزش، مکث، لرزش، …] به میلی‌ثانیه. برای اندروید به قالب
// AndroidBridge.vibratePattern («مکث,لرزش:شدت,…») تبدیل می‌شود و شدت (۱..۲۵۵) هم فرستاده می‌شود.

// [الگو، اهمیت]
export const HAPTIC_PATTERNS = {
  jump: [[9], 1],
  wallJump: [[7], 1],
  doubleJump: [[10, 45, 10], 1],
  wallrun: [[6], 1],
  land: [[28, 30, 10], 2],
  hardLand: [[55, 25, 30], 2],
  roll: [[12, 40, 12], 1],
  bounce: [[10, 20, 22, 20, 40], 2],
  grapple: [[14], 1],
  dash: [[24], 1],
  shield: [[30, 30, 30], 3],
  overdrive: [[16, 40, 16, 40, 16], 2],
  trickPerfect: [[12, 30, 12, 30, 45], 2],
  trickBad: [[50], 2],
  knock: [[80, 35, 90], 4],
  zap: [[40, 20, 40, 20, 70], 4],
  checkpoint: [[20, 70, 20, 70, 50], 3],
  finish: [[40, 60, 40, 60, 140], 5],
  win: [[30, 50, 30, 50, 30, 50, 60, 90, 160], 5],
  test: [[30, 50, 30, 50, 60, 90, 120], 5],
};
// شدت: ضریب مدت لرزش و دامنهٔ موتور (اندروید)
const LEVELS = { light: { k: 0.55, amp: 90 }, strong: { k: 1, amp: 255 } };

export function installHaptics(game) {
  const s = game.save.s;
  if (s.hapticLevel !== 'light' && s.hapticLevel !== 'strong') s.hapticLevel = 'strong';
  let queued = null, queuedPri = -1, scheduled = false, busyUntil = 0, busyPri = 0;

  const level = () => (s.haptics === false ? 'off' : s.hapticLevel === 'light' ? 'light' : 'strong');
  const vibrate = (pattern) => {
    const L = LEVELS[level()];
    if (!L) return;
    const p = pattern.map((v, i) => (i % 2 ? v : v > 0 ? Math.max(5, Math.round(v * L.k)) : 0));
    try {
      const AB = window.AndroidBridge;
      if (AB && AB.vibratePattern) {
        // اندروید با مکث شروع می‌شود
        const a = p[0] === 0 ? p.slice(1) : [0, ...p];
        AB.vibratePattern(a.map((v, i) => (i % 2 ? `${v}:${L.amp}` : String(v))).join(','));
      } else if (AB && AB.vibrate) AB.vibrate(p.reduce((t, v, i) => (i % 2 ? t : t + v), 0));
      else if (navigator.vibrate) navigator.vibrate(p);
    } catch (e) { /* بدون لرزش */ }
  };
  const flush = () => {
    scheduled = false;
    const q = queued, pri = queuedPri;
    queued = null;
    queuedPri = -1;
    if (!q) return;
    const now = performance.now();
    // الگوی مهم‌تری هنوز در حال پخش است
    if (now < busyUntil && pri < busyPri) return;
    busyUntil = now + q.reduce((t, v) => t + v, 0);
    busyPri = pri;
    vibrate(q);
  };
  const request = (pattern, pri) => {
    if (level() === 'off' || !pattern || !pattern.length) return;
    if (pri >= queuedPri) { queued = pattern; queuedPri = pri; }
    if (!scheduled) { scheduled = true; queueMicrotask(flush); }
  };
  const play = (name) => { const e = HAPTIC_PATTERNS[name]; if (e) request(e[0], e[1] + 0.5); };

  // درخواست‌های قدیمی کد (عدد یا آرایه) با اهمیت پایین و همان قالب navigator.vibrate
  game.haptic = (ms) => request(Array.isArray(ms) ? ms : [ms], 0);

  game.on('player', (name, a, b) => {
    switch (name) {
      case 'onJump': play(a === 'double' ? 'doubleJump' : a === 'wall' ? 'wallJump' : 'jump'); break;
      case 'onWallrun': play('wallrun'); break;
      case 'onLand': if (a > 16) play('land'); break;
      case 'onHardLand': play('hardLand'); break;
      case 'onRoll': play('roll'); break;
      case 'onBounce': play('bounce'); break;
      case 'onGrapple': play('grapple'); break;
      case 'onDash': play('dash'); break;
      case 'onShield': play('shield'); break;
      case 'onOverdrive': play('overdrive'); break;
      case 'onTrickLand': play(a ? 'trickPerfect' : 'trickBad'); break;
      case 'onKnock': play('knock'); break;
      case 'onZap': play('zap'); break;
      default:
    }
  });
  game.on('checkpoint', () => play('checkpoint'));
  game.on('finish', (ctx) => play(ctx && ctx.win ? 'win' : 'finish'));
  return { play, level };
}
