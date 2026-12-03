// World layout: infinite superblock grid of regions, height function, road network
import { noise2, fbm, ridged, smoothstep, lerp, clamp, hash01, hashInt } from './noise.js';

export const CHUNK = 120;          // chunk size == road grid spacing
export const SB = 3;               // chunks per superblock side
export const SBS = CHUNK * SB;     // 360 m superblock
export const ROAD_HALF = 7;        // asphalt half width (2 lanes each way)
export const WALK_W = 3;           // sidewalk width
export const CORRIDOR = ROAD_HALF + WALK_W;
export const WL = 0;               // water level
export const LANE = 1.8;           // right-lane centre offset from road centre
export const LANE2 = 5.2;          // outer lane

export const REG = {
  DOWNTOWN: 0, SUBURB: 1, FOREST: 2, MOUNTAIN: 3, BEACH: 4, LAKE: 5, DESERT: 6, SNOW: 7, PARK: 8, PORT: 9,
  AIRPORT: 10, FUNPARK: 11, STADIUM: 12, FARM: 13, FLOWERS: 14, VOLCANO: 15, JUNGLE: 16, CANYON: 17,
  BAZAAR: 18, RACE: 19, WINDFARM: 20, CAMP: 21, NEON: 22, RUINS: 23, STUNT: 24, SWAMP: 25,
};

export const REGION_INFO = [
  { icon: '🏙️', name: 'مرکز شهر', color: '#9aa3ad', urban: true, peds: 1 },
  { icon: '🏡', name: 'محله ویلایی', color: '#c9b48a', urban: true, peds: 0.6 },
  { icon: '🌲', name: 'جنگل انبوه', color: '#2f6b33', urban: false, peds: 0.15 },
  { icon: '🏔️', name: 'کوهستان', color: '#8c8478', urban: false, peds: 0.1 },
  { icon: '🏖️', name: 'ساحل و دریا', color: '#f1d79a', urban: false, peds: 0.9 },
  { icon: '🏞️', name: 'دریاچه آبی', color: '#4aa3d8', urban: false, peds: 0.3 },
  { icon: '🏜️', name: 'صحرای طلایی', color: '#e2b768', urban: false, peds: 0.05 },
  { icon: '❄️', name: 'سرزمین برفی', color: '#eef4fa', urban: false, peds: 0.15 },
  { icon: '🌳', name: 'پارک مرکزی', color: '#6cbf5a', urban: false, peds: 0.8 },
  { icon: '⚓', name: 'بندر و اسکله', color: '#7f8f9c', urban: false, peds: 0.3 },
  { icon: '✈️', name: 'فرودگاه', color: '#b8bcc2', urban: false, peds: 0.2 },
  { icon: '🎡', name: 'شهربازی', color: '#ff7aa8', urban: false, peds: 1 },
  { icon: '🏟️', name: 'استادیوم', color: '#4fbf6a', urban: false, peds: 0.4 },
  { icon: '🌾', name: 'مزرعه و روستا', color: '#c8c24f', urban: false, peds: 0.2 },
  { icon: '🌸', name: 'دره گل‌ها', color: '#e872c8', urban: false, peds: 0.3 },
  { icon: '🌋', name: 'آتشفشان', color: '#5a3a32', urban: false, peds: 0.02 },
  { icon: '🌴', name: 'جنگل استوایی', color: '#1f8a4a', urban: false, peds: 0.1 },
  { icon: '💧', name: 'دره آبشار', color: '#a57a52', urban: false, peds: 0.1 },
  { icon: '🕌', name: 'بازار سنتی', color: '#d99a4e', urban: true, peds: 1 },
  { icon: '🏁', name: 'پیست مسابقه', color: '#d64545', urban: false, peds: 0.2 },
  { icon: '🌬️', name: 'تپه‌های بادی', color: '#9fd17a', urban: false, peds: 0.05 },
  { icon: '🏕️', name: 'کمپینگ کنار آتش', color: '#a3864f', urban: false, peds: 0.4 },
  { icon: '🌃', name: 'محله نئونی', color: '#a64dff', urban: true, peds: 0.9 },
  { icon: '🏛️', name: 'خرابه‌های باستانی', color: '#cdb38a', urban: false, peds: 0.2 },
  { icon: '🛹', name: 'پارک بدلکاری', color: '#ffb02e', urban: false, peds: 0.3 },
  { icon: '🐸', name: 'مرداب مه‌آلود', color: '#5d7350', urban: false, peds: 0.03 },
];

