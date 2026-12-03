// Vehicles: procedural cars (with full interiors, opening doors, see-through glass) and motorbikes,
// drivetrain with gears/rpm, slip & drift, suspension from terrain, collisions, ramps/jumps.
// DriverRig: hand-over-hand steering on the rim, right hand travels to the gear knob and moves it through
// the H-gate to exactly the requested gear, clutch/brake/gas pedals worked by the feet (IK).
import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { G } from './ctx.js';
import { U } from './materials.js';
import { Batch, mat, boxUV, MULTI } from './geo.js';
import { collideCircle, groundAt } from './physics.js';
import { heightAt, normalAt } from './terrain.js';
import { surfaceAt, SURF } from './world.js';
import { plateTex, gaugeTex, signTex } from './textures.js';
import { clamp, damp, dampAngle, angleDiff, lerp, smoothstep, mulberry32 } from './noise.js';
import { GATE } from './ui.js';

const RATIOS = { '-1': 3.3, 0: 0, 1: 3.45, 2: 2.15, 3: 1.48, 4: 1.12, 5: 0.86 };
export const TYPES = {
  sedan: { L: 4.55, W: 1.8, H: 1.45, wb: 2.7, tr: 1.54, wr: 0.32, cl: 0.17, belt: 0.98, hood: 0.86, trunk: 0.94, zWS: 0.62, zWT: -0.12, zRT: -1.02, zRB: -1.5, zB: -0.36, doors: 4, rows: 2, mass: 1350, power: 1.0, top: 52 },
  hatch: { L: 3.95, W: 1.72, H: 1.5, wb: 2.5, tr: 1.48, wr: 0.3, cl: 0.16, belt: 0.98, hood: 0.86, trunk: 1.25, zWS: 0.55, zWT: -0.15, zRT: -1.42, zRB: -1.78, zB: -0.42, doors: 4, rows: 2, mass: 1100, power: 0.85, top: 46, hatchBack: true },
  suv: { L: 4.75, W: 1.92, H: 1.8, wb: 2.82, tr: 1.62, wr: 0.38, cl: 0.24, belt: 1.13, hood: 1.02, trunk: 1.55, zWS: 0.78, zWT: 0.08, zRT: -1.95, zRB: -2.12, zB: -0.42, doors: 4, rows: 2, mass: 1900, power: 1.15, top: 50, hatchBack: true },
  sport: { L: 4.45, W: 1.94, H: 1.2, wb: 2.62, tr: 1.62, wr: 0.34, cl: 0.12, belt: 0.82, hood: 0.72, trunk: 0.86, zWS: 0.42, zWT: -0.48, zRT: -1.12, zRB: -1.62, zB: -1.0, doors: 2, rows: 1, mass: 1300, power: 1.9, top: 80 },
  taxi: { base: 'sedan', taxi: true },
  pickup: { L: 5.15, W: 1.88, H: 1.78, wb: 3.1, tr: 1.6, wr: 0.37, cl: 0.23, belt: 1.12, hood: 1.02, trunk: 1.0, zWS: 1.02, zWT: 0.38, zRT: -0.55, zRB: -0.62, zB: 0.0, doors: 2, rows: 1, mass: 1900, power: 1.1, top: 48, bed: true },
  jeep: { L: 4.15, W: 1.86, H: 1.9, wb: 2.45, tr: 1.58, wr: 0.41, cl: 0.3, belt: 1.12, hood: 1.04, trunk: 1.15, zWS: 0.6, zWT: 0.5, zRT: -1.6, zRB: -1.7, zB: -0.4, doors: 0, rows: 3, mass: 1700, power: 1.0, top: 40, open: true },
  van: { L: 5.0, W: 1.96, H: 2.1, wb: 3.0, tr: 1.68, wr: 0.34, cl: 0.18, belt: 1.15, hood: 1.0, trunk: 1.9, zWS: 1.45, zWT: 0.95, zRT: -2.42, zRB: -2.48, zB: 0.55, doors: 4, rows: 3, mass: 2100, power: 0.95, top: 42, hatchBack: true },
  bus: { L: 11.2, W: 2.5, H: 3.1, wb: 6.0, tr: 2.1, wr: 0.5, cl: 0.32, belt: 1.65, hood: 1.4, trunk: 2.8, zWS: 5.45, zWT: 5.3, zRT: -5.45, zRB: -5.5, zB: 4.2, doors: 0, rows: 9, mass: 11000, power: 4.5, top: 26, bus: true, hatchBack: true },
};
const COLORS = [0xd8dde2, 0x1a1c20, 0xb01e24, 0x1f4fa8, 0xe8e8e8, 0x6a6e74, 0x0f5c3a, 0xd9a21a, 0x5a2a7a, 0x8a3a1a, 0x2a8ac8, 0xc8c0b0, 0x3a3e46, 0xf06020];
const INTERIOR = [[0x24252a, 0x3a3b40], [0xb9a786, 0xd8cbb0], [0x5a2a24, 0x2a2224], [0x2a2e3a, 0x4a4e5a]];

// ---------- shared materials ----------
let SM = null;
function sharedMats() {
  if (SM) return SM;
  SM = {
    glass: new THREE.MeshStandardMaterial({ color: 0x8aa6b8, roughness: 0.03, metalness: 0.3, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2.0 }),
    head: new THREE.MeshBasicMaterial({ color: 0xfff6e0, toneMapped: false }),
    tail: new THREE.MeshBasicMaterial({ color: 0x5a0808, toneMapped: false }),
    brake: new THREE.MeshBasicMaterial({ color: 0xff2a1a, toneMapped: false }),
    rev: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    needle: new THREE.MeshBasicMaterial({ color: 0xff3a20 }),
    gaugeS: new THREE.MeshBasicMaterial({ map: gaugeTex('speed') }), gaugeR: new THREE.MeshBasicMaterial({ map: gaugeTex('rpm') }),
    screen: new THREE.MeshBasicMaterial({ color: 0x2a8acc }),
    taxi: new THREE.MeshBasicMaterial({ map: signTex('تاکسی', '#ffd21a', '#111', 256, 64), toneMapped: false }),
  };
  return SM;
}

// ---------- geometry helpers ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function barBetween(batch, key, a, b, w, d, color) {
  const dir = _b.subVectors(b, a); const len = dir.length(); const g = boxUV(w, len, d);
  const q = new THREE.Quaternion().setFromUnitVectors(_up, dir.clone().normalize());
  batch.add(key, g, new THREE.Matrix4().compose(_a.addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)), color);
}
class KBatch { // keyed batches -> meshes with given materials
  constructor() { this.m = new Map(); }
  add(key, geo, matrix, color) { const k = MULTI[key] ? 'multi' : key; let b = this.m.get(k); if (!b) { b = new Batch(); this.m.set(k, b); } b.add(geo, matrix || new THREE.Matrix4(), color, MULTI[key] || [0.85, 0]); }
  geos() { const out = {}; for (const [k, b] of this.m) { const g = b.build(); if (g) { g.userData.shared = true; out[k] = g; } } return out; }
  build(mats, group, cast = true) { const out = {}; for (const [k, b] of this.m) { const g = b.build(); if (!g) continue; const m = new THREE.Mesh(g, mats[k]); m.castShadow = cast && !mats[k].transparent; m.receiveShadow = true; group.add(m); out[k] = m; } return out; }
}
const SHARED = {};
function cachedMeshes(C, name, make, parent, cast = true) {
  if (!C[name]) C[name] = make().geos();
  const out = {};
  for (const k in C[name]) { const mt = G.mats[k]; const m = new THREE.Mesh(C[name][k], mt); m.castShadow = cast && !mt.transparent; m.receiveShadow = true; parent.add(m); out[k] = m; }
  return out;
}
function initShared() {
  if (SHARED.plate) return; const sh = (g) => { g.userData.shared = true; return g; };
  SHARED.plate = sh(new THREE.PlaneGeometry(0.52, 0.12)); SHARED.taxi = sh(new THREE.PlaneGeometry(0.56, 0.12)); SHARED.dial = sh(new THREE.CircleGeometry(0.055, 24));
  SHARED.needle = sh(new THREE.BoxGeometry(0.004, 0.045, 0.002).translate(0, 0.02, 0)); SHARED.screen = sh(new THREE.PlaneGeometry(0.18, 0.1));
}
function sideShape(pts) { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); return s; }
function arch(pts, zc, wr, cl) { // wheel arch along the sill, rear -> front
  const ra = wr + 0.07, yc = wr; const n = 12;
  pts.push([zc - ra, cl + 0.05]);
  for (let i = 0; i <= n; i++) { const t = Math.PI - (i / n) * Math.PI; pts.push([zc + Math.cos(t) * ra, Math.max(cl + 0.05, yc + Math.sin(t) * ra)]); }
  pts.push([zc + ra, cl + 0.05]);
}
// extrude a side profile (z,y) across the car width, smooth shaded, plan-tapered at the ends
function bodyPiece(pts, W, L, taper = true) {
  const g0 = new THREE.ExtrudeGeometry(sideShape(pts), { depth: W - 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.045, bevelSegments: 3, curveSegments: 6, steps: 1 });
  g0.deleteAttribute('normal'); g0.deleteAttribute('uv');
  let g = mergeVertices(g0, 1e-4); g0.dispose();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const zs = p.getX(i), y = p.getY(i), xd = p.getZ(i) - (W - 0.1) / 2; // shape x -> car z, depth -> car x
    let k = 1; const az = Math.abs(zs); const e = L / 2 - 0.75;
    if (taper && az > e) k *= 1 - 0.13 * ((az - e) / 0.75) ** 2;
    k *= 1 - 0.035 * Math.max(0, y - 0.6) - 0.02 * Math.max(0, 0.4 - y);
    p.setXYZ(i, -xd * k, y, zs); // swap + mirror keeps winding
  }
  g.computeVertexNormals();
  return g;
}

