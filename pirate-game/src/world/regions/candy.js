// «جزیره‌ی شیرینی» — Candy island: pastel sugar beaches, mint & pink frosting meadows, walkable gumdrop hills,
// lollipop & cotton-candy trees, a gingerbread village with a candy shop, a giant ice-cream cone, a chocolate pond with a
// fountain and a chocolate stream, jelly trampolines, waddling gummy bears and 10 hidden candies to collect.
import * as THREE from 'three';
import { rng, clamp, smoothstep } from '../../core/util.js';
import { buildingMaterials } from '../../models/buildings.js';
import { Character } from '../../models/character.js';
import { Butterflies } from '../../models/animals.js';
import { Geo, vcMat, instanced, scatter, paintTerrain, glowPoints, registerNight, regionState, talk, kept, signMat, trackNight, nearSwitch, PI, TAU } from './packb.js';
import * as CM from './candy-models.js';

const { CANDY } = CM;
// gumdrop hills (local x, z, radius, height, colour)
const GUMS = [[-72, -22, 18, 9, 0xff4f6d], [-38, -80, 15, 8, 0x4fd86a], [62, -58, 17, 10, 0xa66bff], [86, 8, 14, 7, 0xffa23a], [-88, 42, 13, 6.5, 0xffd84a], [74, 62, 12, 6, 0xff7ac8]];

export const biome = { sand: 0xffd0e2, wet: 0xeea6c4, grass: 0x86e8bb, grass2: 0xffb3d6, rock: 0x9b5b3e, under: 0xf2c3d8 };
export const veg = [
  ['flowers', 70, 'land', [0.9, 1.4], { colors: [0xff8fc8, 0xffffff, 0xffd1ec] }], ['flowers', 40, 'land', [0.9, 1.3], { colors: [0xb98cff, 0x8fe8ff, 0xfff07a] }],
  ['grass', 50, 'land', [0.7, 1.0]], ['shell', 24, 'beach'], ['starfish', 10, 'beach'], ['coral', 46, 'shallow'],
];

export function shape(isl, c) {
  const { t } = c; if (t >= 1) return c.under(t);
  let y = c.land(t, 11) + 2.4 * smoothstep(0.86, 0.62, t); // frosting plateau above a pink sugar beach
  const lx = c.x - isl.x, lz = c.z - isl.z;
  for (const g of GUMS) { const d = Math.hypot(lx - g[0], lz - g[1]) / g[2]; if (d < 1) y += g[3] * Math.pow(1 - d * d, 0.55) * smoothstep(1, 0.75, t); }
  return y;
}

export function plan(c) {
  const { isl, H } = c; const X = (lx) => isl.x + lx, Z = (lz) => isl.z + lz;
  const plaza = { x: X(0), z: Z(52) }; const py = Math.max(2.6, H(plaza.x, plaza.z)); c.zone(plaza.x, plaza.z, 19, py, 14); c.L('plaza', { ...plaza, y: py });
  // path from the plaza to the south beach
  let bz = 52; while (bz < 260 && H(X(0), Z(bz)) > 0.5) bz += 2; c.path(X(0), Z(70), X(0), Z(bz + 2), 2.4); c.L('beach', { x: X(0), z: Z(bz), y: H(X(0), Z(bz - 6)) });
  const ice = { x: X(4), z: Z(-26) }; const iy = H(ice.x, ice.z) - 0.3; c.zone(ice.x, ice.z, 6, iy, 9); c.L('icecream', { ...ice, y: iy });
  const pond = { x: X(-42), z: Z(12) }; const pg = H(pond.x, pond.z); const pondY = pg - 0.2; c.zone(pond.x, pond.z, 9.5, pondY - 0.8, 5); isl.keep.push({ x: pond.x, z: pond.z, r: 12 }); c.L('pond', { ...pond, y: pondY });
  // chocolate stream: from the pond edge down to the sea, always downhill-ish
  const pts = []; let x = pond.x - 9, z = pond.z + 4; let dx = -0.85, dz = 0.5;
  for (let i = 0; i < 70; i++) { pts.push({ x, z }); const h = H(x, z); if (h < -0.3) break; let best = null, bh = 1e9; for (const da of [-0.5, -0.25, 0, 0.25, 0.5]) { const a = Math.atan2(dx, dz) + da; const nx = x + Math.sin(a) * 3, nz = z + Math.cos(a) * 3; const nh = H(nx, nz) + Math.abs(da) * 0.4; if (nh < bh) { bh = nh; best = [Math.sin(a), Math.cos(a)]; } } dx = dx * 0.6 + best[0] * 0.4; dz = dz * 0.6 + best[1] * 0.4; const l = Math.hypot(dx, dz); dx /= l; dz /= l; x += dx * 3; z += dz * 3; }
  c.L('stream', { pts }); for (let i = 0; i < pts.length; i += 2) isl.keep.push({ x: pts[i].x, z: pts[i].z, r: 2.4 });
  // gumdrop tops (keep vegetation off them)
  for (const g of GUMS) isl.keep.push({ x: X(g[0]), z: Z(g[1]), r: g[2] * 0.95 });
  isl.keep.push({ x: ice.x, z: ice.z, r: 9 });
}

