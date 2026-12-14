// Entry: loading screen → Game (all systems, UI, models, world layout) → title menu.
import { Game } from './game/game.js';
import { Combat } from './game/combat.js';
import { Treasure } from './game/treasure.js';
import { Fishing } from './game/fishing.js';
import { Progress } from './game/progress.js';
import { Quests } from './game/quests.js';
import { Photo } from './game/photo.js';
import { Npcs } from './game/npcs.js';
import { Wildlife } from './game/wildlife.js';
import { Pets } from './game/pets.js';
import { Crew } from './game/crew.js';
import { Bosses } from './game/bosses.js';
import { InteriorManager } from './game/interiorsys.js';
import { TownLife } from './game/townlife.js';
import { People } from './game/people.js';
import { SeaTraffic } from './game/seatraffic.js';
import { Fun } from './game/fun/index.js';
import { Ambient } from './fx/ambient.js';
import { HUD } from './ui/hud.js';
import { MapView, worldCanvas } from './ui/map.js';
import { Dialog } from './ui/dialog.js';
import { Menus } from './ui/menus.js';
import * as Animals from './models/animals.js';
import * as Props from './models/props.js';
import { planWorld, setupWorld, decorate } from './world/decor.js';
import { buildInterior } from './world/interiors.js';
import { TIPS } from './world/data.js';

const $ = (id) => document.getElementById(id);
const tick = () => new Promise((r) => setTimeout(r, 0));
const fill = $('loadFill'), boat = $('loadShip'), text = $('loadText'), tip = $('loadTip');
if (tip) tip.textContent = '💡 ' + TIPS[Math.floor(Math.random() * TIPS.length)];
const progress = (p, label) => { const v = Math.round(Math.min(1, p) * 100); if (fill) fill.style.width = v + '%'; if (boat) boat.style.right = v + '%'; if (text && label) text.textContent = label; };

const game = new Game({
  // order matters a little: npcs before quests/wildlife (placement), interiors last
  systems: [Npcs, TownLife, People, SeaTraffic, Combat, Treasure, Fishing, Progress, Quests, Photo, Wildlife, Pets, Crew, Bosses, InteriorManager, Fun, Ambient],
  ui: { HUD, MapView, Dialog, Menus },
  planWorld, setupWorld, decorate, buildInterior,
  props: Props, animals: Animals,
});

(async () => {
  try {
    await game.init(progress);
    progress(0.97, 'کشیدن نقشه‌ی گنج...'); await tick();
    try { worldCanvas(game.terrain); } catch (e) { console.warn('map', e); }
    progress(1, 'آماده‌ی دریانوردی! ⚓'); await tick();
    game.ui.menus?.open('title');
    game.start();
    const L = $('loading'); if (L) { L.classList.add('fade'); setTimeout(() => L.remove(), 900); }
    window.__ready = true;
  } catch (e) {
    console.error(e);
    if (text) text.textContent = 'خطا در بارگذاری: ' + (e && e.message ? e.message : e);
    window.__ready = true; window.__error = String(e && e.stack || e);
  }
})();
