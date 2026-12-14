// Models for «تپه‌های آسیاب بادی» (windmill hills): windmill towers + instanced rotors, farmhouse, red barn, hay bales,
// tulips, kites, a fluffy sheep and a little goat (instanced creature rigs: legs, grazing heads, wagging tails).
import * as THREE from 'three';
import { Geo, vcMat, glowMat, creatureMat, tintMat, eye, PI, TAU } from './packb.js';

export const FARM = {
  white: 0xf6f1e4, cream: 0xf3e2b8, stone: 0xa8a294, wood: 0x8a5a34, dark: 0x5a3a22, red: 0xc8463a, barn: 0xb8352c, roof: 0x6a4a3a,
  green: 0x3f8a4a, blue: 0x4a7ac8, hay: 0xe8c45a, hay2: 0xd2a640, sheep: 0xf7f3ea, face: 0x3a302c,
};
export const TULIPS = [0xff3b4a, 0xffd23a, 0xff7ab8, 0xff8a2a, 0xa05ae0, 0xfff4f0, 0xff4a8a];
export const matte = () => vcMat(0.82);
export const windowMat = () => glowMat('farmWindow', 0.15, 2.4);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- windmill tower (base at 0, faces +z). opts: body, cap, trim colours
export const ROTOR_Y = 11.0, ROTOR_Z = 4.2;
export function windmillTower(G, x, y, z, yaw, { body = FARM.white, cap = FARM.red, trim = FARM.green, s = 1 } = {}) {
  const M = matte(), win = windowMat();
  G.push(x, y, z, yaw);
  const S = (v) => v * s;
  const R8 = [0, PI / 8, 0]; // octagon faces toward +z
  G.add(M, Geo.prim('wmBase', () => new THREE.CylinderGeometry(3.3, 3.6, 1.4, 8)), { p: [0, -0.1, 0], r: R8, s, color: FARM.stone, shade: (xx, yy) => (Math.sin(xx * 5 + yy * 9) > 0.7 ? 0.85 : 1) });
  G.add(M, Geo.prim('wmBody', () => new THREE.CylinderGeometry(2.1, 3.0, 9.0, 8, 3)), { p: [0, S(5.1), 0], r: R8, s, color: body, shade: (xx, yy) => 0.92 + (yy + 4.5) * 0.012 });
  G.add(M, Geo.prim('wmBand', () => new THREE.CylinderGeometry(2.62, 2.66, 0.28, 8)), { p: [0, S(4.4), 0], r: R8, s, color: trim });
  // gallery around the tower
  G.add(M, Geo.prim('wmGal', () => new THREE.CylinderGeometry(3.4, 3.4, 0.16, 8)), { p: [0, S(4.65), 0], r: R8, s, color: FARM.wood });
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; G.add(M, Geo.prim('wmRail', () => new THREE.BoxGeometry(0.08, 0.9, 0.08)), { p: [Math.sin(a) * S(3.3), S(5.15), Math.cos(a) * S(3.3)], s, color: FARM.white }); }
  G.add(M, Geo.prim('wmRailT', () => new THREE.TorusGeometry(3.3, 0.06, 3, 16)), { p: [0, S(5.6), 0], r: [PI / 2, 0, 0], s, color: FARM.white });
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU; G.add(M, Geo.prim('wmStrut', () => new THREE.BoxGeometry(0.12, 1.6, 0.12)), { p: [Math.sin(a) * S(3.0), S(3.95), Math.cos(a) * S(3.0)], r: [0, a, -0.0], s, pre: new THREE.Matrix4().makeRotationX(0.75), color: FARM.wood }); }
  // door + windows
  G.box(M, S(1.2), S(2.0), 0.3, 0, S(1.6), S(2.85), { color: trim }); G.add(M, Geo.prim('wmArch', () => new THREE.CylinderGeometry(0.6, 0.6, 0.3, 10, 1, false, -PI / 2, PI)), { p: [0, S(2.6), S(2.85)], r: [-PI / 2, 0, 0], s, color: trim });
  G.box(M, S(1.5), 0.14, S(0.5), 0, S(0.62), S(3.2), { color: FARM.stone });
  for (const [a, h] of [[0, 6.6], [0, 8.9], [PI / 2, 3.2], [-PI / 2, 3.2], [PI * 0.75, 7.0], [-PI * 0.75, 7.0]]) { const rr = (3.0 - (h - 0.6) / 9 * 0.9) * 0.924 + 0.04; const px = Math.sin(a) * S(rr), pz = Math.cos(a) * S(rr);
    G.add(win, Geo.prim('wmWin', () => new THREE.BoxGeometry(0.7, 0.85, 0.08)), { p: [px, S(h), pz], r: [-0.1, a, 0], s, color: 0xffd27a });
    G.add(M, Geo.prim('wmWinF', () => new THREE.BoxGeometry(0.86, 1.0, 0.05)), { p: [px - Math.sin(a) * 0.03, S(h), pz - Math.cos(a) * 0.03], r: [-0.1, a, 0], s, color: FARM.white });
    G.add(M, Geo.prim('wmShut', () => new THREE.BoxGeometry(0.36, 0.9, 0.06)), { p: [px + Math.cos(a) * S(0.62), S(h), pz - Math.sin(a) * S(0.62)], r: [-0.1, a, 0], s, color: trim });
    G.add(M, Geo.prim('wmShut', () => new THREE.BoxGeometry(0.36, 0.9, 0.06)), { p: [px - Math.cos(a) * S(0.62), S(h), pz + Math.sin(a) * S(0.62)], r: [-0.1, a, 0], s, color: trim }); }
  // cap: wooden ring, pointy roof, axle housing, tail pole with wheel at the back
  G.add(M, Geo.prim('wmRing', () => new THREE.CylinderGeometry(2.35, 2.25, 0.45, 8)), { p: [0, S(9.8), 0], r: R8, s, color: FARM.dark });
  G.add(M, Geo.prim('wmCap', () => new THREE.ConeGeometry(2.75, 3.3, 8)), { p: [0, S(11.65), 0], r: R8, s, color: cap, shade: (xx, yy) => (Math.abs(Math.sin(yy * 6)) > 0.9 ? 0.82 : 1) });
  G.add(M, Geo.prim('wmKnob', () => new THREE.SphereGeometry(0.28, 8, 6)), { p: [0, S(13.4), 0], s, color: 0xffd24a });
  G.add(M, Geo.prim('wmAxle', () => new THREE.CylinderGeometry(0.38, 0.55, 2.8, 8)), { p: [0, S(ROTOR_Y), S(ROTOR_Z - 1.4)], r: [PI / 2, 0, 0], s, color: FARM.dark });
  G.add(M, Geo.prim('wmTail', () => new THREE.BoxGeometry(0.18, 0.18, 6.4)), { p: [0, S(7.2), S(-3.3)], r: [-0.62, 0, 0], s, color: FARM.wood });
  G.add(M, Geo.prim('wmWheel', () => new THREE.TorusGeometry(0.55, 0.07, 4, 10)), { p: [0, S(4.95), S(-5.9)], r: [0, PI / 2, 0], s, color: FARM.dark });
  G.colCyl(0, -1, 0, S(3.2), S(14));
  G.pop();
}

