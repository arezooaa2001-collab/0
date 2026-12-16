// Procedural cartoon pirate ships: lofted plank hulls, decks, masts, billowing patched sails, flags,
// rigging, swinging lanterns, cannons, helm, anchor, barrels and crates, figureheads.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, rng } from '../core/util.js';
import { woodPlanks, sailCloth, flagTexture, signTexture } from '../core/textures.js';
import { mat, woodMat, ropeMat, metalMat, goldMat, glowMat, std, GeoBatch, addFlicker, batchStatic, shaderTime, windUniform } from '../core/materials.js';
import { SHIPS, HULL_COLORS, SAIL_COLORS } from '../world/data.js';

const DIMS = {
  rowboat: { L: 6.5, B: 2.1, D: 0.45, deck: 0.35, bulwark: 0.45, sternRise: 0.15, bowRise: 0.35, masts: [], decks: 1 },
  sloop: { L: 13, B: 4.3, D: 1.3, deck: 1.25, bulwark: 0.7, sternRise: 0.6, bowRise: 0.7, masts: [{ p: 0.56, h: 14, rig: 'gaff', jib: true }], decks: 1 },
  brigantine: { L: 19, B: 5.7, D: 1.8, deck: 1.6, bulwark: 0.8, sternRise: 1.6, bowRise: 1.0, quarter: 0.22, masts: [{ p: 0.68, h: 17, rig: 'square', sails: 2, jib: true }, { p: 0.38, h: 18, rig: 'gaff', top: true }], decks: 1 },
  galleon: { L: 26, B: 7.6, D: 2.5, deck: 2.1, bulwark: 0.9, sternRise: 3.0, bowRise: 1.8, quarter: 0.26, forecastle: 0.14, masts: [{ p: 0.74, h: 20, rig: 'square', sails: 2, jib: true }, { p: 0.5, h: 24, rig: 'square', sails: 3 }, { p: 0.24, h: 16, rig: 'gaff' }], decks: 1 },
  warship: { L: 28, B: 7.8, D: 2.6, deck: 2.8, bulwark: 0.95, sternRise: 2.8, bowRise: 1.7, quarter: 0.24, forecastle: 0.13, masts: [{ p: 0.74, h: 21, rig: 'square', sails: 2, jib: true }, { p: 0.5, h: 25, rig: 'square', sails: 3 }, { p: 0.25, h: 18, rig: 'square', sails: 2 }], decks: 2 },
  golden: { L: 28, B: 7.6, D: 2.5, deck: 2.4, bulwark: 0.95, sternRise: 3.0, bowRise: 1.9, quarter: 0.25, forecastle: 0.13, masts: [{ p: 0.74, h: 21, rig: 'square', sails: 2, jib: true }, { p: 0.5, h: 26, rig: 'square', sails: 3 }, { p: 0.25, h: 18, rig: 'gaff' }], decks: 1 },
  // enemy/boss variants reuse these with different colors
};

function halfWidth(p, B) {
  let w = B / 2;
  if (p > 0.55) w *= Math.pow(Math.cos(((p - 0.55) / 0.45) * Math.PI / 2), 0.72);
  if (p < 0.16) w *= 0.8 + 0.2 * Math.sin((p / 0.16) * Math.PI / 2);
  return Math.max(w, 0.0001);
}
function keelDepth(p, D) {
  let d = D;
  if (p > 0.78) d *= 1 - Math.pow((p - 0.78) / 0.22, 1.6) * 0.8;
  if (p < 0.06) d *= 0.85;
  return d;
}
export function sheer(p, dm) { return dm.deck + dm.bulwark + Math.pow(1 - p, 4) * dm.sternRise + Math.pow(p, 5) * dm.bowRise; }

function hullSection(dm, p, u) {
  const w = halfWidth(p, dm.B), d = keelDepth(p, dm.D), s = sheer(p, dm);
  const y = lerp(-d, s, u);
  let x = w * Math.sqrt(Math.max(0, 1 - Math.pow(1 - u, 2.4)));
  x *= 1 - 0.07 * smoothstep(0.72, 1, u) * (dm.L > 15 ? 1 : 0.3);
  return { x, y };
}

// Builds hull band between u0..u1 (0 keel, 1 top). Both sides, with stern transom handled separately.
function hullBand(dm, u0, u1, stations = 28, rows = 6) {
  const pos = [], uv = [], idx = [];
  const L = dm.L;
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= stations; i++) {
      const p = i / stations; const z = (p - 0.5) * L;
      for (let j = 0; j <= rows; j++) {
        const u = lerp(u0, u1, j / rows);
        const { x, y } = hullSection(dm, p, u);
        pos.push(x * side, y, z); uv.push(z / 2.6 * side, y / 2.4);
      }
    }
    const R = rows + 1;
    for (let i = 0; i < stations; i++) for (let j = 0; j < rows; j++) {
      const a = base + i * R + j, b = a + 1, c = a + R, d = c + 1;
      if (side > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function transom(dm, u0, u1) {
  // flat stern plate at p=0
  const shape = new THREE.Shape(); const pts = [];
  for (let j = 0; j <= 10; j++) { const u = lerp(u0, u1, j / 10); const { x, y } = hullSection(dm, 0.0, u); pts.push([x, y]); }
  shape.moveTo(-pts[0][0], pts[0][1]);
  for (const [x, y] of pts) shape.lineTo(x, y);
  for (let j = pts.length - 1; j >= 0; j--) shape.lineTo(-pts[j][0], pts[j][1]);
  const g = new THREE.ShapeGeometry(shape); g.rotateY(Math.PI); g.translate(0, 0, -dm.L / 2);
  const p = g.attributes.position; const uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 2.6, p.getY(i) / 2.4);
  return g;
}
function deckGeometry(dm, y, p0 = 0.0, p1 = 1.0, inset = 0.93) {
  const shape = new THREE.Shape(); const N = 24; const pts = [];
  for (let i = 0; i <= N; i++) { const p = lerp(p0, p1, i / N); const u = (y + keelDepth(p, dm.D)) / (sheer(p, dm) + keelDepth(p, dm.D)); const { x } = hullSection(dm, p, clamp(u, 0, 1)); pts.push([x * inset, (p - 0.5) * dm.L]); }
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (const [x, z] of pts) shape.lineTo(x, -z);
  for (let i = pts.length - 1; i >= 0; i--) shape.lineTo(-pts[i][0], -pts[i][1]);
  const g = new THREE.ShapeGeometry(shape); g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
  const p = g.attributes.position; const uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) / 3, p.getX(i) / 2.4 + 0.5);
  return g;
}
function railCurve(dm, side, yOff = 0, inset = 1.0, p0 = 0.0, p1 = 0.995) {
  const pts = [];
  for (let i = 0; i <= 24; i++) { const p = lerp(p0, p1, i / 24); const s = sheer(p, dm); const { x } = hullSection(dm, p, 1); pts.push(new THREE.Vector3(x * side * inset, s + yOff, (p - 0.5) * dm.L)); }
  return new THREE.CatmullRomCurve3(pts);
}