// ---------- car model ----------
const modelCache = new Map();
function carModel(typeName, color, interiorIdx) {
  const key = typeName + '|' + color + '|' + interiorIdx;
  if (modelCache.has(key)) return modelCache.get(key);
  let T = TYPES[typeName]; if (T.base) T = Object.assign({}, TYPES[T.base], T);
  const { L, W, H, wb, wr, cl, belt, hood, trunk, zWS, zWT, zRT, zRB, zB } = T;
  const paint = new THREE.Color(color); const [intA, intB] = INTERIOR[interiorIdx].map((c) => new THREE.Color(c));
  const dark = new THREE.Color(0x141414), chrome = new THREE.Color(0xd0d4d8), plastic = new THREE.Color(0x202224);
  const ext = new KBatch(), inn = new KBatch();
  const zF0 = Math.min(zWS - 0.06, wb / 2 - wr - 0.2), zR1 = T.bus ? zRB : Math.max(zRB + 0.04, -wb / 2 + wr + 0.2);
  // front section
  const fp = [[zF0, cl + 0.05]]; arch(fp, wb / 2, wr, cl);
  fp.push([L / 2 - 0.12, cl + 0.07], [L / 2, 0.36], [L / 2 + 0.02, 0.58], [L / 2 - 0.08, hood - 0.08], [L / 2 - 0.4, hood], [zWS + 0.25, hood + 0.07 + (belt - hood) * 0.5], [zWS, belt - 0.01], [zF0, belt - 0.01]);
  if (!T.bus) ext.add('paint', bodyPiece(fp, W, L), null, paint);
  // rear section: sill -> C pillar base -> boot/hatch -> rear face -> bottom with rear wheel arch
  const rearPoly = [[zR1, cl + 0.05], [zR1, belt - 0.01]];
  if (T.bed) rearPoly.push([zR1 - 0.08, belt - 0.01], [zR1 - 0.08, 0.74], [-L / 2 + 0.02, 0.74], [-L / 2, 0.6]);
  else if (T.hatchBack) rearPoly.push([zRB - 0.04, belt - 0.01], [-L / 2 + 0.07, Math.min(trunk, H - 0.1)], [-L / 2 + 0.01, 0.62]);
  else rearPoly.push([zRB - 0.25, trunk + 0.02], [-L / 2 + 0.22, trunk], [-L / 2 + 0.02, trunk - 0.12], [-L / 2, 0.55]);
  rearPoly.push([-L / 2 - 0.01, 0.36], [-L / 2 + 0.12, cl + 0.07]);
  const ra2 = []; arch(ra2, -wb / 2, wr, cl); for (const p of ra2) rearPoly.push(p);
  if (!T.bus) ext.add('paint', bodyPiece(rearPoly, W, L), null, paint);
  else {
    // bus: one long box body with windows band
    const bp = [[-L / 2, cl + 0.05]]; arch(bp, -wb / 2, wr, cl); arch(bp, wb / 2, wr, cl); bp.push([L / 2, cl + 0.05], [L / 2 + 0.02, belt], [-L / 2, belt]);
    ext.add('paint', bodyPiece(bp, W, L, false), null, paint);
  }
  // rocker sills + floor between sections
  for (const s of [-1, 1]) ext.add('paint', boxUV(0.08, 0.14, zF0 - zR1 + 0.1), mat(s * (W / 2 - 0.06), cl + 0.11, (zF0 + zR1) / 2), paint);
  inn.add('rough', boxUV(W - 0.16, 0.06, zF0 - zR1), mat(0, cl + 0.12, (zF0 + zR1) / 2), intA.clone().multiplyScalar(0.6));
  // bumpers, grille, lights, plates
  ext.add('plastic', boxUV(W - 0.1, 0.16, 0.12), mat(0, 0.36, L / 2 + 0.02), T.taxi || typeName === 'sport' ? paint : plastic);
  ext.add('plastic', boxUV(W - 0.1, 0.16, 0.12), mat(0, 0.38, -L / 2 - 0.01), plastic);
  ext.add('plastic', boxUV(W * 0.42, 0.16, 0.04), mat(0, 0.56, L / 2 + 0.02), dark);
  for (let k = 0; k < 4; k++) ext.add('chrome', boxUV(W * 0.4, 0.012, 0.045), mat(0, 0.5 + k * 0.04, L / 2 + 0.03), chrome);
  const lights = { head: new Batch(), tail: new Batch(), rev: new Batch() };
  for (const s of [-1, 1]) {
    lights.head.add(boxUV(0.32, 0.1, 0.06), mat(s * (W / 2 - 0.26), 0.63, L / 2 - 0.03, 0, 1, 1, 1, 0.15));
    lights.tail.add(boxUV(0.3, 0.12, 0.06), mat(s * (W / 2 - 0.24), Math.min(trunk - 0.12, 0.8), -L / 2 + 0.0));
    lights.rev.add(boxUV(0.08, 0.06, 0.05), mat(s * (W / 2 - 0.45), Math.min(trunk - 0.12, 0.8), -L / 2 + 0.0));
    ext.add('plastic', boxUV(0.1, 0.05, 0.04), mat(s * (W / 2 - 0.08), 0.5, L / 2 - 0.08), new THREE.Color(0xffa020)); // indicators
  }
  // greenhouse: pillars, roof, glass
  const glass = new Batch(); const pillarsCol = T.open ? dark : paint;
  const xb = W / 2 - 0.06, xr = W / 2 - (T.bus ? 0.06 : 0.17);
  const yTop = (z) => { // window top line
    if (z >= zWT) return lerp(belt, H, (zWS - z) / Math.max(0.01, zWS - zWT));
    if (z <= zRT) return lerp(belt, H, (z - zRB) / Math.max(0.01, zRT - zRB));
    return H;
  };
  const xAt = (y) => lerp(xb, xr, clamp((y - belt) / (H - belt), 0, 1));
  if (!T.open) {
    for (const s of [-1, 1]) {
      barBetween(ext, 'paint', new THREE.Vector3(s * xb, belt, zWS), new THREE.Vector3(s * xr, H - 0.03, zWT), 0.07, 0.08, pillarsCol);
      barBetween(ext, 'paint', new THREE.Vector3(s * xb, belt, zRB), new THREE.Vector3(s * xr, H - 0.03, zRT), T.hatchBack ? 0.12 : 0.1, 0.1, pillarsCol);
      if (T.doors >= 4 || T.bus) barBetween(ext, 'paint', new THREE.Vector3(s * xb, belt, zB), new THREE.Vector3(s * xr, H - 0.03, zB), 0.06, 0.09, T.bus ? pillarsCol : dark);
      if (T.bus) for (let z = zRB + 1.2; z < zWS - 1; z += 1.25) barBetween(ext, 'paint', new THREE.Vector3(s * xb, belt, z), new THREE.Vector3(s * xr, H - 0.03, z), 0.08, 0.08, paint);
    }
    ext.add('paint', boxUV(xr * 2 + 0.06, 0.06, zWT - zRT + 0.08), mat(0, H - 0.03, (zWT + zRT) / 2), paint);
    inn.add('rough', boxUV(xr * 2 - 0.02, 0.02, zWT - zRT), mat(0, H - 0.075, (zWT + zRT) / 2), intB.clone().multiplyScalar(1.1));
    // windshield & rear glass
    const quad = (a, b, c, d) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2)); return g; };
    glass.add(quad([-xb, belt, zWS], [xb, belt, zWS], [xr, H - 0.04, zWT], [-xr, H - 0.04, zWT]));
    glass.add(quad([xb, belt, zRB], [-xb, belt, zRB], [-xr, H - 0.04, zRT], [xr, H - 0.04, zRT]));
    // wipers
    for (const s of [-0.35, 0.25]) ext.add('plastic', boxUV(0.55, 0.015, 0.02), mat(s, belt + 0.03, zWS - 0.05, 0, 1, 1, 1, 0, 0.18), dark);
  } else {
    // jeep: windscreen frame + roll bar
    for (const s of [-1, 1]) { barBetween(ext, 'metal', new THREE.Vector3(s * xb, belt, zWS), new THREE.Vector3(s * xb, belt + 0.5, zWS - 0.08), 0.05, 0.05, dark); barBetween(ext, 'metal', new THREE.Vector3(s * xb, belt, -0.9), new THREE.Vector3(s * xb, H, -0.9), 0.07, 0.07, dark); barBetween(ext, 'metal', new THREE.Vector3(s * xb, H, -0.9), new THREE.Vector3(s * xb, H, zRB + 0.1), 0.06, 0.06, dark); }
    ext.add('metal', boxUV(xb * 2, 0.06, 0.06), mat(0, H, -0.9), dark); ext.add('metal', boxUV(xb * 2, 0.05, 0.05), mat(0, belt + 0.5, zWS - 0.08), dark);
    const q = new THREE.PlaneGeometry(xb * 2 - 0.05, 0.48); q.rotateX(-0.16); glass.add(q, mat(0, belt + 0.25, zWS - 0.04));
    ext.add('fabric', boxUV(xb * 2, 0.04, -0.9 - zRB), mat(0, H + 0.02, (-0.9 + zRB) / 2), new THREE.Color(0x5a6a4a));
    ext.add('rough', new THREE.CylinderGeometry(wr, wr, 0.25, 16).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), mat(0, 0.95, -L / 2 - 0.12), dark); // spare
  }
  // side windows (fixed parts not covered by doors)
  const doorSpans = T.doors >= 4 ? [[zB + 0.01, zF0 - 0.02], [zR1 + 0.02, zB - 0.01]] : T.doors === 2 ? [[zB, zF0 - 0.02]] : [];
  // fixed side panels where there is no door (2-door rear quarters, open jeep tub)
  if (!T.bus) {
    const spans = doorSpans.slice().sort((a, b) => a[0] - b[0]); let z = zR1; const gaps = [];
    for (const [a, b] of spans) { if (a - z > 0.05) gaps.push([z, a]); z = Math.max(z, b); }
    if (zF0 - z > 0.05) gaps.push([z, zF0]);
    const top = T.open ? belt - 0.08 : belt - 0.01;
    for (const [a, b] of gaps) for (const s of [-1, 1]) ext.add('paint', boxUV(0.05, top - cl - 0.18, b - a + 0.06), mat(s * (W / 2 - 0.03), (top + cl + 0.18) / 2, (a + b) / 2), paint);
  }
  const sideGlass = (z0, z1, s, batch, mtx) => {
    const pts = [[z0, belt + 0.02], [z1, belt + 0.02]];
    const ys = (z) => yTop(z) - 0.03;
    const steps = 6; for (let i = 0; i <= steps; i++) { const z = lerp(z1, z0, i / steps); pts.push([z, ys(z)]); }
    const shp = sideShape(pts.map(([z, y]) => [z, y])); const g = new THREE.ShapeGeometry(shp);
    const p = g.attributes.position; const arr = [];
    for (let i = 0; i < p.count; i++) { const z = p.getX(i), y = p.getY(i); arr.push(s * (xAt(y) + 0.005), y, z); }
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); g2.setIndex(g.index); g2.computeVertexNormals(); g2.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(p.count * 2).fill(0), 2));
    batch.add(g2, mtx || new THREE.Matrix4());
  };
  if (!T.open) {
    const covered = (z) => doorSpans.some(([a, b]) => z > a + 0.01 && z < b - 0.01);
    for (const s of [-1, 1]) {
      // fixed quarter glass from zRB to first door start
      const firstDoor = doorSpans.length ? Math.min(...doorSpans.map((d) => d[0])) : zWS;
      if (firstDoor - zRB > 0.15) sideGlass(zRB + 0.02, firstDoor - 0.03, s, glass);
      if (doorSpans.length && zWS - zF0 > 0.12) sideGlass(zF0 + 0.01, zWS - 0.02, s, glass);
      if (!doorSpans.length && T.bus) sideGlass(zRB + 0.05, zWS - 0.05, s, glass);
    }
  }
  // mirrors
  for (const s of [-1, 1]) { ext.add('paint', boxUV(0.1, 0.1, 0.16), mat(s * (W / 2 + 0.06), belt + 0.06, zWS - 0.12), paint); ext.add('chrome', boxUV(0.01, 0.08, 0.13), mat(s * (W / 2 + 0.11), belt + 0.06, zWS - 0.13), chrome); }
  // exhaust
  ext.add('chrome', new THREE.CylinderGeometry(0.04, 0.04, 0.2, 10).rotateX(Math.PI / 2), mat(W / 2 - 0.4, 0.26, -L / 2 - 0.05), chrome);
  // pickup bed
  if (T.bed) { const bl = zR1 - 0.08 + L / 2, bz = (zR1 - 0.08 - L / 2) / 2, bh = belt - 0.74; for (const s of [-1, 1]) ext.add('paint', boxUV(0.06, bh, bl), mat(s * (W / 2 - 0.05), 0.74 + bh / 2, bz), paint); ext.add('paint', boxUV(W - 0.1, bh, 0.06), mat(0, 0.74 + bh / 2, -L / 2 + 0.05), paint); ext.add('rough', boxUV(W - 0.16, 0.02, bl - 0.1), mat(0, 0.75, bz), dark); }
  if (T.taxi) ext.add('plastic', boxUV(0.6, 0.16, 0.22), mat(0, H + 0.08, (zWT + zRT) / 2), new THREE.Color(0xffd21a));

  // ---------- interior ----------
  const seatX = T.bus ? W / 2 - 0.5 : 0.37;
  const swZ = zWS - (T.bus ? 0.55 : 0.47), swY = T.bus ? belt + 0.05 : belt + 0.0, seatZ = swZ - (T.bus ? 0.62 : 0.57);
  const cushY = cl + (T.bus ? 0.62 : typeName === 'sport' ? 0.18 : T.cl > 0.22 ? 0.3 : 0.26);
  // dashboard
  const dashZ0 = zWS - 0.32;
  inn.add('rough', boxUV(W - 0.18, 0.28, 0.34), mat(0, belt - 0.12, dashZ0 + 0.17), intA);
  inn.add('rough', boxUV(W - 0.18, 0.04, 0.42), mat(0, belt + 0.02, zWS - 0.17, 0, 1, 1, 1, -0.12), intA.clone().multiplyScalar(0.8));
  inn.add('rough', boxUV(0.5, 0.12, 0.14), mat(seatX, belt + 0.04, dashZ0 + 0.06), intA.clone().multiplyScalar(0.7)); // cluster hood
  inn.add('plastic', boxUV(0.24, 0.16, 0.04), mat(0, belt - 0.14, dashZ0 - 0.005), plastic); // radio
  inn.add('rough', boxUV(0.22, 0.32, 0.5), mat(0, cl + 0.36, dashZ0 - 0.22), intA.clone().multiplyScalar(0.85)); // centre stack
  inn.add('rough', boxUV(0.2, 0.18, 0.62), mat(0, cushY - 0.02, seatZ + 0.08), intA.clone().multiplyScalar(0.9)); // console
  for (const s of [-1, 1]) for (const v of [0.2, 0.6]) inn.add('plastic', boxUV(0.1, 0.05, 0.02), mat(s * v, belt - 0.04, dashZ0 - 0.005), dark);
  inn.add('plastic', boxUV(0.2, 0.05, 0.02), mat(0, H - 0.12, zWT - 0.06), dark); // rear view mirror
  inn.add('chrome', boxUV(0.18, 0.04, 0.005), mat(0, H - 0.12, zWT - 0.075), chrome);
  for (const s of [-1, 1]) inn.add('rough', boxUV(0.34, 0.015, 0.16), mat(s * 0.37, H - 0.1, zWT - 0.12, 0, 1, 1, 1, 0.3), intB);
  // seats
  const seat = (x, z, w, front) => {
    inn.add('fabric', boxUV(w, 0.12, 0.5), mat(x, cushY, z), intB);
    inn.add('fabric', boxUV(w, 0.06, 0.48), mat(x, cushY + 0.08, z + 0.01), intA.clone().lerp(intB, 0.5));
    inn.add('fabric', boxUV(w, 0.62, 0.11), mat(x, cushY + 0.36, z - 0.27, 0, 1, 1, 1, -0.24), intB);
    if (front) { inn.add('fabric', boxUV(0.25, 0.18, 0.1), mat(x, cushY + 0.78, z - 0.38, 0, 1, 1, 1, -0.2), intB); inn.add('metal', boxUV(0.05, 0.12, 0.02), mat(x, cushY + 0.66, z - 0.36), chrome); }
    inn.add('metal', boxUV(w * 0.8, cushY - cl - 0.12, 0.35), mat(x, (cushY + cl + 0.12) / 2, z), dark);
  };
  const seats = [];
  seat(seatX, seatZ, 0.5, true); seats.push({ x: seatX, z: seatZ, y: cushY + 0.06, driver: true });
  if (!T.bus) { seat(-seatX, seatZ, 0.5, true); seats.push({ x: -seatX, z: seatZ, y: cushY + 0.06 }); }
  const rows = T.rows;
  for (let r = 1; r < rows; r++) {
    const z = seatZ - (T.bus ? 0.95 : 0.86) * r - (T.bus ? 0.3 : 0);
    if (z - 0.3 < zRB - (T.hatchBack ? 0.45 : 0.15)) break;
    if (T.bus) { for (const s of [-1, 1]) { seat(s * 0.72, z, 0.86, false); seats.push({ x: s * 0.95, z, y: cushY + 0.06 }, { x: s * 0.5, z, y: cushY + 0.06 }); } }
    else { seat(0, z, W - 0.36, false); seats.push({ x: 0.38, z, y: cushY + 0.06 }, { x: -0.38, z, y: cushY + 0.06 }); }
  }
  if (!T.hatchBack && !T.open && rows > 1) inn.add('rough', boxUV(W - 0.2, 0.03, 0.4), mat(0, belt + 0.02, zRB + 0.18, 0, 1, 1, 1, 0.08), intA); // parcel shelf
  // steering column
  const colA = new THREE.Vector3(seatX, belt - 0.12, dashZ0 + 0.12), colB = new THREE.Vector3(seatX, swY - 0.02, swZ + 0.05);
  barBetween(inn, 'plastic', colA, colB, 0.07, 0.07, dark);
  // pedal box / footwell
  inn.add('rough', boxUV(0.6, 0.3, 0.06), mat(seatX, cl + 0.3, zWS - 0.12, 0, 1, 1, 1, -0.6), intA.clone().multiplyScalar(0.5));
  const extMeshesGroup = new THREE.Group();
  const model = {
    T, typeName, ext, inn, glass, lights, seats, seatX, swZ, swY, seatZ, cushY,
    gear: { x: 0.02, y: cushY + 0.08, z: seatZ + 0.32 }, pedalZ: zWS - 0.26, doorSpans, yTop, xAt, sideGlass, paint, intA, intB, dark, chrome,
  };
  model.key = key; modelCache.set(key, model);
  return model;
}

