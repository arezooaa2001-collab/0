import { THREE, G, rand, PI } from './core.js';
import { M, paint, flat, nightEmissive } from './materials.js';
import { T, signTexture, facadeTextures, tankLabel } from './textures.js';
import { Batch, box, cyl, pipe, fence, lamp, addGlow, colBox, colCyl, sphere, GEO, cone } from './build.js';
import { isFree } from './physics.js';

export const HALF = 70, ROAD_Z = -55, LANE_Z = -52.8;

// Zone context: batch, interactive slots, animations, NPC jobs.
export class ZoneCtx {
  constructor(def) {
    this.def = def; this.id = def.id;
    this.group = new THREE.Group(); this.group.name = 'zone-' + def.id;
    this.B = new Batch();
    this.slots = {}; this.anim = []; this.npcJobs = []; this.extraSpots = [];
    this.stop = { x: 0, z: LANE_Z, yaw: PI / 2 };
    this.spawn = { x: 2.0, z: -44.5, yaw: 0 };
    this.mapPaint = []; // extra minimap shapes
    this.disposables = [];
    // exactly one point light per zone so the shader light count never changes while playing
    this.light = new THREE.PointLight(0xff8a30, 0, 40, 1.8); this.light.position.set(0, -50, 0); this.group.add(this.light);
  }
  // stand point (x,z,y) looking at (lx,lz)
  slot(tag, x, z, lx, lz, o = {}) {
    const s = { tag, pos: new THREE.Vector3(x, o.y || 0, z), look: new THREE.Vector3(lx, (o.y || 0) + (o.ly || 1.2), lz), label: o.label, anim: o.anim || 'wrench', dur: o.dur || 3, active: false, busy: false,
      kind: o.kind || 'work', item: o.item, onActivate: o.on, onFix: o.off, radius: o.radius || 1.8, cap: o.cap };
    (this.slots[tag] || (this.slots[tag] = [])).push(s);
    return s;
  }
  add(o) { this.group.add(o); return o; }
  mesh(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = true) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = cast; m.receiveShadow = true;
    this.group.add(m); return m;
  }
  finish() {
    if (this.roadLamps) {
      const roads = this.mapPaint.filter((r) => r.t === 'road');
      for (const [x, z, ry] of this.roadLamps) {
        if (roads.some((r) => x > r.x0 - 0.6 && x < r.x1 + 0.6 && z > r.z0 - 0.6 && z < r.z1 + 0.6) || !isFree(x, z, 0.3)) continue;
        const h = lamp(this.B, x, z, ry); this.lampHeads.push(h); addGlow(this.group, h[0], h[1], h[2], 3.2);
      }
      this.roadLamps = null;
    }
    this.B.build(this.group);
    // free spots for side jobs and coworker wandering
    const spots = [];
    let tries = 0;
    while (spots.length < 40 && tries++ < 900) {
      const x = rand(-HALF + 6, HALF - 6), z = rand(-46, HALF - 6);
      if ((this.noSpots || []).some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3])) continue;
      if (isFree(x, z, 1.4)) spots.push([x, z]);
    }
    this.freeSpots = spots;
  }
  dispose() {
    for (const f of this.disposers || []) f();
    this.disposers = null;
    this.group.traverse((o) => {
      if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose();
      if (o.isMesh || o.isSprite) {
        if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) if (m && m.userData.own) { if (m.map && m.userData.ownMap) m.map.dispose(); m.dispose(); }
      }
    });
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}

export function ownMat(m, ownMap = false) { m.userData.own = true; m.userData.ownMap = ownMap; return m; }