const R = REG;
const LAYOUT = new Map(Object.entries({
  '-2,-2': R.DESERT, '-1,-2': R.RUINS, '0,-2': R.BEACH, '1,-2': R.PORT, '2,-2': R.AIRPORT,
  '-2,-1': R.FUNPARK, '-1,-1': R.NEON, '0,-1': R.DOWNTOWN, '1,-1': R.BAZAAR, '2,-1': R.RACE,
  '-2,0': R.STADIUM, '-1,0': R.PARK, '0,0': R.DOWNTOWN, '1,0': R.SUBURB, '2,0': R.FARM,
  '-2,1': R.CAMP, '-1,1': R.LAKE, '0,1': R.FOREST, '1,1': R.MOUNTAIN, '2,1': R.WINDFARM,
  '-2,2': R.SNOW, '-1,2': R.SWAMP, '0,2': R.JUNGLE, '1,2': R.VOLCANO, '2,2': R.FLOWERS,
  '-2,3': R.SNOW, '-1,3': R.STUNT, '0,3': R.CANYON, '1,3': R.MOUNTAIN, '2,3': R.FOREST,
  '-3,0': R.SUBURB, '3,0': R.SUBURB, '0,-3': R.BEACH, '-3,-1': R.DOWNTOWN, '3,-1': R.DOWNTOWN,
}).map(([k, v]) => [k, v]));

const WEIGHTS = [
  [R.FOREST, 4], [R.MOUNTAIN, 3], [R.SUBURB, 3], [R.DOWNTOWN, 2], [R.FARM, 2.5], [R.DESERT, 1.5], [R.LAKE, 1.6],
  [R.BEACH, 1.2], [R.SNOW, 1.2], [R.PARK, 1], [R.JUNGLE, 1.2], [R.FLOWERS, 1], [R.WINDFARM, 1], [R.CAMP, 0.8],
  [R.CANYON, 0.8], [R.VOLCANO, 0.5], [R.SWAMP, 0.7], [R.RUINS, 0.6], [R.BAZAAR, 0.7], [R.NEON, 0.7], [R.FUNPARK, 0.4],
  [R.STADIUM, 0.4], [R.AIRPORT, 0.3], [R.RACE, 0.4], [R.STUNT, 0.5], [R.PORT, 0.4],
];
const WSUM = WEIGHTS.reduce((s, w) => s + w[1], 0);

const sbCache = new Map();
export function sbType(I, J) {
  const key = I + ',' + J;
  let t = sbCache.get(key);
  if (t !== undefined) return t;
  t = LAYOUT.get(key);
  if (t === undefined) {
    // clustered nature biomes: low-frequency field nudges choice
    let r = hash01(I, J, 77) * WSUM;
    t = WEIGHTS[0][0];
    for (const [type, w] of WEIGHTS) { r -= w; if (r <= 0) { t = type; break; } }
    // keep big biomes clustered a bit
    const n = noise2(I * 0.31, J * 0.31);
    if (n > 0.45 && hash01(I, J, 5) < 0.5) t = R.FOREST;
    if (n < -0.5 && hash01(I, J, 6) < 0.5) t = R.MOUNTAIN;
  }
  sbCache.set(key, t);
  return t;
}
export const isUrban = (t) => REGION_INFO[t].urban;
export const sbOf = (v) => Math.floor(v / SBS);
export const chunkOf = (v) => Math.floor(v / CHUNK);
export function chunkType(ci, cj) { return sbType(Math.floor(ci / SB), Math.floor(cj / SB)); }
export function regionAt(x, z) { return sbType(sbOf(x), sbOf(z)); }
export function sbCenter(I, J) { return [I * SBS + SBS / 2, J * SBS + SBS / 2]; }

