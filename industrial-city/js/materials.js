import { THREE, G } from './core.js';
import { T } from './textures.js';
import { ground, rangeMat } from './surface.js';

export const M = {};
const paintCache = new Map();

function std(o) {
  const tile = o.tile; delete o.tile;
  const m = new THREE.MeshStandardMaterial(o);
  if (tile) m.userData.tile = tile;
  return m;
}

export function initMaterials() {
  M.asphalt = std({ map: T.asphalt, normalMap: T.asphaltN, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.93, color: 0xffffff, tile: [4, 4] });
  M.concrete = std({ map: T.concrete, normalMap: T.concreteN, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.9, tile: [8, 8] });
  M.concreteDark = std({ map: T.concrete, normalMap: T.concreteN, color: 0x8a8781, roughness: 0.92, tile: [4, 4] });
  M.wall = std({ map: T.concrete, normalMap: T.concreteN, color: 0xd9d2c4, roughness: 0.85, tile: [5, 5] });
  M.grass = std({ map: T.grass, normalMap: T.grassN, roughness: 1, tile: [5, 5] });
  M.gravel = std({ map: T.gravel, normalMap: T.gravelN, roughness: 1, tile: [4, 4] });
  M.dirt = std({ map: T.gravel, normalMap: T.gravelN, color: 0xb59a7a, roughness: 1, tile: [6, 6] });
  // ground: patches that hide the repeat, puddles in the rain, how readily snow or sand settles
  ground(M.asphalt, { cover: 0.55, puddle: 1, macro: 0.8 }); ground(M.concrete, { cover: 0.8, puddle: 0.8, macro: 0.9 }); ground(M.concreteDark, { cover: 0.8, puddle: 0.5, macro: 0.7 });
  ground(M.grass, { puddle: 0.12, macro: 1.1, soak: 0.6 }); ground(M.gravel, { puddle: 0.7 }); ground(M.dirt, { puddle: 0.9 });
  M.brick = std({ map: T.brick, normalMap: T.brickN, roughness: 0.9, tile: [3, 3] });
  M.wood = std({ map: T.wood, normalMap: T.woodN, roughness: 0.8, tile: [1.6, 1.6] });
  M.plate = std({ map: T.plate, normalMap: T.plateN, roughness: 0.45, metalness: 0.7, color: 0xb8bcc2, tile: [1.2, 1.2] });
  M.rubber = std({ map: T.rubber, normalMap: T.rubberN, roughness: 0.85, tile: [1.2, 1.2] });
  T.sheet.userData.waves = 1;
  M.sheetGrey = std({ map: T.sheet, normalMap: T.sheetN, color: 0xc9ccd0, roughness: 0.5, metalness: 0.55, tile: [3, 3] });
  M.sheetBlue = std({ map: T.sheet, normalMap: T.sheetN, color: 0x3f6f9e, roughness: 0.5, metalness: 0.45, tile: [3, 3] });
  M.sheetRed = std({ map: T.sheet, normalMap: T.sheetN, color: 0xa8402f, roughness: 0.55, metalness: 0.4, tile: [3, 3] });
  M.sheetGreen = std({ map: T.sheet, normalMap: T.sheetN, color: 0x4e7d57, roughness: 0.55, metalness: 0.4, tile: [3, 3] });
  M.sheetCream = std({ map: T.sheet, normalMap: T.sheetN, color: 0xe6dcc6, roughness: 0.55, metalness: 0.35, tile: [3, 3] });
  for (const k of ['sheetGrey', 'sheetBlue', 'sheetRed', 'sheetGreen', 'sheetCream']) M[k].defines = Object.assign(M[k].defines || {}, { SRF_WAVES: '' });
  M.hazard = std({ map: T.hazard, roughness: 0.6, tile: [1, 1] });
  M.steel = new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.35, metalness: 0.85 });
  M.darkSteel = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.45, metalness: 0.8 });
  M.chrome = new THREE.MeshStandardMaterial({ color: 0xe8ecf0, roughness: 0.12, metalness: 1 });
  M.rubberBlack = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.9 });
  M.black = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6, metalness: 0.2 });
  M.white = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.5 });
  M.lineWhite = new THREE.MeshStandardMaterial({ color: 0xf4f4ef, roughness: 0.7 });
  M.lineYellow = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.7 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x23394d, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide });
  // see-through vehicle glass: the cabin, seats and driver show through it
  M.carGlass = new THREE.MeshStandardMaterial({ color: 0x8fb4c8, roughness: 0.04, metalness: 0.35, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide });
  M.glassDark = new THREE.MeshStandardMaterial({ color: 0x1a2733, roughness: 0.08, metalness: 0.7 });
  M.chain = new THREE.MeshStandardMaterial({ color: 0xb8bec4, metalness: 0.7, roughness: 0.4, alphaMap: T.chain, alphaTest: 0.45, side: THREE.DoubleSide, transparent: false });
  M.chain.map = null;
  M.fabric = std({ map: T.fabric, normalMap: T.fabricN, roughness: 0.95, tile: [0.5, 0.5] });
  // vehicle seats: dark woven fabric
  M.seatDark = std({ normalMap: T.fabricN, color: 0x3e4249, roughness: 0.95, tile: [0.5, 0.5] });
  M.seatTan = std({ normalMap: T.fabricN, color: 0x8c7a62, roughness: 0.95, tile: [0.5, 0.5] });
  M.crateBlue = new THREE.MeshStandardMaterial({ color: 0x2f6fc0, roughness: 0.55, metalness: 0.05 });
  M.tarp = std({ map: T.tarp, normalMap: T.tarpN, roughness: 0.95, side: THREE.DoubleSide, tile: [1.5, 1.5] });
  M.cardboard = new THREE.MeshStandardMaterial({ map: T.cardboard, roughness: 0.9 });
  M.solar = new THREE.MeshStandardMaterial({ map: T.solar, roughness: 0.15, metalness: 0.6 });
  M.solarDirty = new THREE.MeshStandardMaterial({ map: T.solarDirty, roughness: 0.6, metalness: 0.3 });
  M.water = new THREE.MeshStandardMaterial({ color: 0x2f6b7a, roughness: 0.06, metalness: 0.15, normalMap: T.waterN, normalScale: new THREE.Vector2(0.5, 0.5), defines: { SRF_WATER: '' } });
  M.waterDirty = new THREE.MeshStandardMaterial({ color: 0x5b6b3a, roughness: 0.1, metalness: 0.1, normalMap: T.waterN, normalScale: new THREE.Vector2(0.4, 0.4), defines: { SRF_WATER: '' } });
  M.water.userData.srf = M.waterDirty.userData.srf = [0, 0, 0, 0];
  M.leaf = new THREE.MeshStandardMaterial({ color: 0x4f7f3a, roughness: 0.9, flatShading: true });
  M.leaf2 = new THREE.MeshStandardMaterial({ color: 0x6b9440, roughness: 0.9, flatShading: true });
  M.bark = std({ map: T.bark, normalMap: T.barkN, roughness: 1, tile: [0.9, 1.6] });
  M.rock = rangeMat({ rock: 0x9a8c78, rock2: 0x776a5a, footTop: -99, scale: 9, flat: false });
  M.mountain = rangeMat({ rock: 0x9b8a72, rock2: 0x7a6c5a, foot: 0x6f7c46, footTop: 40, woods: 0.8, snow: 118 });
  M.hillGrass = rangeMat({ rock: 0x8d7c62, rock2: 0x7a6a55, foot: 0x64783c, footTop: 80, woods: 0.7, scale: 3 }); M.hillGrass.userData.grass = true;
  M.range = rangeMat({ rock: 0x8f8272, rock2: 0x6f6459, foot: 0x6f7c46, footTop: 46, woods: 0.9, snow: 112 });
  // lights whose glow follows night
  M.lamp = new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xffd28a, emissiveIntensity: 0.2 });
  M.redLight = new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 1.5 });
  M.greenLight = new THREE.MeshStandardMaterial({ color: 0x30ff60, emissive: 0x20ff50, emissiveIntensity: 1.5 });
  M.amberLight = new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xffa010, emissiveIntensity: 1.5 });
  M.screen = new THREE.MeshStandardMaterial({ color: 0x0a2030, emissive: 0x1fa0ff, emissiveIntensity: 0.6, roughness: 0.2 });
  M.flame = new THREE.MeshBasicMaterial({ color: 0xffa040 });
  M.glowSprite = new THREE.SpriteMaterial({ map: T.glow, color: 0xffd9a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 });
}

