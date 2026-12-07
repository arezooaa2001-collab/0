import { THREE, PI } from './core.js';
import { M, paint } from './materials.js';
import { Batch, GEO } from './build.js';

// ---------------------------------------------------------------------------------------------
// Kit: a list of parts in a model's own space (forward +Z, ground y = 0). The same model can be
// baked into a zone's static batch (parked vehicles) or merged into a group that moves.
// ---------------------------------------------------------------------------------------------
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _W = new THREE.Matrix4();
const NOCAST = { cast: false };

export class Kit {
  constructor() { this.parts = []; }
  put(geo, mat, x, y, z, rx, ry, rz, sx, sy, sz, cast) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
    this.parts.push({ geo, mat, m: new THREE.Matrix4().compose(_p, _q, _s), cast });
    return this;
  }
  // centred box
  box(mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, cast) { return this.put(GEO.box, mat, x, y, z, rx, ry, rz, w, h, d, cast); }
  cyl(mat, r, h, x, y, z, rx = 0, ry = 0, rz = 0, seg = 14, cast) { return this.put(GEO.cyl(seg), mat, x, y, z, rx, ry, rz, r, h, r, cast); }
  sph(mat, r, x, y, z, cast) { return this.put(GEO.sph, mat, x, y, z, 0, 0, 0, r, r, r, cast); }
  geo(g, mat, x, y, z, rx = 0, ry = 0, rz = 0, s = 1, cast) { return this.put(g, mat, x, y, z, rx, ry, rz, s, s, s, cast); }
  // box stretched from point a to point b: w wide (x), d deep
  beam(mat, ax, ay, az, bx, by, bz, w, d, cast) { return this.span(GEO.box, mat, ax, ay, az, bx, by, bz, w, d, cast); }
  rod(mat, ax, ay, az, bx, by, bz, r, seg = 8, cast) { return this.span(GEO.cyl(seg), mat, ax, ay, az, bx, by, bz, r, r, cast); }
  span(geo, mat, ax, ay, az, bx, by, bz, w, d, cast) {
    _d.set(bx - ax, by - ay, bz - az); const len = _d.length(); if (len < 1e-5) return this;
    _d.multiplyScalar(1 / len); _q.setFromUnitVectors(_up, _d);
    _p.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); _s.set(w, len, d);
    this.parts.push({ geo, mat, m: new THREE.Matrix4().compose(_p, _q, _s), cast });
    return this;
  }
  // into a static batch at a world position / yaw
  toBatch(B, x, y, z, ry = 0) {
    _W.makeRotationY(ry).setPosition(x, y, z);
    for (const p of this.parts) B.addMatrix(p.geo, p.mat, _W.clone().multiply(p.m), p.cast === false ? NOCAST : undefined);
  }
  // into a group: one merged mesh per material
  toGroup(group) {
    const B = new Batch();
    for (const p of this.parts) B.addMatrix(p.geo, p.mat, p.m, p.cast === false ? NOCAST : undefined);
    return B.build(group);
  }
}

// window panes as flat shapes in a vehicle's side plane (shape x -> model z)
const shapeCache = new Map();
function sideGlass(key, pts) {
  if (shapeCache.has(key)) return shapeCache.get(key);
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
  const g = new THREE.ShapeGeometry(sh); g.userData.shared = true;
  shapeCache.set(key, g); return g;
}

