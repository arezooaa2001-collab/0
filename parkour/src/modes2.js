// حالت‌های ۵.۰ در مرکز حالت‌ها (🏁): «🧱 شهر ناپدیدشونده»، «🧟 فرار از زامبی‌ها» و «🎯 حالت تمرین».
// هر سه با game.modes.register ثبت می‌شوند. شروع حالت‌های این فایل از begin خودش می‌گذرد تا هر حالت گزینه‌های
// ساخت مسیرش (makeL، only، theme، salt، tutorial، …) را به startLevel بدهد؛ بقیهٔ چرخه (prepare/frame/finishing/
// results/cleanup) همان قلاب‌های modes.js است. برای جلوه‌هایی که در همهٔ وضعیت‌ها (شمارش، نتایج) زنده‌اند،
// قلاب اختیاری visual(dt, realDt, state) هم صدا زده می‌شود.
import { vanishMode } from './modes2-vanish.js';
import { zombieMode } from './modes2-horde.js';
import { practiceMode, PracticePicker } from './modes2-practice.js';
import { fa, formatTime } from './util.js';

const CSS = `
#ui > .m2-vig{position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at 50% 45%,rgba(120,0,10,0) 42%,rgba(150,0,18,.55) 78%,rgba(110,0,10,.92) 100%)}
.m2-tools{position:absolute;z-index:5;top:calc(max(12px,env(safe-area-inset-top)) + 58px);left:max(16px,env(safe-area-inset-left));display:flex;gap:6px;direction:rtl}
.m2-tools .btn{min-height:44px;min-width:44px;padding:6px 12px;font-size:14px;border-radius:999px;background:rgba(10,8,24,.72);border:1px solid rgba(255,255,255,.16);color:#fff}
.m2-tools .btn.on{background:linear-gradient(135deg,#3d7bff,#3de1ff);color:#04121a;border-color:#fff}
body.m2-practice .hud-coins,body.m2-practice .hud-rank,body.m2-practice #hudTime,body.m2-practice #medalTarget{display:none!important}
body.m2-solo .hud-rank{display:none!important}
body.m2-practice.touch .hint{top:118px}
body.m2-practice #toasts{top:118px}
@media (min-width:561px){body.m2-run .modes-hud{top:calc(env(safe-area-inset-top) + 20px + 62px * max(1,var(--a11y-ts,1)))}body.m2-run #toasts{top:calc(env(safe-area-inset-top) + 54px + 62px * max(1,var(--a11y-ts,1)))}}
.m2-sec{margin:14px 0 6px;font-size:15px}
.m2-drills{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px}
.m2-drill{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:78px;padding:8px 6px;border-radius:14px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);color:#fff;font:inherit;font-size:13px;line-height:1.4;cursor:pointer;text-align:center}
.m2-drill .ic{font-size:26px;line-height:1}
.m2-drill span,.m2-sum b,body.m2-practice .hud-level b{text-transform:capitalize}
.m2-drill.locked{opacity:.5}
.m2-drill:active{transform:scale(.97)}
.m2-lv{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;margin:6px 0}
.m2-lv input[type=range]{flex:1;min-width:150px;max-width:340px;accent-color:#ffc93d}
.m2-lv b{min-width:64px;text-align:center;font-size:18px}
.m2-sum{display:grid;gap:6px;margin:8px 0;font-size:14px;line-height:1.8;text-align:center}
`;

export const DEFS = {
  vanish: {
    name: 'شهر ناپدیدشونده', icon: '🧱', unlockStars: 15, lengthMul: 1,
    desc: 'سکوهای شهر چند لحظه بعد از فرودت می‌لرزند، ترک می‌خورند و می‌ریزند! معطل نکن. فقط سکوهای آبیِ نورانی محکم‌اند. ۳ جان داری؛ رکورد زمانت را بشکن.',
  },
  zombie: {
    name: 'فرار از زامبی‌ها', icon: '🧟', unlockStars: 18, lengthMul: 0.9,
    desc: 'گروهی از زامبی‌های لنگان در شهر ویران دنبالت می‌کنند. تا بالگرد نجات بدو و نگذار بگیرندت! رقیب‌های کند هم گیر می‌افتند.',
  },
  practice: {
    name: 'حالت تمرین', icon: '🎯', unlockStars: 0,
    desc: 'هر حرکت را جدا تمرین کن یا هر مرحلهٔ بازشده را بی‌دغدغه برو: بدون رقیب و زمان، با برگشت فوری به آخرین سکو و حرکت آهسته. سکه و رکوردی ثبت نمی‌شود.',
  },
};
const FACTORY = { vanish: vanishMode, zombie: zombieMode, practice: practiceMode };

export function install(game) {
  const modes = game.modes;
  if (!modes || modes.m2) return;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  for (const id of Object.keys(FACTORY)) modes.register(id, DEFS[id], (g, opts, m) => FACTORY[id](g, opts, m));
  const picker = new PracticePicker(game, modes);
  modes.m2 = { picker, DEFS };

  // شروع: هر حالت launch() دارد که مرحله و گزینه‌های ساخت مسیر را می‌دهد
  const begin0 = modes.begin.bind(modes);
  modes.begin = (id, opts = {}) => {
    if (!FACTORY[id]) return begin0(id, opts);
    modes.stop();
    const def = modes.defs[id];
    const M = (modes.cur = modes.makeMode(id, opts));
    M.id = id;
    const { level, extra } = M.launch();
    Object.assign(extra, { kind: id, noProgress: true, noBoss: true });
    if (!extra.modeLabel) extra.modeLabel = `${def.icon} ${def.name}`;
    extra.next = M.next ? () => M.next() : null;
    M.level = level;
    M.extra = extra;
    game.startLevel(level, extra);
  };
  const open0 = modes.open.bind(modes);
  modes.open = (id) => (id === 'practice' ? picker.open() : open0(id));
  // کارت‌ها: رکورد شهر ناپدیدشونده، تعداد فرارها و توضیح تمرین
  const build0 = modes.build.bind(modes);
  modes.build = () => {
    build0();
    const cards = modes.body.querySelectorAll('.modes-card');
    const st2 = game.save.data.stats2 || {};
    modes.order.forEach((id, i) => {
      const card = cards[i];
      if (!card || !FACTORY[id] || !modes.isUnlocked(id)) return;
      const meta = card.querySelector('.meta');
      const btn = card.querySelector('.btn');
      if (id === 'vanish' && meta) meta.textContent = `🏅 برد: ${fa(st2.vanishWins || 0)}${st2.vanishBest ? ` · ⏱️ رکورد: ${formatTime(st2.vanishBest)}` : ''}`;
      if (id === 'zombie' && meta) meta.textContent = `🚁 فرار موفق: ${fa(st2.zombieWins || 0)}`;
      if (id === 'practice') {
        if (meta) meta.textContent = '🧘 بدون سکه، رکورد و فشار زمان';
        if (btn) btn.textContent = 'انتخاب تمرین';
      }
    });
  };
  // جلوه‌های زنده در همهٔ وضعیت‌ها (گروه زامبی‌ها در نتایج، درخشش سکوهای امن، نوار ابزار تمرین)
  let run = false;
  game.on('frame', (dt, realDt, state) => {
    const M = modes.cur;
    const mine = !!(M && FACTORY[M.id]);
    if (mine !== run) document.body.classList.toggle('m2-run', (run = mine));
    if (mine && M.visual) M.visual(dt, realDt, state);
  });
}