// ---------- sail mesh (CPU deformed) ----------
class Sail {
  constructor(width, height, material, { kind = 'square', topW = null, segX = 8, segY = 8, side = 1 } = {}) {
    this.w = width; this.h = height; this.kind = kind; this.topW = topW ?? width;
    this.geo = new THREE.PlaneGeometry(1, 1, segX, segY);
    this.base = this.geo.attributes.position.array.slice();
    this.mesh = new THREE.Mesh(this.geo, material); this.mesh.castShadow = true;
    this.unfurl = 1; this.billow = 0.6; this.flutter = 0; this.t = Math.random() * 10; this.side = side;
    this.update(0, 1, 0.6, 0);
  }
  update(dt, unfurl, billow, flutter, luff = 0) {
    this.t += dt; this.unfurl = unfurl; const a = this.geo.attributes.position.array; const b = this.base; const sq = this.kind === 'square';
    const H = this.h * Math.max(0.06, unfurl);
    for (let i = 0; i < a.length; i += 3) {
      const u = b[i] * 2; // -1..1
      const v = 0.5 - b[i + 1]; // 0 top .. 1 bottom
      let x, y, z;
      if (this.kind === 'tri') { // jib: top point at v=0, foot wide
        const wv = lerp(0.04, this.w, v); x = u * wv * 0.5 + (1 - v) * this.w * 0.42; y = -v * H;
      } else if (this.kind === 'gaff') {
        const wv = lerp(this.topW, this.w, v); x = (u * 0.5 + 0.5) * wv; y = -v * H + (u * 0.5 + 0.5) * (1 - v) * this.h * 0.18;
      } else { const wv = lerp(this.topW, this.w, v); x = u * wv * 0.5; y = -v * H; }
      const prof = this.kind === 'square' ? (1 - u * u) : Math.sin((u * 0.5 + 0.5) * Math.PI);
      const vert = Math.sin(Math.PI * (0.12 + 0.88 * v));
      z = billow * prof * vert * (this.kind === 'square' ? 1 : 0.8) * Math.min(this.w, this.h) * 0.16 * unfurl;
      z += flutter * Math.sin(this.t * 11 + u * 4 + v * 6) * 0.12 * (0.3 + v);
      // luffing: a ripple running back along the cloth toward the free edges (into the wind / hard turns)
      if (luff > 0.02) z += luff * Math.sin(this.t * 13 - (sq ? v * 5 + u * u * 2 : (u * 0.5 + 0.5) * 7 + v * 2)) * 0.17 * (sq ? (0.35 + 0.65 * v) * (0.5 + 0.5 * u * u) : (0.2 + 0.8 * (u * 0.5 + 0.5)) * (0.5 + 0.5 * v)) * unfurl;
      // furled: bunch cloth toward the top
      if (unfurl < 0.99) z += (1 - unfurl) * Math.sin(u * 20) * 0.08;
      a[i] = x; a[i + 1] = y; a[i + 2] = z;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals();
  }
}

// ---------- flag ----------
// the wave runs in the vertex shader (normals from the analytic slope); the CPU only advances a phase
class Flag {
  constructor(tex, w = 1.6, h = 1.0) {
    this.geo = new THREE.PlaneGeometry(w, h, 10, 5); this.geo.translate(w / 2, 0, 0);
    this.w = w; this.t = Math.random() * 5; this.uni = { value: new THREE.Vector3(this.t, 1, w) };
    const m = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9, transparent: true, alphaTest: 0.3 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uFlag = this.uni;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uFlag;')
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float fX = position.x / uFlag.z, fA = 0.18 * (0.5 + uFlag.y);
        float fP1 = uFlag.x - fX * 5.0, fP2 = uFlag.x * 1.7 - fX * 9.0 + position.y * 3.0;
        float fZ = sin(fP1) * fA * fX + sin(fP2) * 0.05 * fX;
        float fDx = (sin(fP1) * fA - cos(fP1) * 5.0 * fA * fX + sin(fP2) * 0.05 - cos(fP2) * 0.45 * fX) / uFlag.z;
        objectNormal = normalize(vec3(-fDx, -cos(fP2) * 0.15 * fX, 1.0));`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.z += fZ; transformed.y -= fX * fX * 0.12 * (1.2 - uFlag.y);`);
    };
    m.customProgramCacheKey = () => 'flagWave';
    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.castShadow = true;
  }
  update(dt, strength = 1) {
    this.t = (this.t + dt * (6 + strength * 6)) % (Math.PI * 20); this.uni.value.x = this.t; this.uni.value.y = strength;
  }
}

// ---------- pennants ----------
// Long streamers laid out downwind in the vertex shader (world-space wind, shared time): no CPU work per frame.
// All pennants of a ship are one mesh; every ship shares the one material.
function pennantMat() {
  return mat('pennant', () => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = shaderTime; sh.uniforms.uWind = windUniform;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec3 uWind; attribute vec3 aPivot; attribute vec2 aPen;')
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 pW = (modelMatrix * vec4(aPivot, 1.0)).xyz;
        float pS = length(uWind.xz); vec2 pD = pS > 0.01 ? uWind.xz / pS : vec2(0.0, 1.0); vec2 pN = vec2(-pD.y, pD.x);
        float pd = aPen.x, pk = 0.12 + pS * 0.1; float pPh = uTime * (4.0 + pS * 6.0) - pd * 1.6 + pW.x * 0.07 + pW.z * 0.05;
        vec3 pOff = vec3(pD.x, 0.0, pD.y) * pd * (0.75 + min(pS, 1.0) * 0.25) + vec3(pN.x, 0.0, pN.y) * sin(pPh) * pk * pd;
        pOff.y = aPen.y - pd * pd * 0.012 * (1.3 - min(pS, 1.2)) + sin(pPh * 0.7 + 1.3) * 0.04 * pd;
        vec2 pTa = pD + pN * (sin(pPh) * pk - cos(pPh) * 1.6 * pk * pd);
        objectNormal = (vec4(normalize(vec3(pTa.y, 0.0, -pTa.x)), 0.0) * modelMatrix).xyz;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed = aPivot + (vec4(pOff, 0.0) * modelMatrix).xyz / dot(modelMatrix[0].xyz, modelMatrix[0].xyz);`);
    };
    m.customProgramCacheKey = () => 'pennantWave';
    return m;
  });
}
// list: [{ p: Vector3 pivot, len, h, c0, c1 }] -> one mesh
function pennantMesh(list) {
  const N = 10; const pos = [], piv = [], pen = [], col = [], idx = []; const ca = new THREE.Color(), cb = new THREE.Color(); let maxL = 0;
  for (const it of list) {
    const base = pos.length / 3; ca.set(it.c0); cb.set(it.c1); maxL = Math.max(maxL, it.len);
    for (let i = 0; i <= N; i++) {
      const t = i / N, d = t * it.len, hh = it.h * 0.5 * (1 - t * 0.85); const c = t < 0.22 ? cb : ca;
      for (const y of [hh, -hh]) { pos.push(it.p.x, it.p.y + y, it.p.z - d); piv.push(it.p.x, it.p.y, it.p.z); pen.push(d, y); col.push(c.r, c.g, c.b); }
      if (i < N) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setAttribute('aPivot', new THREE.Float32BufferAttribute(piv, 3)); g.setAttribute('aPen', new THREE.Float32BufferAttribute(pen, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  g.computeBoundingSphere(); g.boundingSphere.radius += maxL;
  const m = new THREE.Mesh(g, pennantMat()); m.castShadow = false; m.name = 'pennants';
  return m;
}
// sail cloth lets light through: sails glow warm when the sun is behind them, and never look muddy in shade
function sailLight(m) {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    #if NUM_DIR_LIGHTS > 0
      reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[0].color * RECIPROCAL_PI * (max(0.0, -dot(normal, directionalLights[0].direction)) * 0.55 + 0.1);
    #endif`);
  };
  m.customProgramCacheKey = () => 'sailCloth';
  return m;
}