// a steering wheel as its own group: spin is rotation.z, tilt is set by the caller
export function steeringWheel(r = 0.18, tube = 0.022) {
  const g = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 24), M.black); g.add(rim);
  const hub = new THREE.Mesh(GEO.cyl(10), M.darkSteel); hub.scale.set(r * 0.28, 0.05, r * 0.28); hub.rotation.x = PI / 2; g.add(hub);
  for (const a of [PI / 2, PI / 2 + 2.2, PI / 2 - 2.2]) {
    const sp = new THREE.Mesh(GEO.box, M.black); sp.scale.set(0.022, r * 0.9, 0.016);
    sp.position.set(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, 0); sp.rotation.z = a - PI / 2; g.add(sp);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ---------------------------------------------------------------------------------------------
// Passenger car (or van): open cabin with transparent glass, seats, dashboard, steering wheel,
// gear stick, pedals, sloping bonnet. Returns where the driver sits and where the wheel goes.
// ---------------------------------------------------------------------------------------------
export function carKit(color, o = {}) {
  const K = new Kit(), body = paint(color, 0.28, 0.6), trim = M.black, inner = paint(0x2b2e33, 0.85, 0.05);
  const seatM = o.seat || M.seatDark, glass = M.carGlass;
  const W = 0.93, zF = 2.2, zB = o.van ? -2.45 : -2.2, zW = 0.8, zR = o.van ? -0.36 : -1.2, belt = 0.86, roofY = 1.6, bot = 0.22;
  // engine bay with a bonnet sloping down to the front
  K.box(body, 2 * W, 0.56 - bot + 0.22, zF - zW, 0, (bot + 0.78) / 2, (zF + zW) / 2);
  K.box(body, 1.84, 0.06, zF - zW - 0.04, 0, 0.8, (zF + zW) / 2 - 0.02, 0.055, 0, 0);
  K.box(trim, 1.5, 0.012, 0.04, 0, 0.83, zW + 0.06); // bonnet shut line
  // cabin tub: door skins and floor, open on top so the inside shows through the glass
  for (const sx of [1, -1]) {
    K.box(body, 0.06, belt - bot, zW - zR, sx * (W - 0.03), (belt + bot) / 2, (zW + zR) / 2);
    K.box(trim, 0.03, 0.05, zW - zR, sx * (W - 0.02), belt + 0.01, (zW + zR) / 2); // window sill
  }
  K.box(M.rubberBlack, 2 * W - 0.1, 0.04, zW - zR, 0, 0.2, (zW + zR) / 2);
  if (o.van) {
    // tall cargo body behind the front seats
    K.box(body, 2 * W, 2.12 - bot, zR - zB, 0, (2.12 + bot) / 2, (zR + zB) / 2);
    K.box(body, 2 * W - 0.1, 0.08, zW - zR + 0.4, 0, roofY + 0.04, (zW + zR) / 2 - 0.2);
    for (const sx of [1, -1]) K.box(trim, 0.012, 1.7, 0.012, sx * 0.02, 1.1, zB - 0.005);
    K.box(trim, 0.012, 1.7, 0.012, 0, 1.1, zB - 0.006);
    K.box(M.chrome, 0.04, 0.12, 0.02, 0.08, 1.05, zB - 0.012); K.box(M.chrome, 0.04, 0.12, 0.02, -0.08, 1.05, zB - 0.012);
  } else {
    // boot
    K.box(body, 2 * W, belt - bot - 0.02, zR - zB, 0, (belt - 0.02 + bot) / 2, (zR + zB) / 2);
    K.box(trim, 1.4, 0.012, 0.04, 0, belt - 0.01, zR - 0.08);
  }
  // greenhouse: roof, pillars, glass
  const roofZ0 = o.van ? zR : -1.0, roofZ1 = 0.46;
  K.box(body, 1.66, 0.06, roofZ1 - roofZ0, 0, roofY + 0.03, (roofZ0 + roofZ1) / 2);
  for (const sx of [1, -1]) {
    K.beam(body, sx * 0.86, belt, zW, sx * 0.8, roofY, roofZ1, 0.07, 0.07);
    if (!o.van) K.beam(body, sx * 0.86, belt, zR, sx * 0.8, roofY, roofZ0, 0.07, 0.14);
    K.beam(trim, sx * 0.875, belt, o.van ? zR + 0.04 : -0.3, sx * 0.82, roofY, o.van ? zR + 0.04 : -0.3, 0.06, 0.09);
  }
  K.beam(glass, 0, belt + 0.02, zW - 0.02, 0, roofY - 0.01, roofZ1 + 0.02, 1.64, 0.012, false);
  if (!o.van) K.beam(glass, 0, belt + 0.02, zR + 0.02, 0, roofY - 0.01, roofZ0 - 0.02, 1.64, 0.012, false);
  const fwd = sideGlass('carF' + (o.van ? 'v' : ''), o.van
    ? [[zR + 0.06, belt + 0.02], [zW - 0.03, belt + 0.02], [roofZ1 + 0.01, roofY - 0.02], [zR + 0.06, roofY - 0.02]]
    : [[-0.27, belt + 0.02], [zW - 0.03, belt + 0.02], [roofZ1 + 0.01, roofY - 0.02], [-0.27, roofY - 0.02]]);
  for (const sx of [1, -1]) K.geo(fwd, glass, sx * 0.85, 0, 0, 0, -PI / 2, 0, 1, false);
  if (!o.van) {
    const rear = sideGlass('carR', [[zR + 0.03, belt + 0.02], [-0.33, belt + 0.02], [-0.33, roofY - 0.02], [roofZ0 - 0.01, roofY - 0.02]]);
    for (const sx of [1, -1]) K.geo(rear, glass, sx * 0.85, 0, 0, 0, -PI / 2, 0, 1, false);
  }
  // ---- inside ----
  const dx = 0.4; // driver on the left (+x)
  K.box(inner, 1.72, 0.24, 0.24, 0, 0.86, 0.64);                       // dashboard
  K.box(trim, 1.72, 0.03, 0.26, 0, 0.995, 0.63);                        // dash top
  K.box(trim, 0.42, 0.09, 0.12, dx, 1.04, 0.6);                         // instrument hood
  K.box(M.screen, 0.3, 0.09, 0.01, dx, 0.98, 0.535, -0.2, 0, 0, false); // gauges
  K.box(M.screen, 0.22, 0.13, 0.01, 0, 0.9, 0.515, -0.25, 0, 0, false); // centre screen
  K.box(inner, 0.24, 0.32, 0.86, 0, 0.36, 0.08);                         // centre console
  K.box(trim, 0.09, 0.04, 0.09, 0, 0.53, 0.2);                           // gear boot
  K.rod(M.chrome, 0, 0.53, 0.2, 0, 0.7, 0.15, 0.012, 6);                 // gear stick
  K.sph(M.black, 0.035, 0, 0.715, 0.145);                                // knob
  K.beam(trim, 0, 0.53, -0.08, 0, 0.58, -0.3, 0.04, 0.04);               // hand brake
  K.rod(trim, dx, 0.84, 0.62, dx, 0.98, 0.5, 0.025, 6);                  // steering column
  for (const [px, w, h] of [[dx + 0.14, 0.075, 0.1], [dx + 0.02, 0.09, 0.1], [dx - 0.13, 0.05, 0.15]]) { // clutch, brake, gas
    K.rod(M.darkSteel, px, 0.7, 0.68, px, 0.36, 0.6, 0.01, 5);
    K.box(M.darkSteel, w, h, 0.02, px, 0.3, 0.58, -0.55, 0, 0);
  }
  K.box(trim, 0.2, 0.06, 0.02, 0, roofY - 0.1, 0.4);                    // rear-view mirror
  for (const sx of [1, -1]) {
    K.box(inner, 0.46, 0.02, 0.18, sx * 0.42, roofY - 0.035, 0.36);      // sun visors
    // front seats
    K.box(inner, 0.42, 0.3, 0.4, sx * 0.4, 0.39, -0.05);
    K.box(seatM, 0.5, 0.12, 0.5, sx * 0.4, 0.6, -0.05);
    K.box(seatM, 0.5, 0.64, 0.12, sx * 0.4, 0.98, -0.36, -0.16, 0, 0);
    K.box(seatM, 0.28, 0.16, 0.09, sx * 0.4, 1.42, -0.43);
    K.box(trim, 0.03, 0.4, 0.04, sx * 0.975 * W, 0.7, -0.05);             // arm rest on the door
  }
  if (!o.van) {
    K.box(inner, 1.5, 0.28, 0.44, 0, 0.36, -0.8);
    K.box(seatM, 1.5, 0.12, 0.48, 0, 0.56, -0.8);
    K.box(seatM, 1.5, 0.6, 0.12, 0, 0.92, -1.08, -0.18, 0, 0);
    for (const sx of [1, -1]) K.box(seatM, 0.26, 0.14, 0.08, sx * 0.45, 1.3, -1.15);
  } else K.box(inner, 2 * W - 0.1, roofY - 0.3, 0.04, 0, 0.95, zR + 0.03);   // bulkhead behind the seats
  // ---- outside details ----
  K.box(trim, 1.92, 0.2, 0.16, 0, 0.33, zF + 0.02);
  K.box(trim, 0.9, 0.16, 0.02, 0, 0.6, zF + 0.005);
  for (const sx of [1, -1]) {
    K.box(M.lamp, 0.34, 0.12, 0.03, sx * 0.62, 0.64, zF + 0.005, 0, 0, 0, false);
    K.box(M.amberLight, 0.1, 0.06, 0.03, sx * 0.84, 0.55, zF + 0.005, 0, 0, 0, false);
    K.box(M.redLight, 0.32, 0.12, 0.03, sx * 0.68, o.van ? 0.95 : 0.7, zB - 0.005, 0, 0, 0, false);
    // mirrors
    K.beam(trim, sx * W, 0.92, 0.66, sx * (W + 0.1), 0.96, 0.62, 0.03, 0.03);
    K.box(body, 0.06, 0.12, 0.17, sx * (W + 0.13), 0.98, 0.62);
    // door seams and handles
    for (const z of o.van ? [zW - 0.02, zR + 0.03] : [zW - 0.02, -0.3, zR + 0.02]) K.box(trim, 0.012, belt - bot - 0.04, 0.012, sx * (W + 0.002), (belt + bot) / 2, z);
    for (const z of o.van ? [0.05] : [0.05, -0.8]) K.box(M.chrome, 0.02, 0.03, 0.13, sx * (W + 0.008), 0.74, z);
    // wheel wells
    for (const wz of [-1.38, 1.38]) K.box(M.black, 0.012, 0.3, 0.92, sx * (W + 0.002), 0.53, wz);
  }
  K.box(trim, 1.92, 0.2, 0.16, 0, 0.33, zB - 0.02);
  K.box(M.white, 0.4, 0.1, 0.012, 0, 0.36, zF + 0.106, 0, 0, 0, false);
  K.box(M.white, 0.4, 0.1, 0.012, 0, 0.5, zB - 0.012, 0, 0, 0, false);
  return {
    kit: K,
    wheels: [[0.83, 1.38], [-0.83, 1.38], [0.83, -1.38], [-0.83, -1.38]].map(([x, z]) => ({ x, y: 0.34, z, r: 0.34, w: 0.24 })),
    driver: { x: dx, y: 0.2, z: 0.35, s: 0.92 },
    steer: { x: dx, y: 1.03, z: 0.47, rx: -0.42, r: 0.18 },
    cols: [{ x: 0, z: (zF + zB) / 2, hx: W, hz: (zF - zB) / 2, y0: 0, y1: o.van ? 0.86 : 0.86 }, o.van
      ? { x: 0, z: (zW + zB) / 2, hx: 0.9, hz: (zW - zB) / 2, y0: 0, y1: 2.12 }
      : { x: 0, z: (roofZ0 + roofZ1) / 2, hx: 0.86, hz: (roofZ1 - roofZ0) / 2 + 0.2, y0: 0, y1: roofY + 0.06 }],
  };
}

// wheels as kit parts (static vehicles)
export function kitWheel(K, x, y, z, r, w) {
  K.cyl(M.rubberBlack, r, w, x, y, z, 0, 0, PI / 2, 18);
  K.cyl(M.chrome, r * 0.6, w + 0.01, x, y, z, 0, 0, PI / 2, 12);
  K.cyl(M.darkSteel, r * 0.2, w + 0.04, x, y, z, 0, 0, PI / 2, 8);
}
// a spinning wheel (dynamic vehicles): returns the group, spin it on rotation.x
export function wheelMesh(r, w) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(GEO.cyl(18), M.rubberBlack); tire.scale.set(r, w, r); tire.rotation.z = PI / 2; g.add(tire);
  const rim = new THREE.Mesh(GEO.cyl(12), M.chrome); rim.scale.set(r * 0.6, w + 0.01, r * 0.6); rim.rotation.z = PI / 2; g.add(rim);
  for (let i = 0; i < 5; i++) { const n = new THREE.Mesh(GEO.box, M.darkSteel); n.scale.set(w + 0.03, 0.04, 0.04); const a = (i / 5) * PI * 2; n.position.set(0, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36); g.add(n); }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ---------------------------------------------------------------------------------------------
// Cab-over truck cab: hollow, glazed, with seats, dashboard, big steering wheel, gear lever and
// pedals. Spans z from zB (back wall) to zF (front face). Returns driver seat and wheel placement.
// ---------------------------------------------------------------------------------------------
export function truckCabKit(K, color, zB, zF, o = {}) {
  const body = paint(color, 0.32, 0.5), trim = M.black, inner = paint(0x2d3136, 0.85, 0.05), glass = M.carGlass;
  const hw = o.hw || 1.25, fl = 1.07, top = 2.86, low = 0.5, win = 1.55, L = zF - zB, zc = (zF + zB) / 2;
  // lower shell
  K.box(body, 2 * hw, win - low, 0.1, 0, (win + low) / 2, zF - 0.05);
  for (const sx of [1, -1]) K.box(body, 0.08, win - low, L, sx * (hw - 0.04), (win + low) / 2, zc);
  K.box(body, 2 * hw, top - low, 0.1, 0, (top + low) / 2, zB + 0.05);
  K.box(M.plate, 2 * hw - 0.14, 0.08, L - 0.15, 0, fl - 0.04, zc);
  K.box(M.darkSteel, 1.0, 0.55, L, 0, 0.75, zc);
  // roof, pillars, glass
  K.box(body, 2 * hw + 0.02, 0.12, L, 0, top + 0.06, zc);
  K.box(body, 2 * hw - 0.3, 0.3, L * 0.6, 0, top + 0.27, zc - L * 0.15); // roof deflector
  for (const sx of [1, -1]) {
    K.box(body, 0.1, top - win, 0.12, sx * (hw - 0.05), (top + win) / 2, zF - 0.06);
    K.box(body, 0.1, top - win, 0.14, sx * (hw - 0.05), (top + win) / 2, zB + 0.32);
    K.box(glass, 0.015, top - win - 0.1, L - 0.5, sx * (hw - 0.03), (top + win) / 2, zc + 0.08, 0, 0, 0, false);
  }
  K.box(glass, 2 * hw - 0.2, top - win - 0.08, 0.015, 0, (top + win) / 2, zF - 0.07, 0, 0, 0, false);
  K.box(trim, 2 * hw, 0.06, 0.06, 0, win, zF - 0.05);
  // face: grille, lights, bumper, steps
  K.box(trim, 1.8, 0.5, 0.02, 0, 0.98, zF + 0.005);
  for (let i = 0; i < 4; i++) K.box(M.chrome, 1.7, 0.03, 0.015, 0, 0.82 + i * 0.11, zF + 0.016);
  for (const sx of [1, -1]) {
    K.box(M.lamp, 0.34, 0.2, 0.04, sx * 0.9, 0.95, zF + 0.01, 0, 0, 0, false);
    K.box(M.amberLight, 0.12, 0.08, 0.04, sx * 1.12, 0.82, zF + 0.01, 0, 0, 0, false);
    K.box(M.plate, 0.32, 0.05, 0.42, sx * (hw - 0.1), 0.42, zF - 1.0);
    K.rod(M.chrome, sx * (hw + 0.02), 1.5, zF - 0.62, sx * (hw + 0.02), 2.4, zF - 0.62, 0.02, 6); // grab handle
    K.beam(trim, sx * hw, 2.4, zF - 0.3, sx * (hw + 0.32), 2.35, zF - 0.1, 0.04, 0.04);
    K.box(trim, 0.08, 0.42, 0.22, sx * (hw + 0.36), 2.1, zF - 0.1);
    K.box(M.amberLight, 0.12, 0.06, 0.06, sx * 0.85, top + 0.15, zF - 0.1, 0, 0, 0, false);
  }
  K.box(trim, 2 * hw + 0.1, 0.32, 0.26, 0, 0.56, zF + 0.08);
  K.box(M.white, 0.5, 0.12, 0.012, 0, 0.56, zF + 0.215, 0, 0, 0, false);
  // ---- inside ----
  const zs = zF - 1.25, dx = 0.55;
  K.box(inner, 2 * hw - 0.2, 0.45, 0.42, 0, fl + 0.225, zF - 0.32);
  K.box(trim, 2 * hw - 0.2, 0.04, 0.44, 0, fl + 0.47, zF - 0.32);
  K.box(M.screen, 0.46, 0.14, 0.01, dx, fl + 0.38, zF - 0.535, -0.3, 0, 0, false);
  K.box(M.screen, 0.24, 0.12, 0.01, 0, fl + 0.36, zF - 0.535, -0.3, 0, 0, false);
  K.rod(trim, dx, fl + 0.4, zF - 0.5, dx, fl + 0.84, zs + 0.5, 0.03, 6);
  K.box(inner, 0.5, 0.32, 0.9, 0, fl + 0.16, zs + 0.15);        // engine tunnel / console
  K.rod(M.chrome, 0.16, fl, zs + 0.4, 0.16, fl + 0.62, zs + 0.3, 0.014, 6); // gear lever
  K.sph(M.black, 0.045, 0.16, fl + 0.64, zs + 0.3);
  for (const [px, w, h] of [[dx + 0.16, 0.08, 0.11], [dx + 0.03, 0.1, 0.11], [dx - 0.13, 0.06, 0.17]]) K.box(M.darkSteel, w, h, 0.025, px, fl + 0.1, zs + 0.66, -0.6, 0, 0);
  for (const sx of [1, -1]) {
    K.box(inner, 0.46, 0.33, 0.46, sx * dx, fl + 0.165, zs);
    K.box(o.seat || M.seatDark, 0.56, 0.14, 0.56, sx * dx, fl + 0.4, zs);
    K.box(o.seat || M.seatDark, 0.56, 0.72, 0.13, sx * dx, fl + 0.83, zs - 0.33, -0.12, 0, 0);
    K.box(o.seat || M.seatDark, 0.3, 0.2, 0.1, sx * dx, fl + 1.3, zs - 0.38);
    K.box(inner, 0.5, 0.025, 0.2, sx * 0.55, top - 0.05, zF - 0.32);   // visors
  }
  K.box(inner, 2 * hw - 0.2, 0.55, 0.6, 0, fl + 0.28, zB + 0.4);  // bunk behind the seats
  return { driver: { x: dx, y: fl, z: zs + 0.43, s: 1 }, steer: { x: dx, y: fl + 0.86, z: zs + 0.5, rx: -1.0, r: 0.23 } };
}

// wooden pallet: 1.0 wide (x), 1.2 long (z, the way the forks go in), top at y = PALLET_H
export const PALLET_H = 0.135;
export function palletKit(K = new Kit(), x = 0, y = 0, z = 0) {
  for (const sx of [-0.44, 0, 0.44]) K.box(M.wood, 0.1, 0.1, 1.2, x + sx, y + 0.05, z);
  for (let i = 0; i < 7; i++) K.box(M.wood, 1.0, 0.03, 0.13, x, y + 0.115, z - 0.54 + i * 0.18);
  for (const sz of [-0.54, 0.54]) K.box(M.wood, 1.0, 0.02, 0.12, x, y + 0.01, z + sz);
  return K;
}

// ---------------------------------------------------------------------------------------------
// BoxSet: many identical items (cardboard boxes, crates, gas bottles) as one instanced mesh.
// Items are {x,y,z,ry} in the parent's space.
// ---------------------------------------------------------------------------------------------
export const BOX = { w: 0.48, h: 0.4, d: 0.56 };
let boxGeo = null;
export function cardboardGeo() { if (!boxGeo) { boxGeo = new THREE.BoxGeometry(BOX.w, BOX.h, BOX.d); boxGeo.translate(0, BOX.h / 2, 0); boxGeo.userData.shared = true; } return boxGeo; }
export class BoxSet {
  constructor(parent, cap, geo = cardboardGeo(), mat = M.cardboard) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap); this.mesh.count = 0;
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.cap = cap; this.items = []; parent.add(this.mesh);
  }
  get n() { return this.items.length; }
  add(x, y, z, ry = 0) { if (this.items.length >= this.cap) return null; const it = { x, y, z, ry }; this.items.push(it); this.sync(); return it; }
  remove(it) { const i = this.items.indexOf(it); if (i >= 0) this.items.splice(i, 1); this.sync(); }
  pop() { const it = this.items.pop(); this.sync(); return it; }
  clear() { this.items.length = 0; this.sync(); }
  sync() {
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      _q.setFromAxisAngle(_up, it.ry || 0); _p.set(it.x, it.y, it.z); _s.set(1, 1, 1);
      _W.compose(_p, _q, _s); this.mesh.setMatrixAt(i, _W);
    }
    this.mesh.count = this.items.length; this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { if (this.mesh.parent) this.mesh.parent.remove(this.mesh); this.mesh.dispose(); }
}
// slots on a pallet: 2 across, 2 along, 2 high
export function palletSlot(i) {
  const layer = Math.floor(i / 4), k = i % 4;
  return { x: (k % 2 ? 0.25 : -0.25), y: PALLET_H + layer * (BOX.h + 0.005), z: (k < 2 ? -0.29 : 0.29) };
}