// ------------- shared layout pieces -------------
export function road(K, x0, z0, x1, z1, w, opt = {}) {
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const plane = GEO.plane || (GEO.plane = new THREE.PlaneGeometry(1, 1));
  K.B.add(plane, M.asphalt, cx, 0.03, cz, -PI / 2, 0, 0, alongX ? len : w, alongX ? w : len, 1, { cast: false });
  // edge lines and dashed centre line
  const lw = 0.15;
  for (const s of [-1, 1]) {
    const off = s * (w / 2 - 0.35);
    K.B.add(plane, M.lineWhite, alongX ? cx : cx + off, 0.05, alongX ? cz + off : cz, -PI / 2, 0, 0, alongX ? len : lw, alongX ? lw : len, 1, { cast: false });
  }
  if (opt.center !== false) {
    const n = Math.floor(len / 6);
    for (let i = 0; i < n; i++) {
      const t = -len / 2 + 3 + i * 6;
      K.B.add(plane, opt.yellow ? M.lineYellow : M.lineWhite, alongX ? cx + t : cx, 0.05, alongX ? cz : cz + t, -PI / 2, 0, 0, alongX ? 3 : lw, alongX ? lw : 3, 1, { cast: false });
    }
  }
  if (opt.curb !== false) for (const s of [-1, 1]) {
    const off = s * (w / 2 + 0.12);
    box(K.B, M.concreteDark, alongX ? len : 0.24, 0.14, alongX ? 0.24 : len, alongX ? cx : cx + off, 0, alongX ? cz + off : cz, 0, { cast: false });
  }
  K.mapPaint.push({ t: 'road', x0: Math.min(x0, x1) - (alongX ? 0 : w / 2), z0: Math.min(z0, z1) - (alongX ? w / 2 : 0), x1: Math.max(x0, x1) + (alongX ? 0 : w / 2), z1: Math.max(z0, z1) + (alongX ? w / 2 : 0) });
}
export function pave(K, mat, x0, z0, x1, z1, y = 0.015) {
  const plane = GEO.plane || (GEO.plane = new THREE.PlaneGeometry(1, 1));
  K.B.add(plane, mat, (x0 + x1) / 2, y, (z0 + z1) / 2, -PI / 2, 0, 0, x1 - x0, z1 - z0, 1, { cast: false });
}

export function signBoard(K, lines, x, z, ry, w = 6, h = 2.6, colors = {}) {
  const t = signTexture(lines, { bg: colors.bg || '#0b4d2c', fg: colors.fg || '#fff', w: 512, h: Math.round(512 * h / w) });
  const mat = ownMat(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), true);
  nightEmissive.add(mat); mat.emissive = new THREE.Color(0xffffff); mat.emissiveMap = t; mat.userData.base = 0.0; mat.userData.night = 0.35;
  const c = Math.cos(ry), s = Math.sin(ry);
  const y0 = colors.y || 1.6;
  const m = K.mesh(new THREE.PlaneGeometry(w, h), mat, x, y0 + h / 2, z, 0, ry, 0);
  const back = K.mesh(new THREE.PlaneGeometry(w, h), M.darkSteel, x - s * 0.02, y0 + h / 2, z - c * 0.02, 0, ry + PI, 0);
  for (const k of [-1, 1]) pipe(K.B, M.darkSteel, x + c * k * (w / 2 - 0.3) - s * 0.06, 0, z - s * k * (w / 2 - 0.3) - c * 0.06, x + c * k * (w / 2 - 0.3) - s * 0.06, y0 + h, z - s * k * (w / 2 - 0.3) - c * 0.06, 0.07, 8);
  return m;
}