// rotor: hub at the origin, four lattice sails in the xy plane, spinning about z. Canvas tinted per instance.
export function rotor() {
  const G = new Geo(); const M = tintMat('windmillSail', 0.8);
  G.add(M, new THREE.SphereGeometry(0.55, 10, 8), { color: FARM.dark, tint: 0 });
  G.add(M, new THREE.CylinderGeometry(0.3, 0.3, 0.6, 8), { p: [0, 0, 0.3], r: [PI / 2, 0, 0], color: 0xffd24a, tint: 0 });
  for (let k = 0; k < 4; k++) {
    const pre = new THREE.Matrix4().makeRotationZ(k * PI / 2 + 0.3);
    G.add(M, Geo.prim('wrSpar', () => new THREE.BoxGeometry(0.26, 8.0, 0.26)), { p: [0, 4.2, 0.05], pre, color: FARM.dark, tint: 0 });
    G.add(M, Geo.prim('wrCanvas', () => new THREE.BoxGeometry(1.55, 6.2, 0.05)), { p: [0.98, 4.85, 0.02], pre, color: 0xffffff, tint: 1, shade: (x, y) => 0.92 + (y + 3.1) * 0.02 });
    G.add(M, Geo.prim('wrRail', () => new THREE.BoxGeometry(0.09, 6.6, 0.12)), { p: [1.82, 4.75, 0.06], pre, color: FARM.white, tint: 0 });
    for (let i = 0; i < 7; i++) G.add(M, Geo.prim('wrBar', () => new THREE.BoxGeometry(1.75, 0.07, 0.1)), { p: [0.96, 1.75 + i * 1.03, 0.09], pre, color: FARM.white, tint: 0 });
  }
  return G.parts();
}

