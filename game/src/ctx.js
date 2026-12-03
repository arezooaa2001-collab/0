// Shared game context
export const G = {
  scene: null, camera: null, renderer: null,
  time: 0, dt: 0, frame: 0,
  dayTime: 9.5,          // hours 0..24
  night: 0,              // 0 day .. 1 night
  q: null,               // active quality preset
  settings: null,
  player: null,
  chunks: null, trees: null, grass: null, water: null, sky: null, traffic: null, animals: null, birds: null,
  particles: null, audio: null, ui: null, input: null, missions: null, vehicles: [], rides: null, sand: null,
  interactables: [],     // {pos:Vector3, radius, label, action, cond}
  doors: [],             // animated doors registered by chunks
  animatedObjs: [],      // per-frame update callbacks registered by chunks {update(dt,t), chunkKey}
  stats: { walked: 0, driven: 0, biked: 0, maxSpeed: 0, shifts: 0, swam: 0, jumps: 0, regions: new Set(), sand: 0, climbH: 0, houses: 0, tours: 0, animalsSeen: new Set(), rides: 0, goals: 0, nitro: 0, birdsScared: 0, lapBest: 0 },
  camPos: null,
  cameraMode: 'tp',
  paused: false,
  waterVols: [], summits: [], lavaPools: [], stadiumCheer: { value: 0 }, glowMats: [], blinkMat: null,
};

export const QUALITY = [
  { id: 0, name: 'ضعیف', pr: 0.7, shadows: 0, shadowSize: 0, shadowDist: 0, view: 2, grass: 0.35, grassR: 22, treeHi: 34, traffic: 5, peds: 8, animals: 6, birds: 10, bloom: false, water: 0, lodFar: 1, clouds: 0 },
  { id: 1, name: 'معمولی', pr: 1.0, shadows: 1, shadowSize: 1024, shadowDist: 55, view: 2, grass: 0.6, grassR: 32, treeHi: 50, traffic: 8, peds: 14, animals: 10, birds: 18, bloom: false, water: 1, lodFar: 1, clouds: 1 },
  { id: 2, name: 'بالا', pr: 1.35, shadows: 2, shadowSize: 2048, shadowDist: 85, view: 3, grass: 0.85, grassR: 44, treeHi: 70, traffic: 12, peds: 22, animals: 14, birds: 26, bloom: true, water: 2, lodFar: 2, clouds: 2 },
  { id: 3, name: 'فوق‌العاده', pr: 2.0, shadows: 3, shadowSize: 4096, shadowDist: 120, view: 4, grass: 1.0, grassR: 60, treeHi: 95, traffic: 18, peds: 32, animals: 20, birds: 36, bloom: true, water: 3, lodFar: 3, clouds: 3 },
];
