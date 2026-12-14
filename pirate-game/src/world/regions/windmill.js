// «تپه‌های آسیاب بادی» — Windmill Hills: rolling green hills crowned with turning windmills, striped tulip fields, a
// farmhouse and red barn with a hay-bale climbing stack, fluffy sheep in a paddock, goats roaming the slopes, kites on
// long strings and a picnic blanket on the highest hill with a view over the whole sea. The island sits at the edge of
// the world, so its far side ends in white chalk cliffs behind a fence. Everything is laid out in a local frame whose
// +z points back toward the middle of the world (and the wind: all mills face it).
import * as THREE from 'three';
import { rng, lerp, smoothstep } from '../../core/util.js';
import { Butterflies } from '../../models/animals.js';
import { Geo, vcMat, glowMat, instanced, glowPoints, registerNight, regionState, talk, signMat, trackNight, paintTerrain, nearSwitch, scatter, day, sfx, PI, TAU } from './packb.js';
import * as WM from './windmill-models.js';

const EDGE = 2316; // player bound 2350, ship bound 2300: the land past this radius falls into the sea as cliffs
const inA = (isl) => Math.atan2(-isl.x, -isl.z);
function toLocal(isl, x, z) { const a = inA(isl), c = Math.cos(a), s = Math.sin(a); const dx = x - isl.x, dz = z - isl.z; return [dx * c - dz * s, dx * s + dz * c]; }
function toWorld(isl, lx, lz) { const a = inA(isl), c = Math.cos(a), s = Math.sin(a); return { x: isl.x + lx * c + lz * s, z: isl.z - lx * s + lz * c }; }
// hills: local x, z, height, radius (gaussian bumps on a ridge that rises toward the cliffs)
const HILLS = [[-110, -6, 13, 50], [-48, -20, 17, 50], [26, -18, 20, 54], [96, -8, 14, 50], [-80, 64, 7, 38], [112, 70, 6, 34], [158, 22, 7, 30], [-160, 28, 7, 30]];
const MILLS = [[0, { body: WM.FARM.white, cap: WM.FARM.red, trim: WM.FARM.green }, 1.0, 0x2f80c8], [1, { body: 0xf3e2b8, cap: 0x3f6ac8, trim: 0xc8463a }, 1.12, 0xff5a4a],
  [3, { body: 0xfff6f0, cap: 0x3f8a4a, trim: 0x3f6ac8 }, 1.0, 0xffd23a], [4, { body: 0xd8c8b0, cap: 0x8a3a2a, trim: 0x2f6a4a }, 0.85, 0xff7ab8], [5, { body: 0xffffff, cap: 0xd8732a, trim: 0x5a3a8a }, 0.9, 0xffffff]];
const PICNIC = 2;
const FIELD = { x: 72, z: 104, yaw: 0.25, w: 64, d: 44, stripe: 4.4 };

export const biome = { sand: 0xf2e2b6, wet: 0xd4bf8a, grass: 0x78c850, grass2: 0x5fb04a, rock: 0xe4ddcc, under: 0xd2c69a };
export const veg = [
  ['sunflower', 18, 'land'], ['bush', 40, 'land'], ['grass', 110, 'land', [0.9, 1.3]], ['flowers', 60, 'land', [0.9, 1.2], { colors: [0xffffff, 0xffd84a, 0xff7ab8, 0xa05ae0] }],
  ['rock', 10, 'any'], ['shell', 10, 'beach'], ['palm', 6, 'beach'],
];

export function shape(isl, c) {
  const { t } = c; if (t >= 1) return c.under(t);
  const [lx, lz] = toLocal(isl, c.x, c.z);
  const inland = smoothstep(1, 0.76, t);
  let y = 0.25 + 1.6 * smoothstep(1, 0.95, t) + 2.8 * smoothstep(0.96, 0.8, t);
  y += 7 * smoothstep(80, -25, lz) * inland;
  for (const [hx, hz, h, r] of HILLS) { const d2 = ((lx - hx) ** 2 + (lz - hz) ** 2) / (r * r); if (d2 < 9) y += h * Math.exp(-d2) * inland; }
  y += c.N.fbm(lx * 0.012, lz * 0.012, 3) * 2.0 * inland;
  const k = smoothstep(EDGE, EDGE + 16, Math.hypot(c.x, c.z)); if (k > 0) y = lerp(y, -9, k); // chalk cliffs at the world edge
  return y;
}

