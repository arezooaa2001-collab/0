// نمایش و جلوه (۴.۰): بازی بزرگ‌تر و پرزرق‌وبرق‌تر به نظر برسد
// - سکوی قهرمانی بعد از مسابقه (show-podium.js، آزمایشگاه: podium)
// - نقشهٔ سفر در صفحهٔ «🗺️ مراحل» (show-map.js)
// - تماشاچی‌های خط پایان (show-crowd.js، آزمایشگاه: crowd)
// - نقشهٔ کوچک مسیر در HUD (show-minimap.js، آزمایشگاه: minimap)
// - کارت معرفی رقبا در پرواز آغاز مسابقه (show-intro.js)
// API: game.show = { podium, crowd, minimap, map, intro }
import { Podium, PODIUM_CSS } from './show-podium.js';
import { Crowd } from './show-crowd.js';
import { Minimap, MINIMAP_CSS } from './show-minimap.js';
import { WorldMap, MAP_CSS } from './show-map.js';
import { IntroCards, INTRO_CSS } from './show-intro.js';

export function install(game) {
  const st = document.createElement('style');
  st.textContent = PODIUM_CSS + MINIMAP_CSS + MAP_CSS + INTRO_CSS;
  document.head.appendChild(st);
  const show = (game.show = {
    podium: new Podium(game),
    crowd: new Crowd(game),
    minimap: new Minimap(game),
    map: new WorldMap(game),
    intro: new IntroCards(game),
  });
  // در بازپخش، عکاسی و صحنهٔ داستان (game.overlay) رویداد frame نمی‌آید ولی ذرات هنوز هر فریم به‌روز می‌شوند:
  // تماشاچی‌ها همان‌جا زنده می‌مانند و سکو فقط در بازپخش مسابقه پنهان می‌شود
  const pu = game.particles.update;
  let over = false;
  game.particles.update = (dt) => {
    pu.call(game.particles, dt);
    const ov = !!game.overlay;
    if (ov || ov !== over) show.podium.overlayTick();
    over = ov;
    if (ov) show.crowd.tick(dt);
  };
}