// ---------------------------------------------------------------- farmhouse (front +z): white walls, timber frame, red tile roof
export function farmhouse(G, x, y, z, yaw) {
  const M = matte(), win = windowMat();
  G.push(x, y, z, yaw);
  const w = 10, d = 7, h = 4;
  G.box(M, w + 0.5, 0.6, d + 0.5, 0, 0.1, 0, { color: FARM.stone });
  G.box(M, w, h, d, 0, 0.4 + h / 2, 0, { color: FARM.white });
  // timber frame on the front and back
  for (const sz of [1, -1]) { const zz = sz * (d / 2 + 0.04);
    for (const xx of [-w / 2 + 0.12, -1.7, 1.7, w / 2 - 0.12]) G.box(M, 0.24, h, 0.1, xx, 0.4 + h / 2, zz, { color: FARM.dark });
    G.box(M, w, 0.22, 0.1, 0, 0.4 + h - 0.11, zz, { color: FARM.dark }); G.box(M, w, 0.18, 0.1, 0, 2.0, zz, { color: FARM.dark }); }
  // roof: two slabs + gables
  const rh = 3.6, half = d / 2 + 0.6; const sl = Math.hypot(rh, half); const ang = Math.atan2(rh, half);
  for (const sd of [-1, 1]) { G.box(M, w + 1.0, 0.32, sl, 0, 0.4 + h + rh / 2, sd * half / 2, { r: [sd * ang, 0, 0], color: FARM.red, shade: (xx, yy, zz) => (Math.sin(zz * 9) > 0.55 ? 0.8 : 1) });
    for (let i = 0; i < 5; i++) G.box(M, w + 1.04, 0.08, 0.1, 0, 0.4 + h + rh * (i + 0.5) / 5 + 0.2, sd * half * (1 - (i + 0.5) / 5), { color: 0xa03a30 }); }
  G.box(M, w + 1.1, 0.3, 0.3, 0, 0.4 + h + rh + 0.1, 0, { color: 0x8a2e26 });
  const gable = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rh)]);
  for (const sx of [-1, 1]) G.add(M, Geo.prim('fhGable', () => new THREE.ShapeGeometry(gable)), { p: [sx * (w / 2 - 0.02), 0.4 + h, 0], r: [0, sx * PI / 2, 0], color: FARM.cream });
  G.add(win, Geo.prim('fhRound', () => new THREE.CircleGeometry(0.45, 12)), { p: [w / 2 + 0.01, 0.4 + h + 1.2, 0], r: [0, PI / 2, 0], color: 0xffd27a });
  G.add(win, Geo.prim('fhRound', () => new THREE.CircleGeometry(0.45, 12)), { p: [-w / 2 - 0.01, 0.4 + h + 1.2, 0], r: [0, -PI / 2, 0], color: 0xffd27a });
  // chimney
  G.box(M, 0.9, 2.4, 0.9, 2.8, 0.4 + h + 2.4, -1.4, { color: 0xa85a40 }); G.box(M, 1.1, 0.2, 1.1, 2.8, 0.4 + h + 3.65, -1.4, { color: 0x7a3a2a });
  // door, windows with green shutters and flower boxes
  G.box(M, 1.3, 2.3, 0.14, 0, 1.55, d / 2 + 0.08, { color: FARM.green }); G.box(M, 1.3, 0.08, 0.2, 0, 1.6, d / 2 + 0.14, { color: FARM.dark });
  G.box(win, 0.3, 0.4, 0.2, 0, 3.2, d / 2 + 0.2, { color: 0xffd27a }); G.box(M, 1.8, 0.16, 1.0, 0, 0.5, d / 2 + 0.6, { color: FARM.stone });
  for (const sz of [1, -1]) for (const xx of [-3.4, 3.4]) { const zz = sz * (d / 2 + 0.05);
    G.box(win, 1.2, 1.1, 0.1, xx, 2.6, zz, { color: 0xffd27a }); G.box(M, 0.08, 1.1, 0.14, xx, 2.6, zz + sz * 0.03, { color: FARM.white }); G.box(M, 1.2, 0.08, 0.14, xx, 2.6, zz + sz * 0.03, { color: FARM.white });
    for (const sx of [-1, 1]) G.box(M, 0.5, 1.2, 0.08, xx + sx * 0.88, 2.6, zz + sz * 0.05, { color: FARM.green, shade: (a, b) => (Math.abs(Math.sin(b * 18)) > 0.8 ? 0.8 : 1) });
    G.box(M, 1.4, 0.3, 0.35, xx, 1.92, zz + sz * 0.2, { color: FARM.wood }); for (let k = 0; k < 5; k++) G.add(M, Geo.prim('fhFl', () => new THREE.SphereGeometry(0.12, 6, 4)), { p: [xx - 0.55 + k * 0.27, 2.12, zz + sz * 0.22], color: TULIPS[k % TULIPS.length] }); }
  // bench by the door
  G.box(M, 2.0, 0.1, 0.5, -2.2, 0.75, d / 2 + 0.6, { color: FARM.wood }); for (const sx of [-0.85, 0.85]) G.box(M, 0.1, 0.45, 0.4, -2.2 + sx, 0.5, d / 2 + 0.6, { color: FARM.dark });
  G.colBox(0, 0.4 + (h + rh) / 2, 0, w, h + rh, d); G.colBox(-2.2, 0.4, d / 2 + 0.6, 2.0, 0.8, 0.5);
  G.pop();
}