export function plan(c) {
  const { isl, H } = c; const P = (lx, lz) => toWorld(isl, lx, lz); const yi = inA(isl);
  const farm = P(-14, 94); const fy = Math.max(2.6, H(farm.x, farm.z)); c.zone(farm.x, farm.z, 26, fy, 16); c.L('farm', { ...farm, y: fy, yaw: yi });
  const pad = P(-82, 116); const py = Math.max(2.6, H(pad.x, pad.z)); c.zone(pad.x, pad.z, 22, py, 12); c.L('paddock', { ...pad, y: py, yaw: yi });
  const tul = P(FIELD.x, FIELD.z); const ty = Math.max(2.6, H(tul.x, tul.z)); c.zone(tul.x, tul.z, 34, ty, 18); c.L('tulips', { ...tul, y: ty, yaw: yi + FIELD.yaw });
  MILLS.forEach(([hi], i) => { const h = HILLS[hi]; const p = P(h[0], h[1]); const y = H(p.x, p.z); c.zone(p.x, p.z, 4.5, y, 6); c.L('mill' + i, { ...p, y, yaw: yi }); isl.keep.push({ x: p.x, z: p.z, r: 8 }); });
  { const h = HILLS[PICNIC]; const p = P(h[0], h[1]); const y = H(p.x, p.z); c.zone(p.x, p.z, 7, y, 8); c.L('picnic', { ...p, y, yaw: yi }); isl.keep.push({ x: p.x, z: p.z, r: 10 }); }
  // paths: beach -> farm yard -> picnic hill, farm -> tulips, farm -> paddock
  let bz = 110; while (bz < 260 && H(P(-6, bz).x, P(-6, bz).z) > 0.5) bz += 2; const beach = P(-6, bz); c.L('beach', { ...beach, y: 0.6, yaw: yi });
  const seg = (a, b, w) => { const A = P(a[0], a[1]), B = P(b[0], b[1]); c.path(A.x, A.z, B.x, B.z, w); };
  seg([-6, 104], [-6, bz + 2], 2.4); seg([4, 76], [16, 40], 2.0); seg([16, 40], [24, 2], 2.0); seg([24, 2], [26, -12], 1.8); seg([10, 98], [42, 100], 1.8); seg([-26, 104], [-64, 112], 1.8);
  const gm = P(-38, 30); isl.keep.push({ x: farm.x, z: farm.z, r: 28 }, { x: pad.x, z: pad.z, r: 24 }, { x: tul.x, z: tul.z, r: 40 }, { x: gm.x, z: gm.z, r: 22 });
}