export function baseZone(K, cfg) {
  const B = K.B;
  // outer ground
  const plane = GEO.plane || (GEO.plane = new THREE.PlaneGeometry(1, 1));
  B.add(plane, cfg.outer || M.grass, 0, -0.02, 0, -PI / 2, 0, 0, 900, 900, 1, { cast: false });
  // inner site surface
  pave(K, cfg.ground || M.concrete, -HALF, -48, HALF, HALF, 0.01);
  pave(K, M.gravel, -HALF, -HALF, HALF, -48, 0.005);
  // main transit road with the bus stop
  road(K, -330, ROAD_Z, 330, ROAD_Z, 9.5, { yellow: true });
  // sidewalk along the zone side
  box(B, M.concreteDark, 2 * HALF - 2, 0.16, 2.6, 0, 0, -48.8, 0, { cast: false });
  // avenue north
  road(K, 0, -50, 0, HALF - 2, 8, { center: true });
  // fence with gates for the transit road (and, for some zones, a gate for trucks in the north)
  fence(B, -HALF, -HALF, HALF, -HALF);
  if (cfg.northGate) {
    fence(B, -HALF, HALF, -5.5, HALF); fence(B, 5.5, HALF, HALF, HALF);
    for (const gx of [-5.5, 5.5]) { box(B, paint(0xf2b705, 0.5, 0.2), 0.5, 3, 0.5, gx, 0, HALF, 0, { col: true }); box(B, M.hazard, 0.52, 0.5, 0.52, gx, 2.6, HALF); }
    box(B, M.darkSteel, 11.5, 0.4, 0.4, 0, 5.2, HALF); for (const gx of [-5.5, 5.5]) box(B, M.darkSteel, 0.3, 2.3, 0.3, gx, 3.0, HALF);
    road(K, 0, HALF - 2, 0, 160, 8, { center: true, curb: false });
    K.noTrees = (x, z) => Math.abs(x) < 9 && z > HALF - 12;
  } else fence(B, -HALF, HALF, HALF, HALF);
  fence(B, -HALF, -HALF, -HALF, -61); fence(B, -HALF, -47, -HALF, HALF);
  fence(B, HALF, -HALF, HALF, -61); fence(B, HALF, -47, HALF, HALF);
  for (const gx of [-HALF, HALF]) for (const gz of [-61, -47]) { box(B, paint(0xf2b705, 0.5, 0.2), 0.5, 3, 0.5, gx, 0, gz, 0, { col: true }); box(B, M.hazard, 0.52, 0.5, 0.52, gx, 2.6, gz); }
  // bus stop shelter
  const sx = -7, sz = -47.2;
  box(B, M.concreteDark, 7, 0.2, 2.6, sx, 0, sz, 0, { cast: false });
  for (const px of [-3.2, 3.2]) for (const pz of [-1, 1]) pipe(B, M.steel, sx + px, 0, sz + pz, sx + px, 2.7, sz + pz, 0.06, 8);
  box(B, M.glass, 6.4, 2.2, 0.05, sx, 0.4, sz + 1.05);
  box(B, paint(0x2a6fb0, 0.5, 0.3), 7.2, 0.15, 2.8, sx, 2.7, sz);
  box(B, M.wood, 4, 0.08, 0.5, sx, 0.5, sz + 0.6, 0);
  colBox(sx, sz + 1.05, 3.3, 0.1, 0, 2.7);
  colBox(sx, sz + 0.6, 2, 0.28, 0, 0.55);
  signBoard(K, ['ایستگاه اعزام کارگران'], sx + 4.2, sz - 0.2, PI, 2.4, 1.0, { bg: '#1d4ea8', y: 2.0 });
  // zone entrance sign
  signBoard(K, [cfg.title, cfg.sub || 'صنعت‌شهر'], 16, -46.5, PI, 8, 3, { bg: cfg.signBg || '#0b4d2c' });
  // lamps
  K.lampHeads = [];
  for (let x = -60; x <= 60; x += 20) K.lampHeads.push(lamp(B, x, -49.6, PI));
  for (const h of K.lampHeads) addGlow(K.group, h[0], h[1], h[2], 3.2);
  // lamps along the main road go in once the zone is built, so none ends up in a cross road
  K.roadLamps = [];
  for (let z = -36; z <= 60; z += 16) K.roadLamps.push([5.4, z, -PI / 2], [-5.4, z + 8, PI / 2]);
  backdrop(K, cfg.backdrop || 'mountains');
}

export function backdrop(K, kind) {
  const B = K.B;
  const g = new THREE.ConeGeometry(1, 1, 6, 1);
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * PI * 2 + rand(-0.05, 0.05), r = rand(360, 470), h = rand(70, 160), w = rand(90, 150);
    B.add(g, i % 3 ? M.mountain : M.rock, Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r, 0, rand(0, 3), 0, w, h, w * rand(0.7, 1), { cast: false });
  }
  g.dispose();
  if (kind === 'city' || kind === 'both') {
    for (let i = 0; i < 26; i++) {
      const x = rand(-220, 220), z = rand(150, 260), w = rand(14, 30), d = rand(14, 30), h = rand(20, 85);
      const f = facadeTextures(100 + i, ['#c9c2b6', '#9aa3ad', '#d7cfc0', '#7f8a96'][i % 4], '#2c3e50', 4, 4);
      f.map.repeat.set(w / 12, h / 12); f.emissive.repeat.copy(f.map.repeat);
      const mat = ownMat(new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8 }), true);
      mat.userData.night = 1.2; nightEmissive.add(mat);
      const m = K.mesh(new THREE.BoxGeometry(w, h, d), mat, x, h / 2, z, 0, 0, 0, false); m.receiveShadow = false;
    }
  }
}

