import { THREE, G, rand, PI } from './core.js';
import { M, paint, flat, nightEmissive } from './materials.js';
import { T, signTexture, facadeTextures, tankLabel } from './textures.js';
import { Batch, box, cyl, pipe, fence, lamp, addGlow, colBox, colCyl, sphere, GEO, cone } from './build.js';
import { isFree } from './physics.js';
import { addCone, addDome, addBore, terrainAt, WORLD } from './terrain.js';
import { enhance } from './surface.js';
import { mountains } from './nature.js';

export const HALF = 70, ROAD_Z = -55, LANE_Z = -52.8;
// the transit road leaves the site between the gate posts at z -61 and -47; the north gate is 11 m wide
export const GATE_Z0 = -60.75, GATE_Z1 = -47.25, N_GATE = 5.5;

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
    const spots = [], b = this.bounds || { x0: -HALF, x1: HALF, z1: HALF };
    const nSpots = Math.round(40 * (b.x1 - b.x0) / (2 * HALF));
    let tries = 0;
    while (spots.length < nSpots && tries++ < nSpots * 22) {
      const x = rand(b.x0 + 6, b.x1 - 6), z = rand(-46, b.z1 - 6);
      if ((this.noSpots || []).some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3])) continue;
      if (isFree(x, z, 1.4)) spots.push([x, z]);
    }
    this.freeSpots = spots;
  }
  dispose() {
    for (const f of this.disposers || []) f();
    this.disposers = null;
    for (const d of this.disposables || []) d && d.dispose && d.dispose();
    this.disposables = [];
    this.group.traverse((o) => {
      if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose();
      if (o.isInstancedMesh) o.dispose();
      if (o.isMesh || o.isSprite) {
        if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) if (m && m.userData.own) { nightEmissive.delete(m); if (m.userData.free) { m.userData.free(); m.userData.free = null; } else if (m.userData.ownMap) { if (m.map) m.map.dispose(); if (m.emissiveMap && m.emissiveMap !== m.map) m.emissiveMap.dispose(); } m.dispose(); }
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

// a highway guard rail (posts and a steel beam) along a straight line
export function guardRail(K, x0, z0, x1, z1) {
  const len = Math.hypot(x1 - x0, z1 - z0); if (len < 1) return;
  const ry = Math.atan2(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 4));
  const mat = GEO._railMat || (GEO._railMat = paint(0xb9c0c6, 0.75, 0.35));
  for (let i = 0; i <= n; i++) { const t = i / n; box(K.B, M.darkSteel, 0.14, 0.82, 0.14, x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t, ry); }
  // the beam in pieces of at most 24 m, a little off the posts on the road side
  const m = Math.max(1, Math.ceil(len / 24));
  for (let i = 0; i < m; i++) {
    const a = i / m, b2 = (i + 1) / m, cx = x0 + (x1 - x0) * (a + b2) / 2, cz = z0 + (z1 - z0) * (a + b2) / 2;
    box(K.B, mat, 0.06, 0.32, len / m + 0.02, cx, 0.46, cz, ry);
    box(K.B, M.hazard, 0.065, 0.06, len / m + 0.02, cx, 0.62, cz, ry, { cast: false });
  }
  // solid as high as it stands: you can climb or jump over it, nothing stops you above it
  colBox((x0 + x1) / 2, (z0 + z1) / 2, 0.12, len / 2, 0, 0.84, ry);
}

export function signBoard(K, lines, x, z, ry, w = 6, h = 2.6, colors = {}) {
  const t = signTexture(lines, { bg: colors.bg || '#0b4d2c', fg: colors.fg || '#fff', w: 512, h: Math.round(512 * h / w) });
  const mat = ownMat(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), true);
  nightEmissive.add(mat); mat.emissive = new THREE.Color(0xffffff); mat.emissiveMap = t; mat.userData.base = 0.0; mat.userData.night = 0.35;
  const c = Math.cos(ry), s = Math.sin(ry);
  const y0 = colors.y || 1.6;
  const m = K.mesh(new THREE.PlaneGeometry(w, h), mat, x, y0 + h / 2, z, 0, ry, 0);
  const back = K.mesh(new THREE.PlaneGeometry(w, h), M.darkSteel, x - s * 0.02, y0 + h / 2, z - c * 0.02, 0, ry + PI, 0);
  if (!colors.wall) for (const k of [-1, 1]) pipe(K.B, M.darkSteel, x + c * k * (w / 2 - 0.3) - s * 0.06, 0, z - s * k * (w / 2 - 0.3) - c * 0.06, x + c * k * (w / 2 - 0.3) - s * 0.06, y0 + h, z - s * k * (w / 2 - 0.3) - c * 0.06, 0.07, 8);
  return m;
}

export function baseZone(K, cfg) {
  const B = K.B;
  // the fenced site: x0..x1 wide (some zones are larger), always -HALF..HALF deep
  const b = K.bounds = cfg.bounds || { x0: -HALF, x1: HALF, z0: -HALF, z1: HALF };
  const W = b.x1 - b.x0, CX = (b.x0 + b.x1) / 2;
  // outer ground
  const plane = GEO.plane || (GEO.plane = new THREE.PlaneGeometry(1, 1));
  // (in pieces round the site, not one giant sheet under it: exact depth, and nothing drawn twice)
  {
    const E = WORLD + 100, mat = cfg.outer || M.grass, cuts = (a, c) => { const n = Math.max(1, Math.ceil((c - a) / 110)); return Array.from({ length: n + 1 }, (_, i) => a + ((c - a) * i) / n); };
    const xs = [...cuts(-E, b.x0), ...cuts(b.x0, b.x1).slice(1), ...cuts(b.x1, E).slice(1)], zs = [...cuts(-E, -HALF), ...cuts(-HALF, b.z1).slice(1), ...cuts(b.z1, E).slice(1)];
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
      if (cx > b.x0 && cx < b.x1 && cz > -HALF && cz < b.z1) continue;
      B.add(plane, mat, cx, -0.02, cz, -PI / 2, 0, 0, xs[i + 1] - xs[i], zs[j + 1] - zs[j], 1, { cast: false });
    }
  }
  // inner site surface
  pave(K, cfg.ground || M.concrete, b.x0, -48, b.x1, b.z1, 0.01);
  pave(K, M.gravel, b.x0, -HALF, b.x1, -48, 0.005);
  // main transit road with the bus stop; it ends in a tunnel through the hills at each side
  road(K, -TUNNEL_X, ROAD_Z, TUNNEL_X, ROAD_Z, 9.5, { yellow: true });
  tunnel(K, -TUNNEL_X, ROAD_Z, -PI / 2, K.links && K.links.w ? 'تونل ' + K.links.w.short : 'تونل جاده اصلی');
  tunnel(K, TUNNEL_X, ROAD_Z, PI / 2, K.links && K.links.e ? 'تونل ' + K.links.e.short : 'تونل جاده اصلی');
  // sidewalk along the zone side
  box(B, M.concreteDark, W - 2, 0.16, 2.6, CX, 0, -48.8, 0, { cast: false });
  // avenue north
  road(K, 0, -50, 0, b.z1 - 2, 8, { center: true });
  // fence with gates for the transit road (and, for some zones, a gate for trucks in the north)
  fence(B, b.x0, -HALF, b.x1, -HALF);
  if (cfg.northGate) {
    fence(B, b.x0, b.z1, -5.5, b.z1); fence(B, 5.5, b.z1, b.x1, b.z1);
    for (const gx of [-5.5, 5.5]) { box(B, paint(0xf2b705, 0.5, 0.2), 0.5, 3, 0.5, gx, 0, b.z1, 0, { col: true }); box(B, M.hazard, 0.52, 0.5, 0.52, gx, 2.6, b.z1); }
    box(B, M.darkSteel, 11.5, 0.4, 0.4, 0, 5.6, b.z1); for (const gx of [-5.5, 5.5]) box(B, M.darkSteel, 0.3, 2.7, 0.3, gx, 3.0, b.z1);
    // the road north runs into a tunnel through the ridge (to the city, or from the city back to
    // the industrial zone); anyone on foot or at the wheel can take it
    const nName = (K.links && K.links.n && K.links.n.short) || 'شهر';
    road(K, 0, b.z1 - 2, 0, NORTH_TUNNEL_Z - 1, 8, { center: true, curb: false });
    tunnel(K, 0, NORTH_TUNNEL_Z, 0, 'تونل ' + nName, 150);
    signBoard(K, [nName + ' ↑', 'از تونل شمال'], 7.5, b.z1 + 14, PI, 3.6, 1.6, { bg: '#1d4ea8', y: 2.2 });
    signBoard(K, ['دروازه شمال', 'به ' + nName], 8.6, b.z1 - 3.2, PI, 3.4, 1.5, { bg: '#1d4ea8', y: 1.9 });
    K.noTrees = (x, z) => Math.abs(x) < 11 && z > b.z1 - 12;
  } else fence(B, b.x0, b.z1, b.x1, b.z1);
  fence(B, b.x0, -HALF, b.x0, -61);
  if (cfg.westGap) { fence(B, b.x0, -47, b.x0, cfg.westGap[0]); fence(B, b.x0, cfg.westGap[1], b.x0, b.z1); }
  else fence(B, b.x0, -47, b.x0, b.z1);
  fence(B, b.x1, -HALF, b.x1, -61); fence(B, b.x1, -47, b.x1, b.z1);
  for (const gx of [b.x0, b.x1]) for (const gz of [-61, -47]) { box(B, paint(0xf2b705, 0.5, 0.2), 0.5, 3, 0.5, gx, 0, gz, 0, { col: true }); box(B, M.hazard, 0.52, 0.5, 0.52, gx, 2.6, gz); }
  // no invisible walls anywhere: the fences, the guard rails along the corridors, the hills and the
  // mountains are what stop you, and they are solid where you see them. The gates stay open: the
  // transit road (west and east) and the north road lead out to their tunnels, and a tunnel takes
  // whoever goes in (on foot or driving) to the next zone
  guardRail(K, -TUNNEL_X + 1, GATE_Z0 - 0.1, b.x0 - 0.4, GATE_Z0 - 0.1);
  guardRail(K, -TUNNEL_X + 1, GATE_Z1 + 0.1, b.x0 - 0.4, GATE_Z1 + 0.1);
  guardRail(K, b.x1 + 0.4, GATE_Z0 - 0.1, TUNNEL_X - 1, GATE_Z0 - 0.1);
  guardRail(K, b.x1 + 0.4, GATE_Z1 + 0.1, TUNNEL_X - 1, GATE_Z1 + 0.1);
  K.corridors = [[-TUNNEL_X - 50, GATE_Z0 - 1, b.x0, GATE_Z1 + 1], [b.x1, GATE_Z0 - 1, TUNNEL_X + 50, GATE_Z1 + 1]];
  if (cfg.northGate) {
    guardRail(K, -N_GATE + 0.1, b.z1 + 0.4, -N_GATE + 0.1, NORTH_TUNNEL_Z - 1);
    guardRail(K, N_GATE - 0.1, b.z1 + 0.4, N_GATE - 0.1, NORTH_TUNNEL_Z - 1);
    K.corridors.push([-N_GATE - 1, b.z1, N_GATE + 1, NORTH_TUNNEL_Z + 50]);
    K.northGate = true;
  }
  // where each gate leads
  const L = K.links || {};
  if (L.w) signBoard(K, [L.w.short + ' ↑', 'تونل غرب'], b.x0 + 7, GATE_Z0 - 2.4, PI / 2, 3.4, 1.5, { bg: '#1d4ea8', y: 1.9 });
  if (L.e) signBoard(K, [L.e.short + ' ↑', 'تونل شرق'], b.x1 - 7, GATE_Z0 - 2.4, -PI / 2, 3.4, 1.5, { bg: '#1d4ea8', y: 1.9 });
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
  for (let x = b.x0 + 10; x <= b.x1 - 10; x += 20) K.lampHeads.push(lamp(B, x, -49.6, PI));
  for (const h of K.lampHeads) addGlow(K.group, h[0], h[1], h[2], 3.2);
  // lamps along the main road go in once the zone is built, so none ends up in a cross road
  K.roadLamps = [];
  for (let z = -36; z <= 60; z += 16) K.roadLamps.push([5.4, z, -PI / 2], [-5.4, z + 8, PI / 2]);
  backdrop(K, cfg.backdrop || 'mountains', !!cfg.northGate);
}