// ---------------------------------------------------------------- red barn with gambrel roof, white X doors and a hay loft (front +z)
export function barn(G, x, y, z, yaw) {
  const M = matte();
  G.push(x, y, z, yaw);
  const w = 9, d = 12, wh = 4.2;
  const pts = [[-w / 2, 0], [w / 2, 0], [w / 2, wh], [3.1, 6.7], [0, 7.9], [-3.1, 6.7], [-w / 2, wh]].map(([a, b]) => new THREE.Vector2(a, b));
  const body = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: d, bevelEnabled: false }); body.translate(0, 0, -d / 2);
  G.add(M, body, { p: [0, 0.3, 0], color: FARM.barn, shade: (xx) => (Math.abs(Math.sin(xx * 4.5)) > 0.92 ? 0.82 : 1) });
  G.box(M, w + 0.4, 0.5, d + 0.4, 0, 0.1, 0, { color: FARM.stone });
  // roof slabs (lower steep + upper shallow) with overhang
  const seg = (ax, ay, bx, by, sd) => { const L = Math.hypot(bx - ax, by - ay) + 0.5; const a = Math.atan2(by - ay, bx - ax); G.box(M, L, 0.28, d + 0.8, sd * (ax + bx) / 2, 0.3 + (ay + by) / 2 + 0.16, 0, { r: [0, 0, sd * a], color: 0x5a5658, shade: (xx, yy, zz) => (Math.sin(zz * 5) > 0.7 ? 0.85 : 1) }); };
  for (const sd of [-1, 1]) { seg(4.5, wh, 3.1, 6.7, sd); seg(3.1, 6.7, 0, 7.9, sd); }
  // white trim: corners, big X doors front and back, loft door
  for (const sz of [1, -1]) { const zz = sz * (d / 2 + 0.03);
    for (const sx of [-1, 1]) G.box(M, 0.3, wh, 0.12, sx * (w / 2 - 0.15), 0.3 + wh / 2, zz, { color: FARM.white });
    for (const sx of [-1, 1]) { const cx = sx * 1.15; G.box(M, 2.2, 3.6, 0.1, cx, 2.1, zz + sz * 0.02, { color: 0xa82e26 }); G.box(M, 2.2, 0.16, 0.14, cx, 3.85, zz + sz * 0.06, { color: FARM.white }); G.box(M, 2.2, 0.16, 0.14, cx, 0.38, zz + sz * 0.06, { color: FARM.white });
      G.box(M, 0.16, 3.6, 0.14, cx + sx * 1.02, 2.1, zz + sz * 0.06, { color: FARM.white }); for (const k of [-1, 1]) G.box(M, 0.14, 4.1, 0.12, cx, 2.1, zz + sz * 0.07, { r: [0, 0, k * 0.55], color: FARM.white }); }
    G.box(M, 1.8, 1.6, 0.1, 0, 5.4, zz + sz * 0.02, { color: 0x3a2418 }); G.box(M, 2.1, 0.14, 0.14, 0, 6.25, zz + sz * 0.05, { color: FARM.white }); G.box(M, 2.1, 0.14, 0.14, 0, 4.6, zz + sz * 0.05, { color: FARM.white });
    for (let i = 0; i < 3; i++) G.box(M, 0.5, 0.35, 0.4, -0.5 + i * 0.5, 4.95 + (i % 2) * 0.2, zz - sz * 0.1, { color: FARM.hay, shade: (a, b) => (Math.sin(b * 30) > 0.5 ? 0.85 : 1) }); }
  // long sides: white band, small windows with crosses
  for (const sx of [-1, 1]) { const xx = sx * (w / 2 + 0.03); G.box(M, 0.1, 0.2, d, xx, 0.3 + wh - 0.1, 0, { color: FARM.white });
    for (const zz of [-3.6, 0, 3.6]) { G.box(M, 0.1, 1.1, 1.1, xx, 2.6, zz, { color: FARM.white }); G.box(windowMat(), 0.12, 0.9, 0.9, xx + sx * 0.01, 2.6, zz, { color: 0xe8a050 }); G.box(M, 0.14, 0.9, 0.08, xx + sx * 0.02, 2.6, zz, { color: FARM.white }); G.box(M, 0.14, 0.08, 0.9, xx + sx * 0.02, 2.6, zz, { color: FARM.white }); } }
  G.box(M, 0.2, 0.2, 1.6, 0, 7.2, d / 2 + 0.6, { color: FARM.dark }); G.cyl(M, 0.02, 0.02, 1.6, 0, 6.4, d / 2 + 1.3, { color: 0xd8c8a0, seg: 3 });
  // little weather vane cock on the ridge
  G.cyl(M, 0.04, 0.04, 1.0, 0, 8.6, 0, { color: 0x3a3a3a, seg: 4 }); G.box(M, 0.08, 0.5, 0.7, 0, 9.2, 0, { color: 0x3a3a3a }); G.box(M, 0.7, 0.04, 0.04, 0, 8.9, 0, { color: 0x3a3a3a }); G.box(M, 0.04, 0.04, 0.7, 0, 8.9, 0, { color: 0x3a3a3a });
  G.colBox(0, 0.3 + 3.95, 0, w, 7.9, d);
  G.pop();
}

