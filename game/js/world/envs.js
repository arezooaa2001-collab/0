// The twenty worlds, in the order the menu shows them.
import { island, jurassic, lut, arctic, volcano } from './env/a.js';
import { city, ruins, moon, mars, deep } from './env/b.js';
import { skyisles, alpine, prairie, swamp, cave } from './env/c.js';
import { castle, pirate, alien, sakura, persepolis } from './env/d.js';

export const ENVS = [island, jurassic, lut, arctic, volcano, city, ruins, moon, mars, deep, skyisles, alpine, prairie, swamp, cave, castle, pirate, alien, sakura, persepolis];
export const envById = id => ENVS.find(e => e.id === id) ?? null;