// painted metal with grime, cached per colour
export function paint(hex, rough = 0.55, metal = 0.35) {
  const k = hex + '_' + rough + '_' + metal;
  if (!paintCache.has(k)) { paintCache.set(k, new THREE.MeshStandardMaterial({ color: hex, map: T.grime, normalMap: T.grimeN, normalScale: new THREE.Vector2(0.3, 0.3), roughness: rough, metalness: metal })); paintCache.get(k).userData.paint = true; }
  return paintCache.get(k);
}
// car paint: a coloured coat under a clear one on the levels that can show it
const coatCache = new Map();
export function carPaint(hex) {
  const hq = G.quality === 'high' || G.quality === 'ultra', k = hex + (hq ? 'h' : 'l');
  if (!coatCache.has(k)) coatCache.set(k, hq ? new THREE.MeshPhysicalMaterial({ color: hex, map: T.grime, roughness: 0.42, metalness: 0.42, clearcoat: 1, clearcoatRoughness: 0.05 }) : new THREE.MeshStandardMaterial({ color: hex, map: T.grime, roughness: 0.26, metalness: 0.4 }));
  return coatCache.get(k);
}
// plain colour, cached
const flatCache = new Map();
export function flat(hex, rough = 0.7, metal = 0) {
  const k = hex + '_' + rough + '_' + metal;
  if (!flatCache.has(k)) flatCache.set(k, new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal }));
  return flatCache.get(k);
}

export function updateNightMaterials(n) {
  M.lamp.emissiveIntensity = 0.15 + n * 3.2;
  M.glowSprite.opacity = n * 0.85;
  for (const m of nightEmissive) m.emissiveIntensity = (m.userData.base || 0) + n * (m.userData.night || 1.4);
}
export const nightEmissive = new Set();
