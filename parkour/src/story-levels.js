// مراحل داستان به شکل گزینه‌های سازنده (بدون DOM تا در Node هم آزمون شود)
// هر فصل: پنج مرحله (li = ۰…۴) و رویارویی پایانی (li = BOSS)؛ مسیرها با بذر ثابت ساخته می‌شوند تا همیشه همان باشند.
import { THEMES } from './config.js';
import { generateValidLevel } from './solver.js';
import { hashInts } from './util.js';
import { STORY_CHAPTERS } from './story-data.js';

export const BOSS = 5;
export const LEVELS_PER_CHAPTER = BOSS + 1;
const THEME_BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t]));
// تعداد بخش‌های پایهٔ سازنده برای این شمارهٔ مرحله (همان فرمول level.js) تا lengthMul دقیقاً به segs برسد
const baseSegs = (level) => Math.min(36, 7 + Math.floor(level * 0.22) + (level > 200 ? 3 : 0));
export const levelKey = (ci, li) => `${STORY_CHAPTERS[ci].id}:${li}`;

// تعریف یک مرحله: { level, mode, salt, name, boss, opts } — opts همان گزینه‌های generateLevel است
export function storyLevelDef(ci, li) {
  const ch = STORY_CHAPTERS[ci];
  const boss = li === BOSS ? ch.boss : null;
  const d = boss ? { name: boss.name, mode: 'forward', level: boss.level, segs: boss.segs, bias: boss.bias } : ch.levels[li];
  return {
    level: d.level, mode: d.mode, name: d.name, boss,
    salt: hashInts(ci + 1, li + 1, 0x570e),
    opts: {
      theme: THEME_BY_ID[ch.themeId], bias: d.bias, lengthMul: d.segs / baseSegs(d.level),
      noBoss: true, abilities: { grapple: false },
    },
  };
}
// ساخت مرحله با حل‌کننده؛ flags = پرچم‌های آزمایشگاه بازیکن (حرکت‌ها، میان‌بر، قدرتی)
export function makeStoryLevel(ci, li, flags) {
  const def = storyLevelDef(ci, li);
  const L = generateValidLevel(def.level, def.mode, def.salt, { ...def.opts, flags: { ...flags, boss: true } });
  if (def.boss) L.boss = { type: def.boss.type, look: def.boss.look, name: def.boss.name, icon: def.boss.icon };
  L.storyName = def.name;
  return L;
}