const mod = (a, n) => ((a % n) + n) % n;
export const isHighway = (line) => mod(line, SB) === 0;

// vertical road along x = i*CHUNK, between z = j*CHUNK .. (j+1)*CHUNK
export function vSeg(i, j) {
  if (isHighway(i)) return true;
  return isUrban(chunkType(i - 1, j)) && isUrban(chunkType(i, j));
}
// horizontal road along z = j*CHUNK, between x = i*CHUNK .. (i+1)*CHUNK
export function hSeg(i, j) {
  if (isHighway(j)) return true;
  return isUrban(chunkType(i, j - 1)) && isUrban(chunkType(i, j));
}
export function vWalk(i, j) { return isUrban(chunkType(i - 1, j)) || isUrban(chunkType(i, j)); }
export function hWalk(i, j) { return isUrban(chunkType(i, j - 1)) || isUrban(chunkType(i, j)); }
// intersection at grid node (i,j)
export function nodeExits(i, j) {
  return { n: vSeg(i, j), s: vSeg(i, j - 1), e: hSeg(i, j), w: hSeg(i - 1, j) };
}
export function nodeUrban(i, j) {
  return isUrban(chunkType(i, j)) || isUrban(chunkType(i - 1, j)) || isUrban(chunkType(i, j - 1)) || isUrban(chunkType(i - 1, j - 1));
}

// distance from point to nearest existing road centreline segment
export function roadDist(x, z) {
  let best = 1e9;
  const i = Math.round(x / CHUNK), j0 = Math.floor(z / CHUNK);
  const dx = Math.abs(x - i * CHUNK);
  if (dx < 60) {
    for (let j = j0 - 1; j <= j0 + 1; j++) {
      if (!vSeg(i, j)) continue;
      const out = Math.max(0, j * CHUNK - z, z - (j + 1) * CHUNK);
      const d = out > 0 ? Math.hypot(dx, out) : dx;
      if (d < best) best = d;
    }
  }
  const jj = Math.round(z / CHUNK), i0 = Math.floor(x / CHUNK);
  const dz = Math.abs(z - jj * CHUNK);
  if (dz < 60) {
    for (let ii = i0 - 1; ii <= i0 + 1; ii++) {
      if (!hSeg(ii, jj)) continue;
      const out = Math.max(0, ii * CHUNK - x, x - (ii + 1) * CHUNK);
      const d = out > 0 ? Math.hypot(dz, out) : dz;
      if (d < best) best = d;
    }
  }
  return best;
}

// smooth base height that all roads follow
export function roadH(x, z) {
  return 2.6 + 1.8 * noise2(x * 0.0016 + 11.3, z * 0.0016 - 4.1) + 0.7 * noise2(x * 0.005 + 31, z * 0.005 - 17);
}

export const TOUR_R = { [R.FOREST]: 112, [R.MOUNTAIN]: 150 };

function mountainBase(r) { return 185 * Math.pow(1 - smoothstep(0, 160, r), 1.3); }