export function decorate(c) {
  const { game, isl } = c; const W = game.world; const L = isl.landmarks; const H = (x, z) => game.terrain.heightAt(x, z);
  const r = rng(isl.seed * 7 + 11); const ox = isl.x, oz = isl.z; const yi = inA(isl); const S = () => regionState(game, 'windmill');
  const P = (lx, lz) => toWorld(isl, lx, lz); const hL = (lx, lz) => { const p = P(lx, lz); return H(p.x, p.z); };
  trackNight(game);
  const sh = (game.quality?.shadows || 0) > 0; const dens = game.quality?.density ?? 1;
  const M = WM.matte(), lampG = glowMat('farmLamp', 0.3, 2.6); registerNight(game, WM.windowMat(), lampG);
  const G = new Geo(); const D = new Geo(); // G: shadow casters (local frame, +z inward), D: flat details
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
  const mk = (n) => Array.from({ length: n }, () => new THREE.Matrix4());

  // ================================================================ tulip field: painted stripes + instanced swaying tulips
  const fc = toLocal(isl, L.tulips.x, L.tulips.z); const fa = FIELD.yaw, fcs = Math.cos(fa), fsn = Math.sin(fa);
  const fieldUV = (lx, lz) => { const dx = lx - fc[0], dz = lz - fc[1]; return [dx * fcs - dz * fsn, dx * fsn + dz * fcs]; }; // u along rows, v across
  const fieldXZ = (u, v) => [fc[0] + u * fcs + v * fsn, fc[1] - u * fsn + v * fcs];
  const nS = Math.floor(FIELD.d / FIELD.stripe); const stripeCol = (i) => WM.TULIPS[i % WM.TULIPS.length];
  { const soil = new THREE.Color(0x8a6a42), cc = new THREE.Color(); paintTerrain(isl, (x, z, y, col) => { const [lx, lz] = toLocal(isl, x, z); const [u, v] = fieldUV(lx, lz); if (Math.abs(u) > FIELD.w / 2 + 1 || Math.abs(v) > FIELD.d / 2 + 1) return false;
    const si = Math.floor((v + FIELD.d / 2) / FIELD.stripe); const fv = (v + FIELD.d / 2) / FIELD.stripe - si; const edge = Math.abs(u) > FIELD.w / 2 - 0.5 || si < 0 || si >= nS;
    if (edge || fv < 0.16 || fv > 0.84) col.lerp(soil, 0.75); else col.lerp(cc.set(stripeCol(si)), 0.82); return true; }, [{ x: L.tulips.x, z: L.tulips.z, r: 44 }]); }
  { // ~2000 tulips written straight into typed arrays (no per-tulip objects)
    const sp = 0.95 / Math.sqrt(Math.max(0.5, dens)); const cap = Math.ceil(nS * 3 * (FIELD.w / sp + 2)); const mArr = new Float32Array(cap * 16), cArr = new Float32Array(cap * 3); let n = 0; const base = new THREE.Color();
    for (let si = 0; si < nS; si++) { base.set(stripeCol(si)); const v0 = -FIELD.d / 2 + (si + 0.5) * FIELD.stripe;
      for (const dv of [-1.0, 0, 1.0]) for (let u = -FIELD.w / 2 + 1; u < FIELD.w / 2 - 1 && n < cap; u += sp) {
        const [lx, lz] = fieldXZ(u + (r() - 0.5) * 0.4, v0 + dv + (r() - 0.5) * 0.3); const p = P(lx, lz); const y = H(p.x, p.z);
        const s = 0.9 + r() * 0.35; _m.compose(_v.set(p.x, y - 0.03, p.z), _q.setFromEuler(_e.set((r() - 0.5) * 0.12, r() * TAU, (r() - 0.5) * 0.12)), _s.set(s, s * (0.9 + r() * 0.25), s)).toArray(mArr, n * 16);
        const k = 0.9 + r() * 0.18; cArr[n * 3] = base.r * k; cArr[n * 3 + 1] = base.g * k; cArr[n * 3 + 2] = base.b * k; n++; } }
    const ti = new THREE.Group(); ti.name = 'tulips';
    for (const pt of WM.tulip()) { const im = new THREE.InstancedMesh(pt.geometry, pt.material, n); im.instanceMatrix.array.set(mArr.subarray(0, n * 16)); im.instanceColor = new THREE.InstancedBufferAttribute(cArr.slice(0, n * 3), 3); im.receiveShadow = true; im.computeBoundingSphere(); ti.add(im); }
    isl.meshes.deco.add(ti); nearSwitch(c, ti, 230); }

  // ================================================================ windmills (towers static, rotors instanced + spinning)
  const rotorBase = []; const rotorCols = [];
  MILLS.forEach(([hi, look, s, sail], i) => { const lm = L['mill' + i]; const [lx, lz] = toLocal(isl, lm.x, lm.z); const y = H(lm.x, lm.z) - 0.25; const yaw = (r() - 0.5) * 0.2;
    WM.windmillTower(G, lx, y, lz, yaw, { ...look, s });
    // rotor sits in front of the cap: local (0, ROTOR_Y, ROTOR_Z) of the tower, in world space
    const wy = yi + yaw; const off = P(lx + Math.sin(yaw) * WM.ROTOR_Z * s, lz + Math.cos(yaw) * WM.ROTOR_Z * s);
    rotorBase.push(new THREE.Matrix4().compose(new THREE.Vector3(off.x, y + WM.ROTOR_Y * s, off.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, wy, 0)), new THREE.Vector3(s, s, s)));
    rotorCols.push(sail);
    // a lamp by each mill door
    D.box(lampG, 0.3, 0.4, 0.3, lx + Math.sin(yaw) * 3.1 * s + Math.cos(yaw) * 0.9, y + 2.3 * s, lz + Math.cos(yaw) * 3.1 * s - Math.sin(yaw) * 0.9, { color: 0xffc36a });
  });
  const RO = instanced(WM.rotor(), rotorBase.map((m) => m.clone()), { colors: rotorCols, dynamic: true, shadow: sh }); const roMesh = RO.children[0]; roMesh.frustumCulled = false; roMesh.name = 'rotors'; isl.meshes.deco.add(roMesh);
  const rotA = MILLS.map((_, i) => i * 0.7); const rotV = MILLS.map((_, i) => 0.55 + (i % 3) * 0.08); const _rz = new THREE.Matrix4();

  // ================================================================ farm: farmhouse, barn, yard, hay climbing stack, sign
  const fl = toLocal(isl, L.farm.x, L.farm.z); const fy = L.farm.y;
  WM.farmhouse(G, fl[0] - 16, fy, fl[1] + 4, 0);
  WM.barn(G, fl[0] + 16, fy, fl[1] - 6, -PI / 2);
  WM.bigTree(G, fl[0] - 30, hL(fl[0] - 30, fl[1] - 6), fl[1] - 6, 1.1, 1); WM.bigTree(G, fl[0] - 8, hL(fl[0] - 8, fl[1] + 22), fl[1] + 22, 0.9, 2);
  // hay stack staircase (jump up the steps!) beside the barn: top at 2.2 m
  const hayTop = { lx: fl[0] + 9.6, lz: fl[1] + 6.2, y: fy + 2.2 };
  { const bx = fl[0] + 6, bz = fl[1] + 6.2; for (let col = 0; col < 4; col++) for (let lev = 0; lev <= col; lev++) { WM.squareBale(G, bx + col * 1.2, fy + lev * 0.55, bz, 0); G.colBox(bx + col * 1.2, fy + lev * 0.55 + 0.275, bz, 1.2, 0.55, 0.7); WM.squareBale(G, bx + col * 1.2, fy + lev * 0.55, bz + 0.72, 0); G.colBox(bx + col * 1.2, fy + lev * 0.55 + 0.275, bz + 0.72, 1.2, 0.55, 0.7); } }
  // hop-across round bales from the yard toward the tulips + a few lying in the meadow
  for (let i = 0; i < 6; i++) { const lx = fl[0] + 22 + i * 2.3, lz = fl[1] + 12 + Math.sin(i * 1.3) * 1.2; const y = hL(lx, lz) - 0.05; WM.roundBale(G, lx, y, lz, 1, false, r() * TAU); G.colCyl(lx, y - 0.3, lz, 0.62, 1.35); }
  for (let i = 0; i < 9; i++) { const a = r() * TAU, d = 30 + r() * 40; const lx = fl[0] + 20 + Math.sin(a) * d, lz = fl[1] - 30 + Math.cos(a) * d * 0.6; const y = hL(lx, lz); if (y < 2) continue; const yaw = r() * TAU; WM.roundBale(G, lx, y - 0.08, lz, 1, true, yaw); G.colBox(lx, y + 0.55, lz, 1.0, 1.25, 1.25, { rot: yaw }); }
  // yard: well, cart, sign, lamp posts
  { const wx = fl[0] - 6, wz = fl[1] - 4; const wy = hL(wx, wz); G.cyl(M, 0.9, 1.0, 0.9, wx, wy + 0.45, wz, { color: WM.FARM.stone, seg: 12 }); for (const sx of [-0.8, 0.8]) G.box(M, 0.14, 1.9, 0.14, wx + sx, wy + 1.4, wz, { color: WM.FARM.wood });
    G.add(M, new THREE.ConeGeometry(1.25, 0.8, 4), { p: [wx, wy + 2.6, wz], r: [0, PI / 4, 0], color: WM.FARM.red }); G.cyl(M, 0.25, 0.22, 0.3, wx, wy + 1.4, wz, { color: WM.FARM.wood, seg: 8 }); G.colCyl(wx, wy - 0.3, wz, 1.0, 1.3); }
  { const cx = fl[0] + 2, cz = fl[1] + 14; const cy = hL(cx, cz); G.push(cx, cy, cz, 0.6); G.box(M, 1.6, 0.5, 2.4, 0, 0.85, 0, { color: 0xb07840 }); for (const sx of [-0.9, 0.9]) G.add(M, Geo.prim('cartW', () => new THREE.CylinderGeometry(0.55, 0.55, 0.12, 10)), { p: [sx, 0.55, -0.4], r: [0, 0, PI / 2], color: WM.FARM.dark });
    G.box(M, 0.1, 0.1, 1.6, -0.4, 0.75, 2.0, { color: WM.FARM.wood }); G.box(M, 0.1, 0.1, 1.6, 0.4, 0.75, 2.0, { color: WM.FARM.wood }); for (let i = 0; i < 6; i++) G.add(M, Geo.prim('cartP', () => new THREE.SphereGeometry(0.22, 7, 5)), { p: [-0.45 + (i % 3) * 0.45, 1.25, -0.5 + Math.floor(i / 3) * 0.7], color: i % 2 ? 0xff8a2a : 0xffd23a });
    G.colBox(0, 0.8, 0.2, 1.8, 1.6, 2.8); G.pop(); }
  { const sx = fl[0] + 4, sz = fl[1] + 26; const sy = hL(sx, sz); G.box(M, 0.14, 2.3, 0.14, sx - 1.1, sy + 1.0, sz, { color: WM.FARM.wood }); G.box(M, 0.14, 2.3, 0.14, sx + 1.1, sy + 1.0, sz, { color: WM.FARM.wood });
    G.box(signMat('مزرعه‌ی آسیاب‌ها', 0x3f6a2a, '#fff6c8', '🌷'), 2.8, 0.85, 0.1, sx, sy + 1.85, sz + 0.02); G.colBox(sx, sy + 1.0, sz, 2.6, 2.2, 0.3); }
  const lamps = [[-6, 120], [-6, 140], [4, 70], [12, 50], [18, 26], [22, 6], [30, 100], [-40, 110]];
  const lampPts = []; for (const [lx0, lz] of lamps) { const lx = lx0 + 3.4; const y = hL(lx, lz); if (y < 0.6) continue; { const q = P(lx - 0.5, lz); lampPts.push({ x: q.x, y: y + 2.1, z: q.z }); } G.cyl(M, 0.08, 0.1, 2.4, lx, y + 1.2, lz, { color: WM.FARM.dark, seg: 6 }); G.box(M, 0.6, 0.06, 0.06, lx - 0.25, y + 2.35, lz, { color: WM.FARM.dark }); D.box(lampG, 0.28, 0.36, 0.28, lx - 0.5, y + 2.1, lz, { color: 0xffc36a }); G.colCyl(lx, y - 0.3, lz, 0.15, 2.6); }

  // ================================================================ paddock fence + cliff-top fence (world edge)
  const fence = (pts, closed, gateAt = -1, white = true) => {
    const col = white ? 0xf6f1e4 : 0x9a6a3a;
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length]; const ya = hL(a[0], a[1]), yb = hL(b[0], b[1]);
      G.add(M, Geo.prim('fPost', () => new THREE.BoxGeometry(0.16, 1.3, 0.16)), { p: [a[0], ya + 0.5, a[1]], color: col });
      if (i === gateAt) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), pitch = Math.atan2(yb - ya, len);
      for (const hh of [0.55, 1.0]) G.add(M, Geo.prim('fRail', () => new THREE.BoxGeometry(0.06, 0.12, 1)), { p: [(a[0] + b[0]) / 2, (ya + yb) / 2 + hh, (a[1] + b[1]) / 2], r: [-pitch, yaw, 0], s: [1, 1, Math.hypot(len, yb - ya)], color: col });
      G.colBox((a[0] + b[0]) / 2, (ya + yb) / 2 + 0.6, (a[1] + b[1]) / 2, 0.25, 1.6, len, { rot: yaw });
    }
  };
  const pl = toLocal(isl, L.paddock.x, L.paddock.z); const PR = 19;
  { const pts = []; for (let i = 0; i < 26; i++) { const a = i / 26 * TAU; pts.push([pl[0] + Math.sin(a) * PR, pl[1] + Math.cos(a) * PR]); }
    // the gate faces the farm yard
    const ga = Math.atan2(fl[0] - pl[0], fl[1] - pl[1]); let gi = Math.round(((ga + TAU) % TAU) / TAU * 26) % 26; fence(pts, true, gi); }
  { const pts = []; const th0 = Math.atan2(ox, oz); for (let k = -60; k <= 60; k++) { const th = th0 + k * 3.6 / (EDGE - 5); const wx = Math.sin(th) * (EDGE - 5), wz = Math.cos(th) * (EDGE - 5); if (H(wx, wz) < 0.8) { if (pts.length > 1) break; pts.length = 0; continue; } pts.push(toLocal(isl, wx, wz)); }
    if (pts.length > 1) fence(pts, false); }

  // ================================================================ picnic hill: blanket, shady tree, bench, kite stake
  const pk = toLocal(isl, L.picnic.x, L.picnic.z); const pky = L.picnic.y;
  WM.picnic(D, pk[0] + 1.5, pky + 0.02, pk[1] + 1.5, 0.3);
  WM.bigTree(G, pk[0] - 4.5, pky, pk[1] - 3, 1.25, 3);
  G.box(M, 2.4, 0.12, 0.5, pk[0] - 1.6, pky + 0.55, pk[1] + 4.2, { color: WM.FARM.wood }); for (const sx of [-1, 1]) G.box(M, 0.12, 0.55, 0.45, pk[0] - 1.6 + sx * 1.0, pky + 0.28, pk[1] + 4.2, { color: WM.FARM.dark }); G.box(M, 2.4, 0.5, 0.08, pk[0] - 1.6, pky + 0.95, pk[1] + 3.98, { color: WM.FARM.wood }); G.colBox(pk[0] - 1.6, pky + 0.4, pk[1] + 4.2, 2.4, 0.8, 0.5);

  // scarecrow in the middle of the tulips
  { const [lx, lz] = fieldXZ(0, 0); const y = hL(lx, lz); G.push(lx, y, lz, 0.2); G.box(M, 0.12, 2.6, 0.12, 0, 1.2, 0, { color: WM.FARM.wood }); G.box(M, 1.9, 0.1, 0.1, 0, 1.85, 0, { color: WM.FARM.wood });
    G.box(M, 0.8, 0.85, 0.4, 0, 1.75, 0, { color: 0x3f6ac8 }); G.box(M, 0.82, 0.2, 0.42, 0, 1.4, 0, { color: 0x6a4a2a }); for (const sx of [-1, 1]) { G.box(M, 0.55, 0.3, 0.3, sx * 0.68, 1.85, 0, { color: 0x3f6ac8 }); G.add(M, Geo.prim('scStraw', () => new THREE.ConeGeometry(0.14, 0.3, 5)), { p: [sx * 1.0, 1.85, 0], r: [0, 0, sx * PI / 2], color: WM.FARM.hay }); }
    G.add(M, new THREE.SphereGeometry(0.34, 10, 8), { p: [0, 2.48, 0], color: 0xf2d6a0 }); G.add(M, new THREE.CylinderGeometry(0.62, 0.62, 0.06, 12), { p: [0, 2.72, 0], color: 0xe8c45a }); G.add(M, new THREE.ConeGeometry(0.34, 0.42, 10), { p: [0, 2.95, 0], color: 0xe8c45a });
    for (const sx of [-1, 1]) G.add(M, new THREE.SphereGeometry(0.05, 6, 4), { p: [sx * 0.12, 2.54, 0.31], color: 0x2a1a10 }); G.add(M, new THREE.TorusGeometry(0.12, 0.025, 4, 8, PI), { p: [0, 2.42, 0.31], r: [0, 0, PI], color: 0xc8463a });
    G.add(M, new THREE.SphereGeometry(0.06, 6, 4), { p: [0, 2.48, 0.34], color: 0xff7a3a }); G.colCyl(0, -0.3, 0, 0.3, 3); G.pop(); }

  // ================================================================ beach jetty (where the path meets the sea)
  { const bl = toLocal(isl, L.beach.x, L.beach.z); const by = Math.max(0.5, hL(bl[0], bl[1])) + 0.3; G.push(bl[0], by, bl[1] - 2, 0);
    for (let i = 0; i < 26; i++) G.box(M, 2.2, 0.14, 0.44, 0, 0, i * 0.5, { color: i % 2 ? 0xa8763e : 0x96683a });
    for (let i = 0; i <= 3; i++) for (const sd of [-1, 1]) G.cyl(M, 0.1, 0.12, 4, sd * 1.05, -1.9, i * 4.3, { color: 0x6b4a2a, seg: 6 });
    G.colBox(0, -0.1, 6.4, 2.2, 0.3, 13); G.pop(); }

  // ================================================================ static meshes
  const gs = G.group(sh, true); gs.position.set(ox, 0, oz); gs.rotation.y = yi; isl.meshes.deco.add(gs);
  const ds = D.group(false, true); ds.position.set(ox, 0, oz); ds.rotation.y = yi; isl.meshes.deco.add(ds);
  W.colliders.addLocal(G.cols, ox, 0, oz, yi, 'windmill');

  // ================================================================ kites on long strings (flying downwind over the cliffs)
  const kites = [[pk[0] + 4, pk[1] + 2, 26, 0.95], [HILLS[0][0] + 8, HILLS[0][1] + 6, 22, 0.8], [HILLS[3][0] - 6, HILLS[3][1] + 8, 24, 0.85], [fl[0] + 30, fl[1] - 18, 20, 0.9], [HILLS[5][0] - 8, HILLS[5][1] - 6, 18, 0.8]]
    .map(([lx, lz, len, el], i) => { const y = hL(lx, lz); const w = P(lx, lz); return { x: w.x, y: y + 1.0, z: w.z, len, el, ph: i * 1.7, loop: 0, kx: 0, ky: 0, kz: 0 }; });
  { const stakes = new Geo(); for (const k of kites) stakes.cyl(M, 0.05, 0.07, 1.1, k.x - ox, k.y - 0.55, k.z - oz, { color: WM.FARM.dark, seg: 5 }); const sg = stakes.group(false, true); sg.position.set(ox, 0, oz); isl.meshes.deco.add(sg); }
  const KI = instanced(WM.kite(), mk(kites.length), { colors: [0xff4a4a, 0x3f8ae0, 0xffc83a, 0x4ac86a, 0xc05ae0], dynamic: true }); const kMesh = KI.children[0]; kMesh.frustumCulled = false; kMesh.name = 'kites'; isl.meshes.deco.add(kMesh);
  const NSEG = 12; const sPos = new Float32Array(kites.length * NSEG * 6); const sGeo = new THREE.BufferGeometry(); sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage));
  const strings = new THREE.LineSegments(sGeo, new THREE.LineBasicMaterial({ color: 0xf8f4ec, transparent: true, opacity: 0.75 })); strings.frustumCulled = false; strings.name = 'kiteStrings'; isl.meshes.deco.add(strings);
  const windX = -Math.sin(yi), windZ = -Math.cos(yi); // downwind = outward, over the cliffs

  // ================================================================ sheep in the paddock, goats on the slopes
  const SHP = instanced(WM.sheep(), mk(9), { colors: [0xffffff, 0xfff6e8, 0xf4f0ea, 0xffffff, 0x4a4040, 0xfffaf0, 0xf0ece4, 0xffffff, 0xfff2e0], dynamic: true, anim: true, shadow: sh }); const shMesh = SHP.children[0]; shMesh.frustumCulled = false; shMesh.name = 'sheep'; isl.meshes.deco.add(shMesh);
  const GT = instanced(WM.goat(), mk(5), { colors: [0xffffff, 0x8a5a3a, 0x3a3030, 0xe8d8c0, 0xb07a4a], dynamic: true, anim: true, shadow: sh }); const gtMesh = GT.children[0]; gtMesh.frustumCulled = false; gtMesh.name = 'goats'; isl.meshes.deco.add(gtMesh);
  const pc = P(pl[0], pl[1]);
  const flock = Array.from({ length: 9 }, (_, i) => { const a = i * 2.4, d = 4 + (i % 4) * 3; return { x: pc.x + Math.sin(a) * d, z: pc.z + Math.cos(a) * d, yaw: r() * TAU, tx: 0, tz: 0, wait: r() * 6, ph: r() * 9, head: 0.5, hop: 0, s: i === 4 ? 0.9 : 0.85 + r() * 0.3, cx: pc.x, cz: pc.z, rad: PR - 3, spd: 0.9 }; });
  const gc = P(-38, 30);
  const goats = Array.from({ length: 5 }, (_, i) => ({ x: gc.x + Math.sin(i * 1.3) * 10, z: gc.z + Math.cos(i * 1.3) * 10, yaw: r() * TAU, tx: 0, tz: 0, wait: r() * 4, ph: r() * 9, head: 0.4, hop: 0, s: 0.9 + r() * 0.25, cx: gc.x, cz: gc.z, rad: 20, spd: 1.4 }));
  const angTo = (a, b) => { let d = b - a; while (d > PI) d -= TAU; while (d < -PI) d += TAU; return d; };
  const push = (x, z, rad) => { const p = game.player.pos; const dx2 = p.x - x, dz2 = p.z - z; const d = Math.hypot(dx2, dz2); if (d < rad && d > 0.01 && p.y < H(x, z) + 1.2) { p.x = x + dx2 / d * rad; p.z = z + dz2 / d * rad; } return d; };
  let baaT = 3, hayDone = false;
  const herd = (list, mesh, ia, dt, t, night, goat) => {
    const Pl = game.player.pos;
    for (let i = 0; i < list.length; i++) {
      const a = list[i]; const dp = Math.hypot(Pl.x - a.x, Pl.z - a.z); let moving = false;
      if (dp < 5) { a.yaw += angTo(a.yaw, Math.atan2(Pl.x - a.x, Pl.z - a.z)) * Math.min(1, dt * 2.5); a.head += (-0.05 - a.head) * Math.min(1, dt * 3); if (dp < 3.2 && baaT <= 0) { baaT = 7 + r() * 5; sfx(game, 'baa', _v.set(a.x, H(a.x, a.z) + 1, a.z), 0.8); } }
      else if (night) { a.head += (0.15 - a.head) * Math.min(1, dt); }
      else if (a.wait > 0) { a.wait -= dt; a.head += ((night ? 0.2 : 0.6) - a.head) * Math.min(1, dt * 2); if (a.wait <= 0) { const an = r() * TAU, rr = Math.sqrt(r()) * a.rad; a.tx = a.cx + Math.sin(an) * rr; a.tz = a.cz + Math.cos(an) * rr; if (H(a.tx, a.tz) < 1.5) { a.tx = a.cx; a.tz = a.cz; } } }
      else { const dx2 = a.tx - a.x, dz2 = a.tz - a.z; const dd = Math.hypot(dx2, dz2); if (dd < 0.8) { a.wait = 4 + r() * 9; if (goat && r() < 0.4) a.hop = 1; } else { a.yaw += angTo(a.yaw, Math.atan2(dx2, dz2)) * Math.min(1, dt * 2); a.x += Math.sin(a.yaw) * a.spd * dt; a.z += Math.cos(a.yaw) * a.spd * dt; moving = true; } a.head += (0 - a.head) * Math.min(1, dt * 2); }
      a.ph += moving ? dt * 6 : 0; a.hop = Math.max(0, a.hop - dt * 1.4);
      ia[i * 3] = a.ph; ia[i * 3 + 1] = moving ? 0.55 : 0; ia[i * 3 + 2] = a.head + (a.head > 0.35 ? Math.sin(t * 5 + i) * 0.05 : 0);
      const hy = Math.sin(Math.min(1, a.hop) * PI) * 0.5 * (a.hop > 0 ? 1 : 0);
      mesh.setMatrixAt(i, _m.compose(_v.set(a.x, H(a.x, a.z) - 0.04 + hy, a.z), _q.setFromEuler(_e.set(0, a.yaw, 0)), _s.setScalar(a.s)));
      push(a.x, a.z, 0.75 * a.s);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  c.animate({ update: (dt) => {
    dt = Math.min(dt, 0.1); const t = game.time; const night = (game.sky?.night ?? 0) > 0.6; baaT -= dt;
    // rotors
    for (let i = 0; i < rotorBase.length; i++) { rotA[i] += rotV[i] * dt * (night ? 0.6 : 1); roMesh.setMatrixAt(i, _m.multiplyMatrices(rotorBase[i], _rz.makeRotationZ(rotA[i]))); }
    roMesh.instanceMatrix.needsUpdate = true;
    // kites + strings
    for (let i = 0; i < kites.length; i++) {
      const k = kites[i]; const sway = Math.sin(t * 0.7 + k.ph) * 0.18, bob = Math.sin(t * 1.3 + k.ph * 2) * 0.05; let el = k.el + bob, side = sway, roll = Math.sin(t * 1.1 + k.ph) * 0.25;
      if (k.loop > 0) { k.loop = Math.max(0, k.loop - dt / 2.4); const u = (1 - k.loop) * TAU; el += Math.sin(u) * 0.25; side += (1 - Math.cos(u)) * 0.2; roll += u; if (Math.random() < dt * 10) game.particles.sparkle(_v.set(k.kx, k.ky, k.kz), 2, 0xffe08a); }
      const ce = Math.cos(el) * k.len; const sx = Math.cos(yi) * side * k.len, sz = -Math.sin(yi) * side * k.len;
      k.kx = k.x + windX * ce + sx; k.kz = k.z + windZ * ce + sz; k.ky = k.y + Math.sin(el) * k.len;
      kMesh.setMatrixAt(i, _m.compose(_v.set(k.kx, k.ky, k.kz), _q.setFromEuler(_e.set(-0.5, yi, roll, 'YXZ')), _s.setScalar(1.6)));
      for (let j = 0; j < NSEG; j++) for (let e = 0; e < 2; e++) { const u = (j + e) / NSEG; const sag = Math.sin(u * PI) * k.len * 0.05; const o = (i * NSEG + j) * 6 + e * 3;
        sPos[o] = k.x + (k.kx - k.x) * u; sPos[o + 1] = k.y + (k.ky - 0.8 - k.y) * u - sag; sPos[o + 2] = k.z + (k.kz - k.z) * u; }
    }
    kMesh.instanceMatrix.needsUpdate = true; sGeo.attributes.position.needsUpdate = true;
    // animals
    herd(flock, shMesh, SHP.userData.iAnim.array, dt, t, night, false); SHP.userData.iAnim.needsUpdate = true;
    herd(goats, gtMesh, GT.userData.iAnim.array, dt, t, night, true); GT.userData.iAnim.needsUpdate = true;
    // hay stack summit
    if (!hayDone) { const Pl = game.player.pos; const hw = P(hayTop.lx, hayTop.lz); if (Math.hypot(Pl.x - hw.x, Pl.z - hw.z) < 1.1 && Pl.y > hayTop.y - 0.15 && game.player.onGround) { hayDone = true; game.particles.confetti?.(_v.set(Pl.x, Pl.y + 1.5, Pl.z), 0.8); sfx(game, 'cheer', _v, 0.7); game.say?.('قار! پادشاه کوه کاه‌ها! 👑🌾', 3); const st = S(); if (!st.hayKing) { st.hayKing = true; game.addXP(20); } } }
  } });

  // round shady trees dotted over the hills (one instanced mesh)
  { const T = new Geo(); WM.bigTree(T, 0, 0, 0, 1, 1); const ft = toLocal(isl, L.tulips.x, L.tulips.z);
    scatter(c, T.parts(), { count: 22, seed: 77, minH: 3, minNy: 0.85, rad: [0.1, 0.8], scale: [0.7, 1.15], collider: { r: 0.5, h: 5 }, shadow: true, name: 'roundTrees', filter: (x, z) => { const [lx, lz] = toLocal(isl, x, z); return Math.hypot(lx - ft[0], lz - ft[1]) > 40 && Math.hypot(x, z) < EDGE - 10; } }); }

  // ================================================================ ambient life + night sparkle
  { const bf = new Butterflies(12, 16); bf.group.position.set(L.tulips.x, L.tulips.y + 0.8, L.tulips.z); isl.meshes.deco.add(bf.group); c.animate(bf); }
  { const bf = new Butterflies(8, 10); const p = P(fl[0] - 20, fl[1] + 14); bf.group.position.set(p.x, hL(fl[0] - 20, fl[1] + 14) + 0.8, p.z); isl.meshes.deco.add(bf.group); c.animate(bf); }
  { const ff = []; for (let i = 0; i < 220; i++) { let lx, lz; if (i < 110) { [lx, lz] = fieldXZ((r() - 0.5) * FIELD.w, (r() - 0.5) * FIELD.d); } else { lx = fl[0] + (r() - 0.5) * 120; lz = fl[1] - 40 + r() * 80; } const p = P(lx, lz); const y = H(p.x, p.z); if (y < 1.5) continue; ff.push({ x: p.x, y: y + 0.5 + r() * 2.0, z: p.z }); }
    const gf = glowPoints(game, ff, { colors: [0xfff07a, 0xd8ff6a, 0xfff0c0], size: 0.32, drift: 1.6, twinkle: 3, seed: 61 }); gf.name = 'fireflies'; isl.meshes.deco.add(gf);
    // soft halos around the lamps and lit windows (additive sprites, night only)
    const hal = lampPts.map((q) => ({ x: q.x, y: q.y, z: q.z })); const gh = glowPoints(game, hal, { colors: [0xffc870], size: 2.2, twinkle: 0.4, seed: 62 }); gh.name = 'lampHalos'; isl.meshes.deco.add(gh); }

  // ================================================================ interactions: picnic, kite tricks, petting sheep
  const pw = P(pk[0] + 1.5, pk[1] + 1.5);
  W.addInteract({ id: 'windmillPicnic', x: pw.x, y: pky + 0.5, z: pw.z, r: 2.8, label: 'پیک‌نیک روی تپه 🧺', icon: '🧺', use: () => {
    const st = S(); game.particles.hearts?.(_v.set(pw.x, pky + 1.2, pw.z), 5);
    if (st.picnicDay !== day(game)) { st.picnicDay = day(game); sfx(game, 'eat', _v, 0.9); game.addXP(25); game.ui.hud?.banner?.('🧺 پیک‌نیک روی تپه!', 'ساندویچ پنیر، سیب سرخ و لیموناد خنک... چه منظره‌ای! (+۲۵ تجربه)');
      talk(game, [['parrot', 'قار! از این بالا همه‌ی دریا پیداست! اون آسیاب‌ها رو ببین چه قشنگ می‌چرخن!'], ['P', 'بهترین ناهار دنیا! 🥪🍎']]); }
    else talk(game, [['parrot', ['قار! سبد خالیه! فردا دوباره پیک‌نیک می‌کنیم!', 'قار! فقط چند تا خرده‌نون مونده... مال من! 🦜', 'باد خنک، آسمون آبی... قار! بیا یه کم دراز بکشیم!'][Math.floor(r() * 3)]]]);
  } });
  const k0 = kites[0];
  W.addInteract({ id: 'windmillKite', x: k0.x, y: k0.y, z: k0.z, r: 2.4, label: 'بادبادک‌بازی 🪁', icon: '🪁', use: () => {
    if (k0.loop > 0) return; k0.loop = 1; sfx(game, 'gust', _v.set(k0.x, k0.y, k0.z), 0.8);
    game.say?.(['قار! یه حلقه‌ی کامل! آفرین کاپیتان! 🪁', 'وووش! بادبادک داره می‌رقصه! قار!', 'بالاتر! بالاتر! تا ابرها! 🌤️'][Math.floor(r() * 3)], 3);
    const st = S(); if (st.kiteDay !== day(game)) { st.kiteDay = day(game); game.addXP(10); }
  } });
  const pet = W.addInteract({ id: 'windmillSheep', x: 0, y: 0, z: 0, r: 2.6, label: 'نوازش بره 🐑', icon: '🐑', enabled: () => pet._i >= 0, use: () => {
    const a = pet._list[pet._i]; a.hop = 1; sfx(game, 'baa', _v.set(a.x, H(a.x, a.z) + 1, a.z)); game.particles.hearts?.(_v.set(a.x, H(a.x, a.z) + 1.6, a.z), 5);
    const st = S(); if (st.petDay !== day(game)) { st.petDay = day(game); game.addXP(10); }
    game.say?.(pet._list === goats ? ['قار! بزی می‌خواد کلاهت رو بخوره! 🐐', 'بع‌بع! این بزغاله خیلی شیطونه! قار!'][Math.floor(r() * 2)] : ['قار! چه پشمای نرمی! مثل ابر! ☁️', 'بععع! بره‌ی کوچولو دوستت داره! 🐑', 'قار! اون بره‌ی سیاهه از همه بامزه‌تره!'][Math.floor(r() * 3)], 3);
  } }); pet._i = -1; pet._list = flock;
  c.animate({ update: () => { const Pl = game.player.pos; let best = -1, bd = 2.6, bl = flock; for (const list of [flock, goats]) for (let i = 0; i < list.length; i++) { const d = Math.hypot(Pl.x - list[i].x, Pl.z - list[i].z); if (d < bd) { bd = d; best = i; bl = list; } }
    pet._i = best; pet._list = bl; if (best >= 0) { const a = bl[best]; pet.label = bl === goats ? 'نوازش بزغاله 🐐' : 'نوازش بره 🐑'; pet.x = a.x; pet.z = a.z; pet.y = H(a.x, a.z) + 0.8; } } });
  void vcMat; void lerp;
}
