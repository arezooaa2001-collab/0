// Second pack of «سرگرمی‌ها» (balloon, horses, whales, storm hazards, pearls, campfire, shanty, wakeboard): the parts are hosted by the Fun system like the first pack (same lifecycle hooks:
// plan, init, reset, load, save, onStart, update, markers, abort for parts that take over the controls).
// Each part keeps its save data under state.fun.more.<key> (see more-data.js).
import { installMoreData, fixMore, MORE_WHEN_KEYS } from './more-data.js';
import { Balloon } from './balloon.js';
import { Horses } from './horse.js';
import { Whales } from './whales.js';
import { Hazards } from './hazards.js';
import { Pearls } from './pearls.js';
import { Campfire } from './campfire.js';
import { Shanty } from './shanty.js';
import { Wakeboard } from './wakeboard.js';

installMoreData();

export const MORE_PARTS = [Balloon, Horses, Whales, Hazards, Pearls, Campfire, Shanty, Wakeboard];
export { MORE_WHEN_KEYS };

export function fixMoreState(S) { if (S.fun) S.fun.more = fixMore(S.fun.more); }