// decorative trees outside the fence
export function outerTrees(K, n = 40, treeFn) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, PI * 2), r = rand(80, 140);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(z - ROAD_Z) < 10) continue;
    if (K.noTrees && K.noTrees(x, z)) continue;
    treeFn(K.B, x, z, rand(0.9, 1.6));
  }
}

// cylindrical tank with painted label band
export function labelledTank(K, x, z, r, h, label, color, sub, bodyMat = M.white) {
  const B = K.B;
  cyl(B, M.concreteDark, r + 0.6, 0.5, x, 0, z, 32);
  cyl(B, bodyMat, r, h, x, 0.5, z, 40, { col: true });
  cone(B, paint(0xd8dcdc, 0.5, 0.4), r + 0.1, r * 0.15, r * 0.18, x, h + 0.5, z, 40);
  const t = tankLabel(label, color, sub);
  const mat = ownMat(new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, metalness: 0.2 }), true);
  K.mesh(new THREE.CylinderGeometry(r + 0.03, r + 0.03, h * 0.32, 48, 1, true), mat, x, 0.5 + h * 0.55, z);
  // spiral-ish stair (visual) and roof rail
  for (let i = 0; i < 24; i++) {
    const a = 0.3 + i * 0.065, y = 0.6 + (i / 24) * h;
    const px = x + Math.cos(a) * (r + 0.55), pz = z + Math.sin(a) * (r + 0.55);
    box(B, M.plate, 0.9, 0.05, 0.35, px, y, pz, -a, { cast: false });
  }
  const segs = 28;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * PI * 2, a1 = ((i + 1) / segs) * PI * 2;
    pipe(B, M.steel, x + Math.cos(a0) * r * 0.97, h + 1.5, z + Math.sin(a0) * r * 0.97, x + Math.cos(a1) * r * 0.97, h + 1.5, z + Math.sin(a1) * r * 0.97, 0.03, 4, { cast: false });
  }
}

export function treeRow(K, treeFn, x0, z0, x1, z1, n) {
  for (let i = 0; i < n; i++) { const t = n === 1 ? 0.5 : i / (n - 1); treeFn(K.B, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, rand(0.8, 1.2)); }
}

export function flagPole(K, x, z, color) {
  pipe(K.B, M.steel, x, 0, z, x, 10, z, 0.06, 8);
  const geo = new THREE.PlaneGeometry(2.4, 1.4, 12, 1);
  const m = K.mesh(geo, ownMat(new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.8 })), x + 1.2, 9.2, z);
  const base = geo.attributes.position.array.slice();
  K.anim.push((dt, t) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const bx = base[i * 3]; const k = (bx + 1.2) / 2.4; p.setZ(i, Math.sin(t * 5 + bx * 2.6) * 0.18 * k); }
    p.needsUpdate = true; geo.computeVertexNormals();
  });
}

// box geometry whose UVs are scaled to world size so window textures tile per bay
export function boxUV(w, h, d, tu, tv) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * sizes[f][0] / tu, uv.getY(i) * sizes[f][1] / tv); }
  return g;
}
export function facadeMat(seed, wall, cols = 2, rows = 2, glass = '#2e4457', style = 0) {
  const f = facadeTextures(seed, wall, glass, cols, rows, style);
  const m = ownMat(new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.82 }), true);
  m.userData.night = 1.1; nightEmissive.add(m);
  return m;
}
// building with real windows; bay = metres per window column, floor = metres per storey
export function facadeBuilding(K, x, z, w, d, h, seed, wall, o = {}) {
  const cols = 2, rows = 2, bay = o.bay || 4, floor = o.floor || 3.4;
  const mat = facadeMat(seed, wall, cols, rows, o.glass, o.style || 0);
  const m = K.mesh(boxUV(w, h, d, cols * bay, rows * floor), mat, x, h / 2, z, 0, o.ry || 0, 0);
  box(K.B, o.roof || M.concreteDark, w + 0.4, 0.4, d + 0.4, x, h, z, o.ry || 0);
  colBox(x, z, w / 2, d / 2, 0, h + 0.4, o.ry || 0);
  if (o.ac) for (let i = 0; i < o.ac; i++) box(K.B, M.sheetGrey, 1.6, 1.0, 1.2, x + rand(-w / 3, w / 3), h + 0.4, z + rand(-d / 3, d / 3));
  return m;
}