// region detail relative to road height g; returns height offset
function regionDetail(t, lx, lz, x, z, g) {
  switch (t) {
    case R.FOREST: {
      const low = 4 * noise2(x * 0.006, z * 0.006) + 2;
      let d = low + 2.2 * fbm(x * 0.02, z * 0.02, 3);
      const r = Math.hypot(lx, lz);
      const tt = 1 - smoothstep(3.5, 9, Math.abs(r - TOUR_R[R.FOREST]));
      return lerp(d, low, tt);
    }
    case R.MOUNTAIN: {
      const r = Math.hypot(lx, lz);
      const base = mountainBase(r);
      const rid = ridged(x * 0.011, z * 0.011, 4);
      let d = base * (0.7 + 0.45 * rid) + 3.5 * fbm(x * 0.03, z * 0.03, 3) + 2;
      const tv = 2 + mountainBase(TOUR_R[R.MOUNTAIN]) + 1.5 * noise2(x * 0.004, z * 0.004);
      const tt = 1 - smoothstep(4, 10, Math.abs(r - TOUR_R[R.MOUNTAIN]));
      d = lerp(d, tv, tt);
      // base camp pad (south side near highway)
      const pad = 1 - smoothstep(14, 22, Math.hypot(lx, lz + 158));
      return lerp(d, tv, pad);
    }
    case R.VOLCANO: {
      const r = Math.hypot(lx, lz);
      const sm = 1 - smoothstep(0, 165, r);
      const cone = 135 * Math.pow(sm, 1.15) + 9 * ridged(x * 0.02, z * 0.02, 3) * sm;
      const crater = 54 * (1 - smoothstep(6, 36, r));
      return cone - crater + 2.5 * fbm(x * 0.03, z * 0.03, 2) + 2;
    }
    case R.DESERT: {
      const dunes = 13 * ridged(x * 0.008 + 0.6 * noise2(z * 0.004, x * 0.004), z * 0.0045, 3) + 3 * fbm(x * 0.02, z * 0.02, 2);
      const r = Math.hypot(lx, lz);
      return lerp(-g - 1.8, dunes, smoothstep(16, 36, r));
    }
    case R.SNOW: {
      const hills = 15 * fbm(x * 0.007, z * 0.007, 4) + 6;
      const dl = Math.hypot(lx - 55, lz - 45);
      return lerp(-g - 2.5, hills, smoothstep(38, 60, dl));
    }
    case R.BEACH: {
      const lzw = lz + 9 * noise2(x * 0.01, 7.7);
      let a;
      if (lzw > 70) a = g + 0.5 + 0.6 * fbm(x * 0.02, z * 0.02, 2);
      else if (lzw > 14) a = lerp(0.15, g + 0.5, smoothstep(14, 72, lzw));
      else if (lzw > -45) a = lerp(-9, 0.15, smoothstep(-45, 14, lzw));
      else a = -9 - 3 * smoothstep(-45, -110, lzw) + noise2(x * 0.03, z * 0.03);
      return a - g;
    }
    case R.LAKE: {
      const r = Math.hypot(lx, lz);
      const Rr = 100 + 18 * noise2(x * 0.01, z * 0.01);
      const s = r / Rr;
      let a;
      if (s < 1) a = 0.6 - 9.5 * (1 - s * s);
      else a = lerp(0.6, g + 1.2 * fbm(x * 0.02, z * 0.02, 2) + 0.6, smoothstep(1, 1.35, s));
      a += 11 * (1 - smoothstep(5, 18, r));
      return a - g;
    }
    case R.PARK: {
      const dp = Math.hypot(lx - 45, lz + 35);
      return lerp(-1.6 - g, 0.4 * fbm(x * 0.03, z * 0.03, 2), smoothstep(20, 32, dp));
    }
    case R.PORT: return lerp(-9 - g, 0, smoothstep(-31, -28, lz));
    case R.SWAMP: return 0.28 + 1.1 * fbm(x * 0.018, z * 0.018, 4) - g;
    case R.CANYON: {
      const plateau = 38 + 4 * fbm(x * 0.02, z * 0.02, 3);
      const alz = Math.abs(lz + 4 * noise2(x * 0.012, 3.3));
      const lower = lerp(-4 - g, plateau, smoothstep(15, 31, alz));
      const upper = lerp(plateau - 2.6, plateau, smoothstep(4, 8, alz));
      return lerp(upper, lower, smoothstep(-113, -107, lx));
    }
    case R.RUINS: {
      const r = Math.hypot(lx, lz);
      const hill = 14 * (1 - smoothstep(58, 80, r));
      const ramp = 14 * clamp((lz + 112) / 54, 0, 1) * (1 - smoothstep(6, 9, Math.abs(lx))) * (lz < 0 ? 1 : 0);
      return Math.max(hill, ramp) + 0.8 * fbm(x * 0.03, z * 0.03, 2);
    }
    case R.FLOWERS: return 9 * fbm(x * 0.008, z * 0.008, 3) + 3;
    case R.WINDFARM: return 20 * fbm(x * 0.005, z * 0.005, 3) + 9;
    case R.JUNGLE: return 7 * fbm(x * 0.012, z * 0.012, 3) + 3;
    case R.FARM: return 1.2 * fbm(x * 0.01, z * 0.01, 2);
    case R.CAMP: {
      const dp = Math.hypot(lx - 50, lz - 40);
      return lerp(-1.8 - g, 3 * fbm(x * 0.012, z * 0.012, 3) + 1, smoothstep(18, 30, dp));
    }
    default: return 0;
  }
}

