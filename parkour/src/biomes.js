// زیست‌بوم‌ها و «شب و نئون» (۵.۰)
// - سه محیط تازه در config.js (ruins، skycastle، planets) با مناظر biomes-scenery.js، موسیقی audio.js و نقش نقشهٔ سفر.
// - «زمان روز» در «تنظیمات ← نور» (save.s.timeOfDay): خودکار (ساعت واقعی، ۱۹ تا ۶ شب)، همیشه روز، همیشه شب، چرخه.
//   شب = نسخهٔ شبانهٔ هر محیط + لبه‌های نئونی، چراغ‌ها، پنجره‌های روشن و درخشش بیشتر (biomes-night.js).
//   چرخه = از شروع مسابقه، روز ← غروب ← شب در طول زمان سازندهٔ مسیر.
// ردیف تنظیم با پوشاندن ui.buildSettings اضافه می‌شود (مثل show-map که ui.buildLevels را می‌پوشاند).
import { THEMES } from './config.js';
import { clamp } from './util.js';
import { TOD_MODES, TOD_LABELS, todSetting, resolveTod, DayCycle, setNeon } from './biomes-night.js';

export const BIOME_IDS = ['ruins', 'skycastle', 'planets'];

export function install(game) {
  const save = game.save, world = game.world, ui = game.ui;
  world.timeOfDay = (theme) => resolveTod(todSetting(save), theme);

  // چرخهٔ روز ← غروب ← شب: طولش ۸۰٪ زمان سازندهٔ مسیر (۲۰ تا ۱۵۰ ثانیه)
  const startCycle = (opts = {}) => {
    const dev = (game.L && game.L.devTime) || 60;
    world.cycle = new DayCycle(world, { delay: opts.delay ?? 2, dur: opts.dur ?? clamp(dev * 0.8, 20, 150) });
    return world.cycle;
  };
  game.on('raceStart', () => {
    if (world.tod === 'cycle' && !game.tutorial) startCycle();
  });
  game.on('frame', (dt) => {
    const cy = world.cycle;
    if (!cy || !cy.update(dt)) return;
    setNeon(game.course, cy.neon);
    if (game.bloom) {
      game.bloom.strength = world.bloom[0];
      game.bloom.threshold = world.bloom[2];
    }
  });

  // یک بار، اولین شب خودکار: خبر بده که حالت شب از کجا عوض می‌شود
  game.on('levelLoaded', (L, showcase) => {
    if (showcase) return;
    const d = (save.data.biomes = save.data.biomes || {});
    if (d.nightTip || world.tod !== 'night' || todSetting(save) !== 'auto') return;
    d.nightTip = 1;
    save.save();
    setTimeout(() => ui.toast('🌙 شب شده؛ مسیرها نئونی و چراغانی شدند! (تنظیمات ← نور ← زمان روز)', 'gold'), 1500);
  });

  // ردیف «زمان روز» بالای زبانهٔ «نور» تنظیمات
  const build = ui.buildSettings.bind(ui);
  ui.buildSettings = () => {
    build();
    if (ui.setTab === 'light') addRow();
  };
  function addRow() {
    const body = document.getElementById('setBody');
    if (!body) return;
    const sel = document.createElement('select');
    sel.id = 'biomesTod';
    sel.innerHTML = TOD_MODES.map((m) => `<option value="${m}">${TOD_LABELS[m]}</option>`).join('');
    sel.value = todSetting(save);
    sel.onchange = () => setTimeOfDay(sel.value);
    const row = ui.row('🌙 زمان روز', 'خودکار: بین ساعت ۱۹ و ۶ همهٔ محیط‌ها شب و نئونی‌اند. چرخه: وسط مسابقه، روز کم‌کم غروب و بعد شب می‌شود.', sel);
    row.classList.add('biomes-tod');
    const note = body.querySelector('.note');
    body.insertBefore(row, note ? note.nextSibling : body.firstChild);
  }
  function setTimeOfDay(mode) {
    if (!TOD_MODES.includes(mode)) return;
    save.s.timeOfDay = mode;
    save.save();
    ui.click();
    if (game.L && game.course) game.applyLook(true);
  }

  game.biomes = {
    ids: BIOME_IDS,
    theme: (id) => THEMES.find((t) => t.id === id) || null,
    timeOfDay: () => todSetting(save),
    setTimeOfDay,
    // حالت مؤثر مرحلهٔ فعلی: 'day' | 'night' | 'cycle'، و شدت نئون فعلی (۰ تا ۱)
    tod: () => world.tod || 'day',
    neon: () => world.neon || 0,
    startCycle,
  };
}