// ---------------------------------------------------------------- hay: round bale (upright, flat top) and square bale
export function roundBale(G, x, y, z, s = 1, lying = false, yaw = 0) {
  const M = matte();
  const o = { p: [x, y + (lying ? 0.62 * s : 0.5 * s), z], r: lying ? [0, yaw, PI / 2] : [0, yaw, 0], s, color: FARM.hay, shade: (xx, yy, zz) => (Math.abs(Math.sin(Math.atan2(zz, xx) * 14)) > 0.85 ? 0.84 : 1) * (Math.abs(yy) > 0.45 ? 0.9 : 1) };
  G.add(M, Geo.prim('hayR', () => new THREE.CylinderGeometry(0.62, 0.62, 1.0, 14, 2)), o);
  G.add(M, Geo.prim('hayRb', () => new THREE.TorusGeometry(0.63, 0.035, 3, 14)), { ...o, r: lying ? [0, yaw + PI / 2, 0] : [PI / 2, 0, 0], p: [x, y + (lying ? 0.62 * s : 0.5 * s), z], color: 0xc89a3a, shade: null });
}
export function squareBale(G, x, y, z, yaw = 0) {
  const M = matte();
  G.add(M, Geo.prim('hayS', () => new THREE.BoxGeometry(1.2, 0.55, 0.7, 4, 2, 1)), { p: [x, y + 0.275, z], r: [0, yaw, 0], color: FARM.hay, shade: (xx, yy) => (Math.abs(Math.sin(yy * 40 + xx * 3)) > 0.8 ? 0.86 : 1) });
  for (const k of [-0.3, 0.3]) G.add(M, Geo.prim('hayT', () => new THREE.BoxGeometry(0.04, 0.57, 0.72)), { p: [x + Math.cos(yaw) * k, y + 0.275, z - Math.sin(yaw) * k], r: [0, yaw, 0], color: 0xb8823a });
}