function wheelGeo(wr, width, sporty) {
  if (wheelGeo.c[wr + '|' + width]) return wheelGeo.c[wr + '|' + width];
  const b = new KBatch();
  const prof = [[wr * 0.62, -width / 2], [wr * 0.93, -width / 2 - 0.005], [wr, -width / 2 + 0.03], [wr, width / 2 - 0.03], [wr * 0.93, width / 2 + 0.005], [wr * 0.62, width / 2]].map(([r, y]) => new THREE.Vector2(r, y));
  const tire = new THREE.LatheGeometry(prof, 24); tire.rotateZ(Math.PI / 2);
  b.add('rough', tire, null, new THREE.Color(0x1a1a1a));
  const rim = new THREE.CylinderGeometry(wr * 0.62, wr * 0.62, width * 0.8, 20, 1, true); rim.rotateZ(Math.PI / 2); b.add('chrome', rim, null, new THREE.Color(0xb8bcc2));
  const hub = new THREE.CylinderGeometry(wr * 0.14, wr * 0.14, width * 0.85, 10); hub.rotateZ(Math.PI / 2); b.add('chrome', hub, null, new THREE.Color(0xd0d4d8));
  const sp = sporty ? 10 : 5;
  for (let k = 0; k < sp; k++) { const g = boxUV(0.03, wr * 0.5, wr * (sporty ? 0.06 : 0.14)); g.translate(0, wr * 0.34, 0); g.rotateX((k / sp) * Math.PI * 2); b.add('chrome', g, mat(width * 0.36, 0, 0), new THREE.Color(0xc0c4ca)); }
  const disc = new THREE.CylinderGeometry(wr * 0.5, wr * 0.5, 0.02, 18); disc.rotateZ(Math.PI / 2); b.add('metal', disc, mat(-width * 0.1, 0, 0), new THREE.Color(0x707478));
  const out = {}; for (const [k, bb] of b.m) out[k] = bb.build();
  wheelGeo.c[wr + '|' + width] = out; return out;
}
wheelGeo.c = {};

// ---------- bike model ----------
function bikeModel(color) {
  const b = new KBatch(); const paint = new THREE.Color(color), dark = new THREE.Color(0x1a1a1a), chrome = new THREE.Color(0xc8ccd0);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  barBetween(b, 'metal', V(0, 0.62, 0.55), V(0, 0.42, -0.1), 0.06, 0.06, dark);
  barBetween(b, 'metal', V(0, 0.95, 0.5), V(0, 0.75, -0.35), 0.05, 0.05, dark);
  barBetween(b, 'metal', V(0, 0.42, -0.1), V(0, 0.34, -0.68), 0.05, 0.05, dark);
  barBetween(b, 'metal', V(0, 0.75, -0.35), V(0, 0.34, -0.68), 0.04, 0.04, dark);
  const tank = new THREE.SphereGeometry(0.2, 16, 10); tank.scale(0.75, 0.6, 1.3); b.add('paint', tank, mat(0, 0.92, 0.22), paint);
  b.add('fabric', boxUV(0.26, 0.08, 0.55), mat(0, 0.86, -0.32, 0, 1, 1, 1, 0.08), dark);
  b.add('metal', boxUV(0.26, 0.28, 0.34), mat(0, 0.48, 0.08), new THREE.Color(0x4a4e54));
  for (const s of [-1, 1]) b.add('chrome', new THREE.CylinderGeometry(0.08, 0.08, 0.06, 14).rotateZ(Math.PI / 2), mat(s * 0.15, 0.48, 0.08), chrome);
  barBetween(b, 'chrome', V(-0.12, 0.38, 0.1), V(-0.16, 0.42, -0.75), 0.06, 0.06, chrome);
  b.add('chrome', new THREE.CylinderGeometry(0.05, 0.045, 0.3, 12).rotateX(Math.PI / 2), mat(-0.16, 0.43, -0.82), chrome);
  b.add('paint', boxUV(0.2, 0.05, 0.4), mat(0, 0.75, -0.72, 0, 1, 1, 1, 0.3), paint); // rear fender
  b.add('plastic', boxUV(0.12, 0.06, 0.05), mat(0, 0.78, -0.92), new THREE.Color(0x6a0a0a));
  for (const s of [-1, 1]) b.add('metal', boxUV(0.12, 0.03, 0.06), mat(s * 0.17, 0.36, -0.1), dark); // pegs
  b.add('metal', boxUV(0.03, 0.02, 0.1), mat(0.15, 0.32, 0.05), chrome); // shift lever
  // steering part (fork, bars, headlight, front fender)
  const f = new KBatch();
  for (const s of [-1, 1]) barBetween(f, 'chrome', V(s * 0.08, 0.98, 0.0), V(s * 0.08, 0.0, 0.32), 0.04, 0.04, chrome);
  barBetween(f, 'metal', V(-0.34, 1.07, -0.12), V(0.34, 1.07, -0.12), 0.03, 0.03, dark);
  for (const s of [-1, 1]) f.add('rough', new THREE.CylinderGeometry(0.022, 0.022, 0.12, 8).rotateZ(Math.PI / 2), mat(s * 0.3, 1.07, -0.12), dark);
  f.add('chrome', new THREE.CylinderGeometry(0.1, 0.09, 0.1, 16).rotateX(Math.PI / 2), mat(0, 0.92, 0.12), chrome);
  f.add('paint', boxUV(0.16, 0.04, 0.42), mat(0, 0.36, 0.3, 0, 1, 1, 1, -0.3), paint);
  for (const s of [-1, 1]) f.add('chrome', boxUV(0.06, 0.04, 0.02), mat(s * 0.22, 1.2, -0.12), chrome);
  return { b, f, wr: 0.31, wb: 1.42, color };
}