// ---------- small props ----------
const _barrel = (() => { let g = null; return () => g || (g = (() => { const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(0.36 + Math.sin(t * Math.PI) * 0.08, t * 1.0)); } return new THREE.LatheGeometry(pts, 14); })()); })();
export function barrel(batch, m, opts = {}) {
  const wood = woodMat(opts.color || 0x8a5530, 9); const band = metalMat(0x404348);
  batch.add(wood, _barrel(), m);
  for (const y of [0.12, 0.88]) batch.add(band, new THREE.TorusGeometry(0.43, 0.025, 4, 14).rotateX(Math.PI / 2).translate(0, y, 0), m);
  for (const y of [0.35, 0.65]) batch.add(band, new THREE.TorusGeometry(0.445, 0.02, 4, 14).rotateX(Math.PI / 2).translate(0, y, 0), m);
  batch.add(woodMat(0x6e4222, 3), new THREE.CircleGeometry(0.38, 12).rotateX(-Math.PI / 2).translate(0, 1.0, 0), m);
}
export function crate(batch, m, s = 0.9) {
  const tex = woodPlanks({ base: 0xa8743f, planks: 4, size: 128, seed: 17, nails: true });
  const wm = mat('crateMat', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
  batch.add(wm, new THREE.BoxGeometry(s, s, s).translate(0, s / 2, 0), m);
  const edge = woodMat(0x5e3a1d, 4); const e = 0.07;
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) batch.add(edge, new THREE.BoxGeometry(e, s + 0.02, e).translate(x * (s / 2), s / 2, z * (s / 2)), m);
  for (const y of [0, s]) for (const [w, d] of [[s + 0.04, e], [e, s + 0.04]]) for (const o of [-1, 1]) batch.add(edge, new THREE.BoxGeometry(w, e, d).translate(w > d ? 0 : o * s / 2, y, w > d ? o * s / 2 : 0), m);
}
function cannonMesh(scale = 1, gold = false) {
  const g = new THREE.Group();
  const barrelMat = gold ? goldMat() : metalMat(0x2b2d31);
  const pts = [new THREE.Vector2(0, -0.1), new THREE.Vector2(0.2, -0.1), new THREE.Vector2(0.22, 0.0), new THREE.Vector2(0.19, 0.2), new THREE.Vector2(0.16, 1.2), new THREE.Vector2(0.19, 1.25), new THREE.Vector2(0.19, 1.35), new THREE.Vector2(0.1, 1.36), new THREE.Vector2(0.1, 0.5)];
  const b = new THREE.Mesh(new THREE.LatheGeometry(pts, 12), barrelMat); b.rotation.x = Math.PI / 2; b.castShadow = true; g.add(b);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), barrelMat); knob.position.z = -0.17; g.add(knob);
  for (const z of [0.25, 0.8]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.03, 4, 12), barrelMat); r.position.z = z; g.add(r); }
  const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 0.9), woodMat(0x7a4a24, 2)); carriage.position.set(0, -0.28, 0.1); g.add(carriage);
  for (const x of [-0.3, 0.3]) for (const z of [-0.2, 0.45]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 10), woodMat(0x5a3418, 4)); w.rotation.z = Math.PI / 2; w.position.set(x, -0.4, z); g.add(w); }
  g.scale.setScalar(scale);
  return g;
}
// damped pendulum toward a plumb target (rotation x / z), state kept in userData (no allocations)
function swing(o, u, tz, tx, w, zeta, dt) {
  if (u.vz === undefined) { u.vz = 0; u.vx = 0; o.rotation.z = tz; o.rotation.x = tx; }
  u.vz += ((tz - o.rotation.z) * w * w - u.vz * 2 * zeta * w) * dt; o.rotation.z += u.vz * dt;
  u.vx += ((tx - o.rotation.x) * w * w - u.vx * 2 * zeta * w) * dt; o.rotation.x += u.vx * dt;
}
export function lantern(glowColor = 0xffb347) {
  const g = new THREE.Group();
  const frame = metalMat(0x2f2a24);
  const glass = addFlicker(new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: glowColor, emissiveIntensity: 2.2, roughness: 0.2, transparent: true, opacity: 0.92 }), 'lanternFlicker');
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.34, 6), glass); body.position.y = -0.35; g.add(body);
  const top = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 6), frame); top.position.y = -0.12; g.add(top);
  const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.06, 6), frame); bottom.position.y = -0.55; g.add(bottom);
  for (let i = 0; i < 6; i++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.36, 0.02), frame); const a = i / 6 * Math.PI * 2; bar.position.set(Math.cos(a) * 0.17, -0.35, Math.sin(a) * 0.17); g.add(bar); }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 4, 8), frame); ring.position.y = -0.02; g.add(ring);
  g.userData.glass = glass;
  return g;
}
function wheel() {
  const g = new THREE.Group(); const w = woodMat(0x6b3f1f, 7);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 6, 20), w); g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 8), metalMat(0x8a7a50)); hub.rotation.x = Math.PI / 2; g.add(hub);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const s = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.95, 5), w); s.rotation.z = a; s.position.set(0, 0, 0); g.add(s);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.22, 6), w); h.rotation.z = a; h.position.set(-Math.sin(a) * 0.68, Math.cos(a) * 0.68, 0); g.add(h); }
  return g;
}
function anchorMesh(scale = 1) {
  const g = new THREE.Group(); const m = metalMat(0x3a3d44);
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.4, 6), m); g.add(shank);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.03, 5, 10), m); ring.position.y = 0.8; g.add(ring);
  const stock = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 5), woodMat(0x5a3418)); stock.rotation.z = Math.PI / 2; stock.position.y = 0.55; g.add(stock);
  const arm = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 5, 12, Math.PI), m); arm.rotation.z = Math.PI; arm.position.y = -0.25; g.add(arm);
  for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.25, 4), m); f.position.set(s * 0.42, -0.2, 0); f.rotation.z = -s * 0.4; g.add(f); }
  g.scale.setScalar(scale);
  return g;
}
function figurehead(kind, gold) {
  const g = new THREE.Group(); const m = gold ? goldMat() : std(0xd9a441, { roughness: 0.35, metalness: 0.6 });
  const paint = (c) => std(c, { roughness: 0.6 });
  if (kind === 'mermaid') {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.6, 4, 8), m); body.rotation.x = -0.9; body.position.set(0, 0.1, 0.2); g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), m); head.position.set(0, 0.45, 0.55); g.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8, 0, Math.PI * 2, 0, 1.6), paint(0xc0392b)); hair.position.copy(head.position).add(new THREE.Vector3(0, 0.03, -0.04)); g.add(hair);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.8, 8), paint(0x1abc9c)); tail.rotation.x = 2.2; tail.position.set(0, -0.3, -0.25); g.add(tail);
    for (const s of [-1, 1]) { const fin = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 4), paint(0x16a085)); fin.position.set(s * 0.15, -0.55, -0.6); fin.rotation.set(2.6, 0, s * 0.6); g.add(fin); }
  } else if (kind === 'lion') {
    const mane = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.16, 8, 14), paint(0xb5651d)); mane.position.set(0, 0.25, 0.3); g.add(mane);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), m); head.position.set(0, 0.25, 0.38); g.add(head);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), m); snout.position.set(0, 0.18, 0.66); g.add(snout);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), paint(0x111111)); e.position.set(s * 0.12, 0.33, 0.64); g.add(e); }
  } else if (kind === 'dolphin') {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.9, 4, 10), paint(0x5dade2)); body.rotation.x = -1.2; body.position.set(0, 0.25, 0.35); g.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.3, 8), paint(0x5dade2)); nose.rotation.x = 1.9; nose.position.set(0, 0.62, 0.9); g.add(nose);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 4), paint(0x3498db)); fin.position.set(0, 0.55, 0.2); g.add(fin);
  } else if (kind === 'eagle') {
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), paint(0xffffff)); head.position.set(0, 0.4, 0.45); g.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.25, 6), paint(0xf1c40f)); beak.rotation.x = 1.8; beak.position.set(0, 0.35, 0.7); g.add(beak);
    for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.35), m); w.position.set(s * 0.45, 0.1, 0.1); w.rotation.set(0.2, s * 0.4, s * 0.5); g.add(w); }
  } else if (kind === 'dragon') {
    const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.5, 4, 8), paint(0x2ecc71)); neck.rotation.x = -0.7; neck.position.set(0, 0.2, 0.25); g.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), paint(0x2ecc71)); head.scale.set(1, 0.85, 1.3); head.position.set(0, 0.55, 0.55); g.add(head);
    for (const s of [-1, 1]) { const horn = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 5), m); horn.position.set(s * 0.12, 0.8, 0.45); horn.rotation.x = -0.5; g.add(horn);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), paint(0xffffff)); eye.position.set(s * 0.13, 0.65, 0.75); g.add(eye);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), paint(0x111111)); pupil.position.set(s * 0.13, 0.65, 0.81); g.add(pupil); }
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ---------- Ship class ----------
export class ShipModel {
  constructor(type = 'sloop', custom = {}) {
    this.type = type; this.def = SHIPS[type] || SHIPS.sloop; this.dm = DIMS[type] || DIMS.sloop;
    this.custom = { hull: 'natural', sail: 'cream', flag: 'skull', flagColor: '#161616', figure: 'none', ...custom };
    this.group = new THREE.Group(); this.group.name = 'ship:' + type;
    this.root = new THREE.Group(); this.group.add(this.root); // tilts with waves
    this.sails = []; this.yards = []; this.lanterns = []; this.cannons = { left: [], right: [] }; this.swingRopes = []; this.crewSpots = []; this.oars = [];
    this.time = Math.random() * 10; this.unfurl = 1; this.detailGroup = new THREE.Group(); this.root.add(this.detailGroup);
    this.build();
  }
  get length() { return this.dm.L; }
  get beam() { return this.dm.B; }
  get deckY() { return this.dm.deck; }