// ---------------------------------------------------------------- tulip (instanced; sways)
export function tulip() {
  const G = new Geo({ anim: true }); const M = creatureMat('tulip', 0.6);
  G.rig = { swing: 5.2, pivot: [0, 0, 0] };
  G.add(M, new THREE.CylinderGeometry(0.016, 0.022, 0.5, 3, 1, true), { p: [0, 0.25, 0], color: 0x3f9a3a, tint: 0 });
  G.add(M, new THREE.ConeGeometry(0.04, 0.3, 3), { p: [0.04, 0.15, 0], r: [0, 0, -0.35], s: [1, 1, 0.4], color: 0x4fae46, tint: 0 });
  G.add(M, new THREE.CylinderGeometry(0.1, 0.055, 0.17, 5), { p: [0, 0.55, 0], color: 0xffffff, tint: 1, shade: (x, y) => 0.82 + (y + 0.085) * 1.4 });
  G.add(M, new THREE.ConeGeometry(0.06, 0.08, 5), { p: [0, 0.665, 0], color: 0xffffff, tint: 1, shade: () => 1.08 });
  return G.parts();
}

// ---------------------------------------------------------------- kite: diamond with two-tone quarters, cross spars, bow tail (both faces)
export function kite() {
  const G = new Geo(); const M = tintMat('kite', 0.7);
  const c = [0, 0.15], q = [[0, 1.0], [0.62, 0.22], [0, -0.85], [-0.62, 0.22]];
  const pos = [], col = [], tnt = [];
  for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; const on = i % 2 === 0 ? 1 : 0;
    for (const [p0, p1] of [[a, b], [b, a]]) { pos.push(c[0], c[1], 0, p0[0], p0[1], 0, p1[0], p1[1], 0); for (let k = 0; k < 3; k++) { col.push(1, 1, 1); tnt.push(on); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  // Geo.add recolours: paint keeps white, tint per vertex comes from a second pass below
  const n = pos.length / 3; const tAttr = new Float32Array(tnt);
  G.add(M, g, { color: 0xffffff });
  const last = G.groups.get(M); last[last.length - 1].setAttribute('aTint', new THREE.BufferAttribute(tAttr, 1)); void n;
  G.box(M, 0.04, 1.85, 0.04, 0, 0.075, 0.03, { color: FARM.dark, tint: 0 }); G.box(M, 1.24, 0.04, 0.04, 0, 0.22, 0.03, { color: FARM.dark, tint: 0 });
  for (let k = 0; k < 6; k++) { const y = -1.05 - k * 0.42, x = Math.sin(k * 1.3) * 0.16; G.box(M, 0.03, 0.42, 0.03, x, y + 0.21, 0, { color: 0xeeeeee, tint: 0 });
    for (const sd of [-1, 1]) G.add(M, Geo.prim('kBow', () => new THREE.ConeGeometry(0.1, 0.18, 3)), { p: [x + sd * 0.09, y, 0], r: [0, 0, sd * PI / 2], s: [1, 1, 0.3], color: k % 2 ? 0xffffff : 0xffd24a, tint: k % 2 }); }
  return G.parts();
}

// ---------------------------------------------------------------- sheep (fluffy wool tinted per instance, dark face, legs, grazing head)
export function sheep() {
  const G = new Geo({ anim: true }); const M = creatureMat('farm', 0.85);
  const wool = [[0, 0.78, 0, 0.42], [0, 0.82, 0.3, 0.36], [0, 0.8, -0.3, 0.38], [0.22, 0.74, 0.1, 0.3], [-0.22, 0.74, 0.1, 0.3], [0.2, 0.76, -0.22, 0.3], [-0.2, 0.76, -0.22, 0.3], [0, 1.02, 0.05, 0.3], [0, 0.98, -0.25, 0.27]];
  for (const [x, y, z, r] of wool) G.add(M, Geo.prim('shW', () => new THREE.IcosahedronGeometry(1, 1)), { p: [x, y, z], s: r, color: 0xffffff, tint: 1, shade: (xx, yy) => 0.9 + yy * 0.12 });
  for (const [x, z, sw] of [[-0.16, 0.26, 1], [0.16, 0.26, -1], [-0.16, -0.3, -1], [0.16, -0.3, 1]]) G.add(M, Geo.prim('shLeg', () => new THREE.CylinderGeometry(0.055, 0.05, 0.5, 5)), { p: [x, 0.25, z], color: FARM.face, tint: 0, swing: sw, pivot: [x, 0.55, z] });
  G.rig = { swing: 3, pivot: [0, 0.85, 0.42] };
  G.add(M, new THREE.SphereGeometry(0.2, 10, 8), { p: [0, 0.92, 0.62], s: [0.85, 0.95, 1.2], color: FARM.face, tint: 0 });
  G.add(M, Geo.prim('shW', () => new THREE.IcosahedronGeometry(1, 1)), { p: [0, 1.08, 0.58], s: 0.14, color: 0xffffff, tint: 1 });
  for (const sd of [-1, 1]) G.add(M, new THREE.SphereGeometry(0.08, 6, 4), { p: [sd * 0.2, 0.98, 0.56], s: [1.6, 0.5, 0.8], r: [0, 0, sd * -0.3], color: FARM.face, tint: 0 });
  eye(G, M, [0.1, 0.98, 0.79], [0.5, 0.1, 0.85], 0.06); eye(G, M, [-0.1, 0.98, 0.79], [-0.5, 0.1, 0.85], 0.06);
  G.add(M, new THREE.SphereGeometry(0.05, 6, 4), { p: [0, 0.86, 0.84], s: [1.3, 0.6, 0.6], color: 0xd88a8a, tint: 0 });
  G.rig = null;
  G.add(M, Geo.prim('shW', () => new THREE.IcosahedronGeometry(1, 1)), { p: [0, 0.86, -0.6], s: 0.12, color: 0xffffff, tint: 1, swing: 2, pivot: [0, 0.86, -0.52] });
  return G.parts();
}

// ---------------------------------------------------------------- little goat (coat tinted per instance), horns + beard
export function goat() {
  const G = new Geo({ anim: true }); const M = creatureMat('farm', 0.85);
  G.add(M, new THREE.SphereGeometry(1, 12, 9), { p: [0, 0.72, 0], s: [0.26, 0.27, 0.5], color: 0xffffff, tint: 1, shade: (x, y) => (y < -0.4 ? 0.9 : 1) });
  for (const [x, z, sw] of [[-0.13, 0.3, 1], [0.13, 0.3, -1], [-0.13, -0.3, -1], [0.13, -0.3, 1]]) {
    G.add(M, Geo.prim('gtLeg', () => new THREE.CylinderGeometry(0.05, 0.04, 0.52, 5)), { p: [x, 0.27, z], color: 0xffffff, tint: 1, shade: () => 0.85, swing: sw, pivot: [x, 0.55, z] });
    G.add(M, Geo.prim('gtHoof', () => new THREE.CylinderGeometry(0.045, 0.05, 0.07, 5)), { p: [x, 0.035, z], color: 0x3a2a22, tint: 0, swing: sw, pivot: [x, 0.55, z] }); }
  G.rig = { swing: 3, pivot: [0, 0.85, 0.4] };
  G.add(M, new THREE.CylinderGeometry(0.11, 0.14, 0.38, 7), { p: [0, 0.95, 0.48], r: [-0.6, 0, 0], color: 0xffffff, tint: 1 });
  G.add(M, new THREE.SphereGeometry(0.16, 10, 8), { p: [0, 1.12, 0.62], s: [0.9, 0.9, 1.35], color: 0xffffff, tint: 1 });
  G.add(M, new THREE.SphereGeometry(0.09, 8, 6), { p: [0, 1.06, 0.8], color: 0xf0d8c8, tint: 0 });
  for (const sd of [-1, 1]) { G.taper(M, [V(sd * 0.07, 1.24, 0.6), V(sd * 0.12, 1.42, 0.5), V(sd * 0.16, 1.46, 0.36)], 0.045, 0.012, { seg: 5, rs: 5, caps: false, color: 0xd8c8a8, tint: 0 });
    G.add(M, new THREE.SphereGeometry(0.07, 6, 4), { p: [sd * 0.18, 1.14, 0.55], s: [1.8, 0.5, 0.8], r: [0, 0, sd * 0.4], color: 0xffffff, tint: 1, shade: () => 0.9 }); }
  G.add(M, new THREE.ConeGeometry(0.05, 0.18, 5), { p: [0, 0.92, 0.76], r: [PI, 0, 0], color: 0xd8d0c0, tint: 0 });
  eye(G, M, [0.09, 1.17, 0.76], [0.6, 0.1, 0.8], 0.05, { iris: 0x6a4a1a }); eye(G, M, [-0.09, 1.17, 0.76], [-0.6, 0.1, 0.8], 0.05, { iris: 0x6a4a1a });
  G.rig = null;
  G.add(M, new THREE.ConeGeometry(0.05, 0.16, 5), { p: [0, 0.92, -0.5], r: [-2.2, 0, 0], color: 0xffffff, tint: 1, swing: 2, pivot: [0, 0.9, -0.45] });
  return G.parts();
}

// ---------------------------------------------------------------- picnic: chequered blanket, basket, snacks
export function picnic(G, x, y, z, yaw) {
  const M = matte();
  G.push(x, y, z, yaw);
  G.box(M, 3.2, 0.04, 3.2, 0, 0.02, 0, { color: 0xfff6ec });
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2 === 0) G.box(M, 0.4, 0.02, 0.4, -1.4 + i * 0.4, 0.05, -1.4 + j * 0.4, { color: 0xe0443a });
  // basket with lid + handle
  G.add(M, new THREE.CylinderGeometry(0.42, 0.36, 0.42, 10), { p: [0.9, 0.27, -0.7], s: [1.3, 1, 1], color: 0xc8924a, shade: (xx, yy) => (Math.abs(Math.sin(yy * 30)) > 0.7 ? 0.82 : 1) });
  G.add(M, new THREE.TorusGeometry(0.36, 0.04, 4, 12, PI), { p: [0.9, 0.48, -0.7], color: 0x9a6a32 });
  G.add(M, new THREE.CylinderGeometry(0.1, 0.1, 0.02, 4), { p: [0.6, 0.52, -0.7], color: 0xe0443a });
  // plates, sandwiches, apples, lemonade
  for (const [px, pz] of [[-0.6, 0.5], [0.3, 0.7]]) { G.cyl(M, 0.26, 0.24, 0.03, px, 0.07, pz, { color: 0xffffff, seg: 12 }); G.box(M, 0.26, 0.1, 0.22, px, 0.14, pz, { r: [0, 0.4, 0], color: 0xf2d29a }); G.box(M, 0.27, 0.03, 0.23, px, 0.14, pz, { r: [0, 0.4, 0], color: 0x6ac04a }); }
  for (const [px, pz, c] of [[-0.2, -0.5, 0xe0302a], [-0.05, -0.35, 0x8ad03a], [-0.35, -0.3, 0xe0302a]]) G.add(M, Geo.prim('apple', () => new THREE.SphereGeometry(0.1, 8, 6)), { p: [px, 0.14, pz], color: c });
  G.cyl(M, 0.13, 0.15, 0.4, -0.9, 0.24, -0.4, { color: 0xfff0a0, seg: 10 }); G.cyl(M, 0.07, 0.07, 0.06, -0.9, 0.47, -0.4, { color: 0x6ad0ff, seg: 8 });
  for (const [px, pz] of [[-0.6, -0.8], [-1.1, 0.0]]) G.cyl(M, 0.06, 0.05, 0.14, px, 0.11, pz, { color: 0xa8e0ff, seg: 8 });
  G.pop();
}

// round shady tree (trunk + blobby crown), for the picnic hill and the farm yard
export function bigTree(G, x, y, z, s = 1, seed = 1) {
  const M = matte();
  G.taper(M, [V(x, y - 0.3, z), V(x + 0.2 * s, y + 2.4 * s, z), V(x - 0.1 * s, y + 4.2 * s, z + 0.2 * s)], 0.55 * s, 0.25 * s, { seg: 6, rs: 7, caps: false, color: 0x7a5232 });
  const blobs = [[0, 5.6, 0, 2.6], [1.8, 5.0, 0.6, 1.9], [-1.7, 5.1, -0.4, 2.0], [0.4, 6.9, -0.3, 1.8], [-0.5, 5.3, 1.8, 1.7], [0.6, 5.2, -1.8, 1.7]];
  for (const [bx, by, bz, br] of blobs) G.add(M, Geo.prim('treeBlob', () => new THREE.IcosahedronGeometry(1, 1)), { p: [x + bx * s, y + by * s, z + bz * s], s: br * s, color: seed % 2 ? 0x4fa83e : 0x5ab448, shade: (xx, yy) => 0.78 + (yy + 1) * 0.16 });
  G.colCyl(x, y - 0.5, z, 0.5 * s, 5 * s);
}