export function backdrop(K, kind, ridge) {
  const B = K.B;
  // mountains all round, kept clear of the roads and of the tunnels so none cuts through a bore
  const bores = [[-TUNNEL_X - 23, ROAD_Z], [TUNNEL_X + 23, ROAD_Z]], bd = K.bounds || { x0: -HALF, x1: HALF, z1: HALF };
  if (ridge) bores.push([0, NORTH_TUNNEL_Z + 23]);
  const peaks = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * PI * 2 + rand(-0.05, 0.05), h = rand(80, 190), w = rand(90, 150);
    let r = rand(380, 480);
    while (bores.some(([bx, bz]) => Math.hypot(Math.cos(a) * r - bx, Math.sin(a) * r - bz) < w * 0.5 + 40)) r += 10;
    peaks.push([Math.cos(a) * r, Math.sin(a) * r, w, h, rand(0.7, 1), rand(0, 3)]);
  }
  const st = (e0, e1, v) => { const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const clear = (x, z) => {
    let k = 1;
    for (const [bx, bz] of bores) k = Math.min(k, st(34, 92, Math.hypot(x - bx, z - bz)));
    if (Math.abs(x) < TUNNEL_X + 40) k = Math.min(k, st(18, 70, Math.abs(z - ROAD_Z)));
    if (ridge && z > 0 && z < NORTH_TUNNEL_Z + 40) k = Math.min(k, st(18, 70, Math.abs(x)));
    return Math.min(k, st(16, 90, Math.max(bd.x0 - x, x - bd.x1, -HALF - z, z - bd.z1)));
  };
  mountains(K, peaks, clear, K.mountMat || M.range, WORLD + 50);
  if (kind === 'city' || kind === 'both') {
    // a distant skyline: never on a road, and behind the ridge where the city road has its tunnel
    const zz = ridge ? [NORTH_TUNNEL_Z + 70, NORTH_TUNNEL_Z + 170] : [150, 260];
    let placed = 0, tries = 0;
    const taken = [];
    while (placed < 26 && tries++ < 400) {
      const x = rand(-240, 240), z = rand(zz[0], zz[1]), w = rand(14, 30), d = rand(14, 30), h = rand(ridge ? 45 : 20, ridge ? 110 : 85);
      if (Math.abs(x) - w / 2 < 16) continue;
      // not inside a mountain: only a corner of the roof would stick out of the slope
      if (tries < 340 && Math.max(terrainAt(x, z), terrainAt(x - w / 2, z - d / 2), terrainAt(x + w / 2, z - d / 2)) > (tries < 200 ? 9 : 18)) continue;
      if (taken.some((t) => Math.abs(t[0] - x) < (t[2] + w) / 2 + 3 && Math.abs(t[1] - z) < (t[3] + d) / 2 + 3)) continue;
      taken.push([x, z, w, d]);
      // a few kinds of wall shared by all towers; some step back on their way up, with plant and masts on top
      const kinds = K.towers || (K.towers = [['#c9c2b6', '#2c3e50', 0], ['#9aa3ad', '#24405c', 1], ['#d7cfc0', '#2c3e50', 0], ['#5d6874', '#1d3a58', 2], ['#b59a82', '#2f3f4c', 1]].map(([c, g, st], i) => facadeMat(100 + i, c, 4, 4, g, st)));
      const mat = kinds[placed % kinds.length], far = { cast: false }, part = (pw, ph, pd, y0, m2 = mat) => { const g = m2 === mat ? boxUV(pw, ph, pd, 13, 13.6) : new THREE.BoxGeometry(pw, ph, pd); g.translate(x, y0 + ph / 2, z); B.addGeo(g, m2, far); };
      const tiers = h > 48 ? 1 + (placed % 3) : 1; let y0 = 0, tw = w, td = d;
      for (let i = 0; i < tiers; i++) { const ph = i === tiers - 1 ? h - y0 : h * (i ? 0.22 : 0.6); part(tw, ph, td, y0); part(tw + 0.5, 0.9, td + 0.5, y0 + ph - 0.2, M.concrete); y0 += ph; tw *= 0.78; td *= 0.78; }
      tw /= 0.78; td /= 0.78; part(tw * 0.42, 3.2, td * 0.36, h, M.concreteDark); if (placed % 2) part(0.35, 9 + (placed % 4) * 3, 0.35, h + 3, M.darkSteel);
      colBox(x, z, w / 2, d / 2, -5, h);
      placed++;
    }
  }
}