  build() {
    const dm = this.dm; const C = this.custom; const golden = !!this.def.golden || C.golden;
    const hullColor = (HULL_COLORS.find((h) => h.id === C.hull) || HULL_COLORS[0]).c;
    const sailDef = SAIL_COLORS.find((s) => s.id === C.sail) || SAIL_COLORS[0];
    const batch = new GeoBatch(); const detail = new GeoBatch();
    // hull: lower (copper/dark), upper painted planks
    const lowerMat = mat(`hullLow:${golden}`, () => new THREE.MeshStandardMaterial({ map: woodPlanks({ base: golden ? 0x8a5a2a : 0x6b3c22, planks: 8, seed: 12, painted: golden ? 0xc9a24a : 0x7a2e1f }), roughness: 0.7, metalness: golden ? 0.3 : 0 }));
    const upperMat = mat(`hullUp:${hullColor}:${golden}`, () => new THREE.MeshStandardMaterial({ map: woodPlanks({ base: 0xa66d3d, planks: 8, seed: 7, painted: golden ? 0xf3e2a8 : hullColor }), roughness: 0.78, side: THREE.DoubleSide }));
    const wlU = (0 + dm.D) / (dm.D + dm.deck + dm.bulwark) + 0.04;
    batch.add(lowerMat, hullBand(dm, 0, wlU, 28, 5));
    batch.add(upperMat, hullBand(dm, wlU, 1, 28, 7));
    batch.add(upperMat, transom(dm, wlU, 1)); batch.add(lowerMat, transom(dm, 0.02, wlU));
    // deck
    const deckMat = mat('deck', () => new THREE.MeshStandardMaterial({ map: woodPlanks({ base: 0xc0915a, planks: 10, seed: 21, nails: true }), roughness: 0.85 }));
    batch.add(deckMat, deckGeometry(dm, dm.deck, 0.0, 0.985));
    // wales, cap rails (tubes)
    const trimMat = golden ? goldMat() : woodMat(0x4a2c15, 6);
    for (const side of [1, -1]) {
      batch.add(trimMat, new THREE.TubeGeometry(railCurve(dm, side, 0.02, 1.0), 40, 0.07, 5, false));
      batch.add(trimMat, new THREE.TubeGeometry(railCurve(dm, side, -dm.bulwark - 0.25, 1.02, 0.02, 0.97), 40, 0.09, 5, false));
      if (dm.L > 15) batch.add(golden ? goldMat() : std(0xe8c050, { roughness: 0.5, metalness: 0.3 }), new THREE.TubeGeometry(railCurve(dm, side, -dm.bulwark - dm.deck * 0.45, 1.03, 0.04, 0.93), 40, 0.05, 4, false));
    }
    // quarterdeck & cabin
    if (dm.quarter) {
      const qy = dm.deck + dm.sternRise * 0.55 + 0.4;
      batch.add(deckMat, deckGeometry(dm, qy, 0.0, dm.quarter));
      const zf = (dm.quarter - 0.5) * dm.L; const w = halfWidth(dm.quarter, dm.B) * 1.85;
      const wall = mat('cabinWall', () => new THREE.MeshStandardMaterial({ map: woodPlanks({ base: 0x9a6a3a, planks: 6, size: 256, seed: 33, painted: 0x3d5a80 }), roughness: 0.8 }));
      batch.add(wall, new THREE.BoxGeometry(w, qy - dm.deck, 0.15).translate(0, dm.deck + (qy - dm.deck) / 2, zf));
      // door + windows (glow at night via separate material)
      batch.add(woodMat(0x5a3418, 8), new THREE.BoxGeometry(0.9, 1.5, 0.1).translate(0, dm.deck + 0.75, zf + 0.1));
      this.windowMat = glowMat(0xffc56b, 0.0);
      for (const s of [-1, 1]) batch.add(this.windowMat, new THREE.BoxGeometry(0.55, 0.45, 0.05).translate(s * w * 0.28, dm.deck + (qy - dm.deck) * 0.62, zf + 0.09));
      // stern gallery windows on transom
      for (let i = -2; i <= 2; i++) batch.add(this.windowMat, new THREE.BoxGeometry(0.5, 0.6, 0.06).translate(i * 0.8, qy + 0.2, -dm.L / 2 - 0.02));
      batch.add(trimMat, new THREE.BoxGeometry(halfWidth(0, dm.B) * 1.6, 0.12, 0.12).translate(0, qy + 0.62, -dm.L / 2 - 0.05));
      // stairs to quarterdeck
      for (let s = 0; s < 5; s++) batch.add(woodMat(0x6b4020, 2), new THREE.BoxGeometry(0.8, 0.08, 0.3).translate(w * 0.32, dm.deck + (s + 0.5) * (qy - dm.deck) / 5, zf + 0.25 + (4 - s) * 0.25));
      this.helmPos = new THREE.Vector3(0, qy, -dm.L / 2 + dm.L * dm.quarter * 0.45);
      this.quarterY = qy;
    } else {
      this.helmPos = new THREE.Vector3(0, dm.deck, -dm.L / 2 + dm.L * 0.16);
    }
    if (dm.forecastle) batch.add(deckMat, deckGeometry(dm, dm.deck + dm.bowRise * 0.5 + 0.5, 1 - dm.forecastle, 0.97));
    // railing posts along the top
    const postMat = woodMat(0x5a361a, 11);
    if (dm.L > 8) {
      for (const side of [1, -1]) {
        const curve = railCurve(dm, side, 0.0, 0.985);
        for (let i = 1; i < 30; i++) { const p = curve.getPoint(i / 30); detail.add(postMat, new THREE.CylinderGeometry(0.035, 0.04, 0.32, 5).translate(p.x, p.y - 0.16 + 0.32, p.z)); }
        batch.add(postMat, new THREE.TubeGeometry(railCurve(dm, side, 0.32, 0.985, 0.03, 0.96), 30, 0.045, 4, false));
      }
    }
    // bowsprit
    const bowTip = new THREE.Vector3(0, sheer(1, dm) + 0.3, dm.L / 2);
    if (dm.masts.length) {
      const bl = dm.L * 0.32; const bs = new THREE.CylinderGeometry(0.08, 0.14, bl, 7); bs.rotateX(Math.PI / 2 - 0.32); bs.translate(0, bowTip.y + Math.sin(0.32) * bl / 2, dm.L / 2 + Math.cos(0.32) * bl / 2 - 0.5);
      batch.add(woodMat(0x7a4a26, 5), bs);
      this.bowspritTip = new THREE.Vector3(0, bowTip.y + Math.sin(0.32) * bl, dm.L / 2 + Math.cos(0.32) * bl - 0.5);
    }
    // masts, yards, sails, rigging
    const mastMat = woodMat(0x8b5a2b, 13); const yardMat = woodMat(0x6b4020, 14);
    const sailMat = mat(`sail:${sailDef.id}:${golden}`, () => sailLight(new THREE.MeshStandardMaterial({ map: sailCloth({ base: golden ? 0xfff2c0 : sailDef.c, seed: 11, patches: golden ? 0 : 3, stripes: sailDef.stripes ?? null, emblem: null }), side: THREE.DoubleSide, roughness: 0.92, emissive: golden ? 0xffc040 : 0x000000, emissiveIntensity: golden ? 0.55 : 0, emissiveMap: golden ? sailCloth({ base: 0xfff2c0, seed: 11, patches: 0 }) : null })));
    const sailEmblemMat = mat(`sailE:${sailDef.id}:${C.flag}:${golden}`, () => sailLight(new THREE.MeshStandardMaterial({ map: sailCloth({ base: golden ? 0xfff2c0 : sailDef.c, seed: 12, patches: golden ? 0 : 2, stripes: sailDef.stripes ?? null, emblem: C.flag }), side: THREE.DoubleSide, roughness: 0.92, emissive: golden ? 0xffc040 : 0, emissiveIntensity: golden ? 0.55 : 0 })));
    const ropeM = ropeMat();
    const rope = (b, a, c, r = 0.022) => { const d = new THREE.Vector3().subVectors(c, a); const len = d.length(); const g = new THREE.CylinderGeometry(r, r, len, 4, 1, true); g.translate(0, len / 2, 0); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); g.applyQuaternion(q); g.translate(a.x, a.y, a.z); b.add(ropeM, g); };
    this.mastTops = [];
    dm.masts.forEach((m, mi) => {
      const z = (m.p - 0.5) * dm.L; const baseY = dm.deck; const top = baseY + m.h;
      const mg = new THREE.CylinderGeometry(0.12 + dm.L * 0.004, 0.2 + dm.L * 0.008, m.h, 8); mg.translate(0, baseY + m.h / 2, z); batch.add(mastMat, mg);
      // mast bands
      for (let k = 1; k < 4; k++) batch.add(metalMat(0x3a3a3a), new THREE.TorusGeometry(0.2 + dm.L * 0.006, 0.03, 4, 10).rotateX(Math.PI / 2).translate(0, baseY + m.h * k / 4, z));
      this.mastTops.push(new THREE.Vector3(0, top, z));
      // crow's nest on tall masts
      if (m.h > 19) { const ny = baseY + m.h * 0.72; batch.add(woodMat(0x6b4020, 15), new THREE.CylinderGeometry(0.9, 0.75, 0.5, 10, 1, true).translate(0, ny, z)); batch.add(deckMat, new THREE.CircleGeometry(0.85, 10).rotateX(-Math.PI / 2).translate(0, ny - 0.2, z)); this.crowsNest = new THREE.Vector3(0, ny - 0.2, z); }
      // rigging: shrouds from both gunwales to near top + ratlines
      for (const side of [1, -1]) {
        const p0 = m.p; const x = hullSection(dm, p0, 1).x * side; const ys = sheer(p0, dm);
        const topP = new THREE.Vector3(0.1 * side, top - 1.2, z);
        for (let k = -1; k <= 1; k++) { rope(detail, new THREE.Vector3(x, ys, z + k * 0.7), topP); }
        for (let r = 1; r < 9; r++) { const t = r / 9; const a = new THREE.Vector3(x, ys, z - 0.7).lerp(topP, t), b = new THREE.Vector3(x, ys, z + 0.7).lerp(topP, t); rope(detail, a, b, 0.015); }
      }
      // fore/back stays
      if (mi === 0 && this.bowspritTip) rope(detail, this.bowspritTip, new THREE.Vector3(0, top - 0.5, z), 0.03);
      if (mi > 0) rope(detail, this.mastTops[mi - 1].clone().setY(this.mastTops[mi - 1].y - 2), new THREE.Vector3(0, top - 3, z), 0.025);
      else if (dm.masts.length === 1) rope(detail, new THREE.Vector3(0, sheer(0.02, dm), -dm.L / 2 + 0.3), new THREE.Vector3(0, top - 0.5, z), 0.025);
      // sails
      if (m.rig === 'square') {
        const n = m.sails; const lowY = baseY + m.h * 0.22; const span = m.h * 0.74;
        for (let k = 0; k < n; k++) {
          const yTop = lowY + span * ((k + 1) / n) - 0.1; const hh = span / n * 0.95; const ww = dm.B * (1.6 - k * 0.28) * (m.h / 22 + 0.3);
          const yard = new THREE.Group(); yard.position.set(0, yTop, z + 0.35); this.root.add(yard);
          const ym = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, ww * 1.08, 6), yardMat); ym.rotation.z = Math.PI / 2; ym.castShadow = true; yard.add(ym);
          const sail = new Sail(ww, hh, k === n - 1 || n === 1 ? sailMat : (k === 0 && mi === Math.min(1, dm.masts.length - 1) ? sailEmblemMat : sailMat), { kind: 'square', topW: ww * 0.92 });
          sail.mesh.position.set(0, -0.05, 0.12); yard.add(sail.mesh); this.sails.push(sail); this.yards.push(yard);
          // hanging swing rope from yard end
          for (const s of [-1, 1]) { const sr = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, hh * 0.9, 4), ropeM); sr.geometry.translate(0, -hh * 0.45, 0); sr.position.set(s * ww * 0.52, 0, 0); yard.add(sr); this.swingRopes.push(sr); }
        }
      } else if (m.rig === 'gaff') {
        const hh = m.h * 0.62; const ww = dm.L * (dm.masts.length === 1 ? 0.5 : 0.26);
        const boom = new THREE.Group(); boom.position.set(0, baseY + 1.6 + hh, z - 0.25); this.root.add(boom);
        const bm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, ww, 6), yardMat); bm.rotation.x = Math.PI / 2; bm.position.set(0, -hh, -ww / 2); boom.add(bm);
        const gaff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, ww * 0.85, 6), yardMat); gaff.rotation.x = -(Math.PI / 2 - 0.36); gaff.position.set(0, ww * 0.42 * 0.35, -ww * 0.4); boom.add(gaff);
        const sail = new Sail(ww, hh, mi === 0 || dm.masts.length === 1 ? sailEmblemMat : sailMat, { kind: 'gaff', topW: ww * 0.82 });
        sail.mesh.rotation.y = Math.PI / 2; sail.mesh.position.set(0, 0, 0); boom.add(sail.mesh); this.sails.push(sail); boom.userData.foreAft = true; this.yards.push(boom);
        if (m.top) { // small topsail
          const t = new THREE.Group(); t.position.set(0, top - 0.6, z + 0.3); this.root.add(t);
          const ts = new Sail(dm.B * 1.1, m.h * 0.22, sailMat, { kind: 'square', topW: dm.B * 0.9 }); t.add(ts.mesh); this.sails.push(ts); this.yards.push(t);
          const ym = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, dm.B * 1.2, 6), yardMat); ym.rotation.z = Math.PI / 2; t.add(ym);
        }
      }
      if (m.jib && this.bowspritTip) {
        const jg = new THREE.Group(); jg.position.set(0, top - 1.2, z + 0.4); this.root.add(jg);
        const dy = this.bowspritTip.y - jg.position.y, dz = this.bowspritTip.z - jg.position.z; const len = Math.hypot(dy, dz);
        const holder = new THREE.Group(); holder.rotation.x = -Math.atan2(dz, -dy); jg.add(holder);
        const jib = new Sail(len * 0.36, len * 0.8, sailMat, { kind: 'tri' }); jib.mesh.rotation.y = -Math.PI / 2; holder.add(jib.mesh);
        jg.userData.foreAft = true; this.sails.push(jib); this.yards.push(jg); this.jibHolder = holder;
      }
    });
    // flag on the tallest mast (or stern pole)
    const flagTex = flagTexture(C.flag, C.flagColor, C.flagFg || '#ffffff');
    this.flag = new Flag(flagTex, dm.L > 15 ? 2.4 : 1.6, dm.L > 15 ? 1.5 : 1.0);
    const flagPole = new THREE.Group();
    if (this.mastTops.length) { const tallest = this.mastTops.reduce((a, b) => (b.y > a.y ? b : a)); flagPole.position.copy(tallest).add(new THREE.Vector3(0, 0.3, 0)); batch.add(mastMat, new THREE.CylinderGeometry(0.04, 0.05, 1.8, 5).translate(tallest.x, tallest.y + 0.9, tallest.z)); flagPole.position.y += 1.4; }
    else { flagPole.position.set(0, sheer(0, dm) + 1.6, -dm.L / 2 + 0.3); batch.add(mastMat, new THREE.CylinderGeometry(0.03, 0.04, 1.8, 5).translate(0, sheer(0, dm) + 0.8, -dm.L / 2 + 0.3)); }
    flagPole.add(this.flag.mesh); this.root.add(flagPole); this.flagPole = flagPole;
    // white flag for surrender (hidden)
    this.whiteFlag = new Flag(flagTexture('star', '#ffffff', '#ffffff'), this.flag.w * 0.8, 1.0); this.whiteFlag.mesh.visible = false; flagPole.add(this.whiteFlag.mesh);
    // pennants: on every mast truck but the flag's, and on a stern staff for single-masted ships
    if (this.mastTops.length) {
      const pl = []; const tallest = this.mastTops.reduce((a, b) => (b.y > a.y ? b : a)); const pc = golden ? [0xffd34d, 0xffffff] : [0xd8322e, 0xfff4dc];
      for (const t of this.mastTops) if (t !== tallest) { batch.add(mastMat, new THREE.CylinderGeometry(0.03, 0.04, 0.9, 5).translate(t.x, t.y + 0.45, t.z)); pl.push({ p: new THREE.Vector3(t.x, t.y + 0.75, t.z), len: dm.L * 0.24, h: 0.4 + dm.L * 0.008, c0: pc[0], c1: pc[1] }); }
      if (this.mastTops.length === 1) { const sy = sheer(0, dm); batch.add(mastMat, new THREE.CylinderGeometry(0.03, 0.045, 2.3, 5).translate(0, sy + 1.05, -dm.L / 2 + 0.25)); pl.push({ p: new THREE.Vector3(0, sy + 2.05, -dm.L / 2 + 0.25), len: dm.L * 0.24, h: 0.5, c0: pc[0], c1: pc[1] }); }
      this.pennants = pennantMesh(pl); this.detailGroup.add(this.pennants);
    }

    // cannons
    const nC = this.def.cannons; const golden2 = golden;
    for (const sideName of ['left', 'right']) {
      const side = sideName === 'left' ? 1 : -1;
      for (let i = 0; i < nC; i++) {
        const row = dm.decks === 2 && i % 2 === 1 ? 1 : 0;
        const perRow = dm.decks === 2 ? Math.ceil(nC / 2) : nC; const k = dm.decks === 2 ? Math.floor(i / 2) : i;
        const p = nC === 1 ? 0.5 : lerp(0.3, 0.72, perRow === 1 ? 0.5 : k / (perRow - 1));
        const y = row === 0 ? dm.deck + 0.42 : dm.deck - 1.0;
        const { x } = hullSection(dm, p, clamp((y + keelDepth(p, dm.D)) / (sheer(p, dm) + keelDepth(p, dm.D)), 0, 1));
        const c = cannonMesh(dm.L < 8 ? 0.5 : dm.L < 15 ? 0.8 : 1, golden2);
        c.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        const inner = x - (dm.L < 8 ? 0.15 : 0.55);
        c.position.set(inner * side, y, (p - 0.5) * dm.L);
        c.userData.base = c.position.clone(); c.userData.side = side; c.userData.recoil = 0;
        this.root.add(c); this.cannons[sideName].push(c);
        // gun port frame
        if (dm.L >= 8) { const port = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.7, 0.75), std(0x1b120c)); port.position.set((x + 0.02) * side, y, (p - 0.5) * dm.L); this.root.add(port);
          const lid = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.72), std(0xa83226)); lid.position.set((x + 0.08) * side, y + 0.55, (p - 0.5) * dm.L); lid.rotation.z = side * 0.9; this.root.add(lid); }
      }
    }
    // helm
    if (dm.L > 8) {
      this.helm = wheel(); this.helm.position.copy(this.helmPos).add(new THREE.Vector3(0, 1.15, 0.9)); this.root.add(this.helm);
      batch.add(woodMat(0x5a3418, 3), new THREE.BoxGeometry(0.25, 1.1, 0.25).translate(this.helm.position.x, this.helmPos.y + 0.55, this.helm.position.z + 0.12));
    }
    // lanterns on stern
    const lanternCount = dm.L > 15 ? 3 : dm.L > 8 ? 2 : 1;
    for (let i = 0; i < lanternCount; i++) {
      const lx = lanternCount === 1 ? 0 : (i / (lanternCount - 1) - 0.5) * halfWidth(0.02, dm.B) * 1.4;
      const ly = sheer(0, dm) + (dm.L > 15 ? 1.6 : 0.9);
      const arm = new THREE.Group(); arm.position.set(lx, ly, -dm.L / 2 - 0.4); this.root.add(arm);
      batch.add(metalMat(0x2f2a24), new THREE.BoxGeometry(0.06, 0.06, 0.7).translate(lx, ly, -dm.L / 2 - 0.1));
      const l = lantern(); arm.add(l); l.userData.phase = Math.random() * 6; this.lanterns.push(l);
    }
    // bow lantern
    if (this.bowspritTip) { const bl = lantern(); bl.userData.phase = 1.3; bl.position.copy(this.bowspritTip).add(new THREE.Vector3(0, -0.1, -0.6)); this.root.add(bl); this.lanterns.push(bl); }
    // anchor
    this.anchor = anchorMesh(dm.L / 18 + 0.3); this.anchorRest = new THREE.Vector3(hullSection(dm, 0.86, 1).x + 0.25, sheer(0.86, dm) - 0.9 * this.anchor.scale.y, (0.86 - 0.5) * dm.L);
    this.anchor.position.copy(this.anchorRest); this.anchor.rotation.z = 0.15; this.root.add(this.anchor);
    this.anchorChain = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 4), metalMat(0x4a4a4a)); this.anchorChain.geometry.translate(0, -0.5, 0); this.anchorChain.visible = false; this.root.add(this.anchorChain);
    this.anchorDrop = 0;
    // figurehead
    if (C.figure && C.figure !== 'none' && dm.L > 8) { const f = figurehead(C.figure, golden); f.position.set(0, sheer(0.99, dm) - 0.9, dm.L / 2 + 0.1); f.scale.setScalar(dm.L / 16 + 0.4); this.root.add(f); this.figure = f; }
    // deck cargo: barrels and crates
    const r = rng(dm.L * 13 + 7);
    if (dm.L > 8) {
      const spots = dm.L > 15 ? 7 : 4;
      for (let i = 0; i < spots; i++) {
        const p = lerp(0.3, 0.8, r()); const sx = (r() < 0.5 ? -1 : 1) * halfWidth(p, dm.B) * lerp(0.35, 0.62, r());
        const m = new THREE.Matrix4().compose(new THREE.Vector3(sx, dm.deck, (p - 0.5) * dm.L), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 3, 0)), new THREE.Vector3(1, 1, 1).multiplyScalar(dm.L > 15 ? 0.9 : 0.7));
        if (r() < 0.55) barrel(detail, m); else crate(detail, m, 0.9);
      }
      // coiled ropes
      for (let i = 0; i < 2; i++) { const p = lerp(0.35, 0.65, r()); detail.add(ropeM, new THREE.TorusGeometry(0.35, 0.09, 5, 12).rotateX(Math.PI / 2).translate((i ? 1 : -1) * halfWidth(p, dm.B) * 0.5, dm.deck + 0.09, (p - 0.5) * dm.L)); }
      // bucket & mop by the mast
      detail.add(woodMat(0x8a6a3a), new THREE.CylinderGeometry(0.22, 0.18, 0.35, 8, 1, true).translate(0.6, dm.deck + 0.18, (0.45 - 0.5) * dm.L));
    }
    // rowboat: benches + oars
    if (this.type === 'rowboat') {
      for (const p of [0.3, 0.55, 0.78]) batch.add(woodMat(0x9a6a3a), new THREE.BoxGeometry(halfWidth(p, dm.B) * 1.8, 0.08, 0.35).translate(0, dm.deck + 0.25, (p - 0.5) * dm.L));
      for (const side of [1, -1]) for (const p of [0.38, 0.62]) {
        const oar = new THREE.Group(); oar.position.set(halfWidth(p, dm.B) * side * 0.95, sheer(p, dm), (p - 0.5) * dm.L); this.root.add(oar);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.2, 5), woodMat(0xb08050)); shaft.rotation.z = Math.PI / 2; shaft.position.x = side * 1.0; oar.add(shaft);
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 0.22), woodMat(0xb08050)); blade.position.x = side * 2.5; oar.add(blade);
        oar.userData.side = side; this.oars.push(oar);
      }
      this.helmPos = new THREE.Vector3(0, dm.deck + 0.1, -dm.L / 2 + 1.0);
    }
    // crew spots (deck positions with suggested activities)
    const spot = (p, xf, act) => { const x = halfWidth(p, dm.B) * xf; this.crewSpots.push({ pos: new THREE.Vector3(x, dm.deck, (p - 0.5) * dm.L), act }); };
    if (dm.L > 8) { spot(0.58, -0.3, 'rope'); spot(0.45, 0.45, 'cannon'); spot(0.8, 0.0, 'spyglass'); spot(0.4, -0.1, 'mop'); spot(0.5, -0.5, 'cannon'); spot(0.66, 0.4, 'rope'); }
    else { spot(0.5, 0, 'row'); }
    // build merged meshes
    batch.build(this.root); detail.build(this.detailGroup);
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = o.castShadow ?? true; o.receiveShadow = true; } });
    this.updateSails(0, { sailLevel: 1, windSide: 0.3, windPower: 0.7 });
    this.batchStaticParts();
  }
  // Merge every part nobody moves: anything reachable from this model's own fields (sails, yards, cannons, lanterns,
  // flags, helm, anchor, oars, ropes...) stays separate and animated; the rest becomes a few meshes per material.
  batchStaticParts() {
    const keep = new Set(); const seen = new Set();
    const add = (v, d) => {
      if (!v || typeof v !== 'object' || d > 3 || seen.has(v)) return; seen.add(v);
      if (v.isObject3D) { keep.add(v); return; }
      if (v.isMaterial || v.isBufferGeometry || v.isTexture || v.isVector3 || v.isColor || ArrayBuffer.isView(v)) return;
      if (Array.isArray(v)) { for (const x of v) add(x, d + 1); return; }
      for (const k of Object.keys(v)) add(v[k], d + 1);
    };
    for (const k of Object.keys(this)) if (k !== 'group' && k !== 'root' && k !== 'detailGroup') add(this[k], 0);
    batchStatic(this.detailGroup, { keep });
    keep.add(this.detailGroup);
    batchStatic(this.root, { keep });
    // each moving part (a cannon, a lantern, the wheel...) moves as one piece: merge inside it too
    for (const k of [...keep]) if (k !== this.detailGroup && k.children.length) { keep.delete(k); batchStatic(k, { keep }); keep.add(k); }
  }

  setSurrender(on) { this.flag.mesh.visible = !on; this.whiteFlag.mesh.visible = on; }

  fireCannon(sideName, i) {
    const c = this.cannons[sideName][i]; if (!c) return null; c.userData.recoil = 1;
    const p = new THREE.Vector3(c.userData.side * (this.dm.L < 8 ? 0.9 : 1.6), 0, 0).add(c.userData.base);
    return c.localToWorld(new THREE.Vector3(0, 0, 1.4));
  }

  // state: { sailLevel 0..1, steer -1..1, windSide -1..1 (wind relative side), windPower 0..1, speed, night 0..1, anchored, dt }
  updateSails(dt, st) {
    const target = st.sailLevel ?? 1; this.unfurl += (target - this.unfurl) * Math.min(1, dt * 1.5);
    // luff: sails shiver when pointing into the wind or turning hard at speed; gusts make the cloth breathe
    const luffT = clamp(1 - (st.windPower ?? 0.6) * 1.7, 0, 1) * 0.9 + Math.abs(st.steer || 0) * clamp(Math.abs(st.speed || 0) / 7, 0, 1) * 0.55;
    this.luff = (this.luff ?? 0) + (luffT - (this.luff ?? 0)) * Math.min(1, dt * 2.5);
    const gust = 1 + Math.sin(this.time * 0.83) * Math.sin(this.time * 0.31 + 1.7) * (0.1 + (st.storm || 0) * 0.15);
    const billow = clamp(st.windPower ?? 0.6, 0.05, 1) * (0.6 + 0.4 * this.unfurl) * gust * (1 - this.luff * 0.3);
    const flutter = clamp(1 - (st.windPower ?? 0.6) * 1.5, 0, 1) * 0.8 + (st.storm || 0) * 0.5;
    for (const s of this.sails) s.update(dt, this.unfurl, billow * (st.windSide < 0 && s.kind !== 'square' ? -1 : 1), flutter, this.luff);
    // brace yards toward wind, fore-and-aft sails swing to leeward
    const brace = clamp(st.windSide ?? 0, -1, 1);
    for (const y of this.yards) {
      if (y.userData.foreAft) y.rotation.y += ((-brace * 0.55) - y.rotation.y) * Math.min(1, dt * 2);
      else y.rotation.y += ((brace * 0.35) - y.rotation.y) * Math.min(1, dt * 1.5);
    }
  }

  update(dt, st) {
    this.time += dt; const t = this.time;
    this.updateSails(dt, st);
    // flag streams downwind in world space
    if (st.windLocalAngle !== undefined) this.flagPole.rotation.y += ((st.windLocalAngle) - this.flagPole.rotation.y) * Math.min(1, dt * 3);
    this.flag.update(dt, st.windPower ?? 0.6); if (this.whiteFlag.mesh.visible) this.whiteFlag.update(dt, st.windPower ?? 0.6);
    // hanging ropes and lanterns are pendulums: they hang plumb, lag behind the ship's rocking, swing past and settle
    const roll = this.root.rotation.z, pitch = this.root.rotation.x; const sway = (st.storm || 0) * 0.6 + 0.15;
    if (dt > 0 && dt < 0.07) {
      for (let i = 0; i < this.swingRopes.length; i++) { const r = this.swingRopes[i]; swing(r, r.userData, -roll + Math.sin(t * 0.9 + i) * 0.05 * sway, -pitch + Math.cos(t * 0.7 + i * 1.7) * 0.04 * sway, 1.7, 0.12, dt); }
      for (const l of this.lanterns) swing(l, l.userData, -roll + Math.sin(t * 1.3 + l.userData.phase) * 0.03 * sway, -pitch, 4.6, 0.07, dt);
    } else {
      for (const r of this.swingRopes) { r.rotation.z = -roll; r.rotation.x = -pitch; }
      for (const l of this.lanterns) { l.rotation.z = -roll; l.rotation.x = -pitch; }
    }
    for (const l of this.lanterns) l.userData.glass.emissiveIntensity = 0.6 + (st.night ?? 0) * 3.0;
    if (this.windowMat) this.windowMat.emissiveIntensity = (st.night ?? 0) * 1.8;
    if (this.helm) this.helm.rotation.z += ((st.steer || 0) * -2.2 - this.helm.rotation.z) * Math.min(1, dt * 4);
    // cannon recoil
    for (const side of ['left', 'right']) for (const c of this.cannons[side]) { const u = c.userData; if (u.recoil > 0) { u.recoil = Math.max(0, u.recoil - dt * 2.2); const k = Math.sin(u.recoil * Math.PI) * 0.5; c.position.copy(u.base).addScaledVector(new THREE.Vector3(-u.side, 0, 0), k); } }
    // anchor: let go, it drops (free fall, then slowed by the water); weighed, the capstan winds it up steadily,
    // swinging a little as it leaves the water
    const travel = this.anchorRest.y + 4; let y = this.anchorDrop * travel; const wet = this.anchorRest.y - y < -0.2;
    if (st.anchored) { this.anchorV = Math.min(wet ? 3.2 : 14, (this.anchorV || 0) + 9.8 * dt); if (wet && this.anchorV > 3.2) this.anchorV = 3.2; y = Math.min(travel, y + this.anchorV * dt); }
    else { this.anchorV = 0; y = Math.max(0, y - dt * 0.75 * (st.anchorSpeed || 1.2)); }
    this.anchorDrop = y / travel; this.anchorWet = wet;
    this.anchor.position.copy(this.anchorRest); this.anchor.position.y -= y;
    const moving = !st.anchored && y > 0.01; this.anchor.rotation.z = 0.15 + (moving ? Math.sin(t * 2.6) * 0.12 * Math.min(1, y) : 0) - roll * Math.min(1, y);
    this.anchor.visible = this.anchorDrop < 0.95;
    this.anchorChain.visible = this.anchorDrop > 0.05; this.anchorChain.position.copy(this.anchorRest).setY(this.anchorRest.y + 0.6); this.anchorChain.scale.y = Math.max(0.01, this.anchorDrop * (this.anchorRest.y + 4.6));
    // oars
    for (const o of this.oars) { const ph = t * 4.5 * clamp(Math.abs(st.speed || 0) / 4, 0.15, 1.3); o.rotation.y = Math.sin(ph) * 0.5 * o.userData.side; o.rotation.z = (Math.cos(ph) * 0.25 - 0.15) * o.userData.side; }
  }

  setDetail(visible) { this.detailGroup.visible = visible; for (const r of this.swingRopes) r.visible = visible; }

  dispose() { this.group.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); }); }
}

export { DIMS, halfWidth, hullSection };
export function shipSign(text) { return signTexture(text); }