// ---------- vehicle ----------
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _res = {};
let plateN = 0;
export class Vehicle {
  constructor(type = 'sedan', opts = {}) {
    const r = mulberry32(opts.seed || Math.floor(Math.random() * 1e9));
    this.type = type; this.isBike = type === 'bike' || type === 'dirtbike';
    this.group = new THREE.Group(); this.body = new THREE.Group(); this.group.add(this.body); this.detail = new THREE.Group(); this.body.add(this.detail);
    this.pos = new THREE.Vector3(); this.yaw = 0; this.speed = 0; this.vlat = 0; this.yawRate = 0; this.vy = 0; this.air = false;
    this.steer = 0; this.steerAngle = 0; this.wheelRot = 0; this.wheelSpin = 0; this.rpm = 900; this.gear = 0; this.throttle = 0; this.brake = 0; this.handbrake = false;
    this.clutch = 0; this.nitroCharge = 1; this.nitroOn = false; this.pitch = 0; this.roll = 0; this.lean = 0; this.parked = !!opts.parked; this.ai = null;
    this.passengers = []; this.driver = null; this.lightsOn = false; this.knob = { x: 0, y: 0 }; this.shift = null; this.shiftQueue = null; this.slip = 0; this.mu = 1;
    this.doorOpen = []; this.hornT = 0; this.crashT = 0; this.surfT = 0; this.surf = SURF.ASPHALT;
    const SM = sharedMats(); initShared();
    if (this.isBike) { this._bikeColor = opts.color ?? [0xd02020, 0x1a1a1a, 0x2050d0, 0xf0a020, 0x20a050][Math.floor(r() * 5)]; this.buildBike(this._bikeColor); }
    else this.buildCar(type, opts.color ?? COLORS[Math.floor(r() * COLORS.length)], opts.interior ?? Math.floor(r() * INTERIOR.length), SM);
    this.group.traverse((o) => { if (o.isMesh && o.material && !o.material.transparent) o.castShadow = true; });
    this.lodKey = this.isBike ? 'bike|' + (opts.color ?? this._bikeColor) : this.M.key;
    this.lod = new THREE.Mesh(lodGeometry(this), G.mats.multi); this.lod.castShadow = true; this.lod.visible = false; this.group.add(this.lod); this.isLod = false;
    G.scene.add(this.group); G.vehicles.push(this);
  }
  buildCar(type, color, interior, SM) {
    if (type === 'taxi') color = 0xf2c419;
    const M = carModel(type, color, interior); const T = M.T; this.M = M; this.T = T;
    this.cd = T.bus ? [1.3, 140] : [0.42, 32]; this.L = T.L; this.W = T.W; this.H = T.H; this.wb = T.wb; this.tr = T.tr; this.wr = T.wr; this.mass = T.mass; this.power = T.power; this.top = T.top;
    this.camDist = T.bus ? 13 : T.L > 4.9 ? 7.4 : 6.4; this.camH = T.bus ? 3.4 : T.H + 0.1;
    const sh = (g) => { g.userData.shared = true; return g; }; const C = M.cache || (M.cache = {});
    this.extMeshes = cachedMeshes(C, 'ext', () => M.ext, this.body); this.innMeshes = cachedMeshes(C, 'inn', () => M.inn, this.detail, false);
    const gm = new THREE.Mesh(C.glassG || (C.glassG = sh(M.glass.build())), SM.glass); gm.renderOrder = 2; this.body.add(gm); this.glassMesh = gm;
    this.headMesh = new THREE.Mesh(C.headG || (C.headG = sh(M.lights.head.build())), SM.head); this.tailMesh = new THREE.Mesh(C.tailG || (C.tailG = sh(M.lights.tail.build())), SM.tail); this.revMesh = new THREE.Mesh(C.revG || (C.revG = sh(M.lights.rev.build())), SM.tail);
    this.body.add(this.headMesh, this.tailMesh, this.revMesh);
    // plates
    const num = String(10 + Math.floor(Math.random() * 89)) + ' ' + 'ب ج د س ص ط ق ل م ن و ه ی'.split(' ')[Math.floor(Math.random() * 13)] + ' ' + String(100 + Math.floor(Math.random() * 899)) + ' ' + String(10 + Math.floor(Math.random() * 89));
    const pm = new THREE.MeshStandardMaterial({ map: plateTex(num), roughness: 0.4 }); this.ownMats = [pm];
    for (const s of [1, -1]) { const p = new THREE.Mesh(SHARED.plate, pm); p.position.set(0, s > 0 ? 0.4 : 0.55, s * (T.L / 2 + 0.085)); if (s < 0) p.rotation.y = Math.PI; this.body.add(p); }
    if (T.taxi) { const ts = new THREE.Mesh(SHARED.taxi, SM.taxi); ts.position.set(0, T.H + 0.08, (T.zWT + T.zRT) / 2 + 0.115); const ts2 = ts.clone(); ts2.rotation.y = Math.PI; ts2.position.z -= 0.23; this.body.add(ts, ts2); }
    // wheels
    const wg = wheelGeo(T.wr, T.bus ? 0.32 : 0.22, type === 'sport');
    this.wheels = [];
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const piv = new THREE.Group(); piv.position.set(sx * (T.tr / 2), T.wr, sz * (T.wb / 2)); const spin = new THREE.Group(); piv.add(spin);
      for (const k in wg) { const m = new THREE.Mesh(wg[k], G.mats[k] || G.mats.multi); m.castShadow = true; if (sx < 0) m.rotation.y = Math.PI; spin.add(m); }
      this.group.add(piv); this.wheels.push({ piv, spin, front: sz > 0, sx, sz, h: 0 });
    }
    if (T.bus) for (const w of this.wheels) if (!w.front) w.piv.position.z = -T.wb / 2;
    // doors (window frame, trim, armrest, handle, glass) swing on a hinge at their front edge
    this.doors = [];
    const SG = SM.glass; let di = 0;
    for (const [z0, z1] of M.doorSpans) for (const s of [1, -1]) {
      const piv = new THREE.Group(); piv.position.set(s * (T.W / 2 - 0.02), 0, z1 - 0.02); this.body.add(piv);
      cachedMeshes(C, 'door' + di, () => {
        const kb = new KBatch(); const len = z1 - z0 - 0.04; const hgt = T.belt - T.cl - 0.18;
        kb.add('paint', boxUV(0.05, hgt, len), mat(0, T.cl + 0.18 + hgt / 2, -len / 2 - 0.0), M.paint);
        kb.add('rough', boxUV(0.03, hgt - 0.06, len - 0.06), mat(-s * 0.04, T.cl + 0.18 + hgt / 2, -len / 2), M.intB.clone().multiplyScalar(0.85));
        kb.add('rough', boxUV(0.07, 0.05, len * 0.6), mat(-s * 0.07, T.cl + 0.18 + hgt * 0.62, -len * 0.5), M.intA); // armrest
        kb.add('chrome', boxUV(0.02, 0.025, 0.14), mat(s * 0.03, T.belt - 0.12, -0.25), M.chrome); // handle
        const steps = 6; let prev = null;
        for (let i = 0; i <= steps; i++) { const z = lerp(z1 - 0.02, z0 + 0.02, i / steps); const y = M.yTop(z) - 0.02; const x = s * (M.xAt(y)) - s * (T.W / 2 - 0.02); const pnt = new THREE.Vector3(x, y, z - (z1 - 0.02)); if (prev) barBetween(kb, 'plastic', prev, pnt, 0.035, 0.035, M.dark); prev = pnt; }
        return kb;
      }, piv);
      if (!C['dg' + di]) { const gb = new Batch(); M.sideGlass(z0 + 0.03, z1 - 0.03, s, gb, new THREE.Matrix4().makeTranslation(-s * (T.W / 2 - 0.02), 0, -(z1 - 0.02))); C['dg' + di] = sh(gb.build()); }
      const g = new THREE.Mesh(C['dg' + di], SG); g.renderOrder = 2; piv.add(g);
      this.doors.push({ piv, s, open: 0, target: 0, front: z1 > T.zB - 0.01 }); di++;
    }
    // steering wheel
    const sw = new THREE.Group(); sw.position.set(M.seatX, M.swY, M.swZ); sw.rotation.x = 0.42; this.detail.add(sw);
    const swSpin = new THREE.Group(); sw.add(swSpin);
    cachedMeshes(SHARED, 'wheel', () => {
      const swb = new KBatch(); swb.add('rough', new THREE.TorusGeometry(0.185, 0.018, 10, 40), null, new THREE.Color(0x1a1a1a));
      swb.add('plastic', new THREE.CylinderGeometry(0.055, 0.06, 0.05, 16).rotateX(Math.PI / 2), mat(0, 0, -0.01), new THREE.Color(0x222222));
      for (const a of [0, Math.PI, -Math.PI / 2]) { const g = boxUV(0.15, 0.03, 0.015); g.translate(0.09, 0, 0); g.rotateZ(a); swb.add('plastic', g, mat(0, 0, -0.01), new THREE.Color(0x2a2a2a)); }
      swb.add('chrome', new THREE.CylinderGeometry(0.02, 0.02, 0.01, 12).rotateX(Math.PI / 2), mat(0, 0, -0.04), new THREE.Color(0xd0d0d0));
      return swb;
    }, swSpin, false);
    this.swGroup = sw; this.swSpin = swSpin;
    // gauges + needles
    const gz = M.swZ + 0.28, gy = M.swY + 0.1;
    for (const [dx, gm2, key] of [[0.075, SM.gaugeS, 'speed'], [-0.075, SM.gaugeR, 'rpm']]) {
      const d = new THREE.Mesh(SHARED.dial, gm2); d.position.set(M.seatX + dx, gy, gz); d.rotation.y = Math.PI; d.rotation.x = 0.25; this.detail.add(d);
      const n = new THREE.Mesh(SHARED.needle, SM.needle); const np = new THREE.Group(); np.position.set(M.seatX + dx, gy, gz - 0.004); np.rotation.y = Math.PI; np.rotation.x = 0.25; np.add(n); this.detail.add(np);
      if (key === 'speed') this.needleS = n; else this.needleR = n;
    }
    const scr = new THREE.Mesh(SHARED.screen, SM.screen); scr.position.set(0, T.belt - 0.14, T.zWS - 0.32 - 0.03); scr.rotation.y = Math.PI; this.detail.add(scr);
    // gear lever with rubber boot
    const gl = new THREE.Group(); gl.position.set(M.gear.x, M.gear.y, M.gear.z); this.detail.add(gl);
    cachedMeshes(SHARED, 'lever', () => { const lb = new KBatch(); lb.add('chrome', new THREE.CylinderGeometry(0.009, 0.012, 0.26, 8), mat(0, 0.13, 0), new THREE.Color(0xb0b4b8)); lb.add('plastic', new THREE.SphereGeometry(0.03, 14, 10), mat(0, 0.27, 0, 0, 1, 0.9, 1), new THREE.Color(0x111111)); return lb; }, gl, false);
    const bootG = new THREE.Group(); bootG.position.set(M.gear.x, M.gear.y + 0.035, M.gear.z); this.detail.add(bootG);
    cachedMeshes(SHARED, 'boot', () => { const bb = new KBatch(); bb.add('fabric', new THREE.ConeGeometry(0.06, 0.09, 12, 1, true), null, new THREE.Color(0x1a1a1a)); return bb; }, bootG, false);
    this.lever = gl;
    // pedals
    this.pedals = {};
    for (const [k, dx] of [['clutch', 0.13], ['brake', -0.02], ['gas', -0.15]]) {
      const p = new THREE.Group(); p.position.set(M.seatX + dx, T.cl + 0.48, M.pedalZ); this.detail.add(p);
      cachedMeshes(SHARED, 'pedal' + (k === 'gas' ? 'G' : 'B'), () => { const pb = new KBatch(); pb.add('metal', boxUV(0.02, 0.22, 0.02), mat(0, -0.11, 0), new THREE.Color(0x333333)); pb.add('rough', boxUV(k === 'gas' ? 0.06 : 0.08, k === 'gas' ? 0.14 : 0.07, 0.015), mat(0, -0.24, -0.01, 0, 1, 1, 1, 0.5), new THREE.Color(0x222222)); return pb; }, p, false);
      this.pedals[k] = { p, press: 0 };
    }
    if (T.bus) delete this.pedals.clutch;
    this.circles = T.bus ? [-4.2, -1.4, 1.4, 4.2] : [-T.L / 2 + T.W * 0.46, 0, T.L / 2 - T.W * 0.46];
    this.radius = T.W / 2 * 0.98;
    this.seats = M.seats;
    // hand-over-hand state
    this.hands = { L: { grip: 165 * Math.PI / 180, state: 'grip', t: 0 }, R: { grip: 15 * Math.PI / 180, state: 'grip', t: 0 } };
    this.footSwitch = 0;
  }
  buildBike(color) {
    const M = bikeModel(color); this.M = M; this.L = 2.1; this.W = 0.7; this.H = 1.2; this.wb = M.wb; this.tr = 0; this.wr = M.wr; this.mass = 220; this.power = 0.3; this.top = 58; this.cd = [0.12, 6];
    this.camH = 1.35;
    M.b.build(G.mats, this.body);
    const fork = new THREE.Group(); fork.position.set(0, 0, 0.55); this.body.add(fork); this.fork = fork;
    const forkInner = new THREE.Group(); forkInner.position.set(0, 0, -0.55); fork.add(forkInner); M.f.build(G.mats, forkInner);
    const hl = new THREE.Mesh(new THREE.CircleGeometry(0.075, 16), sharedMats().head); hl.position.set(0, 0.92, 0.175); forkInner.add(hl); this.headMesh = hl;
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.02), sharedMats().tail); tl.position.set(0, 0.78, -0.95); this.body.add(tl); this.tailMesh = tl;
    const wg = wheelGeo(M.wr, 0.12, true);
    this.wheels = [];
    for (const sz of [1, -1]) {
      const piv = new THREE.Group(); piv.position.set(0, M.wr, sz * M.wb / 2); const spin = new THREE.Group(); piv.add(spin);
      for (const k in wg) spin.add(new THREE.Mesh(wg[k], G.mats[k] || G.mats.multi));
      if (sz > 0) { piv.position.set(0, M.wr, 0.32 - 0.55); forkInner.add(piv); piv.position.set(0, M.wr, M.wb / 2 - 0.0); forkInner.remove(piv); fork.add(piv); piv.position.set(0, M.wr, M.wb / 2 - 0.55); }
      else this.body.add(piv);
      this.wheels.push({ piv, spin, front: sz > 0, sz });
    }
    this.circles = [-0.55, 0.45]; this.radius = 0.38; this.seats = [{ x: 0, z: -0.3, y: 0.86, driver: true }];
    this.doors = [];
  }

  // ---------- occupants ----------
  seatDriver(h, isPlayer) {
    this.driver = h; h.ik = {};
    const s = this.seats[0];
    this.body.add(h.group);
    if (this.isBike) { h.group.position.set(0, s.y - 0.65 * h.look.height, s.z + 0.02); h.setState('ride'); h.w = { ride: 1 }; if (isPlayer) h.attach('head', makeHelmet(), 'helmet'); }
    else { h.group.position.set(s.x, s.y - 0.48 * h.look.height + 0.03, s.z); h.setState('drive'); h.w = { drive: 1 }; }
    h.group.rotation.set(0, 0, 0);
    if (isPlayer) { this.openDoorAnim(0); h.setFirstPerson(G.cameraMode === 'fp'); if (!this.isBike && G.settings.gearMode === 'manual' && this.gear === 0) this.requestGear(1); if (G.settings.gearMode === 'auto' && this.gear === 0) this.gear = 1; }
  }
  unseatDriver(h) {
    this.body.remove(h.group); this.driver = null; h.ik = {}; h.detach('helmet'); this.openDoorAnim(0);
    if (!this.isBike) { this.requestGear(0); this.shift = null; this.gear = 0; this.knob.x = 0; this.knob.y = 0; }
  }
  addPassenger(h, i) { const s = this.seats[i]; if (!s) return false; this.detail.add(h.group); h.group.position.set(s.x, s.y - 0.48 * h.look.height + 0.03, s.z); h.setState('passenger'); h.w = { passenger: 1 }; h.sitRecline = 0.15; this.passengers.push(h); return true; }
  openDoorAnim(i) { const d = this.doors[i]; if (!d) return; d.target = 1; d.closeAt = G.time + 1.1; }
  exitPoint() { const s = this.seats[0]; const side = this.isBike ? 0.9 : this.W / 2 + 0.75; return { x: this.pos.x + Math.cos(this.yaw) * side * (s.x >= 0 ? 1 : -1) + Math.sin(this.yaw) * s.z, y: this.pos.y, z: this.pos.z - Math.sin(this.yaw) * side * (s.x >= 0 ? 1 : -1) + Math.cos(this.yaw) * s.z }; }
  ejectDriver() { if (this.driver && this.onEject) this.onEject(this.driver); this.driver = null; }

  // ---------- gears ----------
  requestGear(g) {
    if (this.isBike) { this.gear = clamp(g, -1, 5); return; }
    if (g === this.gear && !this.shift) return;
    if (this.shift) { this.shiftQueue = g; return; }
    const from = { x: this.knob.x, y: this.knob.y }; const to = GATE[g];
    // path through neutral: (x0,y0) -> (x0,0) -> (x1,0) -> (x1,y1)
    const path = [[from.x, from.y], [from.x, 0], [to[0], 0], [to[0], to[1]]];
    const segs = []; let total = 0; for (let i = 0; i < 3; i++) { const l = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]); segs.push(l); total += l; }
    this.shift = { target: g, path, segs, total, phase: 'reach', t: 0, reach: this.driver && this.driverIsPlayerOrShifts ? 0.24 : 0.24 };
    G.stats.shifts++;
  }
  updateShift(dt) {
    const s = this.shift; if (!s) return;
    s.t += dt;
    const handed = !!this.driver;
    if (s.phase === 'reach') { this.clutch = Math.min(1, s.t / 0.18); if (!handed || s.t >= 0.24) { s.phase = 'move'; s.t = 0; } }
    else if (s.phase === 'move') {
      const dur = 0.12 + s.total * 0.11; const k = Math.min(1, s.t / dur); const e = k * k * (3 - 2 * k); let d = e * s.total;
      let i = 0; while (i < 2 && d > s.segs[i]) { d -= s.segs[i]; i++; }
      const a = s.path[i], b = s.path[i + 1]; const f = s.segs[i] > 0 ? Math.min(1, d / s.segs[i]) : 1;
      this.knob.x = lerp(a[0], b[0], f); this.knob.y = lerp(a[1], b[1], f);
      if (k >= 1) { this.gear = s.target; this.knob.x = GATE[s.target][0]; this.knob.y = GATE[s.target][1]; s.phase = 'back'; s.t = 0; if (G.audio && this === (G.player && G.player.vehicle)) G.audio.clunk(); }
    } else if (s.phase === 'back') { this.clutch = Math.max(0, 1 - s.t / 0.2); if (s.t >= 0.24) { this.shift = null; this.clutch = 0; if (this.shiftQueue !== null) { const q = this.shiftQueue; this.shiftQueue = null; this.requestGear(q); } } }
  }

  // ---------- player driving ----------
  driveUpdate(dt, inp) {
    const auto = G.settings.gearMode === 'auto' || this.isBike || this.T?.bus;
    if (inp.gearModeToggle) { inp.gearModeToggle = false; G.settings.gearMode = G.settings.gearMode === 'auto' ? 'manual' : 'auto'; G.saveSettings(); G.toast(G.settings.gearMode === 'auto' ? 'دنده خودکار' : 'دنده دستی'); }
    if (inp.gearReq !== null && inp.gearReq !== undefined) { if (auto && !this.isBike) { G.settings.gearMode = 'manual'; G.saveSettings(); G.toast('دنده دستی فعال شد'); } this.requestGear(inp.gearReq); }
    if (inp.gearStep) this.requestGear(clamp((this.shift ? this.shift.target : this.gear) + inp.gearStep, -1, 5));
    const y = inp.my, x = inp.mx;
    let thr = Math.max(0, y), brk = Math.max(0, -y);
    // automatic: forward/back select D/R by intent
    if (auto) {
      if (brk > 0.2 && this.speed < 0.6 && this.gear >= 0) { this.gear = -1; this.knob.x = GATE[-1][0]; this.knob.y = GATE[-1][1]; }
      if (thr > 0.2 && this.speed > -0.6 && this.gear < 1) { this.gear = 1; this.knob.x = GATE[1][0]; this.knob.y = GATE[1][1]; }
      if (this.gear === -1) { const t = thr; thr = brk; brk = t; }
      if (this.gear >= 1) { if (this.rpm > 6100 && this.gear < 5 && !this.shiftCool) { this.gear++; this.shiftCool = 0.6; if (this.isBike) this.footShift = 0.3; } else if (this.rpm < 2300 && this.gear > 1 && !this.shiftCool) { this.gear--; this.shiftCool = 0.6; if (this.isBike) this.footShift = 0.3; } }
      this.shiftCool = Math.max(0, (this.shiftCool || 0) - dt) || 0;
    } else if (this.gear === -1) { const t = thr; thr = brk; brk = t; }
    if (!auto && brk > 0.5 && Math.abs(this.speed) < 0.3 && this.gear === 1 && (!this._rHint || G.time - this._rHint > 10)) { this._rHint = G.time; G.toast('برای دنده عقب، R را روی جعبه‌دنده بزن'); }
    this.throttle = thr; this.brake = brk; this.steer = -x; this.handbrake = inp.handbrake;
    if (inp.lightsToggle) { this.lightsOn = !this.lightsOn; G.toast(this.lightsOn ? '💡 چراغ‌ها روشن' : 'چراغ‌ها خاموش', 900); }
    this.nitroOn = inp.nitro && this.nitroCharge > 0.02 && thr > 0.1 && this.gear > 0;
    if (inp.horn && G.audio) G.audio.horn(this);
    this.physics(dt);
    if (G.audio) G.audio.engine(this, dt);
    G.stats.driven += Math.abs(this.speed) * dt; if (this.isBike) G.stats.biked += Math.abs(this.speed) * dt;
    G.stats.maxSpeed = Math.max(G.stats.maxSpeed, Math.abs(this.speed) * 3.6);
    if (this.nitroOn) G.stats.nitro += dt;
  }

  // ---------- physics ----------
  physics(dt) {
    const g = 9.8;
    if (!this.isBike) this.updateShift(dt);
    const ratio = RATIOS[this.gear] * 3.7; const dir = this.gear === -1 ? -1 : 1;
    const wheelRpm = Math.abs(this.speed) / this.wr * 60 / (2 * Math.PI);
    const shifting = this.shift && this.shift.phase !== 'reach' ? true : this.clutch > 0.5;
    let drive = 0;
    if (this.gear !== 0 && !shifting) {
      let rpm = wheelRpm * ratio; const slipStart = rpm < 1400; rpm = Math.max(rpm, 900 + this.throttle * 1800 * (slipStart ? 1 : 0));
      this.rpm = damp(this.rpm, Math.min(rpm, 7200), 12, dt);
      const tq = (0.55 + 0.45 * Math.sin(clamp((this.rpm - 900) / 5200, 0, 1) * Math.PI * 0.85)) * 180 * this.power;
      drive = this.rpm > 7000 ? 0 : tq * ratio / this.wr * this.throttle * dir * 0.85;
      if (this.isBike) drive *= 1.0;
    } else {
      this.rpm = damp(this.rpm, 900 + this.throttle * 5800, this.throttle > 0 ? 5 : 2.5, dt);
    }
    if (this.nitroOn) { drive += 9000 * (this.isBike ? 0.3 : 1) * dir; this.nitroCharge = Math.max(0, this.nitroCharge - dt * 0.22); } else this.nitroCharge = Math.min(1, this.nitroCharge + dt * 0.05);
    const v = this.speed;
    const brakeF = (this.brake * 8.2 + (this.handbrake ? 4.2 : 0)) * this.mass * Math.sign(v);
    const drag = this.cd[0] * v * Math.abs(v) + this.cd[1] * v;
    // engine braking
    const eb = this.gear !== 0 && !shifting && this.throttle < 0.05 ? 0.6 * this.mass * Math.sign(v) * Math.min(1, Math.abs(v)) * (ratio / 8) : 0;
    let a = (drive - drag) / this.mass - (brakeF + eb) / this.mass;
    // slope (gravity along body)
    a -= g * Math.sin(this.pitch) * 0.9;
    const nv = v + a * dt;
    if ((this.brake > 0 || this.handbrake || (this.gear === 0 && this.throttle === 0)) && Math.sign(nv) !== Math.sign(v) && v !== 0) this.speed = 0; else this.speed = nv;
    if (this.inWater) this.speed *= Math.exp(-dt * (this.inWater > 1 ? 1.6 : 0.6));
    if (Math.abs(this.speed) > this.top * 1.2) this.speed = Math.sign(this.speed) * this.top * 1.2;
    // steering
    const spd = Math.abs(this.speed);
    const maxSteer = lerp(0.62, 0.11, clamp(spd / 38, 0, 1)) * (this.isBike ? 0.75 : 1);
    this.steerAngle = damp(this.steerAngle, this.steer * maxSteer, this.isBike ? 7 : 5, dt);
    this.wheelRot = this.steerAngle * (this.T && this.T.bus ? 22 : 14);
    if (!this.air) {
      let target = this.speed * Math.tan(this.steerAngle) / this.wb;
      const lim = (this.mu * g * (this.handbrake ? 0.45 : 1)) / Math.max(1, spd);
      const under = Math.abs(target) > lim; if (under) target = Math.sign(target) * lim;
      const grip = this.handbrake ? 2 : 9 * this.mu;
      this.yawRate = damp(this.yawRate, target * (this.handbrake && spd > 7 ? 1.7 : 1), grip, dt);
      // lateral slide
      if (this.handbrake && spd > 6) this.vlat += this.yawRate * this.speed * dt * 0.35;
      if (under && spd > 12) this.vlat += Math.sign(target) * dt * 1.5;
      this.vlat = damp(this.vlat, 0, (this.handbrake ? 1.0 : 5) * this.mu, dt);
      this.yaw += this.yawRate * dt;
    }
    this.slip = Math.abs(this.vlat) + (this.throttle > 0.9 && this.gear === 1 && spd < 6 && this.power > 0.9 ? 2.5 : 0) + (this.brake > 0.9 && spd > 8 ? 1.5 : 0);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
    const vx = fx * this.speed + rx * this.vlat, vz = fz * this.speed + rz * this.vlat;
    this.pos.x += vx * dt; this.pos.z += vz * dt;
    this.collide(dt, vx, vz);
    this.ground(dt);
    this.visuals(dt);
  }
  collide(dt, vx, vz) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); let hitImpulse = 0; let hx = 0, hz = 0;
    for (const off of this.circles) {
      const cx = this.pos.x + fx * off, cz = this.pos.z + fz * off;
      const r = collideCircle(cx, cz, this.radius, this.pos.y + 0.3, this.pos.y + this.H, _res);
      if (r.hit) {
        const dx = r.x - cx, dz = r.z - cz; this.pos.x += dx; this.pos.z += dz;
        const vn = vx * r.nx + vz * r.nz; if (vn < 0) { hitImpulse = Math.max(hitImpulse, -vn); hx = r.nx; hz = r.nz; }
      }
    }
    // other vehicles
    for (const o of G.vehicles) {
      if (o === this || !o.group.visible) continue; const ddx = o.pos.x - this.pos.x, ddz = o.pos.z - this.pos.z; if (ddx * ddx + ddz * ddz > 100) continue;
      const ofx = Math.sin(o.yaw), ofz = Math.cos(o.yaw);
      for (const a of this.circles) for (const b of o.circles) {
        const ax = this.pos.x + fx * a, az = this.pos.z + fz * a, bx = o.pos.x + ofx * b, bz = o.pos.z + ofz * b;
        const dx = ax - bx, dz = az - bz; const d2 = dx * dx + dz * dz, rr = this.radius + o.radius;
        if (d2 < rr * rr && d2 > 1e-6) {
          const d = Math.sqrt(d2); const pen = rr - d; const nx = dx / d, nz = dz / d; const w = o.mass / (o.mass + this.mass);
          this.pos.x += nx * pen * w; this.pos.z += nz * pen * w; o.pos.x -= nx * pen * (1 - w); o.pos.z -= nz * pen * (1 - w);
          const vn = vx * nx + vz * nz; if (vn < 0) { hitImpulse = Math.max(hitImpulse, -vn); hx = nx; hz = nz; }
          if (o.ai && o.ai.bumped) o.ai.bumped(this, -vn);
        }
      }
    }
    if (hitImpulse > 0.5) {
      // reflect / lose speed
      const along = Math.sin(this.yaw) * hx + Math.cos(this.yaw) * hz;
      this.speed *= 1 - Math.min(0.9, Math.abs(along) * 0.9 + 0.1); this.vlat *= 0.5;
      this.speed += along * hitImpulse * 0.25;
      if (hitImpulse > 3.5 && this.crashT <= 0) {
        this.crashT = 0.4;
        const px = this.pos.x - hx * this.radius, pz = this.pos.z - hz * this.radius;
        if (G.particles) { G.particles.emit('spark', px, this.pos.y + 0.6, pz, -hx * 2, 2, -hz * 2, Math.min(40, 8 + hitImpulse * 2), 3); G.particles.emit('dust', px, this.pos.y + 0.5, pz, 0, 0.5, 0, 4, 1); }
        if (G.audio) G.audio.crash(px, pz, hitImpulse);
        if (this === (G.player && G.player.vehicle) && G.camRig) G.camRig.shake = Math.min(1, hitImpulse / 12);
        G.stats.crashes = (G.stats.crashes || 0) + 1;
      }
    }
    this.crashT -= dt;
  }
  ground(dt) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
    const top = this.pos.y + (this.air ? 0.5 : 1.3);
    const hs = []; let sum = 0;
    const pts = this.isBike ? [[0, this.wb / 2], [0, -this.wb / 2]] : [[this.tr / 2, this.wb / 2], [-this.tr / 2, this.wb / 2], [this.tr / 2, -this.wb / 2], [-this.tr / 2, -this.wb / 2]];
    for (const [lx, lz] of pts) { const x = this.pos.x + fx * lz - rx * lx * -1 * -1 + rx * 0, z = this.pos.z + fz * lz; const wx = this.pos.x + fx * lz + (-rx) * lx, wz = this.pos.z + fz * lz + (-rz) * lx; const h = groundAt(wx, wz, top, 0.1); hs.push(h); sum += h; }
    const gAvg = sum / hs.length;
    // water
    const ws = G.water.surfaceAt(this.pos.x, this.pos.z);
    this.inWater = ws ? clamp((ws.y - gAvg) / 0.6, 0, 3) : 0;
    if (this.inWater > 0.2 && Math.abs(this.speed) > 2 && G.particles && Math.random() < 0.6) { for (const s of [-1, 1]) G.particles.emit('splash', this.pos.x + rx * s * this.W * 0.5, ws.y, this.pos.z + rz * s * this.W * 0.5, rx * s * 1.5, 2 + Math.abs(this.speed) * 0.12, rz * s * 1.5, 3, 0.8); if (Math.random() < 0.3) G.water.ripple(this.pos.x, this.pos.z, 2.5); }
    if (this.air) {
      this.vy -= 9.8 * 1.25 * dt; this.pos.y += this.vy * dt;
      if (this.pos.y <= gAvg) { const imp = -this.vy; this.pos.y = gAvg; this.air = false; this.vy = 0; if (imp > 4) { if (G.audio) G.audio.land(imp, true); if (G.particles) G.particles.emit('dust', this.pos.x, gAvg + 0.2, this.pos.z, 0, 1, 0, 10, 2.5); if (this === G.player?.vehicle && G.camRig) G.camRig.shake = Math.min(0.8, imp / 15); this.bounce = Math.min(0.15, imp * 0.012); } }
      this.airT = (this.airT || 0) + dt; if (this === G.player?.vehicle) G.stats.airTime = Math.max(G.stats.airTime || 0, this.airT);
    } else {
      this.airT = 0;
      const vyNew = (gAvg - this.pos.y) / Math.max(dt, 1e-3);
      if (gAvg < this.pos.y - 0.05 && vyNew < this.vy - 9.8 * 1.25 * dt * 1.5 && Math.abs(this.speed) > 6) { this.air = true; this.vy = Math.max(this.vy, 0) - 9.8 * dt; this.pos.y += this.vy * dt; }
      else { this.vy = clamp(vyNew, -20, 20); this.pos.y = gAvg; }
    }
    // body orientation from wheel heights
    let pitchT, rollT;
    if (this.isBike) { pitchT = Math.atan2(hs[0] - hs[1], this.wb); rollT = 0; }
    else { pitchT = Math.atan2((hs[0] + hs[1]) / 2 - (hs[2] + hs[3]) / 2, this.wb); rollT = Math.atan2((hs[0] + hs[2]) / 2 - (hs[1] + hs[3]) / 2, this.tr); }
    if (!this.air) { this.pitch = damp(this.pitch, pitchT, 14, dt); this.roll = damp(this.roll, rollT, 14, dt); } else this.pitch = damp(this.pitch, Math.atan2(this.vy, Math.abs(this.speed) + 1) * 0.6, 2, dt);
    this.wheelsH = hs;
    // surface (cheap, every few frames)
    this.surfT -= dt;
    if (this.surfT <= 0) { this.surfT = 0.25; const n = normalAt(this.pos.x, this.pos.z); this.surf = surfaceAt(this.pos.x, this.pos.z, this.pos.y, n.y); this.mu = { [SURF.ASPHALT]: 1, [SURF.WALK]: 0.95, [SURF.GRASS]: 0.72, [SURF.SAND]: 0.6, [SURF.SNOW]: 0.42, [SURF.MUD]: 0.5, [SURF.DIRT]: 0.75, [SURF.ROCK]: 0.85, [SURF.ASH]: 0.6, [SURF.FIELD]: 0.65 }[this.surf] ?? 0.8; if (this.onIce) this.mu = 0.18; }
  }
  visuals(dt) {
    const spd = this.speed;
    this.wheelSpin += spd / this.wr * dt;
    // body lean from accelerations
    const acc = (spd - (this._ps ?? spd)) / Math.max(dt, 1e-3); this._ps = spd;
    this.bodyPitch = damp(this.bodyPitch || 0, clamp(-acc * 0.006, -0.06, 0.06) + (this.bounce || 0), 6, dt); this.bounce = damp(this.bounce || 0, 0, 5, dt);
    const lat = spd * this.yawRate; this.bodyRoll = damp(this.bodyRoll || 0, clamp(lat * 0.008, -0.07, 0.07), 6, dt);
    this.group.position.copy(this.pos);
    if (this.isBike) {
      const leanT = this.air ? this.lean : clamp(Math.atan2(spd * this.yawRate, 9.8), -0.75, 0.75) * smoothstep(0.5, 4, Math.abs(spd));
      const stand = Math.abs(spd) < 0.6 && this.driver ? 0.12 : 0;
      this.lean = damp(this.lean, -leanT + stand, 6, dt);
      this.group.rotation.set(0, 0, 0); this.group.quaternion.setFromEuler(new THREE.Euler(-this.pitch, this.yaw, this.lean, 'YXZ'));
      this.fork.rotation.y = this.steerAngle * 1.2;
      for (const w of this.wheels) w.spin.rotation.x = this.wheelSpin;
      const wheelie = this.throttle > 0.95 && this.gear === 1 && Math.abs(spd) < 12 && Math.abs(spd) > 2 ? 0.25 : 0; this.wheelieA = damp(this.wheelieA || 0, wheelie, 4, dt);
      this.body.rotation.x = -this.wheelieA; this.body.position.set(0, 0, 0); if (this.wheelieA > 0.01) this.body.position.set(0, Math.sin(this.wheelieA) * this.wb / 2, -this.wb / 2 * (1 - Math.cos(this.wheelieA)));
    } else {
      this.group.quaternion.setFromEuler(new THREE.Euler(-this.pitch, this.yaw, this.roll, 'YXZ'));
      this.body.rotation.set(this.bodyPitch, 0, this.bodyRoll);
      for (const w of this.wheels) {
        w.spin.rotation.x = this.wheelSpin; if (w.front) w.piv.rotation.y = this.steerAngle * (w.sx > 0 ? 1.06 : 0.95);
        // suspension: wheels follow their own ground height
        if (this.wheelsH) { const i = this.wheels.indexOf(w); const local = this.wheelsH[i] - this.pos.y; w.piv.position.y = this.wr + clamp(local * 0.6, -0.12, 0.12); }
      }
      this.swSpin.rotation.z = -this.wheelRot;
      // lever, pedals, gauges
      this.lever.rotation.set(this.knob.y * 0.26, 0, this.knob.x * 0.24);
      if (this.pedals.gas) { this.pedals.gas.press = damp(this.pedals.gas.press, this.throttle, 14, dt); this.pedals.gas.p.rotation.x = -this.pedals.gas.press * 0.35; }
      if (this.pedals.brake) { this.pedals.brake.press = damp(this.pedals.brake.press, Math.max(this.brake, this.handbrake ? 0 : 0), 14, dt); this.pedals.brake.p.rotation.x = -this.pedals.brake.press * 0.3; }
      if (this.pedals.clutch) { this.pedals.clutch.press = damp(this.pedals.clutch.press, this.clutch, 16, dt); this.pedals.clutch.p.rotation.x = -this.pedals.clutch.press * 0.4; }
      if (this.needleS) { this.needleS.parent.rotation.z = 2.356 - clamp(Math.abs(spd) * 3.6 / 240, 0, 1) * 4.712; this.needleR.parent.rotation.z = 2.356 - clamp(this.rpm / 8000, 0, 1) * 4.712; }
      // doors
      for (const d of this.doors) { if (d.closeAt && G.time > d.closeAt) { d.target = 0; d.closeAt = 0; } d.open = damp(d.open, d.target, 5, dt); d.piv.rotation.y = -d.s * d.open * 1.05; }
      // lights
      const braking = this.brake > 0.1 || (this.ai && this.ai.braking);
      this.tailMesh.material = braking ? sharedMats().brake : sharedMats().tail;
      this.revMesh.material = this.gear === -1 ? sharedMats().rev : sharedMats().tail;
    }
    // driver rig
    const isP = this === (G.player && G.player.vehicle);
    if (this.driver && (isP || this.near)) this.rig(dt);
    if (this.near || isP) for (let i = 0; i < this.passengers.length; i++) { const p = this.passengers[i]; p.lookY = Math.sin(G.time * 0.31 + i * 2.1) * 0.6; p.update(dt, G.time); }
    // effects: tire smoke, skid, exhaust, nitro, dust on dirt
    const P = G.particles; if (!P) return;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const near = G.camera.position.distanceToSquared(this.pos) < 90 * 90;
    if (!near) return;
    if (this.slip > 1.2 && !this.air && Math.abs(spd) > 2 && (this.surf === SURF.ASPHALT || this.surf === SURF.WALK)) {
      for (const s of this.isBike ? [0] : [-1, 1]) P.emit('tire', this.pos.x - fx * this.wb / 2 - Math.cos(this.yaw) * s * this.tr / 2, this.pos.y + 0.15, this.pos.z - fz * this.wb / 2 + Math.sin(this.yaw) * s * this.tr / 2, 0, 0.6, 0, 1, 0.4);
      if (G.skids) G.skids.add(this);
    }
    if ((this.surf === SURF.SAND || this.surf === SURF.DIRT || this.surf === SURF.SNOW || this.surf === SURF.ASH || this.surf === SURF.FIELD || this.surf === SURF.GRASS && this.slip > 1) && Math.abs(spd) > 4 && Math.random() < 0.7) P.emit(this.surf === SURF.SNOW ? 'snowp' : 'dust', this.pos.x - fx * this.L * 0.45, this.pos.y + 0.2, this.pos.z - fz * this.L * 0.45, -fx * 1, 0.8, -fz * 1, 2, 0.8, { size: this.surf === SURF.SNOW ? 1 : 1.3 });
    if (this.rpm > 1000 && Math.random() < 0.3 + this.throttle * 0.5) P.emit('exhaust', this.pos.x - fx * (this.L / 2 + 0.1) + (this.isBike ? -0.16 : 0.5) * Math.cos(this.yaw), this.pos.y + 0.28, this.pos.z - fz * (this.L / 2 + 0.1) - (this.isBike ? -0.16 : 0.5) * Math.sin(this.yaw), -fx * 0.8, 0.3, -fz * 0.8, 1, 0.15, { size: 0.6 + this.throttle });
    if (this.nitroOn) P.emit('nitro', this.pos.x - fx * (this.L / 2 + 0.25) + 0.5 * Math.cos(this.yaw) * (this.isBike ? -0.3 : 1), this.pos.y + 0.28, this.pos.z - fz * (this.L / 2 + 0.25) - 0.5 * Math.sin(this.yaw) * (this.isBike ? -0.3 : 1), -fx * 6, 0, -fz * 6, 4, 0.6);
  }

  // ---------- driver animation (IK) ----------
  rig(dt) {
    const h = this.driver; const isP = this === (G.player && G.player.vehicle);
    if (this.isBike) { this.rigBike(dt, h); return; }
    const M = this.M;
    // wheel frame in world space
    this.swGroup.updateWorldMatrix(true, false);
    const W = this.swGroup.matrixWorld;
    const C = new THREE.Vector3().setFromMatrixPosition(W);
    const right = new THREE.Vector3(-1, 0, 0).transformDirection(W), up = new THREE.Vector3(0, 1, 0).transformDirection(W), nrm = new THREE.Vector3(0, 0, -1).transformDirection(W);
    const R = 0.185;
    const rimPt = (a) => new THREE.Vector3().copy(C).addScaledVector(right, Math.cos(a) * R).addScaledVector(up, Math.sin(a) * R);
    // hand-over-hand: hands hold rim points that rotate with the wheel; regrip when out of comfortable range
    const wr = this.wheelRot;
    const range = { L: [Math.PI * 0.42, Math.PI * 1.2], R: [-Math.PI * 0.2, Math.PI * 0.58] };
    const home = { L: Math.PI * 0.88, R: Math.PI * 0.12 };
    const shiftingHand = !!this.shift;
    for (const s of ['L', 'R']) {
      const hd = this.hands[s];
      const world = hd.grip + wr;
      const other = this.hands[s === 'L' ? 'R' : 'L'];
      if (hd.state === 'grip') {
        const [lo, hi] = range[s];
        if ((world < lo || world > hi) && other.state === 'grip' && !shiftingHand) {
          hd.state = 'move'; hd.t = 0; hd.fromW = world; hd.toW = home[s] + clamp(this.steerAngle * 0.0, -0.5, 0.5);
          // aim slightly in the direction of travel so the next turn has room
          const turning = Math.sign(this.wheelRot - (this._lastWR ?? this.wheelRot));
          hd.toW = home[s] - turning * 0.45;
        }
      } else if (hd.state === 'move') {
        hd.t += dt / 0.22;
        if (hd.t >= 1) { hd.state = 'grip'; hd.grip = hd.toW - wr; }
      }
    }
    this._lastWR = wr;
    const ik = h.ik;
    const carQ = this.group.getWorldQuaternion(new THREE.Quaternion());
    const carUp = new THREE.Vector3(0, 1, 0).applyQuaternion(carQ), carFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(carQ), carLeft = new THREE.Vector3(1, 0, 0).applyQuaternion(carQ);
    for (const s of ['L', 'R']) {
      const hd = this.hands[s];
      let wa, lift = 0, curl = 1.35;
      if (hd.state === 'move') { const k = hd.t; const e = k * k * (3 - 2 * k); wa = lerp(hd.fromW, hd.toW, e); lift = Math.sin(k * Math.PI) * 0.07; curl = 1.35 - Math.sin(k * Math.PI) * 1.0; }
      else wa = hd.grip + wr;
      const rc = rimPt(wa, 0);
      const radialIn = new THREE.Vector3().copy(C).sub(rc).normalize();
      // wrist sits behind and outside the rim tube so the palm wraps around it and never cuts through
      let pos = rc.clone().addScaledVector(radialIn, -(0.037 + lift * 0.4)).addScaledVector(nrm, 0.034 + lift);
      let fing = new THREE.Vector3().copy(nrm).multiplyScalar(-0.95).addScaledVector(radialIn, 0.3).normalize();
      let palm = radialIn.clone().addScaledVector(fing, -radialIn.dot(fing)).normalize();
      const pole = new THREE.Vector3().copy(carUp).multiplyScalar(-1).addScaledVector(carLeft, s === 'L' ? 0.8 : -0.8);
      // right hand: gear shifting
      if (s === 'R' && this.shift) {
        this.lever.updateWorldMatrix(true, false);
        const knob = new THREE.Vector3(0, 0.3, 0).applyMatrix4(this.lever.matrixWorld);
        const sh = this.shift; let k = 1;
        if (sh.phase === 'reach') k = smoothstep(0, 0.24, sh.t); else if (sh.phase === 'back') k = 1 - smoothstep(0, 0.24, sh.t);
        pos = pos.lerp(knob.addScaledVector(carUp, 0.05).addScaledVector(carFwd, -0.045).addScaledVector(carLeft, 0.012), k);
        fing = fing.lerp(new THREE.Vector3().copy(carUp).multiplyScalar(-0.75).addScaledVector(carFwd, 0.55).normalize(), k).normalize();
        palm = palm.lerp(new THREE.Vector3().copy(carUp).multiplyScalar(-1), k).normalize();
        curl = lerp(curl, 1.15, k);
        pole.lerp(new THREE.Vector3().copy(carLeft).multiplyScalar(-1).addScaledVector(carUp, -0.6), k);
        if (sh.phase === 'back' && sh.t > 0.2) { hd.grip = home.R - wr; hd.state = 'grip'; }
        if (sh.phase === 'reach' && sh.t < dt * 1.5) { hd.state = 'grip'; }
      }
      ik['hand' + s] = { pos, pole, fing, palm, curl };
    }
    // feet on pedals
    const pedalPos = (k) => { const p = this.pedals[k]; if (!p) return null; p.p.updateWorldMatrix(true, false); return new THREE.Vector3(0, -0.24, -0.04).applyMatrix4(p.p.matrixWorld).addScaledVector(carUp, 0.045); };
    const ffwd = new THREE.Vector3().copy(carFwd).multiplyScalar(0.85).addScaledVector(carUp, 0.5).normalize();
    const fup = new THREE.Vector3().copy(carUp).multiplyScalar(0.85).addScaledVector(carFwd, -0.5).normalize();
    const kneePole = new THREE.Vector3().copy(carUp).addScaledVector(carFwd, 0.6);
    const wantBrake = this.brake > 0.05 || (Math.abs(this.speed) < 0.3 && this.throttle < 0.05);
    this.footSwitch = damp(this.footSwitch, wantBrake ? 1 : 0, 12, dt);
    const ankle = (p) => p && p.addScaledVector(ffwd, -0.115).addScaledVector(fup, 0.05);
    const gas = ankle(pedalPos('gas')), brk = ankle(pedalPos('brake'));
    if (gas && brk) { const p = gas.clone().lerp(brk, this.footSwitch); p.addScaledVector(carUp, Math.sin(this.footSwitch * Math.PI) * 0.06); ik.footR = { pos: p, pole: kneePole.clone().addScaledVector(carLeft, -0.2), fwd: ffwd, up: fup }; }
    const cl = ankle(pedalPos('clutch'));
    const rest = new THREE.Vector3(M.seatX + 0.24, this.T.cl + 0.25, M.pedalZ - 0.02).applyMatrix4(this.body.matrixWorld);
    const lf = cl ? rest.clone().lerp(cl, smoothstep(0.05, 0.6, this.clutch)) : rest;
    ik.footL = { pos: lf, pole: kneePole.clone().addScaledVector(carLeft, 0.2), fwd: ffwd, up: fup };
    if (!isP) { ik.lookAt = null; }
    h.update(G.dt, G.time);
  }
  rigBike(dt, h) {
    const ik = h.ik; this.fork.updateWorldMatrix(true, true);
    const fq = this.fork.getWorldQuaternion(new THREE.Quaternion());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(fq), fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(fq), left = new THREE.Vector3(1, 0, 0).applyQuaternion(fq);
    for (const [s, sx] of [['L', 1], ['R', -1]]) {
      const grip = new THREE.Vector3(sx * 0.3, 1.075, -0.12 - 0.55).applyMatrix4(this.fork.matrixWorld);
      grip.addScaledVector(up, 0.025);
      ik['hand' + s] = { pos: grip, pole: new THREE.Vector3().copy(up).multiplyScalar(-0.6).addScaledVector(left, sx * 0.9).addScaledVector(fwd, -0.3), fing: new THREE.Vector3().copy(fwd).multiplyScalar(0.7).addScaledVector(up, -0.7).normalize(), palm: new THREE.Vector3().copy(up).multiplyScalar(-0.5).addScaledVector(fwd, 0.5).normalize(), curl: 1.4 };
    }
    const bq = this.body.getWorldQuaternion(new THREE.Quaternion()); const bup = new THREE.Vector3(0, 1, 0).applyQuaternion(bq), bf = new THREE.Vector3(0, 0, 1).applyQuaternion(bq);
    const ffwd = bf.clone(); const kp = new THREE.Vector3().copy(bf).addScaledVector(bup, 0.3);
    const stopped = Math.abs(this.speed) < 0.6;
    // left foot: peg, taps the shift lever when changing gear, goes down to the ground when stopped
    this.footShift = Math.max(0, (this.footShift || 0) - dt);
    const pegL = new THREE.Vector3(0.18, 0.4 + Math.sin(Math.min(1, this.footShift / 0.3) * Math.PI) * 0.05, -0.12).applyMatrix4(this.body.matrixWorld);
    const ground = new THREE.Vector3(0.42, 0, 0.0).applyMatrix4(this.body.matrixWorld); ground.y = groundAt(ground.x, ground.z, ground.y + 1) + 0.09;
    this.footDown = damp(this.footDown || 0, stopped ? 1 : 0, 6, dt);
    ik.footL = { pos: pegL.lerp(ground, this.footDown), pole: kp.clone().addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(bq), 0.4), fwd: ffwd, up: bup };
    const pegR = new THREE.Vector3(-0.18, 0.4, -0.12).applyMatrix4(this.body.matrixWorld);
    ik.footR = { pos: pegR, pole: kp.clone().addScaledVector(new THREE.Vector3(-1, 0, 0).applyQuaternion(bq), 0.4), fwd: ffwd, up: bup };
    h.update(G.dt, G.time);
  }
  // simple update when not driven by player (parked or AI handles transforms)
  idleUpdate(dt) {
    if (this.parked) {
      if (Math.abs(this.speed) > 0.05 || this.air) { this.throttle = 0; this.brake = 1; this.steer = 0; this.physics(dt); this._settled = false; return; }
      if (this.pos.x !== this._px || this.pos.z !== this._pz) this._settled = false;
      if (!this._settled) { this.speed = 0; this.ground(0.016); this.visuals(0.016); this._settled = true; this._px = this.pos.x; this._pz = this.pos.z; } for (const d of this.doors) if (d.open > 0.001 || d.target) { d.open = damp(d.open, d.target, 5, dt); d.piv.rotation.y = -d.s * d.open * 1.05; if (d.closeAt && G.time > d.closeAt) { d.target = 0; d.closeAt = 0; } } return; }
  }
  setDetail(near) { if (this.detail.visible !== near) this.detail.visible = near; }
  // far away: one merged mesh instead of ~30 parts
  setLod(far) {
    if (far === this.isLod || this.occupiedByPlayer) { if (this.occupiedByPlayer && this.isLod) far = false; else return; }
    if (far === this.isLod) return;
    this.isLod = far; this.lod.visible = far; this.body.visible = !far; for (const w of this.wheels) w.piv.visible = !far;
  }
  dispose() {
    G.scene.remove(this.group); const i = G.vehicles.indexOf(this); if (i >= 0) G.vehicles.splice(i, 1);
    for (const m of this.ownMats || []) { if (m.map) m.map.dispose(); m.dispose(); }
    this.group.traverse((o) => { if (o.isMesh && o.geometry && !o.geometry.userData.shared && !isShared(o.geometry)) o.geometry.dispose(); });
  }
}
const lodCache = new Map();
function lodGeometry(v) {
  if (lodCache.has(v.lodKey)) return lodCache.get(v.lodKey);
  v.group.updateMatrixWorld(true);
  const parts = [];
  v.group.traverse((o) => {
    if (!o.isMesh || !o.visible) return; let p = o.parent; while (p) { if (p === v.detail) return; p = p.parent; }
    const m = o.material; if (m.map && !m.vertexColors) return; // plates / signs
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    const n = g.attributes.position.count; const glass = m.transparent; const basic = m.isMeshBasicMaterial;
    const keep = {}; for (const k of ['position', 'normal']) keep[k] = g.attributes[k];
    if (!keep.normal) { g.computeVertexNormals(); keep.normal = g.attributes.normal; }
    let col = g.attributes.color && !glass && !basic ? g.attributes.color : null;
    if (!col) { const c = glass ? new THREE.Color(0x1c2630) : m.color ? m.color.clone() : new THREE.Color(1, 1, 1); const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } col = new THREE.BufferAttribute(a, 3); }
    let rm = g.attributes.rm; if (!rm) { const a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = glass ? 0.06 : 0.5; a[i * 2 + 1] = glass ? 0.4 : 0; } rm = new THREE.BufferAttribute(a, 2); }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', keep.position); out.setAttribute('normal', keep.normal); out.setAttribute('color', col); out.setAttribute('rm', rm);
    parts.push(out);
  });
  const geo = mergeGeometries(parts, false); geo.userData.shared = true; geo.computeBoundingSphere();
  lodCache.set(v.lodKey, geo); return geo;
}
function isShared(g) { if (g.userData && g.userData.shared) return true; for (const k in wheelGeo.c) for (const kk in wheelGeo.c[k]) if (wheelGeo.c[k][kk] === g) return true; return false; }
function makeHelmet() {
  const g = new THREE.Group();
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 12, 0, 6.29, 0, 1.8), new THREE.MeshStandardMaterial({ color: 0xd02020, roughness: 0.2, metalness: 0.3 })); h.position.set(0, 0.1, -0.005); h.scale.set(0.95, 1.05, 1.08);
  const v = new THREE.Mesh(new THREE.SphereGeometry(0.138, 16, 8, -0.95, 1.9, 1.05, 0.7), new THREE.MeshStandardMaterial({ color: 0x0a1018, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.75 })); v.position.copy(h.position); v.scale.copy(h.scale);
  g.add(h, v); h.castShadow = true; return g;
}

// ---------- skid marks ----------
export class Skids {
  constructor(scene) {
    this.N = 600; this.i = 0;
    const g = new THREE.PlaneGeometry(0.22, 0.5); g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }), this.N);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; scene.add(this.mesh); this.m = new THREE.Matrix4(); this.last = new Map();
  }
  add(v) {
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = -Math.cos(v.yaw), rz = Math.sin(v.yaw);
    for (const s of v.isBike ? [0] : [-1, 1]) {
      const x = v.pos.x - fx * v.wb / 2 + rx * s * (v.tr / 2), z = v.pos.z - fz * v.wb / 2 + rz * s * (v.tr / 2);
      const key = v.group.id * 3 + s; const l = this.last.get(key);
      if (l && Math.hypot(l[0] - x, l[1] - z) < 0.4) continue; this.last.set(key, [x, z]);
      this.m.makeRotationY(v.yaw).setPosition(x, groundAt(x, z, v.pos.y + 0.5) + 0.03, z);
      this.mesh.setMatrixAt(this.i, this.m); this.i = (this.i + 1) % this.N; this.mesh.count = Math.max(this.mesh.count, this.i); this.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