// a hill with a road tunnel: portal at (x,z), the road runs into it along yaw (0 = +z)
export const TUNNEL_X = 300, NORTH_TUNNEL_Z = 200;
export function tunnel(K, x, z, yaw, label, wide = 90, depth = 46, cfg = {}) {
  const B = K.B, c = Math.cos(yaw), s = Math.sin(yaw);
  // local (u across, v into the hill) -> world
  const W = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  const conc = M.concreteDark, w = cfg.w || 11, h = cfg.h || 7.2;
  // portal face with the opening
  for (const k of [-1, 1]) { const [px, pz] = W(k * (w / 2 + 6), -0.6); box(B, conc, 12, 13, 1.6, px, 0, pz, yaw, { col: true }); }
  { const [px, pz] = W(0, -0.6); box(B, conc, w + 0.2, 13 - h, 1.6, px, h, pz, yaw); box(B, M.hazard, w, 0.4, 1.7, px, h - 0.4, pz, yaw); }
  { const [px, pz] = W(0, -1.5); signBoardFlat(K, label, px, h + 2.6, pz, yaw); }
  // the bore: dark walls, a row of lights in the roof
  const dark = tunnelMat();
  // solid walls and roof; the hill over it is ground you can walk on, cut away where the bore runs
  for (const k of [-1, 1]) { const [px, pz] = W(k * (w / 2 + 0.3), depth / 2); box(B, dark, 0.6, h, depth, px, 0, pz, yaw, { cast: false, col: true }); }
  { const [px, pz] = W(0, depth / 2); colBox(px, pz, w / 2 + 0.6, depth / 2, h, h + 0.6, yaw); }
  addBore(x, z, yaw, w / 2 + 0.6, h, -2.2, depth + 0.6);
  { const [ax, az] = W(-w / 2 - 0.6, 0), [bx, bz] = W(w / 2 + 0.6, depth + 0.6); (K.tunnels || (K.tunnels = [])).push([Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)]); }
  { const [px, pz] = W(0, depth / 2); box(B, dark, w + 1.2, 0.6, depth, px, h, pz, yaw, { cast: false }); }
  { const [px, pz] = W(0, depth + 0.3); box(B, dark, w + 1.2, h + 0.6, 0.6, px, 0, pz, yaw, { cast: false, col: true }); }
  { const [px, pz] = W(0, depth / 2); B.add(GEO.plane || (GEO.plane = new THREE.PlaneGeometry(1, 1)), M.asphalt, px, 0.03, pz, -PI / 2, 0, yaw, w, depth, 1, { cast: false }); }
  for (let i = 0; i < Math.floor((depth - 4) / 6); i++) { const [px, pz] = W(0, 3 + i * 6); box(B, M.amberLight, 0.5, 0.08, 1.2, px, h - 0.1, pz, yaw, { cast: false }); }
  // the hill over it
  // (it starts just behind the headwall so it never covers the opening)
  const hill = new THREE.SphereGeometry(1, 48, 20, 0, PI * 2, 0, PI / 2);
  const rv = cfg.rv || 36 + wide * 0.2, [hx, hz] = W(0, rv + 1.5);
  const m = K.mesh(hill, boredHill(x, z, yaw, w / 2 + 0.25, h + 0.2, depth + 0.5, K.hillMat), hx, -3, hz, 0, yaw, 0, false);
  m.scale.set(wide, cfg.hh || 36, rv); m.receiveShadow = false;
  addDome(hx, hz, yaw, wide, cfg.hh || 36, rv, -3);
  // the portal head is solid too, so you can stand on it from the hill
  { const [px, pz] = W(0, -0.6); colBox(px, pz, w / 2 + 12, 0.8, h, 13, yaw); }
  // wing walls hold the slope beside the headwall
  for (const k of [-1, 1]) { const [px, pz] = W(k * (w / 2 + 15.5), 3); box(B, conc, 1.2, 8, 9, px, 0, pz, yaw + k * 0.5); }
}
// hill material with the tunnel bore cut out of it (fragments inside the bore are dropped)
function boredHill(x, z, yaw, hw, h, depth, base) {
  const src = base || M.hillGrass, m = ownMat(src.clone());
  m.defines = Object.assign({}, src.defines);
  const bore = new THREE.Vector4(x, z, Math.cos(yaw), Math.sin(yaw)), size = new THREE.Vector3(hw, h, depth);
  m.onBeforeCompile = (sh) => {
    enhance.call(m, sh);
    sh.uniforms.uBore = { value: bore }; sh.uniforms.uBoreSize = { value: size };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBoreW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBoreW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBoreW;\nuniform vec4 uBore;\nuniform vec3 uBoreSize;')
      .replace('void main() {', 'void main() {\n  vec2 bd = vBoreW.xz - uBore.xy;\n  float bu = bd.x * uBore.z - bd.y * uBore.w, bv = bd.x * uBore.w + bd.y * uBore.z;\n  if (abs(bu) < uBoreSize.x && vBoreW.y < uBoreSize.y && bv > -2.0 && bv < uBoreSize.z) discard;');
  };
  m.customProgramCacheKey = () => 'boredHill' + G.quality;
  return m;
}
function tunnelMat() { return GEO._tunnelMat || (GEO._tunnelMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.95 })); }
function signBoardFlat(K, text, x, y, z, yaw) {
  const t = signTexture([text], { bg: '#0b4d2c', w: 512, h: 96 });
  const mat = ownMat(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), true);
  K.mesh(new THREE.PlaneGeometry(7, 1.3), mat, x, y, z, 0, yaw + PI, 0, false);
}

