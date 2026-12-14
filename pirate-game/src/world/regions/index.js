// Registry of add-on region modules, keyed by island `type`. One file per region in this folder.
//
// A region module may export (all optional):
//   biome    { sand, wet, grass, grass2, rock, under, snow? }  terrain colours (see BIOMES in ../terrain.js)
//   veg      [[kind, count, where, [minScale, maxScale], opts?], ...]  instanced vegetation table (see T in ../decor.js)
//   shape(isl, c) -> height   custom height field; c = { t, th, x, z, ln, lzn, N, land(t, H), under(t), smoothstep, clamp, lerp }
//                             (t = normalized radius: 0 centre, 1 shoreline; return under(t) for t >= 1 unless you want reefs)
//   plan(c)        before terrain precompute: c = { isl, islands, terrain, I, H(x,z), zone(x,z,r,y,fall), path(x1,z1,x2,z2,w), L(key,obj), dirTo(tx,tz) }
//   decorate(c)    builds landmarks when the island is first decorated (streamed in near the player):
//                  c = { game, isl, r(), H(x,z), place(res,x,y,z,yaw,tag), addDoor(door,opts), animate(obj with update(dt)),
//                        L: isl.landmarks, B (models/buildings), P (models/props), N (models/nature) }
//                  (import three yourself: `import * as THREE from 'three'` — never pass the THREE namespace around as a value,
//                   that defeats tree-shaking and adds ~150 KB to the build)
//                  animate(o) calls o.update(dt) only while the island is visible and the camera within r + 400 m.
//   surface(x, z, y) -> 'sand'|'grass'|'stone'|'wood'|'snow'|null   footstep surface override
//   interiors      { id: () => builderResult }  extra enterable interiors (same contract as ../interiors.js builders)
export const REGION_TYPES = {};

// ---- regions pack B: candy island, friendly dinosaurs, sunken coral city, lantern lagoon, windmill hills
import * as candy from './candy.js';
import * as dino from './dino.js';
import * as sunken from './sunken.js';
import * as lantern from './lantern.js';
import * as windmill from './windmill.js';
Object.assign(REGION_TYPES, { candy, dino, sunken, lantern, windmill });

// region pack A: «بندر بادگیر», «شهربازی شادی», «قلعه‌ی ریش‌قرمز», «درخت کهن»
import badgir from './badgir.js';
import carnival from './carnival.js';
import fortress from './fortress.js';
import bigtree from './bigtree.js';
Object.assign(REGION_TYPES, { badgir, carnival, fortress, bigtree });