export function surface(x, z, y, isl) {
  const L = isl.landmarks; if (L.pond && Math.hypot(x - L.pond.x, z - L.pond.z) < 9.6) return 'sand';
  if (L.plaza && Math.hypot(x - L.plaza.x, z - L.plaza.z) < 15.5) return 'stone';
  return null;
}

export function decorate(c) {
  const { game, isl } = c; const W = game.world; const L = isl.landmarks; const H = (x, z) => game.terrain.heightAt(x, z);
  const r = rng(isl.seed * 7 + 1); const ox = isl.x, oz = isl.z; const lh = (lx, lz) => H(ox + lx, oz + lz);
  trackNight(game);
  const S = () => regionState(game, 'candy');
  const Mm = CM.matte(), Mg = CM.gloss(); const BM = buildingMaterials(); const lamp = CM.lampMat(); registerNight(game, lamp, BM.window, CM.pickupParts()[0].material);
  // ---- terrain paint: gumdrop hills, sugar-glazed tops
  const gumC = GUMS.map((g) => new THREE.Color(g[4])); const tmp = new THREE.Color();
  paintTerrain(isl, (x, z, y, col) => {
    const lx = x - ox, lz = z - oz;
    for (let i = 0; i < GUMS.length; i++) { const g = GUMS[i]; const d = Math.hypot(lx - g[0], lz - g[1]) / g[2]; if (d < 1.06) { tmp.copy(gumC[i]).offsetHSL(0, 0.05, (1 - d) * 0.12 - 0.04); col.lerp(tmp, clamp((1.06 - d) / 0.12, 0, 1)); return true; } }
    return false;
  }, GUMS.map((g) => ({ x: ox + g[0], z: oz + g[1], r: g[2] * 1.1 })));

  // ================================================================ static structures (one Geo -> few draw calls)
  const G = new Geo(); const D = new Geo(); // G casts shadows, D = small details
  const local = (wx, wz) => [wx - ox, wz - oz];
  // ---- plaza: cookie disc with icing rings + giant lollipop
  const pz = L.plaza; const [plx, plz] = local(pz.x, pz.z); const py = pz.y;
  const cookie = new THREE.RingGeometry(0.01, 15.5, 40, 14).rotateX(-PI / 2); const ca = new THREE.Color(0xd99a52), cb = new THREE.Color(0xf6e6ee), cc = new THREE.Color(0xe86a9c), cd = new THREE.Color(0x5a2e16);
  D.add(Mm, cookie, { p: [plx, py + 0.06, plz], paint: (x, y, z) => { const rr = Math.hypot(x, z); return rr > 14.4 ? cb : rr > 13.2 ? cc : rr < 3 ? cb : (Math.sin(x * 0.9) * Math.sin(z * 0.9) > 0.55 ? cd : ca); } });
  G.push(plx, py, plz, 0); CM.giantLollipop(G); G.pop();
  // ---- houses around the plaza (facing its centre), candy shop at the back
  const houses = [[-2.35, 'house', 0xc27a3e], [2.35, 'house', 0xb86f36], [-1.35, 'house', 0xd08a48], [PI, 'shop', 0xc98242]];
  let shop = null;
  for (const [a, kind, colr] of houses) {
    const d = kind === 'shop' ? 13.5 : 12.8; const hx = plx + Math.sin(a) * d, hz = plz + Math.cos(a) * d; const yaw = a + PI;
    G.push(hx, py, hz, yaw);
    if (kind === 'shop') {
      CM.gingerHouse(G, { w: 7, d: 5, h: 3.4, roofH: 2.6, seed: 9, color: colr, windowMat: BM.window, wins: [[-2.3, 1.9], [2.3, 1.9]] });
      // striped awning + counter + sign + candy jars
      const pk = new THREE.Color(CANDY.pink), wt = new THREE.Color(CANDY.white);
      D.push(hx, py, hz, yaw);
      D.add(BM.cloth, new THREE.PlaneGeometry(5.2, 1.6, 8, 1).rotateX(-PI / 2 + 0.5), { p: [0, 3.05, 3.2], paint: (x) => (Math.floor((x + 2.6) / 0.65) % 2 ? pk : wt) });
      for (let i = 0; i < 9; i++) D.sph(Mm, 0.18, -2.5 + i * 0.625, 2.7, 3.85, { color: i % 2 ? CANDY.pink : CANDY.white, s: [1.6, 1, 1] });
      D.box(Mm, 4.2, 1.0, 0.8, 0, 0.5, 3.0, { color: CANDY.cream }); D.box(Mm, 4.4, 0.12, 1.0, 0, 1.06, 3.0, { color: CANDY.pink });
      for (let i = 0; i < 5; i++) { const jx = -1.6 + i * 0.8; D.cyl(Mg, 0.2, 0.2, 0.45, jx, 1.35, 3.0, { color: [CANDY.red, CANDY.mint, CANDY.yellow, CANDY.purple, CANDY.orange][i], seg: 8 }); D.cyl(Mm, 0.22, 0.22, 0.08, jx, 1.6, 3.0, { color: CANDY.white, seg: 8 }); }
      D.box(signMat('شیرینی‌فروشی', 0xe84f8f, '#fff4fa', '🍭'), 3.6, 0.9, 0.12, 0, 4.15, 2.62, {});
      D.pop();
      G.colBox(0, 0.5, 3.0, 4.3, 1.0, 0.9);
      shop = { x: ox + hx, z: oz + hz, y: py, yaw, fx: Math.sin(yaw), fz: Math.cos(yaw) };
    } else CM.gingerHouse(G, { w: 5, d: 4.4, h: 3, seed: Math.round(a * 10), color: colr, windowMat: BM.window });
    G.pop();
  }
  // ---- candy lamps + string lights around the plaza
  const lampPts = [];
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; if (Math.abs(((a + PI) % TAU) - PI) < 0.3) continue; lampPts.push([plx + Math.sin(a) * 15.8, plz + Math.cos(a) * 15.8]); }
  for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) lampPts.push([sd * 3.4, plz + 22 + i * 14]);
  for (const [x, z] of lampPts) { const y = lh(x, z); D.push(x, y, z, 0); CM.caneInto(D, Mm, 3.2, 0.09, 0.0001, { freq: 6 }); D.add(lamp, CM.gumdropGeo(0.32, 0.45, 3), { p: [0, 3.25, 0], color: [CANDY.pink, CANDY.yellow, CANDY.mint, CANDY.lilac][Math.abs(Math.round(x + z)) % 4] }); D.colCyl(0, -0.5, 0, 0.18, 3.5); D.pop(); }
  // string lights between the plaza lamps
  for (let i = 0; i < lampPts.length && i < 6; i++) {
    const a = lampPts[i], b = lampPts[(i + 1) % Math.min(6, lampPts.length)]; const ya = lh(a[0], a[1]) + 3.1, yb = lh(b[0], b[1]) + 3.1;
    const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, ya + (yb - ya) * t - Math.sin(t * PI) * 0.9, a[1] + (b[1] - a[1]) * t)); }
    D.tube(Mm, pts, 0.025, { color: 0xb05a86, seg: 10, rs: 3 });
    for (let k = 1; k < 8; k++) { const p = pts[k]; D.sph(lamp, 0.11, p.x, p.y - 0.12, p.z, { color: [CANDY.red, CANDY.yellow, CANDY.mint, CANDY.blue, CANDY.pink][k % 5], ws: 6, hs: 5 }); }
  }
  // ---- candy-cane arches along the path + fence
  const bch = L.beach; const [, blz] = local(bch.x, bch.z);
  { let k = 0; for (let z = plz + 24; z < blz - 4; z += 26, k++) { const y = lh(0, z); G.push(0, y, z, 0);
    for (const sd of [-1, 1]) { G.push(sd * 2.6, 0, 0, sd < 0 ? 0 : PI); CM.caneInto(G, Mg, 5.2, 0.24, 1.35, { freq: 3.5, c1: k % 2 ? CANDY.mint : CANDY.red }); G.pop(); G.colCyl(sd * 2.6, -0.5, 0, 0.3, 5.5); }
    G.add(Mg, CM.gumdropGeo(0.5, 0.6, k % 3), { p: [0, 5.15, 0], color: [CANDY.red, CANDY.mint, CANDY.yellow, CANDY.purple][k % 4] }); G.pop(); } }
  // peppermint stepping stones along the path (instanced)
  { const mats = []; const cols = []; for (let z = plz + 17; z < blz + 2; z += 2.3) { const x = Math.sin(z * 0.37) * 0.5; const y = Math.max(lh(x, z), 0.05); mats.push(new THREE.Matrix4().compose(new THREE.Vector3(ox + x, y + 0.02, oz + z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, z, 0)), new THREE.Vector3(1, 1, 1))); cols.push([CANDY.red, CANDY.mint, CANDY.red, 0xff7ab8][mats.length % 4]); }
    const pm = new Geo(); const W0 = new THREE.Color(CANDY.white), T1 = new THREE.Color(0xffffff); const ring = new THREE.RingGeometry(0.01, 0.95, 18, 3).rotateX(-PI / 2);
    pm.add(CM.tint(), ring, { p: [0, 0.09, 0], paint: (x, y, z) => (Math.sin(Math.atan2(z, x) * 4 + Math.hypot(x, z) * 3) > 0 ? T1 : W0) }); pm.add(CM.tint(), new THREE.CylinderGeometry(0.95, 0.95, 0.09, 18, 1, true), { p: [0, 0.045, 0], color: 0xffffff });
    for (const g of pm.groups.get(CM.tint())) { const cc = g.attributes.color, t = g.attributes.aTint; for (let i = 0; i < cc.count; i++) if (cc.getZ(i) < 0.95) t.setX(i, 0); }
    const pg = instanced(pm.parts(), mats, { colors: cols }); pg.name = 'peppermints'; isl.meshes.deco.add(pg); }
  for (let z = plz + 19; z < blz - 3; z += 3.6) for (const sd of [-1, 1]) { const x = sd * 3.2; const y = lh(x, z); D.push(x, y, z, sd < 0 ? 0 : PI); CM.caneInto(D, Mg, 1.0, 0.06, 0.16, { freq: 12 }); D.pop(); }
  // ---- ice cream cone on the hill
  const ic = L.icecream; const [icx, icz] = local(ic.x, ic.z); G.push(icx, ic.y - 2.2, icz, 0.6); CM.iceCream(G, r); G.pop();
  // the cone is stuck tip-first into the hill, sitting in a melted strawberry puddle
  { const pud = new THREE.CircleGeometry(1, 28); const pp = pud.attributes.position; for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), y = pp.getY(i); const a = Math.atan2(y, x); const k = Math.hypot(x, y) > 0.5 ? 1 + 0.22 * Math.sin(a * 5) + 0.12 * Math.sin(a * 9 + 1) : 1; pp.setXY(i, x * k, y * k); } pud.rotateX(-PI / 2);
    D.add(Mg, pud, { p: [icx, ic.y + 0.07, icz], s: [4.6, 1, 4.6], color: 0xff9cc8 }); D.add(Mg, CM.gumdropGeo(2.2, 0.55, 7, 14, 4), { p: [icx, ic.y - 0.05, icz], color: 0xff9cc8 }); }
  // little "rocky road" scoop rocks around it
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + 0.3, d = 7.5 + r() * 3; const x = icx + Math.sin(a) * d, z = icz + Math.cos(a) * d; const y = lh(x, z); const s = 0.8 + r() * 0.9; G.add(Mg, CM.gumdropGeo(1.0 * s, 0.9 * s, i), { p: [x, y - 0.2, z], color: [0xff8fbf, 0x8be8c0, 0x7a4426, 0xfff0d8][i % 4] }); G.colCyl(x, y - 1, z, 0.9 * s, 1 + s); }
  // ---- chocolate pond + fountain + stream
  const pd = L.pond; const [pdx, pdz] = local(pd.x, pd.z);
  D.add(CM.chocoMat(), new THREE.CircleGeometry(9.6, 32).rotateX(-PI / 2), { p: [pdx, pd.y, pdz] });
  for (let i = 0; i < 22; i++) { const a = i / 22 * TAU; const x = pdx + Math.sin(a) * 9.9, z = pdz + Math.cos(a) * 9.9; G.add(Mm, new THREE.CylinderGeometry(0.75, 0.85, 0.35, 8), { p: [x, lh(x, z) + 0.05, z], r: [0, a, 0], color: i % 2 ? 0xf3d6a4 : 0xe8c08a }); }
  G.push(pdx, pd.y - 0.6, pdz, 0); CM.chocoFountain(G); G.pop();
  { const pts = L.stream.pts; if (pts.length > 2) { const pos = [], uv = [], idx = []; let v = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)]; let tx = q.x - o.x, tz = q.z - o.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const w = 1.25 + Math.sin(i * 0.7) * 0.2;
      for (const sd of [-1, 1]) { const x = p.x - tz * w * sd, z = p.z + tx * w * sd; pos.push(x - ox, Math.max(H(x, z), -0.2) + 0.09, z - oz); uv.push(sd * 0.5 + 0.5, v); }
      if (i) { const k = (i - 1) * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } v += 3 / 5; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    D.add(CM.chocoMat(), g, {}); } }
  // ---- jelly trampolines (instanced, squash on bounce)
  const jel = [{ lx: plx - 8.5, lz: plz + 5.5, col: 0xff3d6a }, { lx: plx + 8.5, lz: plz + 5.5, col: 0x48e07a }];
  for (const j of jel) { j.y = py; j.x = ox + j.lx; j.z = oz + j.lz; j.sq = 0; j.cl = W.colliders.add({ type: 'box', x: j.x, y: py + 0.55, z: j.z, w: 2.9, h: 1.1, d: 2.9 }, 'candy'); }
  const jG = new Geo(); jG.add(CM.jellyMat(), CM.jellyGeo(), { color: 0xffffff }); const jParts = jG.parts();
  const jMats = jel.map((j) => new THREE.Matrix4().makeTranslation(j.x, j.y, j.z)); const jMesh = instanced(jParts, jMats, { colors: jel.map((j) => j.col), dynamic: true }).children[0]; jMesh.renderOrder = 2; isl.meshes.deco.add(jMesh);
  // finish static meshes
  const gs = G.group(true, true); gs.position.set(ox, 0, oz); isl.meshes.deco.add(gs);
  const ds = D.group(false, true); ds.position.set(ox, 0, oz); isl.meshes.deco.add(ds);
  W.colliders.addLocal(G.cols, ox, 0, oz, 0, 'candy'); W.colliders.addLocal(D.cols, ox, 0, oz, 0, 'candy');

  // ================================================================ instanced candy vegetation
  const avoid = [{ x: pz.x, z: pz.z, r: 22 }, { x: ic.x, z: ic.z, r: 10 }, { x: pd.x, z: pd.z, r: 12 }];
  const sh = (game.quality?.shadows || 0) > 0;
  scatter(c, CM.lollipopTree(30), { count: 34, seed: 200, avoid, minH: 1.4, scale: [0.85, 1.35], collider: { r: 0.35, h: 3.2 }, shadow: sh, colors: [CANDY.pink, CANDY.mint, CANDY.red, CANDY.purple, CANDY.orange, CANDY.blue, 0xffd84a], name: 'lollipop' });
  scatter(c, CM.cottonTree(60), { count: 24, seed: 300, avoid, minH: 1.6, scale: [0.9, 1.4], collider: { r: 0.3, h: 3 }, shadow: sh, colors: [0xffa8d8, 0xa8d8ff, 0xe0b8ff, 0xfff0a0], name: 'cotton' });
  scatter(c, CM.gumdropBush(1), { count: 44, seed: 401, avoid, minH: 1.0, scale: [0.8, 1.5], small: true, near: 260, name: 'gumbush' });
  scatter(c, CM.bonbon(), { count: 16, seed: 500, avoid, minH: 0.6, scale: [1.2, 2.2], tilt: true, sink: 0.12, collider: { r: 0.8, h: 0.9 }, colors: [CANDY.red, CANDY.purple, CANDY.mint, CANDY.orange, CANDY.blue], name: 'bonbon' });
  // sprinkles near the paths and plaza
  { const n = Math.round(420 * (game.quality?.density ?? 1)); const mats = [], cols = []; const pal = [CANDY.red, CANDY.yellow, CANDY.blue, CANDY.white, CANDY.mint, CANDY.purple, CANDY.orange];
    for (let i = 0; i < n * 2 && mats.length < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * isl.r * 0.8; const x = ox + Math.sin(a) * d, z = oz + Math.cos(a) * d; const h = H(x, z); if (h < 0.5) continue; if (Math.hypot(x - pd.x, z - pd.z) < 10.5) continue; mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, h + 0.01, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * TAU, 0)), new THREE.Vector3(1.4, 1.4, 1.4))); cols.push(pal[i % pal.length]); }
    const sp = instanced(CM.sprinkleParts(), mats, { colors: cols }); sp.name = 'sprinkles'; isl.meshes.deco.add(sp); nearSwitch(c, sp, 120); }

  // ================================================================ gameplay: jelly trampolines
  const jm = new THREE.Matrix4(), jq = new THREE.Quaternion(), js = new THREE.Vector3(), jp = new THREE.Vector3();
  let boingT = 0;
  c.animate({ update: (dt) => {
    const p = game.player; boingT = Math.max(0, boingT - dt);
    for (let i = 0; i < jel.length; i++) {
      const j = jel[i];
      if (game.mode === 'foot' && !game.inInterior && Math.abs(p.pos.x - j.x) < 1.45 && Math.abs(p.pos.z - j.z) < 1.45 && p.onGround && Math.abs(p.pos.y - (j.y + 1.1)) < 0.12 && p.vy <= 0.01) {
        const big = game.input.held.has('jump') || game.input.pressed.has('jump'); p.vy = big ? 17.5 : 13.5; p.onGround = false; p.state = 'air'; p.fallStart = p.pos.y + 6; p.char.play('jump', true); j.sq = 1;
        game.audio.play('boing', { pos: p.pos }); game.particles.stars?.(jp.set(j.x, j.y + 1.2, j.z), 5); if (!boingT && big) { boingT = 6; game.say('ووووی! بالاتر! بالاتر! قار! 🦘', 2.5); }
      }
      j.sq = Math.max(0, j.sq - dt * 1.6); const w = Math.sin((1 - j.sq) * 18) * j.sq * 0.28;
      jMesh.setMatrixAt(i, jm.compose(jp.set(j.x, j.y, j.z), jq.identity(), js.set(1 + w * 0.6, 1 - w, 1 + w * 0.6)));
    }
    jMesh.instanceMatrix.needsUpdate = true;
  } });

  // ================================================================ gameplay: 10 hidden candies
  const spots = [];
  for (const g of GUMS) spots.push([g[0], g[1], 0]);
  spots.push([icx + 5, icz + 4, 0], [pdx + 3, pdz - 11.5, 0], [plx + 13, plz - 9, 0], [plx - 6, plz + 32, 0]);
  const cand = spots.slice(0, 10).map(([lx, lz], i) => ({ i, x: ox + lx, z: oz + lz, y: lh(lx, lz) + 1.1, ph: i * 0.7 }));
  const pParts = CM.pickupParts(); const pMesh = instanced(pParts, cand.map(() => new THREE.Matrix4()), { dynamic: true, colors: [0xffffff] }).children[0]; pMesh.frustumCulled = false; isl.meshes.deco.add(pMesh);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
  let sparkT = 0;
  c.animate({ update: (dt) => {
    const st = S(); const got = st.got || (st.got = {}); const t = game.time; const p = game.player; sparkT -= dt;
    for (const k of cand) {
      const have = !!got[k.i]; const s = have ? 0.0001 : 1.6;
      pMesh.setMatrixAt(k.i, _m.compose(_v.set(k.x, k.y + Math.sin(t * 2 + k.ph) * 0.18, k.z), _q.setFromEuler(_e.set(0.3, t * 1.8 + k.ph, 0)), _s.set(s, s, s)));
      if (have) continue;
      if (sparkT <= 0 && Math.hypot(p.pos.x - k.x, p.pos.z - k.z) < 40) game.particles.sparkle(_v.set(k.x, k.y, k.z), 1, 0xffb8e0);
      if (game.mode === 'foot' && Math.hypot(p.pos.x - k.x, p.pos.z - k.z) < 1.5 && Math.abs(p.pos.y + 0.8 - k.y) < 2) {
        got[k.i] = Date.now(); const n = Object.keys(got).length; game.audio.play('coin'); game.particles.sparkle(_v.set(k.x, k.y, k.z), 14, 0xff9ad0);
        if (n < cand.length) game.toast(`🍬 آب‌نبات ${fa(n)} از ${fa(cand.length)} پیدا شد!`, 'gold');
        else { st.done = Date.now(); game.audio.play('questComplete'); game.addGold(180); game.addItem('candy', 5); game.addXP(90); game.ui.hud?.banner?.('🍭 همه‌ی آب‌نبات‌ها!', 'شیرینی‌پز یک بسته‌ی بزرگ آب‌نبات جایزه داد'); game.particles.confetti?.(_v.set(p.pos.x, p.pos.y + 2, p.pos.z)); }
      }
    }
    if (sparkT <= 0) sparkT = 0.35;
    pMesh.instanceMatrix.needsUpdate = true;
  } });

  // ================================================================ candy maker (shop keeper)
  if (shop) {
    const ch = new Character({ skin: 0xf2c6a0, hair: 0xf4f4f4, hairStyle: 'bun', hat: 'beret', shirt: 0xffffff, stripes: 0xff7ab8, coat: null, apron: 0xffd1e6, pants: 0xff7ab8, skirt: true, size: 0.95, fat: true, glasses: true }, { name: 'candyMaker' });
    const sx = shop.x + shop.fx * 2.2, sz = shop.z + shop.fz * 2.2; ch.group.position.set(sx, shop.y, sz); ch.group.rotation.y = shop.yaw; isl.meshes.deco.add(ch.group); ch.play('shop'); ch.group.traverse((o) => { o.castShadow = false; });
    let wave = 0;
    c.animate({ update: (dt) => { const cam = game.camera.position; const vis = Math.hypot(cam.x - sx, cam.z - sz) < 95; ch.group.visible = vis; if (!vis) return; const p = game.player.pos; const d = Math.hypot(p.x - sx, p.z - sz); if (d < 6) { ch.group.rotation.y += (Math.atan2(p.x - sx, p.z - sz) - ch.group.rotation.y) * Math.min(1, dt * 4); if (!wave) { wave = 1; ch.play('wave', true); setTimeout(() => ch.play('shop'), 1600); } } else if (d > 10) { wave = 0; ch.group.rotation.y += (shop.yaw - ch.group.rotation.y) * Math.min(1, dt * 2); } if (d < 60) ch.update(dt, 0); } });
    const who = 'خاله قندی';
    W.addInteract({ id: 'candyShop', x: shop.x + shop.fx * 4.2, y: shop.y, z: shop.z + shop.fz * 4.2, r: 3.2, label: 'شیرینی‌فروشی خاله قندی 🍭', icon: '🍭', use: () => {
      const st = S(); const n = Object.keys(st.got || {}).length;
      const hint = st.done ? 'همه‌ی آب‌نبات‌های گمشده رو پیدا کردی، تو قهرمان شیرینی هستی! 🏆' : n ? `تا حالا ${fa(n)} تا از ۱۰ آب‌نبات گمشده‌م رو پیدا کردی! بقیه رو بالای تپه‌های پاستیلی و دور و بر جزیره بگرد.` : 'وای! باد ده تا آب‌نبات کادوپیچ منو برده و روی جزیره پخش کرده! پیداشون کنی جایزه داری!';
      talk(game, [[who, 'سلام عزیز دلم! به شیرین‌ترین جزیره‌ی دنیا خوش اومدی! 🍬'], [who, hint], ['parrot', 'قار! من بیسکویت شکلاتی می‌خوام!']], { choices: [
        { text: 'یه بسته آب‌نبات بخر (۲۵ سکه)', icon: '🍭', onPick: () => { if (game.state.gold < 25) { game.toast('سکه‌ات کمه عزیزم! 🪙', 'red'); game.audio.play('error'); return; } if (game.addItem('candy', 3)) { game.addGold(-25); game.audio.play('buy'); game.say('آب‌نبات! تو بندر گرون‌تر می‌خرنش! قار!', 3); } } },
        { text: 'خداحافظ خاله قندی', icon: '👋', onPick: () => {} },
      ] });
    } });
  }

  // ================================================================ ambient life: gummy bears, butterflies, night sugar-sparkles
  { const bp = CM.gummyBearParts(); const cols = [0xff3d5a, 0x3ddc6a, 0xffd23a, 0xff8a2a, 0xb36bff, 0x6ad0ff]; const bears = cols.map((col, i) => ({ a: i / cols.length * TAU, rad: 6 + (i % 3) * 2.2, spd: (i % 2 ? 0.16 : -0.13), ph: i * 1.7, hop: 0 }));
    const bm = instanced(bp, bears.map(() => new THREE.Matrix4()), { colors: cols, dynamic: true }).children[0]; bm.frustumCulled = false; bm.renderOrder = 2; isl.meshes.deco.add(bm);
    const cx = pz.x, cz = pz.z;
    c.animate({ update: (dt) => { const t = game.time; const p = game.player.pos;
      for (let i = 0; i < bears.length; i++) { const b = bears[i]; const near = Math.hypot(p.x - (cx + Math.sin(b.a) * b.rad), p.z - (cz + Math.cos(b.a) * b.rad)) < 2.5;
        if (!near) b.a += b.spd * dt; else b.hop = Math.min(1, b.hop + dt * 3); b.hop = Math.max(0, b.hop - dt);
        const x = cx + Math.sin(b.a) * b.rad, z = cz + Math.cos(b.a) * b.rad; const yaw = b.a + (b.spd > 0 ? PI / 2 : -PI / 2);
        const wob = Math.sin(t * 7 + b.ph); const yy = py + 0.06 + Math.abs(wob) * 0.08 + (near ? Math.abs(Math.sin(t * 9)) * 0.5 : 0);
        bm.setMatrixAt(i, _m.compose(_v.set(x, yy, z), _q.setFromEuler(_e.set(0, near ? Math.atan2(p.x - x, p.z - z) : yaw, wob * 0.14)), _s.set(1, 1, 1))); }
      bm.instanceMatrix.needsUpdate = true; } }); }
  { const b = new Butterflies(10, 7); b.group.position.set(pd.x + 4, pd.y + 0.6, pd.z - 6); isl.meshes.deco.add(b.group); c.animate(b); const b2 = new Butterflies(8, 6); b2.group.position.set(pz.x, py + 0.5, pz.z - 4); isl.meshes.deco.add(b2.group); c.animate(b2); }
  { const pts = []; for (let i = 0; i < 160; i++) { const a = r() * TAU, d = Math.sqrt(r()) * isl.r * 0.7; const x = ox + Math.sin(a) * d, z = oz + Math.cos(a) * d; const h = H(x, z); if (h < 0.8) continue; pts.push({ x, y: h + 0.6 + r() * 3.5, z }); }
    const gp = glowPoints(game, pts, { colors: [0xff9ad5, 0xfff07a, 0x9affd8, 0xc8a8ff], size: 0.32, drift: 1.4, twinkle: 2.2, seed: 11 }); gp.name = 'candySparkles'; isl.meshes.deco.add(gp); nearSwitch(c, gp, 300); }
  void kept; void vcMat;
}

function fa(n) { return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]); }