// decorative trees outside the fence
export function outerTrees(K, n = 40, treeFn) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, PI * 2), r = rand(80, 140);
    const b = K.bounds || { x0: -HALF, x1: HALF, z1: HALF };
    const x = Math.cos(a) * r * (b.x1 - b.x0) / (2 * HALF), z = Math.sin(a) * r;
    if (Math.abs(z - ROAD_Z) < 10) continue;
    if (x > b.x0 - 6 && x < b.x1 + 6 && z > -HALF - 6 && z < b.z1 + 6) continue;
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
// painted fronts are shared by the buildings of a zone and freed with the last one that shows them
const fronts = new Map();
const take = (key, make) => { let e = fronts.get(key); if (!e) fronts.set(key, e = { t: make(), n: 0 }); e.n++; return e.t; };
const give = (key) => { const e = fronts.get(key); if (e && --e.n <= 0) { for (const k in e.t) e.t[k] && e.t[k].dispose && e.t[k].dispose(); fronts.delete(key); } };
export function facadeMat(seed, wall, cols = 2, rows = 2, glass = '#2e4457', style = 0) {
  const s3 = seed % 3 + 1, kr = [G.quality, s3, cols, rows, style].join('|'), kc = kr + '|' + wall + '|' + glass, low = G.quality === 'low'; let made = null;
  const rel = low ? null : take(kr, () => { made = facadeTextures(s3, wall, glass, cols, rows, style); return { normal: made.normal, rough: made.rough }; });
  const f = Object.assign({}, rel, take(kc, () => { const q = made || facadeTextures(s3, wall, glass, cols, rows, style, !low); return { map: q.map, emissive: q.emissive }; }));
  const m = ownMat(f.rough ? new THREE.MeshStandardMaterial({ map: f.map, normalMap: f.normal, normalScale: new THREE.Vector2(0.8, 0.8), roughnessMap: f.rough, metalnessMap: f.rough, roughness: 1, metalness: 1, emissive: 0xffffff, emissiveIntensity: 0 })
    : new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.82 }), true);
  if (f.rough) { m.userData.room = new THREE.Vector4(cols, rows, seed % 97, 0); m.defines.SRF_ROOM = ''; }
  m.userData.night = 1.1; nightEmissive.add(m); m.userData.free = () => { give(kc); if (!low) give(kr); };
  return m;
}
// building with real windows; bay = metres per window column, floor = metres per storey
export function facadeBuilding(K, x, z, w, d, h, seed, wall, o = {}) {
  const cols = 2, rows = 2, bay = o.bay || 4, floor = o.floor || 3.4;
  const mat = facadeMat(seed, wall, cols, rows, o.glass, o.style || 0);
  const m = K.mesh(boxUV(w, h, d, cols * bay, rows * floor), mat, x, h / 2, z, 0, o.ry || 0, 0);
  box(K.B, o.roof || M.concreteDark, w + 0.4, 0.4, d + 0.4, x, h, z, o.ry || 0);
  colBox(x, z, w / 2, d / 2, 0, h + 0.4, o.ry || 0);
  if (o.ac) for (let i = 0; i < o.ac; i++) { const ax = x + rand(-w / 3, w / 3), az = z + rand(-d / 3, d / 3); box(K.B, M.sheetGrey, 1.6, 1.0, 1.2, ax, h + 0.4, az); cyl(K.B, M.darkSteel, 0.42, 0.06, ax, h + 1.4, az, 16); box(K.B, M.black, 1.3, 0.5, 0.02, ax, h + 0.65, az + 0.61); }
  // plinth, a band under the roof, a parapet and downpipes at two corners
  const ry = o.ry || 0, cs = Math.cos(ry), sn = Math.sin(ry), at = (u, v) => [x + u * cs + v * sn, z - u * sn + v * cs];
  box(K.B, M.concrete, w + 0.12, 0.45, d + 0.12, x, 0, z, ry); box(K.B, M.concrete, w + 0.24, 0.22, d + 0.24, x, h - 0.32, z, ry);
  for (const [u, v, a, b] of [[0, d / 2 + 0.1, w + 0.4, 0.2], [0, -d / 2 - 0.1, w + 0.4, 0.2], [w / 2 + 0.1, 0, 0.2, d + 0.4], [-w / 2 - 0.1, 0, 0.2, d + 0.4]]) { const [px, pz] = at(u, v); box(K.B, M.concrete, a, 0.5, b, px, h + 0.4, pz, ry); }
  for (const s of [-1, 1]) { const [px, pz] = at(s * (w / 2 - 0.25), d / 2 + 0.08); cyl(K.B, M.sheetGrey, 0.055, h - 0.3, px, 0.1, pz, 8); }
  return m;
}