// full terrain height (analytic). Rendered terrain interpolates this on a 2 m grid.
export function terrainH(x, z) {
  const g = roadH(x, z);
  const I = Math.floor(x / SBS), J = Math.floor(z / SBS);
  const t = sbType(I, J);
  const lx = x - (I * SBS + SBS / 2), lz = z - (J * SBS + SBS / 2);
  let d = regionDetail(t, lx, lz, x, z, g);
  if (d === 0) return g;
  const edge = SBS / 2 - Math.max(Math.abs(lx), Math.abs(lz));
  d *= smoothstep(10, 60, edge);
  const rd = roadDist(x, z);
  if (rd < CORRIDOR + 20) d *= smoothstep(CORRIDOR - 0.5, CORRIDOR + 20, rd);
  return g + d;
}

export function localCoords(x, z) {
  const I = Math.floor(x / SBS), J = Math.floor(z / SBS);
  return { I, J, t: sbType(I, J), lx: x - (I * SBS + SBS / 2), lz: z - (J * SBS + SBS / 2), cx: I * SBS + SBS / 2, cz: J * SBS + SBS / 2 };
}

export const SURF = { GRASS: 0, SAND: 1, ROCK: 2, SNOW: 3, DIRT: 4, ASPHALT: 5, WALK: 6, WATER: 7, MUD: 8, ASH: 9, FIELD: 10 };

// approximate surface type for a point (used for colouring, footsteps, grass and sand tools)
export function surfaceAt(x, z, h, ny) {
  const rd = roadDist(x, z);
  if (rd < ROAD_HALF) return SURF.ASPHALT;
  const c = localCoords(x, z);
  if (rd < CORRIDOR && (REGION_INFO[c.t].urban || isUrbanNear(x, z))) return SURF.WALK;
  if (h < WL - 0.05) return c.t === R.SWAMP ? SURF.MUD : SURF.SAND;
  const t = c.t;
  if (ny < 0.62 && t !== R.SNOW) return SURF.ROCK;
  switch (t) {
    case R.DESERT: return SURF.SAND;
    case R.SNOW: return SURF.SNOW;
    case R.BEACH: return h < 3.2 + (c.lz > 60 ? 0 : 1) && c.lz < 75 ? SURF.SAND : SURF.GRASS;
    case R.LAKE: return h < 1.1 ? SURF.SAND : SURF.GRASS;
    case R.MOUNTAIN: return h > 128 + 10 * noise2(x * 0.02, z * 0.02) ? SURF.SNOW : (h > 60 ? SURF.ROCK : SURF.GRASS);
    case R.VOLCANO: return h > 30 ? SURF.ASH : SURF.DIRT;
    case R.SWAMP: return h < 0.5 ? SURF.MUD : SURF.GRASS;
    case R.CANYON: return h > 30 ? SURF.DIRT : (h < 1 ? SURF.SAND : SURF.ROCK);
    case R.AIRPORT: case R.RACE: case R.STUNT: case R.PORT: return SURF.GRASS;
    case R.FARM: return SURF.FIELD;
    default: return SURF.GRASS;
  }
}
function isUrbanNear(x, z) {
  const i = Math.round(x / CHUNK), j = Math.round(z / CHUNK);
  const ax = Math.abs(x - i * CHUNK), az = Math.abs(z - j * CHUNK);
  if (ax < az) return vWalk(i, Math.floor(z / CHUNK));
  return hWalk(Math.floor(x / CHUNK), j);
}

export function spawnPoint() { return { x: 128.5, z: 176 }; }

export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export { hashInt };
