// Exterior architecture & town props: cheerful cartoon Mediterranean / Persian-gulf harbour town
// (pastel plaster, timber frames, terracotta roofs, painted shutters, striped awnings, lanterns) plus
// island structures (sun temple, caves, laughing skull rock, huts, igloo, wrecks).
// Every builder merges its static parts per material (GeoBatch) and returns
//   { group, colliders, doors, spots, lights }   (all coordinates local to `group`).
// group.userData.nightMats = materials whose emissiveIntensity the game raises at night
// (each has userData.dayIntensity / userData.nightIntensity).
import * as THREE from 'three';
import { GeoBatch, mat, goldMat, shaderTime, addFlicker } from '../core/materials.js';
import { plasterTexture, roofTilesTexture, stoneBlocksTexture, woodGrain, woodPlanks, rockTexture, signTexture, flagTexture, makeCanvas, snowTexture, metalTexture, drawEmblem } from '../core/textures.js';
import { rng, clamp, lerp, noise, TAU, jitterColor } from '../core/util.js';

const PI = Math.PI;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const r3 = (v) => Math.round(v * 1000) / 1000;
const wrapA = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };

// ---------------------------------------------------------------- palettes
export const WALL_COLORS = [0xf6e3c0, 0xf7c9a5, 0xf2b6a8, 0xcfe6cf, 0xbcd8ec, 0xf6e09a, 0xdccbee, 0xfaf4ea, 0xeebf8f, 0xa9dcd6, 0xf9d7c4];
export const ROOF_COLORS = [0xd2643a, 0xc4532d, 0xe07a45, 0xb84a32, 0xd86a3c, 0x5f9ea0, 0x4f7fb0];
const SHUTTER_COLORS = [0x2f7fc1, 0x2aa198, 0x3c9a5a, 0x1f5f8b, 0x5aa04a, 0xd9534f, 0xe8a23a, 0x3a6fb0];
const DOOR_COLORS = [0x2b6cb0, 0x1f8a70, 0x8e3b2e, 0x2f4f8b, 0xc0662a, 0x5b3a8a, 0x2a7f62];
const TIMBER = [0x5a3820, 0x6b4226, 0x4a2c18];
const FLOWER = [0xff4f6d, 0xff8fb1, 0xffd23f, 0xffffff, 0xb07cff, 0xff7a2f, 0xff3b3b];
const AWNINGS = [[0xe74c3c, 0xfff5e1], [0x2f80c8, 0xfff5e1], [0x27ae60, 0xfff3c4], [0xf39c12, 0xfffbe8], [0x8e44ad, 0xf7e9ff], [0x16a2b0, 0xfffbe8], [0xe84393, 0xfff0f6]];
const LEAF = [0x4caf50, 0x3d9a42, 0x5cbf4a, 0x2f8a3c];

// ---------------------------------------------------------------- small textures (local, cached)
const texCache = new Map();
const ctex = (key, w, h, draw, { srgb = true, repeat = true } = {}) => {
  if (texCache.has(key)) return texCache.get(key);
  const { canvas, ctx } = makeCanvas(w, h); draw(ctx, w, h);
  const t = new THREE.CanvasTexture(canvas); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true;
  texCache.set(key, t); return t;
};
function windowTextures() {
  const map = ctex('win:map', 128, 160, (c, w, h) => {
    c.fillStyle = '#4a3220'; c.fillRect(0, 0, w, h);
    const panes = [[8, 8], [68, 8], [8, 84], [68, 84]];
    for (const [x, y] of panes) {
      const g = c.createLinearGradient(0, y, 0, y + 68); g.addColorStop(0, '#bfe6fb'); g.addColorStop(1, '#4a86b8');
      c.fillStyle = g; c.fillRect(x, y, 52, 68);
      c.fillStyle = 'rgba(255,255,255,0.45)'; c.beginPath(); c.moveTo(x + 8, y + 68); c.lineTo(x + 22, y + 68); c.lineTo(x + 52, y + 22); c.lineTo(x + 52, y + 6); c.fill();
    }
    // little curtains
    c.fillStyle = '#f7f1e3'; for (const x of [8, 112]) { c.beginPath(); c.moveTo(x, 8); c.quadraticCurveTo(x + (x < 60 ? 20 : -20), 50, x, 76); c.lineTo(x, 8); c.fill(); }
  });
  const em = ctex('win:em', 128, 160, (c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    for (const [x, y] of [[8, 8], [68, 8], [8, 84], [68, 84]]) { const g = c.createLinearGradient(0, y, 0, y + 68); g.addColorStop(0, '#ffe7b0'); g.addColorStop(1, '#ffb45a'); c.fillStyle = g; c.fillRect(x, y, 52, 68); }
  }, { srgb: false });
  return { map, em };
}
function strawTexture() {
  return ctex('straw', 128, 128, (c, w, h) => {
    const r = rng(5); c.fillStyle = '#d9b45e'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const x = r() * w, y = r() * h, l = 6 + r() * 16; c.strokeStyle = `hsla(${38 + r() * 14},${50 + r() * 30}%,${45 + r() * 30}%,0.8)`; c.lineWidth = 1 + r() * 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 3, y + l); c.stroke(); }
    c.fillStyle = 'rgba(90,60,20,0.25)'; for (let y = 0; y < h; y += 32) c.fillRect(0, y, w, 3);
  });
}
function streakTexture() { // vertical streaks for falling water (alpha in texture)
  return ctex('streak', 64, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h); const r = rng(9);
    for (let i = 0; i < 70; i++) { const x = r() * w, y = r() * h, l = 30 + r() * 120; const g = c.createLinearGradient(0, y, 0, y + l); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${0.35 + r() * 0.5})`); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(x, y, 1.5 + r() * 3, l); c.fillRect(x, y - h, 1.5 + r() * 3, l); }
  });
}
function waterTexture() {
  return ctex('bwater', 128, 128, (c, w, h) => {
    const r = rng(3); c.fillStyle = '#4fc3dc'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { c.strokeStyle = `rgba(255,255,255,${0.15 + r() * 0.35})`; c.lineWidth = 1.5 + r() * 2; c.beginPath(); const x = r() * w, y = r() * h; c.ellipse(x, y, 6 + r() * 14, 2 + r() * 4, 0, 0, PI); c.stroke(); }
  });
}
function beamTexture() {
  return ctex('beam', 32, 128, (c, w, h) => { const g = c.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(255,240,190,0.0)'); g.addColorStop(0.75, 'rgba(255,240,190,0.25)'); g.addColorStop(1, 'rgba(255,250,220,0.7)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }, { repeat: false });
}
function mouthTexture() { // dark cave mouth with soft gradient
  return ctex('mouth', 64, 64, (c, w, h) => { const g = c.createRadialGradient(w / 2, h * 0.65, 2, w / 2, h * 0.6, w * 0.6); g.addColorStop(0, '#000'); g.addColorStop(0.7, '#0d0a10'); g.addColorStop(1, '#2a2230'); c.fillStyle = g; c.fillRect(0, 0, w, h); }, { repeat: false });
}

// ---------------------------------------------------------------- materials
const vc = (key, o) => mat('bld:' + key, () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...o }));
function nightMat(key, make, day, night) { return mat('bldn:' + key, () => { const m = make(); m.emissiveIntensity = day; m.userData.dayIntensity = day; m.userData.nightIntensity = night; return m; }); }
// Inject a UV scroll (speed in uv/sec) driven by shaderTime.
function scrollUV(m, sx, sy, key) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shaderTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv += vec2(${sx.toFixed(3)}, ${sy.toFixed(3)}) * uTime;\n#endif`);
  };
  m.customProgramCacheKey = () => key; return m;
}
// Flag wave: displaces along local z by uv.x
function waveFlag(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shaderTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed.z += sin(uv.x * 7.0 - uTime * 5.0 + uv.y * 1.5) * 0.12 * uv.x;`);
  };
  m.customProgramCacheKey = () => 'flagwave'; return m;
}
let _M = null;
export function buildingMaterials() {
  if (_M) return _M;
  const win = windowTextures();
  _M = {
    plaster: vc('plaster', { map: plasterTexture(0xfbf7f0, 7), roughness: 0.95 }),
    roof: vc('roof', { map: roofTilesTexture(0xf0ebe6), roughness: 0.8 }),
    wood: vc('wood', { map: woodGrain({ base: 0xf4e8d4, seed: 8 }) }),
    planks: vc('planks', { map: woodPlanks({ base: 0xf2dfc4, planks: 8, seed: 4 }) }),
    stone: vc('stone', { map: stoneBlocksTexture(0xeae4da, 5), roughness: 0.92 }),
    rock: vc('rock', { map: rockTexture(0xeeeae4, 43), roughness: 0.95 }),
    paint: vc('paint', { roughness: 0.72 }),
    gloss: vc('gloss', { roughness: 0.32 }),
    cloth: vc('cloth', { roughness: 0.95, side: THREE.DoubleSide }),
    metal: vc('metal', { map: metalTexture(0xb8bcc4, false), roughness: 0.5, metalness: 0.55 }),
    straw: vc('straw', { map: strawTexture(), roughness: 1 }),
    snow: vc('snow', { map: snowTexture(), roughness: 0.6 }),
    doorwood: vc('doorwood', { map: woodPlanks({ base: 0xf6efe4, planks: 6, seed: 9 }), roughness: 0.8 }),
    gold: goldMat(),
    dark: mat('bld:dark', () => new THREE.MeshBasicMaterial({ map: mouthTexture(), color: 0xffffff })),
    black: mat('bld:black', () => new THREE.MeshBasicMaterial({ color: 0x0b0808 })),
    window: nightMat('window', () => new THREE.MeshStandardMaterial({ map: win.map, emissive: 0xffc36b, emissiveMap: win.em, roughness: 0.25, metalness: 0.1 }), 0.0, 1.5),
    lamp: nightMat('lamp', () => addFlicker(new THREE.MeshStandardMaterial({ color: 0xffe6a8, emissive: 0xffa53a, roughness: 0.3 }), 'bldLampFlicker'), 0.6, 2.8),
    fire: mat('bld:fire', () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.93, depthWrite: false })),
    water: mat('bld:water', () => scrollUV(new THREE.MeshStandardMaterial({ map: waterTexture(), color: 0xbff4ff, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.82, emissive: 0x1d6f8a, emissiveIntensity: 0.25 }), 0.02, 0.05, 'bwater')),
    fall: mat('bld:fall', () => scrollUV(new THREE.MeshStandardMaterial({ map: streakTexture(), color: 0xdff8ff, emissive: 0x6fc8e8, emissiveIntensity: 0.35, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, roughness: 0.2 }), 0, 1.4, 'bfall')),
    crystal: (c) => mat('bld:crystal:' + c, () => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.6, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.9 })),
  };
  _M.leaf = _M.paint;
  return _M;
}
const UVS = { doorwood: 0.9, plaster: 0.33, roof: 0.42, wood: 0.7, planks: 0.4, stone: 0.4, rock: 0.22, straw: 0.6, snow: 0.35, metal: 0.8 };

function signMat(text, o = {}) {
  return mat(`bldsign:${text}:${o.bg}:${o.fg}`, () => new THREE.MeshStandardMaterial({ map: signTexture(text, { bg: o.bg ?? 0x6b4226, fg: o.fg ?? '#ffe9b0', w: o.cw, h: o.ch, icon: o.icon || '' }), roughness: 0.7 }));
}

// ---------------------------------------------------------------- geometry helpers
// Box-projected UVs (meters * scale) in the geometry's own frame.
function boxUV(g, s, ou = 0, ov = 0) {
  const p = g.attributes.position, n = g.attributes.normal; const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u * s + ou; uv[i * 2 + 1] = v * s + ov;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
const n3 = (x, y, z) => (noise.n2(x + z * 0.71, y - z * 0.37) + noise.n2(y + x * 0.53 + 11.3, z + 3.3) + noise.n2(z - y * 0.31 - 7.7, x + 7.1)) / 3;
// Faceted cartoon rock lump (radius ~r).
export function lumpGeo(r = 1, seed = 1, detail = 1, rough = 0.3) {
  const g = new THREE.IcosahedronGeometry(1, detail); const p = g.attributes.position; const o = seed * 3.17;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + rough * n3(x * 1.3 + o, y * 1.3 - o, z * 1.3 + o * 0.5) * 1.6;
    p.setXYZ(i, x * k * r, y * k * r, z * k * r);
  }
  g.computeVertexNormals(); return g;
}
function triPrism(base, height, depth) { // triangle in XY (base along x centered, apex up), extruded along z, centered
  const s = new THREE.Shape(); s.moveTo(-base / 2, 0); s.lineTo(base / 2, 0); s.lineTo(0, height); s.lineTo(-base / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); return g;
}
function ropeCurve(a, b, sag) { const c = a.clone().lerp(b, 0.5); c.y -= sag * 2; return new THREE.QuadraticBezierCurve3(a.clone(), c, b.clone()); }
const potProfile = (h, r, neck = 0.5, lip = 0.55) => { const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; const rr = r * (0.55 + 0.45 * Math.sin(Math.min(1, t / 0.75) * PI * 0.95)) * (t > 0.78 ? lerp(1, neck, (t - 0.78) / 0.22) : 1); pts.push(new THREE.Vector2(Math.max(0.01, rr), t * h)); } pts.push(new THREE.Vector2(r * lip, h * 1.02)); pts.push(new THREE.Vector2(r * lip * 0.85, h * 0.96)); return pts; };

// ---------------------------------------------------------------- Kit: builder state
const _c = new THREE.Color(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _s3 = new THREE.Vector3(1, 1, 1);
export class Kit {
  constructor(seed = 1) {
    this.r = rng(seed); this.M = buildingMaterials(); this.batch = new GeoBatch(); this.group = new THREE.Group();
    this.colliders = []; this.doors = []; this.spots = {}; this.lights = []; this.night = new Set();
    this.xf = new THREE.Matrix4(); this.yaw = 0; this.stack = [];
  }
  push(x = 0, y = 0, z = 0, ry = 0) { this.stack.push([this.xf.clone(), this.yaw]); this.xf.multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); this.yaw += ry; return this; }
  pushM(m) { this.stack.push([this.xf.clone(), this.yaw]); this.xf.multiply(m); return this; } // arbitrary frame (no colliders inside!)
  pop() { const s = this.stack.pop(); this.xf = s[0]; this.yaw = s[1]; return this; }
  pt(x, y, z) { return V3(x, y, z).applyMatrix4(this.xf); }
  // o: p [x,y,z], r [rx,ry,rz] (YXZ order), s number|[sx,sy,sz], color, shade(x,y,z)->k, cfn(x,y,z,i)->Color, jit, uv (scale|false), wonk
  add(m, geo, o = {}) {
    const key = typeof m === 'string' ? m : null; const material = key ? this.M[key] : m;
    let g = geo.index ? geo.toNonIndexed() : geo; if (g === geo) g = geo.clone();
    if (o.s != null) { if (typeof o.s === 'number') g.scale(o.s, o.s, o.s); else g.scale(o.s[0], o.s[1], o.s[2]); }
    const us = o.uv === false ? 0 : (o.uv || (key && UVS[key]) || 0);
    if (us) boxUV(g, us, o.uo ?? this.r() * 3, o.vo ?? this.r() * 3);
    if (material.vertexColors) {
      const p = g.attributes.position; const arr = new Float32Array(p.count * 3);
      _c.set(o.color ?? 0xffffff); if (o.jit) jitterColor(_c, this.r, o.jit, _c); const base = _c.clone();
      for (let i = 0; i < p.count; i++) {
        let c = base; if (o.cfn) c = o.cfn(p.getX(i), p.getY(i), p.getZ(i), i);
        const k = o.shade ? o.shade(p.getX(i), p.getY(i), p.getZ(i), i) : 1;
        arr[i * 3] = c.r * k; arr[i * 3 + 1] = c.g * k; arr[i * 3 + 2] = c.b * k;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    const p = o.p || [0, 0, 0]; const rr = o.r || [0, 0, 0]; const w = o.wonk || 0;
    _e.set(rr[0] + (w ? (this.r() - 0.5) * w : 0), rr[1] + (w ? (this.r() - 0.5) * w : 0), rr[2] + (w ? (this.r() - 0.5) * w : 0), 'YXZ');
    _m.compose(_s3.set(p[0], p[1], p[2]), _q.setFromEuler(_e), V3(1, 1, 1)); _s3.set(1, 1, 1);
    _m.premultiply(this.xf);
    this.batch.add(material, g, _m); g.dispose();
    if (material.userData && material.userData.nightIntensity != null) this.night.add(material);
    return this;
  }
  box(m, w, h, d, x, y, z, o = {}) { return this.add(m, new THREE.BoxGeometry(w, h, d), { ...o, p: [x, y, z] }); }
  cyl(m, rt, rb, h, x, y, z, o = {}) { return this.add(m, new THREE.CylinderGeometry(rt, rb, h, o.seg || 10, 1, !!o.open), { ...o, p: [x, y, z] }); }
  sph(m, r, x, y, z, o = {}) { return this.add(m, new THREE.SphereGeometry(r, o.ws || 10, o.hs || 7), { ...o, p: [x, y, z] }); }
  ico(m, r, x, y, z, o = {}) { return this.add(m, new THREE.IcosahedronGeometry(r, o.detail ?? 0), { ...o, p: [x, y, z] }); }
  // beam between two points (box w x h cross-section)
  beam(m, a, b, w, h, o = {}) {
    const d = V3().subVectors(b, a); const L = d.length(); const mid = V3().addVectors(a, b).multiplyScalar(0.5);
    const yaw = Math.atan2(d.x, d.z), pitch = -Math.atan2(d.y, Math.hypot(d.x, d.z));
    return this.add(m, new THREE.BoxGeometry(w, h, L + (o.ext || 0)), { ...o, p: [mid.x, mid.y, mid.z], r: [pitch, yaw, o.roll || 0] });
  }
  rod(m, a, b, r, o = {}) {
    const d = V3().subVectors(b, a); const L = d.length(); const mid = V3().addVectors(a, b).multiplyScalar(0.5);
    const g = new THREE.CylinderGeometry(o.r2 ?? r, r, L, o.seg || 6, 1, true); g.rotateX(PI / 2);
    return this.add(m, g, { ...o, p: [mid.x, mid.y, mid.z], r: [-Math.atan2(d.y, Math.hypot(d.x, d.z)), Math.atan2(d.x, d.z), 0] });
  }
  tube(m, curve, r, o = {}) { return this.add(m, new THREE.TubeGeometry(curve, o.seg || 10, r, o.rs || 4, false), { ...o, uv: false }); }
  // ---- gameplay data (transformed by the current push() frame)
  colBox(x, y, z, w, h, d, o = {}) {
    const p = this.pt(x, y, z); const c = { type: 'box', x: r3(p.x), y: r3(p.y), z: r3(p.z), w: r3(w), h: r3(h), d: r3(d), rot: r3(wrapA(this.yaw + (o.rot || 0))) };
    if (o.id) c.id = o.id; if (o.walk) c.walk = true; this.colliders.push(c); return c;
  }
  colCyl(x, y, z, r, h, o = {}) { const p = this.pt(x, y, z); const c = { type: 'cyl', x: r3(p.x), y: r3(p.y), z: r3(p.z), r: r3(r), h: r3(h) }; if (o.id) c.id = o.id; this.colliders.push(c); return c; }
  spot(name, x, y, z, rot = 0) { const p = this.pt(x, y, z); this.spots[name] = { x: r3(p.x), y: r3(p.y), z: r3(p.z), rot: r3(wrapA(this.yaw + rot)) }; }
  door(x, y, z, rot, target, label) { const p = this.pt(x, y, z); this.doors.push({ x: r3(p.x), y: r3(p.y), z: r3(p.z), rot: r3(wrapA(this.yaw + rot)), target, label }); }
  light(x, y, z, color = 0xffb050, intensity = 1) { const p = this.pt(x, y, z); this.lights.push({ x: r3(p.x), y: r3(p.y), z: r3(p.z), color, intensity }); }
  // add a separate (animated) object at a local position in the current frame
  attach(obj, x = 0, y = 0, z = 0, ry = 0) {
    const p = this.pt(x, y, z); obj.position.copy(p); obj.rotation.y += this.yaw + ry; this.group.add(obj); return obj;
  }
  finish(extra = {}) {
    const meshes = this.batch.build(this.group);
    for (const m of meshes) { const mm = m.material; if (mm.transparent || mm.userData.nightIntensity != null || mm.isMeshBasicMaterial) m.castShadow = false; }
    this.group.userData.nightMats = [...this.night];
    return { group: this.group, colliders: this.colliders, doors: this.doors, spots: this.spots, lights: this.lights, ...extra };
  }
}

// ---------------------------------------------------------------- shading helpers
const aoBottom = (h, k0 = 0.78) => (x, y) => clamp(k0 + (1 - k0) * ((y + h / 2) / (h * 0.45)), k0, 1);
const stripesY = (n, a, b) => { const ca = new THREE.Color(a), cb = new THREE.Color(b); return (x, y) => (Math.floor(y * n + 100) % 2 ? ca : cb); };

// ---------------------------------------------------------------- reusable details
function flowerCluster(k, x, y, z, w, d = 0.25, n = 6) {
  const r = k.r;
  for (let i = 0; i < Math.max(2, Math.round(n * w)); i++) k.ico('leaf', 0.13 + r() * 0.06, x + (r() - 0.5) * w, y + 0.05 + r() * 0.08, z + (r() - 0.5) * d, { color: r.pick(LEAF), jit: 0.1 });
  for (let i = 0; i < Math.max(3, Math.round(n * 1.4 * w)); i++) {
    const fx = x + (r() - 0.5) * w, fz = z + (r() - 0.5) * d, fy = y + 0.14 + r() * 0.16; const c = r.pick(FLOWER);
    k.ico('paint', 0.07 + r() * 0.03, fx, fy, fz, { color: c });
    if (r() < 0.5) k.ico('paint', 0.03, fx, fy + 0.04, fz + 0.04, { color: 0xffe066 });
  }
}
function flowerBox(k, x, y, z, w) { // y = bottom of box, z = wall surface
  k.box('wood', w, 0.22, 0.28, x, y + 0.11, z + 0.15, { color: k.r.pick([0x8a5a33, 0x2f7fc1, 0x3c9a5a, 0xd9534f]), jit: 0.05 });
  k.box('paint', w - 0.06, 0.04, 0.22, x, y + 0.22, z + 0.15, { color: 0x5a3a22 });
  flowerCluster(k, x, y + 0.2, z + 0.16, w - 0.1, 0.2);
}
export function potGeo(h = 0.5, r = 0.25, neck = 0.5) { return new THREE.LatheGeometry(potProfile(h, r, neck), 10); }
function flowerPot(k, x, y, z, s = 1, kind = 0) {
  const r = k.r;
  k.add('paint', potGeo(0.42 * s, 0.24 * s, 0.85), { p: [x, y, z], color: r.pick([0xc8643a, 0xd27a48, 0x2f7fc1, 0xe9e2d0]), jit: 0.06, shade: (px, py) => (Math.floor(py / s * 9) === 6 ? 0.8 : 1) });
  if (kind === 1) { // tall green plant
    for (let i = 0; i < 5; i++) k.add('leaf', new THREE.ConeGeometry(0.09 * s, 0.7 * s, 5), { p: [x + (r() - 0.5) * 0.15 * s, y + 0.7 * s, z + (r() - 0.5) * 0.15 * s], r: [(r() - 0.5) * 0.7, 0, (r() - 0.5) * 0.7], color: r.pick(LEAF) });
  } else if (kind === 2) { // round shrub
    k.ico('leaf', 0.32 * s, x, y + 0.65 * s, z, { color: r.pick(LEAF), detail: 1, jit: 0.08 });
    for (let i = 0; i < 5; i++) { const a = r() * TAU; k.ico('paint', 0.06 * s, x + Math.cos(a) * 0.27 * s, y + (0.6 + r() * 0.25) * s, z + Math.sin(a) * 0.27 * s, { color: r.pick(FLOWER) }); }
  } else flowerCluster(k, x, y + 0.36 * s, z, 0.4 * s, 0.4 * s, 5);
}
// hanging lantern; (x,y,z) = hook point, lantern hangs below
function lanternGeo(k, x, y, z, s = 1, light = true) {
  const fr = { color: 0x2f2a24 };
  k.add('metal', new THREE.TorusGeometry(0.05 * s, 0.014 * s, 4, 8), { ...fr, p: [x, y - 0.03 * s, z] });
  k.add('metal', new THREE.ConeGeometry(0.21 * s, 0.17 * s, 6), { ...fr, p: [x, y - 0.14 * s, z] });
  k.add('lamp', new THREE.CylinderGeometry(0.15 * s, 0.13 * s, 0.32 * s, 6), { p: [x, y - 0.37 * s, z] });
  k.add('metal', new THREE.CylinderGeometry(0.17 * s, 0.12 * s, 0.07 * s, 6), { ...fr, p: [x, y - 0.56 * s, z] });
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; k.box('metal', 0.025 * s, 0.34 * s, 0.025 * s, x + Math.cos(a) * 0.155 * s, y - 0.37 * s, z + Math.sin(a) * 0.155 * s, fr); }
  if (light) k.light(x, y - 0.4 * s, z, 0xffb050, 1);
}
// wall lantern on a bracket; frame: face frame (z out of wall)
function wallLantern(k, x, y, z) {
  k.box('metal', 0.05, 0.05, 0.42, x, y + 0.1, z + 0.21, { color: 0x2f2a24 });
  k.rod('metal', V3(x, y - 0.25, z + 0.02), V3(x, y + 0.08, z + 0.38), 0.02, { color: 0x2f2a24 });
  lanternGeo(k, x, y + 0.1, z + 0.4, 0.9);
}
// striped awning: attached to the wall (z=0) at height y, projecting `depth`, dropping `drop`
function awning(k, x, y, w, depth, drop, cols, arms = true) {
  const n = Math.max(3, Math.round(w / 0.42)); const sw = w / n; const ang = Math.atan2(drop, depth); const len = Math.hypot(drop, depth);
  for (let i = 0; i < n; i++) {
    const cx = x - w / 2 + sw * (i + 0.5); const c = cols[i % 2];
    k.box('cloth', sw + 0.002, 0.04, len, cx, y - drop / 2, depth / 2, { r: [ang, 0, 0], color: c, shade: (px, py, pz) => 0.85 + 0.15 * (pz / len + 0.5) });
    k.add('cloth', new THREE.CircleGeometry(sw / 2, 8, PI, PI), { p: [cx, y - drop - 0.01, depth + 0.01], color: c, uv: false });
  }
  if (arms) { for (const sx of [-1, 1]) k.rod('metal', V3(x + sx * (w / 2 - 0.05), y - drop - 0.7, 0.02), V3(x + sx * (w / 2 - 0.05), y - drop, depth), 0.025, { color: 0x333333 }); }
  k.box('wood', w + 0.1, 0.08, 0.08, x, y + 0.02, 0.05, { color: 0x5a3820 });
}
function shutter(k, x, y, w, h, color, side, beta = 0.32) { // hinge at x (frame edge); opens flat-ish against the wall on `side`
  k.push(x, 0, 0.1, -side * beta);
  const slats = Math.round(h / 0.11);
  k.box('paint', w, h, 0.05, side * w / 2, y + h / 2, 0, { color, shade: (px, py) => (Math.floor((py + h / 2) / h * slats) % 2 ? 0.8 : 1.0) });
  k.box('paint', w + 0.02, 0.07, 0.07, side * w / 2, y + 0.06, 0, { color, shade: () => 0.9 }); k.box('paint', w + 0.02, 0.07, 0.07, side * w / 2, y + h - 0.06, 0, { color, shade: () => 0.9 });
  for (const s of [-1, 1]) k.box('paint', 0.06, h, 0.07, side * w / 2 + s * (w / 2 - 0.03), y + h / 2, 0, { color, shade: () => 0.9 });
  k.box('metal', 0.18, 0.03, 0.08, side * 0.06, y + h * 0.25, 0.01, { color: 0x222222 }); k.box('metal', 0.18, 0.03, 0.08, side * 0.06, y + h * 0.75, 0.01, { color: 0x222222 });
  k.pop();
}
// window in a face frame (wall surface at z=0); y = sill height
function windowUnit(k, x, y, o = {}) {
  const w = o.w ?? 1.0, h = o.h ?? 1.3, r = k.r; const trim = o.trim ?? 0xf4efe4;
  k.box('wood', w + 0.26, h + 0.26, 0.1, x, y + h / 2, 0.03, { color: trim, jit: 0.03 });
  k.add('window', new THREE.PlaneGeometry(w, h), { p: [x, y + h / 2, 0.085], uv: false });
  k.box('stone', w + 0.44, 0.11, 0.3, x, y - 0.07, 0.12, { color: 0xf2ebde });
  if (o.arch) { k.add('wood', new THREE.CylinderGeometry(w / 2 + 0.13, w / 2 + 0.13, 0.1, 12, 1, false, -PI / 2, PI), { p: [x, y + h + 0.0, 0.03], r: [PI / 2, 0, 0], color: trim }); k.add('window', new THREE.CircleGeometry(w / 2, 10, 0, PI), { p: [x, y + h, 0.085], uv: false }); }
  else k.box('wood', w + 0.4, 0.14, 0.16, x, y + h + 0.16, 0.06, { color: o.lintel ?? 0x6b4226 });
  if (o.shutters !== false && o.shutters != null) { const sw = w / 2; shutter(k, x - w / 2 - 0.13, y, sw, h, o.shutters, -1); shutter(k, x + w / 2 + 0.13, y, sw, h, o.shutters, 1); }
  if (o.flowers) flowerBox(k, x, y - 0.35, 0.02, w + 0.25);
  void r;
}
function roundWindow(k, x, y, rad = 0.45) {
  k.add('metal', new THREE.TorusGeometry(rad + 0.05, 0.08, 6, 16), { p: [x, y, 0.05], color: 0xc9a14a });
  k.add('window', new THREE.CircleGeometry(rad, 14), { p: [x, y, 0.06], uv: false });
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.sph('metal', 0.035, x + Math.cos(a) * (rad + 0.05), y + Math.sin(a) * (rad + 0.05), 0.12, { color: 0x8a7340, ws: 5, hs: 4 }); }
}
// door in a face frame; returns nothing
function doorUnit(k, x, o = {}) {
  const w = o.w ?? 1.2, h = o.h ?? 2.2, y0 = o.y ?? 0; const col = o.color ?? k.r.pick(DOOR_COLORS); const frame = o.frame ?? 0xeee4d2;
  k.box('stone', w + 0.4, 0.2, 0.18, x, y0 + h + 0.12, 0.06, { color: frame });
  for (const s of [-1, 1]) k.box('stone', 0.2, h + 0.05, 0.16, x + s * (w / 2 + 0.1), y0 + h / 2, 0.05, { color: frame });
  if (o.double) for (const s of [-1, 1]) k.add('doorwood', new THREE.BoxGeometry(h, w / 2 - 0.02, 0.1), { p: [x + s * w / 4, y0 + h / 2, 0.02], r: [0, 0, PI / 2], color: col });
  else k.add('doorwood', new THREE.BoxGeometry(h, w, 0.1), { p: [x, y0 + h / 2, 0.02], r: [0, 0, PI / 2], color: col });
  for (const yy of [0.35, h - 0.35]) k.box('metal', w * 0.7, 0.06, 0.03, x - (o.double ? 0 : w * 0.12), y0 + yy, 0.085, { color: 0x2a2a2a });
  k.sph('gold', 0.06, x + (o.double ? -0.12 : w * 0.32), y0 + h * 0.48, 0.12, { ws: 6, hs: 5 });
  if (o.double) k.sph('gold', 0.06, x + 0.12, y0 + h * 0.48, 0.12, { ws: 6, hs: 5 });
  if (o.fan) k.add('window', new THREE.CircleGeometry(w / 2 - 0.05, 10, 0, PI), { p: [x, y0 + h + 0.24, 0.07], uv: false });
  if (o.step !== false) k.box('stone', w + 0.6, 0.18, 0.55, x, y0 + 0.09 - (o.stepDown ?? 0), 0.3, { color: 0xd9d0c0 });
}
function railing(k, a, b, y, h = 0.95, o = {}) { // a,b = V3 (y ignored), along ground at height y
  const L = Math.hypot(b.x - a.x, b.z - a.z); const n = Math.max(1, Math.round(L / (o.gap ?? 0.28)));
  const col = o.color ?? 0xf4efe4; if (!o.mat) { const hsl = {}; new THREE.Color(col).getHSL(hsl); o = { ...o, mat: hsl.l > 0.6 ? 'paint' : 'wood' }; }
  k.beam(o.mat || 'wood', V3(a.x, y + h, a.z), V3(b.x, y + h, b.z), 0.1, 0.08, { color: col, ext: 0.08 });
  if (o.mid !== false) k.beam(o.mat || 'wood', V3(a.x, y + 0.12, a.z), V3(b.x, y + 0.12, b.z), 0.08, 0.06, { color: col });
  for (let i = 0; i <= n; i++) {
    const t = i / n; const px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t);
    if (o.turned) k.add(o.mat || 'wood', new THREE.CylinderGeometry(0.035, 0.05, h - 0.1, 6), { p: [px, y + h / 2 + 0.02, pz], color: col, shade: (x, yy) => 1 - 0.12 * Math.cos(yy * 14) });
    else k.box(o.mat || 'wood', 0.05, h, 0.05, px, y + h / 2, pz, { color: col });
  }
  if (o.collide !== false) { const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2; k.colBox(mx, y + h / 2 + 0.05, mz, 0.15, h + 0.1, L, { rot: Math.atan2(b.x - a.x, b.z - a.z) }); }
}
function laundry(k, a, b, sag = 0.35) {
  const curve = ropeCurve(a, b, sag); k.tube('paint', curve, 0.012, { color: 0xeeeeee });
  const r = k.r; const n = Math.floor(a.distanceTo(b) / 0.55);
  for (let i = 1; i < n; i++) {
    if (r() < 0.25) continue; const p = curve.getPoint(i / n); const yaw = Math.atan2(b.x - a.x, b.z - a.z) - PI / 2;
    const c = r.pick([0xffffff, 0xe74c3c, 0x2f80c8, 0xf1c40f, 0x9b59b6, 0x27ae60, 0xff8fb1]); const kind = r.int(0, 2);
    const w = kind === 0 ? 0.5 : 0.36, h = kind === 0 ? 0.55 : kind === 1 ? 0.7 : 0.4;
    k.add('cloth', new THREE.PlaneGeometry(w, h), { p: [p.x, p.y - h / 2, p.z], r: [0, yaw, (r() - 0.5) * 0.1], color: c, uv: false, shade: kind === 2 ? ((x, y) => (Math.floor((y + 1) * 8) % 2 ? 0.8 : 1)) : null });
    if (kind === 0) for (const s of [-1, 1]) k.add('cloth', new THREE.PlaneGeometry(0.16, 0.25), { p: [p.x + Math.cos(yaw) * s * 0.3, p.y - 0.12, p.z - Math.sin(yaw) * s * 0.3], r: [0, yaw, s * 0.6], color: c, uv: false });
    k.box('wood', 0.03, 0.08, 0.02, p.x, p.y - 0.01, p.z, { color: 0xc8a070 });
  }
}
function bunting(k, a, b, sag = 0.5) {
  const curve = ropeCurve(a, b, sag); k.tube('paint', curve, 0.012, { color: 0xf0e6d0 }); const n = Math.floor(a.distanceTo(b) / 0.45); const yaw = Math.atan2(b.x - a.x, b.z - a.z) - PI / 2;
  for (let i = 1; i < n; i++) { const p = curve.getPoint(i / n); const g = new THREE.BufferGeometry().setFromPoints([V3(-0.15, 0, 0), V3(0.15, 0, 0), V3(0, -0.32, 0)]); g.computeVertexNormals(); k.add('cloth', g, { p: [p.x, p.y, p.z], r: [0, yaw, 0], color: FLOWER[i % FLOWER.length], uv: false }); }
}
function hangLanterns(k, a, b, sag, n) { const curve = ropeCurve(a, b, sag); k.tube('paint', curve, 0.015, { color: 0x3a2a1a }); for (let i = 1; i <= n; i++) { const p = curve.getPoint(i / (n + 1)); lanternGeo(k, p.x, p.y, p.z, 0.75, i === Math.ceil(n / 2)); } }
let _bg = null;
function barrelGeo() { if (_bg) return _bg; const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector2(0.36 + Math.sin(t * PI) * 0.08, t)); } return (_bg = new THREE.LatheGeometry(pts, 12)); }
function barrelAt(k, x, y, z, o = {}) { // o: rx, ry, rz, s, color
  const s = o.s || 1; const rr = [o.rx || 0, o.ry || 0, o.rz || 0]; const P = [x, y, z];
  k.add('wood', barrelGeo(), { p: P, r: rr, s, color: o.color ?? 0xb87a48, jit: 0.06, uv: 0.9, shade: (px, py, pz) => 0.85 + 0.15 * Math.abs(Math.sin(Math.atan2(pz, px) * 6)) });
  for (const [yy, rad] of [[0.12, 0.425], [0.88, 0.425], [0.33, 0.44], [0.67, 0.44]]) k.add('metal', new THREE.TorusGeometry(rad * s, 0.022 * s, 4, 14).rotateX(PI / 2).translate(0, yy * s, 0), { p: P, r: rr, color: 0x4a4d55 });
  k.add('wood', new THREE.CircleGeometry(0.37 * s, 12).rotateX(-PI / 2).translate(0, 0.99 * s, 0), { p: P, r: rr, color: 0x8a5a33 });
}
function crateAt(k, x, y, z, s = 0.9, ry = 0, rx = 0) {
  k.push(x, y, z, ry);
  k.box('planks', s, s, s, 0, s / 2, 0, { color: 0xe0a868, jit: 0.07, uv: 0.55 / s, r: [rx, 0, 0] });
  const e = 0.07, ec = { color: 0x7a4a26, jit: 0.04 };
  if (!rx) {
    for (const [ex, ez] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.box('wood', e, s + 0.02, e, ex * s / 2, s / 2, ez * s / 2, ec);
    for (const yy of [0.02, s - 0.02]) { for (const o of [-1, 1]) { k.box('wood', s + 0.04, e, e, 0, yy, o * s / 2, ec); k.box('wood', e, e, s + 0.04, o * s / 2, yy, 0, ec); } }
    k.beam('wood', V3(-s / 2, 0.05, s / 2 + 0.01), V3(s / 2, s - 0.05, s / 2 + 0.01), 0.07, 0.03, ec);
  }
  k.pop();
}
function sack(k, x, y, z, c = 0xd8c08a, s = 1) {
  k.add('cloth', new THREE.SphereGeometry(0.32 * s, 9, 7), { p: [x, y + 0.3 * s, z], s: [1, 1.15, 0.9], color: c, jit: 0.05, shade: (px, py) => 0.8 + 0.2 * clamp(py / 0.3 + 0.5, 0, 1) });
  k.add('cloth', new THREE.CylinderGeometry(0.1 * s, 0.2 * s, 0.18 * s, 8), { p: [x, y + 0.66 * s, z], color: c });
  k.add('paint', new THREE.TorusGeometry(0.11 * s, 0.025 * s, 4, 8), { p: [x, y + 0.62 * s, z], r: [PI / 2, 0, 0], color: 0x8a6a3a });
}
function coil(k, x, y, z, R = 0.35) { for (let i = 0; i < 4; i++) k.add('paint', new THREE.TorusGeometry(R - i * 0.015, 0.045, 5, 14), { p: [x, y + 0.045 + i * 0.075, z], r: [PI / 2, 0, 0], color: 0xc9a46a, jit: 0.04, shade: (px, py, pz) => 0.85 + 0.15 * Math.sin(Math.atan2(py, px) * 9) }); }
function foundation(k, w, d, h = 0.45, col = 0xd8d0c0) { k.box('stone', w, h + 0.6, d, 0, (h - 0.6) / 2, 0, { color: col, uv: 0.5 }); k.box('stone', w + 0.1, 0.1, d + 0.1, 0, h - 0.02, 0, { color: 0xeee6d8 }); }

// ---------------------------------------------------------------- roofs
function gableRoof(k, w, d, y, o = {}) { // ridge along x; walls w x d end at height y
  const p = o.pitch ?? 0.6, ov = o.ov ?? 0.42, th = 0.2, t = Math.tan(p); const halfD = d / 2 + ov; const rise = (d / 2) * t; const L = halfD / Math.cos(p) + 0.05;
  const W = w + ov * 1.4; const col = o.color ?? 0xd2643a;
  for (const s of [-1, 1]) {
    const yt = y + rise - (halfD / 2) * t; const cy = yt - Math.cos(p) * th / 2 + 0.06, cz = s * (halfD / 2) - s * Math.sin(p) * th / 2;
    k.box('roof', W, th, L, 0, cy, cz, { r: [s * p, 0, 0], color: col, jit: 0.03 });
    k.box('wood', W + 0.04, 0.12, 0.14, 0, y - ov * t + 0.02, s * (halfD - 0.02), { color: o.fascia ?? 0xf4efe4 });
  }
  k.add('paint', new THREE.CylinderGeometry(0.16, 0.16, W + 0.1, 8), { p: [0, y + rise + 0.12, 0], r: [0, 0, PI / 2], color: new THREE.Color(col).multiplyScalar(0.8).getHex(), shade: (x, yy, z) => (Math.floor((yy + 5) * 3.2) % 2 ? 0.85 : 1) });
  for (const sx of [-1, 1]) {
    k.add('plaster', triPrism(d, rise, 0.24), { p: [sx * (w / 2 - 0.12), y, 0], r: [0, PI / 2, 0], color: o.gable ?? o.wall ?? 0xf6e3c0 });
    if (o.timber) { k.box('wood', 0.12, rise * 0.8, 0.12, sx * (w / 2 + 0.01), y + rise * 0.4, 0, { color: o.timber }); k.box('wood', 0.12, 0.12, d * 0.7, sx * (w / 2 + 0.01), y + rise * 0.32, 0, { color: o.timber }); }
    for (const s of [-1, 1]) k.beam('wood', V3(sx * (W / 2 + 0.03), y - ov * t + 0.05, s * halfD), V3(sx * (W / 2 + 0.03), y + rise + 0.12, 0), 0.1, 0.22, { color: o.fascia ?? 0xf4efe4, ext: 0.1 });
    if (o.gableWindow) roundWindowAt(k, sx * (w / 2 + 0.0), y + rise * 0.42, sx, Math.min(0.35, rise * 0.22));
  }
  return { rise, top: y + rise };
}
function roundWindowAt(k, x, y, sx, rad) { k.push(x, 0, 0, sx * PI / 2); roundWindow(k, 0, y, rad); k.pop(); }
function hipRoof(k, w, d, y, o = {}) {
  const p = o.pitch ?? 0.55, ov = o.ov ?? 0.4, t = Math.tan(p); const rise = Math.min(w, d) / 2 * t; const ye = y - ov * t; const H = rise + ov * t;
  const g = new THREE.ConeGeometry(1, H, 4, 1); g.rotateY(PI / 4);
  k.add('roof', g, { p: [0, ye + H / 2, 0], s: [(w / 2 + ov) / 0.7071, 1, (d / 2 + ov) / 0.7071], color: o.color ?? 0xd2643a, uv: 0.42 });
  k.sph('paint', 0.2, 0, ye + H + 0.05, 0, { color: o.finial ?? 0xc9a14a });
  return { rise, top: y + rise };
}
function flatRoof(k, w, d, y, o = {}) {
  const r = k.r; const wall = o.wall ?? 0xf6e3c0;
  k.box('stone', w - 0.1, 0.1, d - 0.1, 0, y + 0.05, 0, { color: 0xd9a07a, uv: 0.8 });
  for (const [x, z, ww, dd] of [[0, d / 2 - 0.1, w, 0.22], [0, -d / 2 + 0.1, w, 0.22], [w / 2 - 0.1, 0, 0.22, d], [-w / 2 + 0.1, 0, 0.22, d]]) {
    k.box('plaster', ww, 0.6, dd, x, y + 0.3, z, { color: wall });
    k.box('stone', ww + 0.08, 0.08, dd + 0.08, x, y + 0.64, z, { color: 0xf2ebde });
  }
  // little crenellations on the front
  for (let i = 0; i < Math.floor(w / 0.9); i++) k.box('plaster', 0.35, 0.25, 0.24, -w / 2 + 0.45 + i * 0.9, y + 0.8, d / 2 - 0.1, { color: wall });
  if (o.badgir) { // Persian wind tower
    const bx = -w / 2 + 1.0, bz = -d / 2 + 1.0, bh = 2.6;
    k.box('plaster', 1.2, bh, 1.2, bx, y + bh / 2, bz, { color: wall, shade: aoBottom(bh, 0.88) });
    for (let s = 0; s < 4; s++) { k.push(bx, y, bz, s * PI / 2); for (let i = -1; i <= 1; i++) k.box('black', 0.18, 0.9, 0.05, i * 0.32, bh - 0.75, 0.6); k.pop(); }
    k.box('stone', 1.4, 0.12, 1.4, bx, y + bh + 0.06, bz, { color: 0xf2ebde });
    for (const [cx, cz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) k.add('plaster', new THREE.ConeGeometry(0.14, 0.4, 4), { p: [bx + cx, y + bh + 0.32, bz + cz], color: wall });
  }
  if (o.pergola) {
    const px = w / 2 - 1.5, pz = 0; const cols = r.pick(AWNINGS);
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box('wood', 0.1, 2.1, 0.1, px + cx * 1.0, y + 1.05, pz + cz * 1.1, { color: 0x6b4226 });
    k.push(px, y + 2.2, pz - 1.15, 0); awning(k, 0, 0, 2.2, 2.3, 0.25, cols); k.pop();
    k.box('wood', 1.0, 0.06, 0.7, px, y + 0.7, pz, { color: 0x8a5a33 }); k.box('wood', 0.08, 0.6, 0.08, px, y + 0.35, pz, { color: 0x6b4226 });
  }
  for (let i = 0; i < 3; i++) flowerPot(k, -w / 2 + 0.6 + r() * (w - 1.2), y + 0.1, d / 2 - 0.55, 0.8 + r() * 0.4, r.int(0, 2));
  if (o.tank) barrelAt(k, w / 2 - 0.8, y + 0.1, -d / 2 + 0.8, { color: 0x5a7a9a });
  return { rise: 0.6, top: y + 0.7 };
}
function chimney(k, x, z, y0, y1, col) {
  const h = y1 - y0; k.box('stone', 0.62, h, 0.62, x, y0 + h / 2, z, { color: col ?? 0xe8d8c4, uv: 0.6 });
  k.box('stone', 0.82, 0.14, 0.82, x, y1 + 0.07, z, { color: 0xd8c8b4 });
  for (const s of [-1, 1]) k.cyl('paint', 0.1, 0.12, 0.32, x + s * 0.14, y1 + 0.3, z, { color: 0xc4532d, seg: 8 });
}

// ---------------------------------------------------------------- house
function houseFace(k, r, F) {
  const { along, f, fi, FH } = F; const front = fi === 0;
  const n = Math.max(1, Math.floor((along + 0.2) / 2.0)); const sp = along / n; const xs = []; for (let i = 0; i < n; i++) xs.push(-along / 2 + sp * (i + 0.5));
  const doorIdx = front && f === 0 ? (n % 2 ? (n - 1) / 2 : r.int(0, n - 1)) : -1;
  const balIdx = front && f > 0 && F.balcony ? (n % 2 ? (n - 1) / 2 : Math.floor(n / 2) - (r() < 0.5 ? 1 : 0)) : -1;
  const ww = F.shutters ? 0.85 : 0.95;
  if (F.timber) {
    const tc = { color: F.timber, jit: 0.04 };
    for (let i = 0; i <= n; i++) { const x = clamp(-along / 2 + sp * i, -along / 2 + 0.07, along / 2 - 0.07); k.box('wood', 0.15, FH, 0.12, x, FH / 2, 0.04, { ...tc, wonk: 0.03 }); }
    k.box('wood', along + 0.06, 0.15, 0.13, 0, FH - 0.08, 0.04, tc); k.box('wood', along + 0.06, 0.15, 0.13, 0, 0.08, 0.04, tc);
    for (let i = 0; i < n; i++) if (i !== doorIdx && i !== balIdx) {
      const x0 = -along / 2 + sp * i, x1 = x0 + sp; const ins = (sp - ww) / 2 - 0.12;
      if (ins > 0.25 && !F.shutters) for (const [a, b] of [[x0 + 0.07, x0 + 0.07 + ins], [x1 - 0.07, x1 - 0.07 - ins]]) k.beam('wood', V3(a, 0.15, 0.04), V3(b, 0.85, 0.04), 0.11, 0.1, tc);
      k.box('wood', sp - 0.1, 0.12, 0.12, (x0 + x1) / 2, 0.82, 0.04, tc);
    }
  }
  for (let i = 0; i < n; i++) {
    const x = xs[i];
    if (i === doorIdx) {
      doorUnit(k, x, { color: F.doorColor, fan: F.fan, step: false });
      k.box('stone', 1.9, 0.82, 0.42, x, -0.45 + 0.22 - 0.41, 0.36, { color: 0xd9d0c0 });
      k.colBox(x, -0.45 + 0.11 - 0.3, 0.37, 1.9, 0.82, 0.42, { walk: true });
      wallLantern(k, x + 1.0, 2.0, 0); if (r() < 0.8) flowerPot(k, x - 1.05, 0, 0.35, 0.9, r.int(0, 2));
      if (F.doorAwning) { k.push(0, 0, 0, 0); awning(k, x, 2.75, 1.8, 0.9, 0.35, F.awning); k.pop(); }
      k.spot('door', x, -0.45, 1.2, PI);
      continue;
    }
    if (i === balIdx) {
      const bw = Math.min(sp + 0.2, 2.2), bd = 1.0;
      k.box('wood', 0.95 + 0.2, 2.3, 0.1, x, 1.15, 0.03, { color: 0xf4efe4 });
      k.add('window', new THREE.PlaneGeometry(0.95, 2.15), { p: [x, 1.1, 0.085], uv: false });
      k.box('planks', bw, 0.14, bd, x, -0.02, bd / 2, { color: 0xb07a4a });
      for (const s of [-1, 1]) k.beam('wood', V3(x + s * (bw / 2 - 0.15), -0.7, 0.02), V3(x + s * (bw / 2 - 0.15), -0.08, bd - 0.1), 0.1, 0.1, { color: F.timber || 0x6b4226 });
      const rc = F.railColor;
      railing(k, V3(x - bw / 2 + 0.05, 0, bd - 0.05), V3(x + bw / 2 - 0.05, 0, bd - 0.05), 0.05, 0.85, { color: rc, turned: true, collide: false, gap: 0.2 });
      for (const s of [-1, 1]) railing(k, V3(x + s * (bw / 2 - 0.05), 0, 0.05), V3(x + s * (bw / 2 - 0.05), 0, bd - 0.05), 0.05, 0.85, { color: rc, turned: true, collide: false, gap: 0.2 });
      flowerPot(k, x - bw / 2 + 0.3, 0.05, 0.35, 0.8, 2); flowerBox(k, x, 0.45, bd - 0.02, bw - 0.3);
      continue;
    }
    if (!front && r() < 0.22) { if (r() < 0.5) k.box('paint', 0.5, 0.5, 0.04, x, FH * 0.6, 0.02, { color: 0x2f80c8, shade: (px, py) => (Math.floor((px + 1) * 10) + Math.floor((py + 1) * 10)) % 2 ? 0.75 : 1.1 }); continue; }
    windowUnit(k, x, 0.95, { w: ww, h: 1.3, shutters: F.shutters ? F.shut : null, flowers: (front || fi % 2 === 1) && F.flowers && r() < 0.85, arch: F.arch, trim: F.trim });
    if (front && f === 0 && F.winAwning && i !== doorIdx && r() < 0.6) awning(k, x, 2.75, 1.4, 0.8, 0.35, F.awning);
  }
}
function drawHouse(k, o = {}) {
  const seed = o.seed ?? 1; const r = rng(seed * 7919 + 13); k.r = rng(seed * 104729 + 7);
  const w = o.w ?? 6, d = o.d ?? 5; const floors = o.floors ?? (r() < 0.55 ? 2 : 1);
  const wall = o.wall ?? r.pick(WALL_COLORS); const roofC = o.roof ?? (r() < 0.12 ? r.pick(ROOF_COLORS.slice(5)) : r.pick(ROOF_COLORS.slice(0, 5)));
  const timbered = o.timber ?? r() < 0.5; const timberC = r.pick(TIMBER);
  const style = o.style ?? r.pick(['gable', 'gable', 'gable', 'hip', 'flat', 'flat']);
  const F = { FH: 3.0, shutters: r() < 0.8, shut: r.pick(SHUTTER_COLORS), flowers: r() < 0.75, arch: r() < 0.3, trim: r.pick([0xf4efe4, 0xf4efe4, 0xe8d6b0, 0x9fd3e8]), doorColor: r.pick(DOOR_COLORS), fan: r() < 0.5,
    railColor: r.pick([0xf4efe4, 0x2f7fc1, 0x6b4226, 0x3c9a5a]), awning: r.pick(AWNINGS), doorAwning: r() < 0.25, winAwning: r() < 0.3, balcony: floors > 1 && r() < 0.6 };
  const P = 0.45, FH = F.FH;
  foundation(k, w + 0.3, d + 0.3, P);
  let y = P, fw = w, fd = d, yaw = 0;
  for (let f = 0; f < floors; f++) {
    const jet = f > 0 && timbered ? 0.15 : 0; fw = w + jet * 2; fd = d + jet * 2; yaw = f > 0 ? (r() - 0.5) * 0.035 : 0;
    const timberHere = timbered && (f > 0 || floors === 1 || r() < 0.3);
    k.push(0, y, 0, yaw);
    k.box('plaster', fw, FH, fd, 0, FH / 2, 0, { color: f > 0 && r() < 0.2 ? r.pick(WALL_COLORS) : wall, shade: aoBottom(FH, 0.86) });
    if (f > 0) k.box('wood', fw + 0.12, 0.18, fd + 0.12, 0, 0.02, 0, { color: timberC });
    for (let fi = 0; fi < 4; fi++) {
      const along = fi % 2 === 0 ? fw : fd, half = fi % 2 === 0 ? fd / 2 : fw / 2; const ang = [0, PI / 2, PI, -PI / 2][fi];
      k.push(Math.sin(ang) * half, 0, Math.cos(ang) * half, ang);
      houseFace(k, r, { ...F, along, f, fi, timber: timberHere ? timberC : null });
      k.pop();
    }
    k.pop(); y += FH;
  }
  // roof
  let top;
  k.push(0, 0, 0, yaw);
  if (style === 'gable') top = gableRoof(k, fw, fd, y, { color: roofC, wall, timber: timbered ? timberC : null, fascia: F.trim, pitch: 0.5 + r() * 0.2, gableWindow: r() < 0.5 }).top;
  else if (style === 'hip') top = hipRoof(k, fw, fd, y, { color: roofC, pitch: 0.5 + r() * 0.15 }).top;
  else top = flatRoof(k, fw, fd, y, { wall, badgir: r() < 0.5, pergola: r() < 0.5, tank: r() < 0.5 }).top;
  if (style !== 'flat' && r() < 0.65) chimney(k, (r() < 0.5 ? -1 : 1) * (fw / 2 - 0.8), -fd * 0.18, y - 0.5, top + 0.5);
  k.pop();
  // laundry line from the side
  if (r() < 0.35) { const sx = r() < 0.5 ? -1 : 1; const ly = floors > 1 ? P + FH + 2.4 : P + 2.3; const a = V3(sx * (w / 2 + 0.05), ly, 0.6), b = V3(sx * (w / 2 + 3.2), 2.5, 0.9);
    k.box('metal', 0.3, 0.04, 0.04, a.x + sx * 0.1, a.y, a.z, { color: 0x333333 }); k.cyl('wood', 0.06, 0.08, 2.6, b.x, 1.3, b.z, { color: 0x7a5a3a }); k.colCyl(b.x, 0, b.z, 0.12, 2.6); laundry(k, a, b, 0.25); }
  // yard bits
  if (r() < 0.5) { const sx = r() < 0.5 ? -1 : 1; barrelAt(k, sx * (w / 2 + 0.55), 0, d / 2 - 0.3); k.colCyl(sx * (w / 2 + 0.55), 0, d / 2 - 0.3, 0.45, 1); }
  k.colBox(0, (P + floors * FH) / 2 - 0.3, 0, w + 0.3, P + floors * FH + 0.6, d + 0.3);
  k.spot('front', 0, 0, d / 2 + 2.0, PI);
  return { height: top };
}
export function house(o = {}) { const k = new Kit(o.seed ?? 1); const info = drawHouse(k, o); return k.finish({ height: info.height }); }

// ---------------------------------------------------------------- town props
const single = (seed, fn) => (...a) => { const k = new Kit(seed); const extra = fn(k, ...a) || {}; return k.finish(extra); };
function spokeWheel(k, x, y, z, R = 0.6, ry = PI / 2) {
  k.push(x, y, z, ry);
  k.add('wood', new THREE.TorusGeometry(R, 0.07, 5, 16), { color: 0x7a4a26 });
  k.add('metal', new THREE.TorusGeometry(R + 0.04, 0.03, 4, 16), { color: 0x3a3a3a });
  k.add('wood', new THREE.CylinderGeometry(0.12, 0.12, 0.2, 8), { r: [PI / 2, 0, 0], color: 0x5a3820 });
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.box('wood', 0.05, R, 0.05, Math.cos(a) * R / 2, Math.sin(a) * R / 2, 0, { r: [0, 0, a - PI / 2], color: 0x8a5a33 }); }
  k.pop();
}
function drawLampPost(k, h = 3.6) {
  const mc = { color: 0x2c3a44 };
  k.cyl('stone', 0.26, 0.32, 0.45, 0, 0.225, 0, { color: 0xd8d0c0, seg: 8 });
  k.add('metal', new THREE.CylinderGeometry(0.08, 0.12, h - 0.45, 8), { p: [0, 0.45 + (h - 0.45) / 2, 0], ...mc, shade: (x, y, z) => 0.8 + 0.2 * Math.abs(Math.sin(Math.atan2(z, x) * 4)) });
  for (const yy of [0.6, 1.3, h - 0.1]) k.add('metal', new THREE.TorusGeometry(0.12, 0.035, 5, 10), { p: [0, yy, 0], r: [PI / 2, 0, 0], ...mc });
  for (let i = 0; i < 4; i++) { k.push(0, 0, 0, i * PI / 2); k.add('metal', new THREE.TorusGeometry(0.16, 0.025, 4, 10, PI), { p: [0.16, h - 0.25, 0], r: [0, 0, PI / 2], ...mc }); k.pop(); }
  k.cyl('metal', 0.18, 0.12, 0.1, 0, h + 0.05, 0, { ...mc, seg: 6 });
  k.add('lamp', new THREE.CylinderGeometry(0.24, 0.17, 0.55, 6), { p: [0, h + 0.38, 0] });
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.box('metal', 0.03, 0.56, 0.03, Math.cos(a) * 0.22, h + 0.38, Math.sin(a) * 0.21, mc); }
  k.add('metal', new THREE.ConeGeometry(0.36, 0.34, 6), { p: [0, h + 0.82, 0], ...mc });
  k.sph('gold', 0.07, 0, h + 1.03, 0, { ws: 6, hs: 5 });
  k.light(0, h + 0.4, 0, 0xffc070, 1.2);
  k.colCyl(0, 0, 0, 0.3, h + 0.5);
}
export const lampPost = single(3, (k, o = {}) => drawLampPost(k, o.height ?? 3.6));

function drawWell(k) {
  const prof = [[0.78, 0], [1.08, 0], [1.1, 0.85], [1.18, 0.88], [1.18, 1.02], [0.74, 1.02], [0.74, 0.9], [0.78, 0.85], [0.78, 0]].map(([a, b]) => new THREE.Vector2(a, b));
  k.add('stone', new THREE.LatheGeometry(prof, 14), { color: 0xd6cfc2, uv: 0.7 });
  k.add('water', new THREE.CircleGeometry(0.78, 14), { p: [0, 0.55, 0], r: [-PI / 2, 0, 0], uv: false });
  for (const sx of [-1, 1]) { k.box('wood', 0.16, 2.3, 0.16, sx * 0.95, 1.15 + 0.6, 0, { color: 0x7a4a26, wonk: 0.04 }); }
  k.push(0, 2.75, 0, PI / 2); gableRoof(k, 1.6, 2.4, 0.0, { color: 0xc4532d, ov: 0.15, pitch: 0.65, wall: 0xc8a070, fascia: 0x6b4226 }); k.pop();
  k.add('wood', new THREE.CylinderGeometry(0.09, 0.09, 1.95, 8), { p: [0, 1.6, 0], r: [0, 0, PI / 2], color: 0x8a5a33 });
  k.box('wood', 0.06, 0.4, 0.06, 1.1, 1.45, 0, { color: 0x6b4226 }); k.box('wood', 0.25, 0.06, 0.06, 1.2, 1.28, 0, { color: 0x6b4226 });
  k.add('paint', new THREE.CylinderGeometry(0.1, 0.1, 0.12, 8), { p: [0, 1.6, 0], r: [0, 0, PI / 2], color: 0xc9a46a, shade: (x, y) => 0.85 + 0.15 * Math.sin(y * 60) });
  k.cyl('paint', 0.015, 0.015, 0.5, 0, 1.3, 0, { color: 0xc9a46a, seg: 4 });
  k.cyl('wood', 0.2, 0.16, 0.3, 0, 0.92, 0, { color: 0x9a6a3a, open: true }); k.add('metal', new THREE.TorusGeometry(0.2, 0.02, 4, 10), { p: [0, 1.05, 0], r: [PI / 2, 0, 0], color: 0x444444 });
  k.add('metal', new THREE.TorusGeometry(0.18, 0.012, 4, 10, PI), { p: [0, 1.05, 0], color: 0x444444 });
  flowerCluster(k, 0.9, 0.0, 0.9, 0.5, 0.4);
  k.colCyl(0, 0, 0, 1.2, 1.05);
}
export const well = single(5, (k) => drawWell(k));

function drawFountain(k) {
  const lathe = (pts, seg = 16) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg);
  k.add('stone', lathe([[2.5, 0], [2.85, 0], [2.85, 0.5], [2.95, 0.55], [2.95, 0.68], [2.5, 0.68], [2.5, 0.05]]), { color: 0xe3dccf, uv: 0.6 });
  k.add('stone', new THREE.CircleGeometry(2.5, 16), { p: [0, 0.04, 0], r: [-PI / 2, 0, 0], color: 0x6fb7c8 });
  k.add('water', new THREE.CircleGeometry(2.52, 18), { p: [0, 0.48, 0], r: [-PI / 2, 0, 0], uv: false });
  k.add('stone', lathe([[0.55, 0], [0.45, 0.3], [0.3, 0.5], [0.28, 1.2], [0.4, 1.35], [1.05, 1.5], [1.12, 1.62], [0.95, 1.6], [0.2, 1.5]]), { color: 0xeee8dc, uv: 0.9 });
  k.add('water', new THREE.CircleGeometry(0.98, 14), { p: [0, 1.58, 0], r: [-PI / 2, 0, 0], uv: false });
  k.add('stone', lathe([[0.18, 1.5], [0.15, 2.2], [0.5, 2.3], [0.56, 2.38], [0.45, 2.36], [0.1, 2.3]]), { color: 0xeee8dc, uv: 0.9 });
  // cute fish statue spouting water
  k.add('paint', new THREE.SphereGeometry(0.28, 10, 8), { p: [0, 2.62, 0], s: [0.8, 1.15, 0.7], r: [0.2, 0, 0], color: 0x5fc9b8 });
  k.add('paint', new THREE.ConeGeometry(0.22, 0.35, 6), { p: [0, 2.3, -0.12], r: [-0.6, 0, 0], s: [1, 1, 0.3], color: 0x4ab3a3 });
  for (const sx of [-1, 1]) { k.sph('paint', 0.07, sx * 0.17, 2.72, 0.12, { color: 0xffffff, ws: 6, hs: 5 }); k.sph('paint', 0.035, sx * 0.19, 2.73, 0.17, { color: 0x111111, ws: 5, hs: 4 }); }
  k.add('paint', new THREE.TorusGeometry(0.07, 0.03, 5, 8), { p: [0, 2.92, 0.04], r: [PI / 2 + 0.3, 0, 0], color: 0xff7f7f });
  // falling water curtains + jet
  k.add('fall', new THREE.CylinderGeometry(1.1, 1.25, 1.1, 18, 1, true), { p: [0, 1.05, 0], uv: false });
  k.add('fall', new THREE.CylinderGeometry(0.55, 0.62, 0.75, 12, 1, true), { p: [0, 1.95, 0], uv: false });
  k.add('fall', new THREE.CylinderGeometry(0.05, 0.1, 0.5, 6, 1, true), { p: [0, 3.15, 0.04], uv: false });
  k.add('fall', new THREE.SphereGeometry(0.22, 8, 4, 0, TAU, 0, PI / 2), { p: [0, 3.38, 0.04], s: [1, 0.6, 1], uv: false });
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.2; flowerCluster(k, Math.cos(a) * 3.3, 0, Math.sin(a) * 3.3, 0.45, 0.4, 4); }
  k.group.userData.water = k.M.water;
  k.colCyl(0, 0, 0, 2.95, 0.68);
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + PI / 4; k.spot('edge' + i, Math.cos(a) * 3.4, 0, Math.sin(a) * 3.4, Math.atan2(-Math.cos(a), -Math.sin(a))); }
}
export const fountain = single(7, (k) => drawFountain(k));

function drawBench(k, L = 1.8) {
  const ic = { color: 0x2c3a44 };
  for (const sx of [-1, 1]) {
    const x = sx * (L / 2 - 0.15);
    k.box('metal', 0.06, 0.45, 0.06, x, 0.225, 0.2, ic); k.box('metal', 0.06, 0.9, 0.06, x, 0.45, -0.22, { ...ic, r: [-0.12, 0, 0] });
    k.box('metal', 0.06, 0.06, 0.5, x, 0.43, 0, ic);
    k.add('metal', new THREE.TorusGeometry(0.1, 0.02, 4, 8, PI * 1.5), { p: [x, 0.2, 0.0], r: [0, PI / 2, 0], ...ic });
    k.add('metal', new THREE.TorusGeometry(0.12, 0.025, 4, 8, PI), { p: [x, 0.6, 0.2], r: [0, PI / 2, PI / 2], ...ic });
  }
  for (let i = 0; i < 4; i++) k.box('wood', L, 0.05, 0.11, 0, 0.47, 0.18 - i * 0.13, { color: 0xc8843e, jit: 0.05 });
  for (let i = 0; i < 3; i++) k.box('wood', L, 0.12, 0.04, 0, 0.62 + i * 0.16, -0.24 - i * 0.02, { color: 0xc8843e, jit: 0.05, r: [-0.12, 0, 0] });
  k.colBox(0, 0.25, -0.02, L, 0.5, 0.55);
  k.spot('seat', 0, 0, 0.3, 0);
}
export const bench = single(9, (k, o = {}) => drawBench(k, o.length ?? 1.8));

function drawCrateStack(k, seed) {
  const r = rng(seed * 31 + 3); const n0 = r.int(1, 3); let placed = [];
  for (let i = 0; i < n0; i++) { const s = r.range(0.75, 1.0); const x = (i - (n0 - 1) / 2) * 1.05, z = r.range(-0.1, 0.1), ry = r.range(-0.25, 0.25); crateAt(k, x, 0, z, s, ry); k.colBox(x, s / 2, z, s, s, s, { rot: ry }); placed.push([x, z, s]); }
  const n1 = r.int(0, n0); for (let i = 0; i < Math.min(n1, n0); i++) { const [bx, bz, bs] = placed[i]; const s = Math.min(bs, r.range(0.6, 0.85)); const ry = r.range(-0.4, 0.4); crateAt(k, bx + r.range(-0.1, 0.1), bs, bz, s, ry); k.colBox(bx, bs + s / 2, bz, s, s, s, { rot: ry }); if (i === 0 && r() < 0.5) sack(k, bx, bs + s, bz, 0xd8c08a, 0.8); }
  if (r() < 0.6) sack(k, (n0 / 2 + 0.3) * 1.05 * (r() < 0.5 ? -1 : 1), 0, 0.5, r.pick([0xd8c08a, 0xc8b07a, 0xe0cfa0]));
}
export function crateStack(seed = 1) { const k = new Kit(seed); drawCrateStack(k, seed); return k.finish(); }

function drawFence(k, len = 6, o = {}) {
  const r = k.r; const col = o.color ?? r.pick([0xfaf6ee, 0xfaf6ee, 0xbfe0f0, 0xf6e3c0]);
  const np = Math.max(2, Math.round(len / 1.8) + 1);
  for (let i = 0; i < np; i++) { const x = -len / 2 + len * i / (np - 1); k.box('paint', 0.13, 1.15, 0.13, x, 0.55, 0, { color: col, jit: 0.04, wonk: 0.05 }); k.add('paint', new THREE.ConeGeometry(0.11, 0.14, 4), { p: [x, 1.19, 0], r: [0, PI / 4, 0], color: col }); }
  for (const yy of [0.3, 0.78]) k.box('paint', len, 0.08, 0.05, 0, yy, -0.07, { color: col, jit: 0.03, shade: () => 0.85 });
  const n = Math.floor(len / 0.17);
  for (let i = 0; i < n; i++) { const x = -len / 2 + (i + 0.5) * len / n; const h = 0.85 + Math.sin(i * 0.6) * 0.04; k.box('paint', 0.09, h, 0.03, x, h / 2 + 0.06, -0.11, { color: col, jit: 0.05, wonk: 0.06 }); k.add('paint', new THREE.ConeGeometry(0.064, 0.1, 4), { p: [x, h + 0.11, -0.11], r: [0, PI / 4, 0], s: [1, 1, 0.33], color: col }); }
  if (o.collide !== false) k.colBox(0, 0.55, -0.05, len, 1.1, 0.2);
}
export const fence = (len = 6, o = {}) => { const k = new Kit(11); drawFence(k, len, o); return k.finish(); };

function signBoard(k, text, x, y, z, h, o = {}) { // board facing +z (and back), returns width
  const ch = 160; const cw = Math.min(2048, Math.max(384, Math.ceil((text.length * ch * 0.42 * 0.62 + 90) / 64) * 64));
  const w = h * cw / ch; const sm = signMat(text, { ...o, cw, ch });
  k.box('wood', w + 0.12, h + 0.12, o.thick ?? 0.1, x, y, z, { color: o.frame ?? 0x5a3820 });
  k.add(sm, new THREE.PlaneGeometry(w, h), { p: [x, y, z + (o.thick ?? 0.1) / 2 + 0.006] });
  if (o.back) k.add(sm, new THREE.PlaneGeometry(w, h), { p: [x, y, z - (o.thick ?? 0.1) / 2 - 0.006], r: [0, PI, 0] });
  return w;
}
function drawSignpost(k, texts = []) {
  const r = k.r; const H = 2.2 + texts.length * 0.45;
  k.cyl('wood', 0.09, 0.11, H, 0, H / 2, 0, { color: 0x7a4a26, seg: 8 });
  k.add('wood', new THREE.ConeGeometry(0.16, 0.25, 8), { p: [0, H + 0.12, 0], color: 0xc4532d });
  texts.forEach((t, i) => {
    const y = H - 0.35 - i * 0.5; const ry = (i % 2 ? 1 : -1) * (0.3 + r() * 0.6) + (i % 2 ? PI : 0);
    k.push(0, 0, 0, ry);
    const bh = 0.36; const ch = 160; const cw = Math.min(2048, Math.max(384, Math.ceil((t.length * ch * 0.42 * 0.62 + 90) / 64) * 64)); const w = bh * cw / ch;
    k.push(w / 2 + 0.1, 0, 0, 0); signBoard(k, t, 0, y, 0, bh, { back: true, thick: 0.06, bg: r.pick([0x6b4226, 0x2f6f8f, 0x7a2e22, 0x2e6b3f]) });
    k.add('wood', new THREE.CylinderGeometry(0.0, (bh + 0.12) / 2 / 0.87, 0.06, 3), { p: [w / 2 + 0.06 + 0.12, y, 0], r: [PI / 2, 0, -PI / 2], s: [1, 1, 1], color: 0x5a3820 });
    k.pop(); k.pop();
  });
  k.colCyl(0, 0, 0, 0.15, H);
}
export function signpost(texts = ['بندر']) { const k = new Kit(13); drawSignpost(k, texts); return k.finish(); }

function drawFlagPole(k, color = 0xd1442f, o = {}) {
  const H = o.height ?? 7;
  k.box('stone', 1.0, 0.3, 1.0, 0, 0.15, 0, { color: 0xd6cfc2 }); k.box('stone', 0.7, 0.3, 0.7, 0, 0.45, 0, { color: 0xe3dccf });
  k.cyl('paint', 0.06, 0.09, H, 0, H / 2 + 0.6, 0, { color: 0xf5f2ea, seg: 8 });
  k.sph('gold', 0.13, 0, H + 0.68, 0, { ws: 8, hs: 6 });
  k.cyl('paint', 0.008, 0.008, H - 1.0, 0.1, H / 2 + 0.3, 0, { color: 0xddddcc, seg: 3 });
  const hex = '#' + new THREE.Color(color).getHexString();
  const fm = mat('bldflag:' + hex + (o.design || 'anchor'), () => waveFlag(new THREE.MeshStandardMaterial({ map: flagTexture(o.design || 'anchor', hex, '#ffffff'), side: THREE.DoubleSide, roughness: 0.9 })));
  const fg = new THREE.PlaneGeometry(2.0, 1.3, 14, 4); fg.translate(1.0, 0, 0);
  const flag = new THREE.Mesh(fg, fm); flag.castShadow = true; k.attach(flag, 0.08, H - 0.15, 0); k.group.userData.flag = flag;
  k.colCyl(0, 0, 0, 0.55, 0.6); k.colCyl(0, 0.6, 0, 0.12, H);
}
export function flagPole(color = 0xd1442f, o = {}) { if (typeof color === 'object') { o = color; color = o.color ?? 0xd1442f; } const k = new Kit(15); drawFlagPole(k, color, o); return k.finish(); }

function drawCart(k) {
  const r = k.r;
  k.box('planks', 1.5, 0.12, 2.3, 0, 0.75, 0, { color: 0xc8904e });
  for (const sx of [-1, 1]) k.box('planks', 0.08, 0.45, 2.3, sx * 0.75, 1.0, 0, { color: 0x3c9a5a, jit: 0.05 });
  for (const sz of [-1, 1]) k.box('planks', 1.5, 0.45, 0.08, 0, 1.0, sz * 1.15, { color: 0x3c9a5a, jit: 0.05 });
  for (const sx of [-1, 1]) spokeWheel(k, sx * 0.92, 0.62, -0.2, 0.6);
  k.add('metal', new THREE.CylinderGeometry(0.05, 0.05, 2.0, 6), { p: [0, 0.62, -0.2], r: [0, 0, PI / 2], color: 0x333333 });
  for (const sx of [-1, 1]) { k.beam('wood', V3(sx * 0.45, 0.78, 1.0), V3(sx * 0.4, 0.45, 2.6), 0.08, 0.08, { color: 0x7a4a26 }); }
  k.box('wood', 0.9, 0.06, 0.06, 0, 0.47, 2.55, { color: 0x7a4a26 }); k.box('wood', 0.08, 0.45, 0.08, 0, 0.22, 2.3, { color: 0x7a4a26 });
  for (let i = 0; i < 7; i++) k.add('straw', lumpGeo(0.35, i + 3, 1, 0.25), { p: [r.range(-0.4, 0.4), 1.0 + r() * 0.25, r.range(-0.8, 0.8)], s: [1, 0.7, 1], color: 0xf2d27a, jit: 0.05 });
  sack(k, 0.2, 1.15, -0.6, 0xd8c08a, 0.8); crateAt(k, -0.25, 0.81, 0.55, 0.55, 0.2);
  k.ico('gloss', 0.12, 0.3, 1.3, 0.5, { color: 0xff9f1c, detail: 1 }); k.ico('gloss', 0.12, 0.45, 1.25, 0.3, { color: 0xe63946, detail: 1 });
  k.colBox(0, 0.65, 0.3, 1.9, 1.3, 3.0);
}
export const cart = single(17, (k) => drawCart(k));

function drawBarrelGroup(k, seed) {
  const r = rng(seed * 17 + 5); const n = r.int(2, 5); const cols = [0xb87a48, 0xa86a3a, 0xc88a52, 0x8a5a33];
  const pos = [[0, 0], [0.9, 0.1], [0.4, 0.85], [-0.6, 0.7], [-0.85, -0.2]];
  for (let i = 0; i < n; i++) { const [x, z] = pos[i]; if (i === 3 && r() < 0.5) { barrelAt(k, x, 0.42, z, { rz: PI / 2, ry: r() * PI, color: r.pick(cols) }); k.colBox(x, 0.42, z, 1.0, 0.85, 0.9); continue; } barrelAt(k, x, 0, z, { ry: r() * 3, color: r.pick(cols) }); k.colCyl(x, 0, z, 0.45, 1.0); }
  if (n >= 3 && r() < 0.6) { barrelAt(k, 0.45, 1.0, 0.3, { ry: 1, color: r.pick(cols), s: 0.9 }); }
  if (r() < 0.5) coil(k, -0.2, 1.0, 0.0, 0.25);
}
export function barrelGroup(seed = 1) { const k = new Kit(seed); drawBarrelGroup(k, seed); return k.finish(); }

function drawStairs(k, o = {}) {
  const width = o.width ?? 3, height = o.height ?? 2, run = o.run ?? 4; const N = Math.max(1, Math.ceil(height / 0.3 - 1e-6)); const rise = height / N, tread = run / N;
  for (let i = 0; i < N; i++) {
    const top = (i + 1) * rise, z0 = i * tread; const d = run - z0 + 0.3; const h = top + 0.4;
    k.box('stone', width, h, d, 0, top - h / 2, z0 + d / 2, { color: 0xe0d8ca, jit: 0.03, uv: 0.5 });
    k.box('stone', width + 0.02, 0.07, 0.12, 0, top - 0.03, z0 + 0.02, { color: 0xf0e9dc });
    k.colBox(0, top - h / 2, z0 + d / 2, width, h, d, { walk: true });
  }
  for (const sx of [-1, 1]) { // cheek walls following the slope
    for (let i = 0; i < N; i++) { const top = (i + 1) * rise + 0.55, z0 = i * tread; const h = top + 0.4; k.box('stone', 0.4, h, tread + 0.01, sx * (width / 2 + 0.2), top - h / 2, z0 + tread / 2, { color: 0xd6cdbc, uv: 0.5 }); k.colBox(sx * (width / 2 + 0.2), top - h / 2, z0 + tread / 2, 0.4, h, tread); }
    k.beam('stone', V3(sx * (width / 2 + 0.2), rise + 0.6, 0), V3(sx * (width / 2 + 0.2), height + 0.6, run), 0.5, 0.12, { color: 0xf0e9dc, ext: 0.2 });
    flowerPot(k, sx * (width / 2 + 0.75), 0, 0.2, 1.0, 2);
  }
  k.spot('bottom', 0, 0, -0.8, 0); k.spot('top', 0, height, run + 0.5, PI);
}
export const stairs = (o = {}) => { const k = new Kit(19); drawStairs(k, o); return k.finish(); };

function drawStoneWall(k, len = 6, h = 1.2) {
  const r = k.r;
  k.box('stone', len, h + 0.4, 0.6, 0, (h - 0.4) / 2, 0, { color: 0xd6cdbc, uv: 0.5 });
  const n = Math.ceil(len / 0.55);
  for (let i = 0; i < n; i++) k.add('stone', lumpGeo(0.32, i + 7, 0, 0.2), { p: [-len / 2 + (i + 0.5) * len / n, h + 0.08, 0], s: [1, 0.5, 1.05], color: 0xe6dfd2, jit: 0.05, uv: 0.8 });
  for (let i = 0; i < Math.ceil(len / 2.5); i++) { const x = r.range(-len / 2 + 0.4, len / 2 - 0.4); k.add('leaf', lumpGeo(0.28, i + 3, 0, 0.4), { p: [x, h + 0.05, r.pick([-0.3, 0.3])], s: [1.3, 0.5, 0.6], color: r.pick(LEAF) }); if (r() < 0.6) flowerCluster(k, x, h + 0.1, 0, 0.5, 0.4, 3); }
  k.colBox(0, (h + 0.2) / 2 - 0.05, 0, len, h + 0.3, 0.65);
}
export const stoneWall = (len = 6, h = 1.2) => { const k = new Kit(21); drawStoneWall(k, len, h); return k.finish(); };

function drawBridge(k, len = 8, o = {}) {
  const W = o.width ?? 2.4, arc = Math.max(0.45, len * 0.1); const Y = (z) => arc * (1 - Math.pow(2 * z / len, 2));
  const n = Math.ceil(len / 0.3);
  for (let i = 0; i < n; i++) { const z0 = -len / 2 + i * len / n, z1 = z0 + len / n; const a = V3(0, Y(z0), z0), b = V3(0, Y(z1), z1); k.beam('planks', V3(0, a.y + 0.06, z0), V3(0, b.y + 0.06, z1), W, 0.1, { color: 0xc89058, jit: 0.07, ext: -0.03, uv: 0.5 }); }
  for (const sx of [-1, 1]) {
    const pts = []; for (let i = 0; i <= 12; i++) { const z = -len / 2 + i * len / 12; pts.push(V3(sx * (W / 2 - 0.15), Y(z) - 0.12, z)); }
    k.tube('wood', new THREE.CatmullRomCurve3(pts), 0.12, { seg: 16, color: 0x7a4a26 });
    const np = Math.max(2, Math.round(len / 1.3) + 1); const rail = [];
    for (let i = 0; i < np; i++) { const z = -len / 2 + 0.15 + (len - 0.3) * i / (np - 1); const y = Y(z); k.box('wood', 0.12, 1.0, 0.12, sx * (W / 2 + 0.02), y + 0.5, z, { color: 0x7a4a26, wonk: 0.04 }); k.sph('wood', 0.09, sx * (W / 2 + 0.02), y + 1.03, z, { color: 0x8a5a33, ws: 6, hs: 4 }); rail.push(V3(sx * (W / 2 + 0.02), y + 0.95, z)); }
    for (let i = 0; i < rail.length - 1; i++) { k.beam('wood', rail[i], rail[i + 1], 0.08, 0.08, { color: 0x9a6a3a }); const m = rail[i].clone().lerp(rail[i + 1], 0.5); k.tube('paint', ropeCurve(V3(rail[i].x, rail[i].y - 0.45, rail[i].z), V3(rail[i + 1].x, rail[i + 1].y - 0.45, rail[i + 1].z), 0.12), 0.025, { color: 0xc9a46a }); void m; }
  }
  for (const sz of [-1, 1]) { k.box('stone', W + 1.2, 1.6, 1.0, 0, -0.75, sz * (len / 2 + 0.35), { color: 0xd6cdbc, uv: 0.5 }); for (const sx of [-1, 1]) { k.box('stone', 0.5, 0.9, 0.5, sx * (W / 2 + 0.35), 0.45, sz * (len / 2 + 0.35), { color: 0xe0d8ca }); k.colBox(sx * (W / 2 + 0.35), 0.45, sz * (len / 2 + 0.35), 0.5, 0.9, 0.5); } }
  const segs = Math.ceil(len / 0.8);
  for (let i = 0; i < segs; i++) { const z0 = -len / 2 + i * len / segs, z1 = z0 + len / segs; const top = Math.max(Y(z0), Y(z1)) + 0.1; k.colBox(0, top - 0.25, (z0 + z1) / 2, W, 0.5, len / segs + 0.02, { walk: true }); for (const sx of [-1, 1]) k.colBox(sx * (W / 2 + 0.02), top + 0.5, (z0 + z1) / 2, 0.15, 1.0, len / segs); }
  k.spot('top', 0, arc + 0.1, 0, 0);
}
export const bridge = (len = 8, o = {}) => { const k = new Kit(23); drawBridge(k, len, o); return k.finish(); };

// ---------------------------------------------------------------- market stalls
const FRUIT = { orange: 0xff9f1c, apple: 0xe63946, lemon: 0xffe14d, green: 0x8bd346, pome: 0xc81d25, plum: 0x7b2d8e, peach: 0xffb07a };
function fruitPile(k, x, y, z, color, rad = 0.09, nx = 4, nz = 3, mix = null) {
  const r = k.r; const d = rad * 2.02;
  for (let l = 0; nx - l > 0 && nz - l > 0; l++) for (let i = 0; i < nx - l; i++) for (let j = 0; j < nz - l; j++) {
    const px = x + (i - (nx - l - 1) / 2) * d, pz = z + (j - (nz - l - 1) / 2) * d, py = y + rad + l * rad * 1.45;
    const c = mix ? r.pick(mix) : color; k.ico('gloss', rad * (0.95 + r() * 0.1), px, py, pz, { color: c, jit: 0.06, detail: 1 });
    if (c === FRUIT.pome && r() < 0.5) k.add('paint', new THREE.ConeGeometry(rad * 0.3, rad * 0.4, 5), { p: [px, py + rad, pz], color: 0x8a1018 });
    if ((c === FRUIT.apple || c === FRUIT.green) && r() < 0.4) k.box('paint', 0.012, rad * 0.5, 0.012, px, py + rad, pz, { color: 0x5a3820 });
  }
}
function tray(k, x, y, z, w, d, c = 0xb07a48) { k.box('wood', w, 0.08, d, x, y + 0.04, z, { color: c }); for (const s of [-1, 1]) { k.box('wood', w, 0.12, 0.04, x, y + 0.08, z + s * d / 2, { color: c }); k.box('wood', 0.04, 0.12, d, x + s * w / 2, y + 0.08, z, { color: c }); } }
function fishGeo(k, x, y, z, ry, len, col) {
  k.push(x, y, z, ry);
  k.add('gloss', new THREE.SphereGeometry(len / 2, 10, 7), { s: [1, 0.36, 0.22], color: col, cfn: (px, py) => (py > 0.02 ? _c.set(col).multiplyScalar(0.7) : _c.set(col).lerp(new THREE.Color(0xffffff), py < -0.02 ? 0.5 : 0.1)) });
  k.add('gloss', new THREE.ConeGeometry(len * 0.17, len * 0.28, 4), { p: [-len * 0.6, 0, 0], r: [0, 0, PI / 2], s: [1, 1, 0.25], color: col });
  k.sph('paint', len * 0.05, len * 0.36, len * 0.04, len * 0.08, { color: 0xffffff, ws: 6, hs: 4 }); k.sph('paint', len * 0.028, len * 0.38, len * 0.045, len * 0.11, { color: 0x111111, ws: 5, hs: 4 });
  k.pop();
}
function hangingCloth(k, x, y, z, w, h, c1, c2, ry = 0) { k.add('cloth', new THREE.PlaneGeometry(w, h, 1, 6), { p: [x, y - h / 2, z], r: [0, ry, 0], color: c1, cfn: c2 ? stripesY(6 / h, c1, c2) : null, uv: false }); }
function vase(k, x, y, z, h, r0, c1, c2, neck = 0.5) { k.add('gloss', potGeo(h, r0, neck), { p: [x, y, z], color: c1, cfn: c2 ? ((px, py) => (Math.floor(py / h * 7) % 3 === 1 ? _c.set(c2) : _c.set(c1))) : null }); }
function spiceMound(k, x, y, z, rad, col) { k.add('paint', new THREE.ConeGeometry(rad, rad * 0.8, 10), { p: [x, y + rad * 0.4, z], color: col, jit: 0.04, shade: (px, py) => 0.9 + 0.2 * (py / rad) }); }
const STALL_SIGNS = { fruit: 'میوه‌ی تازه', fish: 'ماهی تازه', fabric: 'پارچه', pottery: 'سفال', spice: 'ادویه', general: 'بازار' };
function drawStall(k, kind = 'fruit', o = {}) {
  const r = k.r; const cols = o.cols ?? AWNINGS[{ fruit: 0, fish: 1, fabric: 4, pottery: 5, spice: 3 }[kind] ?? 2]; const W = o.width ?? 3.2; const hw = W / 2;
  // counter (front face at z=+0.5)
  k.box('planks', W + 0.1, 0.1, 1.05, 0, 1.0, 0, { color: 0xd9a066 });
  for (let i = 0; i < 8; i++) k.box('paint', (W - 0.08) / 8, 0.9, 0.06, -hw + 0.04 + (W - 0.08) / 8 * (i + 0.5), 0.5, 0.47, { color: cols[i % 2], shade: (px, py) => 0.85 + 0.15 * (py + 0.45) });
  k.box('wood', W + 0.06, 0.12, 0.1, 0, 0.92, 0.5, { color: 0x6b4226 }); k.box('wood', W + 0.06, 0.12, 0.1, 0, 0.08, 0.5, { color: 0x6b4226 });
  for (const sx of [-1, 1]) { k.box('planks', 0.06, 0.95, 1.0, sx * (hw - 0.03), 0.5, 0, { color: 0xc8904e }); }
  for (const sx of [-1, 1]) { k.box('wood', 0.12, 2.65, 0.12, sx * (hw + 0.05), 1.32, 0.62, { color: 0x7a4a26, wonk: 0.03 }); k.box('wood', 0.12, 3.05, 0.12, sx * (hw + 0.05), 1.52, -1.45, { color: 0x7a4a26, wonk: 0.03 }); k.box('wood', 0.1, 0.1, 2.15, sx * (hw + 0.05), 2.72, -0.4, { color: 0x6b4226, r: [0.18, 0, 0] }); }
  k.push(0, 3.08, -1.6, 0); awning(k, 0, 0, W + 0.4, 2.75, 0.5, cols, false); k.pop();
  k.box('wood', W + 0.3, 0.08, 0.08, 0, 2.5, 0.95, { color: 0x6b4226 });
  signBoard(k, STALL_SIGNS[kind] || STALL_SIGNS.general, 0, 0.58, 0.53, 0.32, { thick: 0.04, bg: 0x5a3a22 });
  lanternGeo(k, hw - 0.3, 2.45, 0.95, 0.8);
  const T = 1.05; // counter top
  if (kind === 'fruit') {
    tray(k, -1.0, T, 0.05, 0.9, 0.75); fruitPile(k, -1.0, T + 0.06, 0.05, FRUIT.orange, 0.1, 4, 3);
    tray(k, 0.0, T, 0.05, 0.9, 0.75); fruitPile(k, 0.0, T + 0.06, 0.05, FRUIT.apple, 0.1, 4, 3, [FRUIT.apple, FRUIT.apple, FRUIT.green]);
    tray(k, 1.0, T, 0.05, 0.9, 0.75); fruitPile(k, 1.0, T + 0.06, 0.05, FRUIT.lemon, 0.09, 4, 3, [FRUIT.lemon, FRUIT.pome, FRUIT.pome]);
    k.add('gloss', new THREE.SphereGeometry(0.32, 12, 9), { p: [-hw + 0.5, 0.3, 1.05], s: [1.25, 0.9, 1], color: 0x3e8e3a, cfn: (px, py, pz) => (Math.floor(Math.atan2(pz, px) * 3) % 2 ? _c.set(0x2a6e2a) : _c.set(0x5aa84a)) });
    k.add('gloss', new THREE.SphereGeometry(0.3, 12, 6, 0, TAU, 0, PI / 2), { p: [-hw + 1.15, 0.02, 1.2], r: [PI / 2 - 0.3, 0.4, 0], color: 0xff4d5a });
    crateAt(k, hw - 0.4, 0, 1.0, 0.55, 0.3); fruitPile(k, hw - 0.4, 0.55, 1.0, FRUIT.peach, 0.08, 3, 3);
    for (let i = 0; i < 3; i++) { const bx = -0.8 + i * 0.8; for (let j = 0; j < 4; j++) k.add('gloss', new THREE.TorusGeometry(0.16, 0.035, 5, 8, 1.6), { p: [bx + j * 0.05 - 0.07, 2.05, 0.75 + j * 0.02], r: [0, 0.3 * j, 1.6], color: 0xffd93b }); k.cyl('paint', 0.01, 0.01, 0.4, bx, 2.3, 0.75, { color: 0x5a3820, seg: 3 }); }
  } else if (kind === 'fish') {
    k.add('gloss', lumpGeo(1, 4, 1, 0.12), { p: [0, T + 0.06, 0.02], s: [hw - 0.12, 0.09, 0.42], color: 0xe6f6ff });
    const fc = [0x9fb8c8, 0xff8a80, 0x7fb2e8, 0xf3c14e, 0x9fb8c8];
    for (let i = 0; i < 9; i++) fishGeo(k, -hw + 0.4 + (i % 5) * 0.6, T + 0.16, -0.2 + Math.floor(i / 5) * 0.4, 0.5 + (i % 2) * 0.3, 0.45 + r() * 0.15, r.pick(fc));
    k.sph('gloss', 0.12, 0.9, T + 0.2, 0.25, { color: 0xe8452f, s: [1.2, 0.6, 1] }); for (const s of [-1, 1]) k.sph('gloss', 0.06, 0.9 + s * 0.18, T + 0.2, 0.38, { color: 0xe8452f });
    for (let i = 0; i < 4; i++) k.add('paint', new THREE.CylinderGeometry(0.05, 0.05, 0.015, 8), { p: [-0.6 + i * 0.35, T + 0.17, 0.33], r: [0.3, 0, 0], color: 0xfff176 });
    k.box('wood', W, 0.05, 0.05, 0, 2.3, 0.75, { color: 0x6b4226 });
    for (let i = 0; i < 5; i++) { const fx = -hw + 0.4 + i * 0.6; k.cyl('metal', 0.008, 0.008, 0.25, fx, 2.17, 0.75, { color: 0x555555, seg: 3 }); k.push(fx, 1.82, 0.75, 0); k.add('gloss', new THREE.SphereGeometry(0.22, 8, 6), { r: [0, 0, PI / 2], s: [1, 0.36, 0.22], color: r.pick(fc) }); k.add('gloss', new THREE.ConeGeometry(0.08, 0.14, 4), { p: [0, -0.26, 0], r: [PI, 0, 0], s: [1, 1, 0.3], color: r.pick(fc) }); k.pop(); }
    barrelAt(k, hw + 0.4, 0, 0.9, { color: 0x6a8aa8, s: 0.8 }); k.add('gloss', lumpGeo(0.3, 2, 0, 0.2), { p: [hw + 0.4, 0.82, 0.9], s: [1, 0.4, 1], color: 0xe6f6ff });
  } else if (kind === 'fabric') {
    const cc = [0xe74c3c, 0x2f80c8, 0xf1c40f, 0x27ae60, 0x8e44ad, 0xff8fb1, 0x16a2b0, 0xf39c12];
    let n = 0; for (let l = 0; l < 3; l++) for (let i = 0; i < 6 - l * 2; i++) { const c = cc[n++ % cc.length]; k.add('cloth', new THREE.CylinderGeometry(0.11, 0.11, 0.85, 10), { p: [-hw + 0.45 + l * 0.22 + i * 0.235, T + 0.11 + l * 0.19, 0], r: [PI / 2, 0, 0], color: c, cfn: n % 3 === 0 ? ((px, py) => (Math.floor((py + 1) * 8) % 2 ? _c.set(c) : _c.set(0xffffff))) : null }); }
    for (let i = 0; i < 4; i++) { const c = cc[(i * 3) % cc.length]; k.box('cloth', 0.5, 0.06, 0.4, 0.55 + (i % 2) * 0.05, T + 0.03 + i * 0.065, 0.1, { color: c }); }
    k.box('wood', W, 0.05, 0.05, 0, 2.35, 0.85, { color: 0x6b4226 });
    for (let i = 0; i < 5; i++) hangingCloth(k, -hw + 0.35 + i * 0.62, 2.33, 0.86, 0.55, 0.9 + r() * 0.4, cc[i * 2 % 8], r() < 0.5 ? 0xfff5e1 : null, (r() - 0.5) * 0.2);
    for (let i = 0; i < 3; i++) k.add('cloth', new THREE.CylinderGeometry(0.12, 0.12, 1.6, 10), { p: [hw + 0.35 + (i % 2) * 0.2, 0.8, 0.4 + i * 0.25], r: [0.1, 0, (i - 1) * 0.12], color: cc[i + 4], cfn: (px, py) => (Math.floor((py + 1) * 5) % 2 ? _c.set(cc[i + 4]) : _c.set(0xfff0d0)) });
  } else if (kind === 'pottery') {
    const glaze = [[0x2f80c8, 0xffffff], [0x16a2b0, 0xf6e7c1], [0xc8643a, 0xf6e7c1], [0xe9e2d0, 0x2f80c8], [0x3c9a5a, 0xffffff]];
    for (let i = 0; i < 6; i++) { const [a, b] = glaze[i % glaze.length]; vase(k, -hw + 0.35 + i * 0.5, T, (i % 2) * 0.2 - 0.1, 0.35 + (i % 3) * 0.12, 0.13 + (i % 2) * 0.04, a, b, 0.45 + (i % 3) * 0.15); }
    for (let i = 0; i < 4; i++) k.add('gloss', new THREE.CylinderGeometry(0.2, 0.14, 0.03, 12), { p: [-0.9 + i * 0.6, T + 0.22, -0.35], r: [-1.2, 0, 0], color: glaze[i][0], cfn: (px, py, pz) => (Math.hypot(px, pz) < 0.12 ? _c.set(glaze[i][1]) : _c.set(glaze[i][0])) });
    for (let i = 0; i < 3; i++) vase(k, -0.9 + i * 0.9, 0, 1.0 + (i % 2) * 0.15, 0.8 + (i % 2) * 0.2, 0.26, 0xc8643a, i === 1 ? 0xf6e7c1 : null, 0.4);
    k.box('wood', W - 0.2, 0.05, 0.3, 0, 1.75, -1.3, { color: 0x8a5a33 }); for (let i = 0; i < 5; i++) vase(k, -hw + 0.45 + i * 0.55, 1.78, -1.3, 0.3, 0.1, glaze[(i + 2) % 5][0], glaze[(i + 2) % 5][1]);
  } else if (kind === 'spice') {
    const sp = [0xc0392b, 0xf1c40f, 0x7cb342, 0x8d5524, 0xff7f11, 0xd35400];
    for (let i = 0; i < 5; i++) { k.add('gloss', new THREE.SphereGeometry(0.17, 10, 6, 0, TAU, PI / 2, PI / 2), { p: [-hw + 0.45 + i * 0.58, T + 0.17, 0.05], color: 0xc8643a }); spiceMound(k, -hw + 0.45 + i * 0.58, T + 0.13, 0.05, 0.15, sp[i]); }
    for (let i = 0; i < 4; i++) { const x = -1.2 + i * 0.8; k.add('cloth', new THREE.CylinderGeometry(0.3, 0.27, 0.55, 10, 1, true), { p: [x, 0.28, 1.0], color: 0xd8c08a, jit: 0.04 }); k.add('cloth', new THREE.TorusGeometry(0.3, 0.06, 5, 12), { p: [x, 0.55, 1.0], r: [PI / 2, 0, 0], color: 0xc8b07a }); spiceMound(k, x, 0.45, 1.0, 0.28, sp[(i + 2) % 6]); }
    for (let i = 0; i < 3; i++) { const hx = -1.0 + i * 1.0; k.cyl('paint', 0.01, 0.01, 0.7, hx, 2.1, 0.8, { color: 0x6b4226, seg: 3 }); for (let j = 0; j < 7; j++) k.add('gloss', new THREE.ConeGeometry(0.035, 0.16, 5), { p: [hx + (j % 2 ? 0.04 : -0.04), 2.35 - j * 0.09, 0.8], r: [PI + (j % 2 ? 0.4 : -0.4), 0, 0], color: i === 1 ? 0xf6f0e0 : 0xd81e1e }); }
  }
  k.colBox(0, 0.53, 0, W + 0.1, 1.06, 1.06);
  for (const sx of [-1, 1]) k.colCyl(sx * (hw + 0.05), 0, -1.45, 0.12, 3);
  if (kind === 'fish' || kind === 'fabric') k.colCyl(hw + 0.4, 0, 0.9, 0.42, 1);
  if (kind === 'pottery') k.colBox(0, 0.5, 1.1, 2.4, 1.0, 0.6); if (kind === 'spice') k.colBox(0, 0.3, 1.0, 3.0, 0.6, 0.7);
  k.spot('vendor', 0, 0, -0.95, 0); k.spot('customer', 0, 0, kind === 'spice' || kind === 'pottery' ? 1.9 : 1.3, PI);
}
export function stall(kind = 'fruit', o = {}) { const k = new Kit(25); drawStall(k, kind, o); return k.finish(); }

// ---------------------------------------------------------------- market square
function orangeTree(k, x, z) {
  k.add('stone', new THREE.CylinderGeometry(1.25, 1.35, 0.55, 12), { p: [x, 0.27, z], color: 0xe0d8ca, uv: 0.6 }); k.add('paint', new THREE.CircleGeometry(1.15, 12), { p: [x, 0.56, z], r: [-PI / 2, 0, 0], color: 0x6a4a2a });
  k.add('wood', new THREE.CylinderGeometry(0.14, 0.24, 2.2, 7), { p: [x, 1.6, z], r: [0.05, 0, 0.08], color: 0x8a6040 });
  for (const [dx, dy, dz, s] of [[0, 3.1, 0, 1.25], [0.7, 2.7, 0.3, 0.85], [-0.6, 2.8, -0.3, 0.9], [0.1, 2.6, -0.7, 0.8]]) k.add('leaf', lumpGeo(s, dx * 7 + 3, 1, 0.2), { p: [x + dx, dy, z + dz], color: k.r.pick(LEAF), jit: 0.06 });
  for (let i = 0; i < 14; i++) { const a = k.r() * TAU, e = k.r() * 1.2; k.ico('gloss', 0.1, x + Math.cos(a) * 1.05, 2.4 + e, z + Math.sin(a) * 1.05, { color: FRUIT.orange, detail: 1 }); }
  k.colCyl(x, 0, z, 1.35, 0.6);
}
function drawMarket(k) {
  const r = k.r; const PW = 22, PD = 18;
  k.box('stone', PW, 0.2, PD, 0, -0.05, 0, { color: 0xe6d8c0, uv: 0.45 });
  for (const s of [-1, 1]) { k.box('stone', PW + 0.4, 0.14, 0.4, 0, 0.0, s * (PD / 2 + 0.1), { color: 0xcfc4b0 }); k.box('stone', 0.4, 0.14, PD, s * (PW / 2 + 0.1), 0.0, 0, { color: 0xcfc4b0 }); }
  k.colBox(0, -0.1, 0, PW + 0.8, 0.25, PD + 0.8, { walk: true });
  const Y = 0.05;
  const stalls = [['fruit', 0, -6, 0, 'shopkeeper'], ['fish', -8, -1.5, PI / 2, 'vendor1'], ['pottery', -8, 4.5, PI / 2], ['fabric', 8, -1.5, -PI / 2], ['spice', 8, 4.5, -PI / 2, 'vendor2']];
  for (const [kind, x, z, ry, spot] of stalls) {
    k.push(x, Y, z, ry); drawStall(k, kind, kind === 'fruit' ? { width: 3.8 } : {});
    if (spot) { k.spot(spot, 0, 0, -0.95, 0); if (spot === 'shopkeeper') k.spot('counter', 0, 0, 1.25, PI); }
    k.pop();
  }
  delete k.spots.vendor; delete k.spots.customer;
  // back wall shelves behind main stall + goods
  k.push(0, Y, -6, 0);
  crateAt(k, -2.7, 0, -0.9, 0.7, 0.2); crateAt(k, -2.6, 0.7, -0.9, 0.55, -0.3); fruitPile(k, -2.6, 1.25, -0.9, FRUIT.green, 0.07, 3, 3); k.colBox(-2.7, 0.62, -0.9, 0.8, 1.25, 0.8);
  barrelAt(k, 2.6, 0, -0.9, { color: 0xc88a52 }); k.colCyl(2.6, 0, -0.9, 0.45, 1);
  k.pop();
  // lantern strings & bunting
  hangLanterns(k, V3(-6.3, 3.3, -1.5), V3(6.3, 3.3, -1.5), 0.6, 5);
  hangLanterns(k, V3(-6.3, 3.3, 4.5), V3(6.3, 3.3, 4.5), 0.6, 5);
  for (const sx of [-1, 1]) { k.cyl('wood', 0.1, 0.13, 4.6, sx * 10.2, 2.3, 8.2, { color: 0x7a4a26 }); k.sph('gold', 0.14, sx * 10.2, 4.65, 8.2); k.colCyl(sx * 10.2, 0, 8.2, 0.16, 4.6); bunting(k, V3(sx * 10.2, 4.4, 8.2), V3(sx * 2.0, 3.2, -4.9), 0.7); }
  bunting(k, V3(-10.2, 4.3, 8.2), V3(10.2, 4.3, 8.2), 0.9);
  // center: orange tree in a planter, crates, sacks, a cart, baskets
  orangeTree(k, 0, 1.8);
  k.push(-4.2, Y, 7.0, 0.5); drawCart(k); k.pop();
  k.push(4.5, Y, 7.3, -0.2); drawCrateStack(k, 5); k.pop();
  for (const [x, z, c] of [[-3, -3.2, 0xd8c08a], [-2.4, -3.6, 0xc8b07a], [3.2, -3.4, 0xe0cfa0]]) { sack(k, x, Y, z, c); k.colCyl(x, 0, z, 0.32, 0.8); }
  for (const [x, z] of [[2.6, 3.0], [-2.8, 4.2]]) { k.add('straw', new THREE.CylinderGeometry(0.35, 0.28, 0.35, 10, 1, true), { p: [x, Y + 0.17, z], color: 0xe8c878 }); fruitPile(k, x, Y + 0.12, z, 0, 0.09, 3, 3, [FRUIT.orange, FRUIT.lemon, FRUIT.apple]); k.colCyl(x, 0, z, 0.36, 0.5); }
  k.light(0, 2.6, -1.5, 0xffb050, 1.2); k.light(0, 2.6, 4.5, 0xffb050, 1.2);
  k.lights = k.lights.filter((l, i, a) => a.findIndex((m) => Math.hypot(m.x - l.x, m.z - l.z) < 3) === i);
  k.spot('center', 0, Y, 4.2, PI);
}
export function market() { const k = new Kit(27); drawMarket(k); return k.finish(); }

// ---------------------------------------------------------------- furniture bits (shared with interiors)
export function chairGeo(k, x, y, z, ry, col = 0x9a6234) {
  k.push(x, y, z, ry);
  k.box('wood', 0.46, 0.06, 0.44, 0, 0.47, 0, { color: col, jit: 0.05 });
  for (const [lx, lz] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) k.box('wood', 0.05, 0.47, 0.05, lx, 0.235, lz, { color: col });
  for (const lx of [-0.19, 0.19]) k.box('wood', 0.05, 0.55, 0.05, lx, 0.77, -0.19, { color: col });
  k.box('wood', 0.44, 0.16, 0.04, 0, 0.95, -0.19, { color: col }); k.box('wood', 0.44, 0.06, 0.04, 0, 0.72, -0.19, { color: col });
  k.pop();
}
export function stoolGeo(k, x, y, z, h = 0.5, col = 0x9a6234) { k.cyl('wood', 0.2, 0.18, 0.07, x, y + h, z, { color: col, seg: 10 }); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; k.beam('wood', V3(x + Math.cos(a) * 0.1, y + h, z + Math.sin(a) * 0.1), V3(x + Math.cos(a) * 0.2, y, z + Math.sin(a) * 0.2), 0.04, 0.04, { color: col }); } }
export function mugGeo(k, x, y, z, col = 0xc8843e) { k.cyl('wood', 0.06, 0.055, 0.14, x, y + 0.07, z, { color: col, seg: 8 }); k.cyl('paint', 0.055, 0.055, 0.02, x, y + 0.135, z, { color: 0xfff6e0, seg: 8 }); k.add('metal', new THREE.TorusGeometry(0.04, 0.012, 4, 8, PI), { p: [x + 0.06, y + 0.07, z], r: [0, 0, -PI / 2], color: 0x555555 }); }
export function roundTableGeo(k, x, y, z, rad = 0.6, col = 0xb87a48) {
  k.add('planks', new THREE.CylinderGeometry(rad, rad, 0.07, 14), { p: [x, y + 0.76, z], color: col, uv: 0.8 });
  k.cyl('wood', 0.07, 0.09, 0.72, x, y + 0.38, z, { color: 0x6b4226, seg: 8 });
  k.add('wood', new THREE.CylinderGeometry(0.32, 0.36, 0.06, 10), { p: [x, y + 0.03, z], color: 0x6b4226 });
}
export function anchorGeo(k, x, y, z, s = 1, ry = 0, rz = 0, col = 0x3a3d44, m = 'metal') {
  k.push(x, y, z, ry);
  const R = [0, 0, rz]; const c = { color: col };
  const P = (px, py) => [Math.cos(rz) * px - Math.sin(rz) * py, Math.sin(rz) * px + Math.cos(rz) * py, 0];
  k.add(m, new THREE.CylinderGeometry(0.07 * s, 0.08 * s, 1.6 * s, 8), { p: P(0, 0.8 * s), r: R, ...c });
  k.add(m, new THREE.TorusGeometry(0.15 * s, 0.04 * s, 6, 12), { p: P(0, 1.72 * s), r: R, ...c });
  k.add('wood', new THREE.CylinderGeometry(0.05 * s, 0.05 * s, 0.95 * s, 6), { p: P(0, 1.35 * s), r: [0, 0, rz + PI / 2], color: 0x6b4226 });
  k.add(m, new THREE.TorusGeometry(0.55 * s, 0.07 * s, 6, 14, PI), { p: P(0, 0.55 * s), r: [0, 0, rz + PI], ...c });
  for (const sd of [-1, 1]) k.add(m, new THREE.ConeGeometry(0.16 * s, 0.3 * s, 4), { p: P(sd * 0.55 * s, 0.62 * s), r: [0, 0, rz - sd * 0.5], ...c });
  k.pop();
}
function cannonGeo(k, x, y, z, ry, s = 1) {
  k.push(x, y, z, ry);
  const pts = [[0, -0.1], [0.22, -0.1], [0.24, 0], [0.21, 0.2], [0.17, 1.25], [0.21, 1.3], [0.21, 1.42], [0.11, 1.43], [0.1, 0.5]].map(([a, b]) => new THREE.Vector2(a * s, b * s));
  k.add('metal', new THREE.LatheGeometry(pts, 12), { p: [0, 0.62 * s, -0.4 * s], r: [PI / 2 - 0.12, 0, 0], color: 0x2b2d31 });
  k.sph('metal', 0.1 * s, 0, 0.6 * s, -0.55 * s, { color: 0x2b2d31 });
  k.box('wood', 0.62 * s, 0.32 * s, 1.0 * s, 0, 0.38 * s, -0.15 * s, { color: 0x8a4a24 });
  for (const sx of [-1, 1]) for (const sz of [-0.5, 0.25]) k.add('wood', new THREE.CylinderGeometry(0.17 * s, 0.17 * s, 0.09 * s, 10), { p: [sx * 0.34 * s, 0.17 * s, sz * s], r: [0, 0, PI / 2], color: 0x5a3418 });
  k.pop();
}
function cannonballs(k, x, y, z, R = 0.13) { for (let l = 0; l < 3; l++) for (let i = 0; i < 3 - l; i++) for (let j = 0; j < 3 - l; j++) k.sph('metal', R, x + (i - (2 - l) / 2) * R * 2, y + R + l * R * 1.45, z + (j - (2 - l) / 2) * R * 2, { color: 0x2b2d31, ws: 8, hs: 6 }); }
export function shipWheelGeo(k, x, y, z, R = 0.7, ry = 0, col = 0x8a4a24) {
  k.push(x, y, z, ry);
  k.add('wood', new THREE.TorusGeometry(R, 0.07 * R / 0.7, 6, 20), { color: col });
  k.add('wood', new THREE.TorusGeometry(R * 0.35, 0.05, 5, 12), { color: col });
  k.add('gold', new THREE.CylinderGeometry(0.13, 0.13, 0.16, 10), { r: [PI / 2, 0, 0] });
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.add('wood', new THREE.CylinderGeometry(0.035, 0.045, R * 1.1, 6), { p: [Math.cos(a) * R * 0.55, Math.sin(a) * R * 0.55, 0], r: [0, 0, a - PI / 2], color: col }); k.add('wood', new THREE.CylinderGeometry(0.05, 0.035, R * 0.36, 6), { p: [Math.cos(a) * R * 1.17, Math.sin(a) * R * 1.17, 0], r: [0, 0, a - PI / 2], color: col }); k.sph('wood', 0.055, Math.cos(a) * R * 1.36, Math.sin(a) * R * 1.36, 0, { color: col, ws: 6, hs: 4 }); }
  k.pop();
}
function lifeRing(k, x, y, z, ry = 0) { k.push(x, y, z, ry); k.add('paint', new THREE.TorusGeometry(0.38, 0.11, 8, 16), { color: 0xffffff, cfn: (px, py) => (Math.floor((Math.atan2(py, px) + PI) / (PI / 4)) % 2 ? _c.set(0xe53935) : _c.set(0xffffff)) }); k.pop(); }

// ---------------------------------------------------------------- tavern «کافه‌ی لنگر طلایی»
function drawTavern(k) {
  const r = k.r; const W = 12, D = 9, P = 0.35, F1 = 3.6, F2 = 3.2; const wall1 = 0xf7d9a8, wall2 = 0xf6e3c0, timber = 0x5a3820, shut = 0x2f7fc1;
  foundation(k, W + 0.3, D + 0.3, P);
  k.box('plaster', W, F1, D, 0, P + F1 / 2, 0, { color: wall1, shade: aoBottom(F1, 0.86) });
  k.box('stone', W + 0.08, 1.0, D + 0.08, 0, P + 0.5, 0, { color: 0xd8c8b0, uv: 0.5 });
  const y2 = P + F1;
  k.push(0, y2, 0, 0.012);
  k.box('plaster', W + 0.3, F2, D + 0.3, 0, F2 / 2, 0, { color: wall2, shade: aoBottom(F2, 0.88) });
  k.box('wood', W + 0.45, 0.2, D + 0.45, 0, 0.02, 0, { color: timber });
  for (let fi = 0; fi < 4; fi++) {
    const along = (fi % 2 ? D : W) + 0.3, half = (fi % 2 ? W : D) / 2 + 0.15, ang = [0, PI / 2, PI, -PI / 2][fi];
    k.push(Math.sin(ang) * half, 0, Math.cos(ang) * half, ang);
    const n = fi % 2 ? 3 : 4; const sp = along / n;
    for (let i = 0; i <= n; i++) k.box('wood', 0.16, F2, 0.12, clamp(-along / 2 + i * sp, -along / 2 + 0.08, along / 2 - 0.08), F2 / 2, 0.04, { color: timber, wonk: 0.03 });
    k.box('wood', along, 0.15, 0.12, 0, F2 - 0.08, 0.04, { color: timber });
    for (let i = 0; i < n; i++) {
      const x = -along / 2 + (i + 0.5) * sp;
      if (fi === 2 && i % 2) continue;
      windowUnit(k, x, 0.9, { w: 0.9, h: 1.35, shutters: shut, flowers: fi === 0 || fi === 1, trim: 0xf4efe4 });
      if (fi !== 0) for (const sd of [-1, 1]) k.beam('wood', V3(x + sd * sp * 0.48, 0.15, 0.04), V3(x + sd * sp * 0.48 - sd * 0.5, 0.8, 0.04), 0.1, 0.1, { color: timber });
    }
    k.pop();
  }
  k.pop();
  const y3 = y2 + F2;
  const roof = gableRoof(k, W + 0.3, D + 0.3, y3, { color: 0xc4532d, wall: wall2, timber, fascia: 0xf4efe4, pitch: 0.62, gableWindow: true });
  // dormer on the front slope
  k.push(-2.5, y3 + 0.6, 2.0, 0);
  k.box('plaster', 1.6, 1.5, 1.6, 0, 0.75, 0, { color: wall2 }); windowUnitAt(k, 0, 0.3, 0.8, 0.7, 0.8);
  gableRoof(k, 1.6, 1.6, 1.5, { color: 0xc4532d, ov: 0.2, pitch: 0.7, wall: wall2 }); k.pop();
  // chimney (outside the right gable)
  k.box('stone', 1.1, roof.top + 1.0, 1.0, W / 2 + 0.55, (roof.top + 1.0) / 2, -1.5, { color: 0xd8c8b4, uv: 0.5 }); chimney(k, W / 2 + 0.55, -1.5, roof.top - 1, roof.top + 1.3, 0xd8c8b4);
  k.colBox(W / 2 + 0.55, (roof.top + 1) / 2, -1.5, 1.1, roof.top + 1, 1.0);
  k.spot('chimney', W / 2 + 0.55, roof.top + 1.6, -1.5, 0);
  // ground floor front: big pub windows + double door
  k.push(0, P, D / 2, 0);
  doorUnit(k, 0, { w: 1.8, h: 2.5, double: true, color: 0x2e6b3f, fan: true, step: false });
  for (const x of [-3.4, 3.4]) { windowUnit(k, x, 0.85, { w: 1.7, h: 1.7, arch: true, trim: 0x6b4226, flowers: true }); }
  for (const x of [-5.4, 5.4]) { k.box('wood', 0.2, 2.4, 0.12, x, 1.4, 0.05, { color: timber }); }
  wallLantern(k, -1.45, 2.4, 0); wallLantern(k, 1.45, 2.4, 0);
  k.pop();
  // side + back ground windows
  for (const [ang, xs] of [[PI / 2, [-2, 2]], [-PI / 2, [-2, 2]], [PI, [-3.5, 3.5]]]) { const half = ang === PI ? D / 2 : W / 2; k.push(Math.sin(ang) * half, P, Math.cos(ang) * half, ang); for (const x of xs) windowUnit(k, x, 1.1, { w: 1.1, h: 1.3, shutters: shut, trim: 0xf4efe4 }); k.pop(); }
  k.push(0, P, -D / 2, PI); doorUnit(k, 0, { w: 1.1, h: 2.2, color: 0x6b4226, step: false }); k.pop();
  // veranda
  const VZ0 = D / 2, VZ1 = D / 2 + 3.6, VY = P;
  k.box('planks', W + 0.2, 0.14, VZ1 - VZ0, 0, VY - 0.07, (VZ0 + VZ1) / 2, { color: 0xc8904e, uv: 0.45 });
  k.box('wood', W + 0.2, 0.6, 0.12, 0, VY - 0.4, VZ1, { color: 0x6b4226 }); for (const sx of [-1, 1]) k.box('wood', 0.12, 0.6, VZ1 - VZ0, sx * (W / 2 + 0.1), VY - 0.4, (VZ0 + VZ1) / 2, { color: 0x6b4226 });
  k.colBox(0, (VY - 0.6) / 2, (VZ0 + VZ1) / 2, W + 0.2, VY + 0.6, VZ1 - VZ0, { walk: true });
  k.box('planks', 2.6, 0.18, 0.45, 0, 0.09, VZ1 + 0.28, { color: 0xb07a40 }); k.colBox(0, 0.09 - 0.2, VZ1 + 0.28, 2.6, 0.58, 0.46, { walk: true });
  const postsX = [-W / 2, -2.2, 2.2, W / 2]; const roofY0 = y2 - 0.1, roofY1 = 3.05;
  for (const x of postsX) { const px = clamp(x, -W / 2 + 0.1, W / 2 - 0.1); k.box('wood', 0.2, roofY1 - VY, 0.2, px, VY + (roofY1 - VY) / 2, VZ1 - 0.15, { color: 0x7a4a26 }); k.colCyl(px, VY, VZ1 - 0.15, 0.16, roofY1 - VY);
    for (const sd of [-1, 1]) if (Math.abs(px + sd * 0.5) < W / 2) k.beam('wood', V3(px, roofY1 - 0.15, VZ1 - 0.15), V3(px + sd * 0.55, roofY1 - 0.7, VZ1 - 0.15), 0.1, 0.1, { color: 0x7a4a26 }); }
  k.box('wood', W + 0.2, 0.2, 0.2, 0, roofY1 - 0.05, VZ1 - 0.15, { color: 0x6b4226 });
  { const dz = VZ1 + 0.4 - VZ0, dy = roofY0 - roofY1; const ang = Math.atan2(dy, dz); const L = Math.hypot(dy, dz);
    k.box('roof', W + 0.6, 0.16, L, 0, (roofY0 + roofY1) / 2 + 0.12, (VZ0 + VZ1 + 0.4) / 2, { r: [ang, 0, 0], color: 0xc4532d }); }
  railing(k, V3(-W / 2 + 0.05, 0, VZ1 - 0.15), V3(-1.4, 0, VZ1 - 0.15), VY, 0.9, { color: 0xf4efe4, turned: true });
  railing(k, V3(1.4, 0, VZ1 - 0.15), V3(W / 2 - 0.05, 0, VZ1 - 0.15), VY, 0.9, { color: 0xf4efe4, turned: true });
  for (const sx of [-1, 1]) railing(k, V3(sx * (W / 2 - 0.05), 0, VZ0 + 0.1), V3(sx * (W / 2 - 0.05), 0, VZ1 - 0.15), VY, 0.9, { color: 0xf4efe4, turned: true });
  for (const x of [-3.9, 0, 3.9]) lanternGeo(k, x, roofY1 - 0.15, VZ1 - 0.15, 0.85, x !== 0);
  // sign + golden anchor on the veranda roof
  k.push(0, 0, VZ1 + 0.1, 0);
  const sw = signBoard(k, 'کافه‌ی لنگر طلایی', 0, roofY1 + 0.95, 0, 1.15, { bg: 0x1f4f7a, fg: '#ffd75e', thick: 0.14, frame: 0x5a3820 });
  for (const sx of [-1, 1]) k.box('wood', 0.12, 0.9, 0.12, sx * (sw / 2 - 0.2), roofY1 + 0.1, -0.1, { color: 0x5a3820 });
  anchorGeo(k, sw / 2 + 0.7, roofY1 + 0.05, 0.05, 0.85, 0, -0.2, 0xffc83a, 'gold');
  anchorGeo(k, -sw / 2 - 0.7, roofY1 + 0.05, 0.05, 0.85, 0, 0.2, 0xffc83a, 'gold');
  k.pop();
  // veranda furniture
  const tables = [[-4.1, 6.6], [4.1, 6.6], [-4.6, 5.0], [4.6, 5.0]];
  tables.forEach(([x, z], i) => {
    roundTableGeo(k, x, VY, z, 0.55); k.colCyl(x, VY, z, 0.55, 0.8);
    mugGeo(k, x + 0.15, VY + 0.8, z + 0.1); if (i % 2) mugGeo(k, x - 0.2, VY + 0.8, z - 0.1, 0x8aa8c8); lanternGeo(k, x, VY + 1.15, z, 0.4, false);
    for (const a of [0.6, 2.6, 4.4]) { const cx = x + Math.cos(a) * 0.85, cz = z + Math.sin(a) * 0.85; chairGeo(k, cx, VY, cz, Math.atan2(x - cx, z - cz)); }
    k.spot('table' + (i + 1), x + Math.cos(0.6) * 0.85, VY, z + Math.sin(0.6) * 0.85, Math.atan2(-Math.cos(0.6), -Math.sin(0.6)));
  });
  bunting(k, V3(-W / 2, roofY1 - 0.2, VZ1 - 0.1), V3(-2.2, roofY1 - 0.2, VZ1 - 0.1), 0.35); bunting(k, V3(2.2, roofY1 - 0.2, VZ1 - 0.1), V3(W / 2, roofY1 - 0.2, VZ1 - 0.1), 0.35);
  flowerPot(k, -1.3, VY, VZ0 + 0.4, 1.1, 1); flowerPot(k, 1.3, VY, VZ0 + 0.4, 1.1, 1);
  // barrels & crates at the sides
  k.push(-W / 2 - 1.2, 0, 2.5, 0); drawBarrelGroup(k, 3); k.pop();
  k.push(W / 2 + 1.3, 0, 3.0, 0.3); drawCrateStack(k, 2); k.pop();
  k.colBox(0, (y3 + 0.6) / 2 - 0.3, 0, W + 0.5, y3 + 0.6, D + 0.5);
  k.door(0, VY, VZ0 + 1.1, PI, 'tavern', 'ورود به کافه');
  k.spot('door', 0, VY, VZ0 + 1.1, PI); k.spot('front', 0, 0, VZ1 + 2.2, PI);
}
function windowUnitAt(k, x, y, w, h, z = 0) { k.push(0, 0, z, 0); windowUnit(k, x, y, { w, h, trim: 0xf4efe4 }); k.pop(); }
export function tavern() { const k = new Kit(29); drawTavern(k); return k.finish(); }

// ---------------------------------------------------------------- captain's house «خانه‌ی ناخدا بهرام»
function telescopeGeo(k, x, y, z, ry, pitch = 0.35) {
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; k.beam('wood', V3(x, y + 1.1, z), V3(x + Math.cos(a) * 0.4, y, z + Math.sin(a) * 0.4), 0.04, 0.04, { color: 0x6b4226 }); }
  k.push(x, y + 1.15, z, ry);
  const g = (r0, r1, len, zz, m = 'gold', c) => k.add(m, new THREE.CylinderGeometry(r1, r0, len, 10), { p: [0, Math.sin(pitch) * zz, Math.cos(pitch) * zz], r: [PI / 2 - pitch, 0, 0], color: c });
  g(0.09, 0.08, 0.7, -0.05, 'paint', 0x1f3c78); g(0.075, 0.07, 0.5, 0.5); g(0.06, 0.055, 0.35, 0.88, 'paint', 0x1f3c78); g(0.11, 0.1, 0.08, 0.3);
  k.pop();
}
function drawCaptainHouse(k) {
  const W = 9, D = 7, P = 0.5, FH = 3.0; const wall = 0xbcd8ec, trim = 0xfaf6ee, shut = 0x1f3c78, roofC = 0xb84a32;
  foundation(k, W + 0.3, D + 0.3, P, 0xd0c8b8);
  for (let f = 0; f < 2; f++) {
    k.push(0, P + f * FH, 0, f ? -0.015 : 0);
    k.box('plaster', W, FH, D, 0, FH / 2, 0, { color: f ? 0xc8e0f0 : wall, shade: aoBottom(FH, 0.86) });
    k.box('wood', W + 0.1, 0.14, D + 0.1, 0, 0.0, 0, { color: trim });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('wood', 0.18, FH, 0.18, sx * W / 2, FH / 2, sz * D / 2, { color: trim });
    // sides & back
    for (const [ang, xs] of [[PI / 2, [-1.6, 1.6]], [-PI / 2, [-1.6, 1.6]], [PI, [-2.5, 2.5]]]) { const half = Math.abs(Math.sin(ang)) > 0.5 ? W / 2 : D / 2; k.push(Math.sin(ang) * half, 0, Math.cos(ang) * half, ang); for (const x of xs) windowUnit(k, x, 0.95, { w: 0.9, h: 1.3, shutters: shut, trim, flowers: ang !== PI }); k.pop(); }
    k.pop();
  }
  // front (ground): door + windows + wheel + life ring
  k.push(0, P, D / 2, 0);
  doorUnit(k, 0, { w: 1.25, h: 2.3, color: 0x9a2a2a, fan: true, step: false, frame: trim });
  roundWindow(k, 0, 1.75, 0.18);
  windowUnit(k, -2.9, 0.95, { w: 1.0, h: 1.35, shutters: shut, trim, flowers: true });
  shipWheelGeo(k, 2.9, 1.75, 0.12, 0.62);
  lifeRing(k, -1.45, 1.55, 0.1);
  wallLantern(k, 1.15, 2.1, 0);
  k.pop();
  // upper front: balcony doors + portholes
  k.push(0, P + FH, D / 2, 0);
  for (const x of [-0.65, 0.65]) { k.box('wood', 1.05, 2.35, 0.1, x, 1.2, 0.03, { color: trim }); k.add('window', new THREE.PlaneGeometry(0.85, 2.15), { p: [x, 1.15, 0.085], uv: false }); }
  roundWindow(k, -3.0, 1.6, 0.42); roundWindow(k, 3.0, 1.6, 0.42);
  k.pop();
  // roof: hip with a lookout cupola & weather vane
  const y3 = P + 2 * FH;
  k.push(0, 0, 0, -0.015);
  hipRoof(k, W + 0.2, D + 0.2, y3, { color: roofC, pitch: 0.6, finial: 0xc9a14a });
  const rt = y3 + (D + 0.2) / 2 * Math.tan(0.6);
  chimney(k, -2.6, -1.2, y3, rt + 0.3, 0xd8c8b4);
  // weather vane: little ship
  k.cyl('metal', 0.025, 0.025, 1.2, 0, rt + 0.5, 0, { color: 0x333333, seg: 4 });
  k.box('paint', 0.5, 0.12, 0.08, 0, rt + 0.9, 0, { color: 0x2b2d31 }); k.add('paint', triPrism(0.4, 0.4, 0.03), { p: [0.02, rt + 0.96, 0], color: 0x2b2d31 });
  k.pop();
  // porch + balcony above it
  const PZ0 = D / 2, PZ1 = D / 2 + 2.4, PX = 3.8, BY = P + FH;
  k.box('planks', PX * 2, 0.14, PZ1 - PZ0, 0, P - 0.07, (PZ0 + PZ1) / 2, { color: 0xc8904e, uv: 0.45 });
  k.box('wood', PX * 2, 0.7, 0.1, 0, P - 0.45, PZ1, { color: trim });
  k.colBox(0, (P - 0.6) / 2, (PZ0 + PZ1) / 2, PX * 2, P + 0.6, PZ1 - PZ0, { walk: true });
  for (let i = 0; i < 2; i++) { const top = 0.25 * (i + 1); k.box('stone', 1.8, top + 0.3, 0.42, 0, (top - 0.3) / 2, PZ1 + 0.21 + (1 - i) * 0.42, { color: 0xd9d0c0 }); k.colBox(0, (top - 0.3) / 2, PZ1 + 0.21 + (1 - i) * 0.42, 1.8, top + 0.3, 0.42, { walk: true }); }
  for (const x of [-PX + 0.1, -1.1, 1.1, PX - 0.1]) { k.cyl('wood', 0.11, 0.13, BY - P, x, P + (BY - P) / 2, PZ1 - 0.15, { color: trim, seg: 8 }); k.colCyl(x, P, PZ1 - 0.15, 0.15, BY - P); }
  k.box('planks', PX * 2 + 0.2, 0.18, PZ1 - PZ0 + 0.1, 0, BY + 0.0, (PZ0 + PZ1) / 2, { color: 0xb07a4a });
  k.box('wood', PX * 2 + 0.25, 0.22, 0.12, 0, BY - 0.05, PZ1 + 0.02, { color: trim });
  railing(k, V3(-PX + 0.05, 0, PZ1 - 0.05), V3(PX - 0.05, 0, PZ1 - 0.05), BY + 0.08, 0.9, { color: trim, turned: true, collide: true });
  for (const sx of [-1, 1]) railing(k, V3(sx * (PX - 0.05), 0, PZ0 + 0.05), V3(sx * (PX - 0.05), 0, PZ1 - 0.05), BY + 0.08, 0.9, { color: trim, turned: true });
  railing(k, V3(-PX + 0.05, 0, PZ1 - 0.15), V3(-1.0, 0, PZ1 - 0.15), P, 0.8, { color: trim, gap: 0.22 });
  railing(k, V3(1.0, 0, PZ1 - 0.15), V3(PX - 0.05, 0, PZ1 - 0.15), P, 0.8, { color: trim, gap: 0.22 });
  telescopeGeo(k, 2.4, BY + 0.09, PZ0 + 1.3, 0.5);
  flowerPot(k, -2.9, BY + 0.09, PZ0 + 0.5, 1, 2); flowerPot(k, -PX + 0.5, P, PZ0 + 0.45, 1, 1);
  // rocking chair
  k.push(-2.4, P, PZ0 + 1.2, 0.5); chairGeo(k, 0, 0, 0, 0, 0x8a4a24); for (const sx of [-1, 1]) k.add('wood', new THREE.TorusGeometry(1.0, 0.03, 4, 12, 0.7), { p: [sx * 0.2, 0.95, 0], r: [0, PI / 2, PI / 2 + 1.22], color: 0x6b4226 }); k.pop();
  // yard: anchor, cannon, fence with gate arch + sign
  anchorGeo(k, -4.3, 0.0, D / 2 + 3.3, 1.3, 0.4, 0.25); k.add('rock', lumpGeo(0.5, 3, 1, 0.3), { p: [-4.9, 0.2, D / 2 + 3.5], s: [1, 0.6, 1], color: 0xb0aaa0 }); k.colCyl(-4.5, 0, D / 2 + 3.4, 0.9, 1.8);
  coil(k, -3.5, 0, D / 2 + 4.1, 0.4);
  cannonGeo(k, 4.2, 0, D / 2 + 3.4, 0.6); cannonballs(k, 3.2, 0, D / 2 + 4.0); k.colBox(4.2, 0.5, D / 2 + 3.4, 1.0, 1.0, 1.6, { rot: 0.6 });
  const FZ = D / 2 + 5.3;
  for (const [x0, x1] of [[-6, -1.2], [1.2, 6]]) { k.push((x0 + x1) / 2, 0, FZ, 0); drawFence(k, x1 - x0, { color: 0xfaf6ee }); k.pop(); }
  for (const sx of [-1, 1]) { k.push(sx * 6, 0, FZ - 2.6, PI / 2); drawFence(k, 5.2, { color: 0xfaf6ee }); k.pop(); }
  for (const sx of [-1, 1]) { k.box('wood', 0.2, 3.0, 0.2, sx * 1.25, 1.5, FZ, { color: 0x6b4226 }); k.colCyl(sx * 1.25, 0, FZ, 0.16, 3); k.sph('gold', 0.12, sx * 1.25, 3.08, FZ); }
  k.push(0, 0, FZ, 0); signBoard(k, 'خانه‌ی ناخدا بهرام', 0, 2.55, 0, 0.5, { back: true, bg: 0x1f3c78, fg: '#ffe9b0', thick: 0.08 }); k.pop();
  k.add('wood', new THREE.TorusGeometry(1.35, 0.07, 5, 16, PI), { p: [0, 2.6, FZ], color: 0x6b4226 });
  k.cyl('paint', 0.008, 0.008, 0.3, -0.9, 2.95, FZ, { color: 0x333333, seg: 3 }); k.cyl('paint', 0.008, 0.008, 0.3, 0.9, 2.95, FZ, { color: 0x333333, seg: 3 });
  // path stones from gate to porch
  for (let i = 0; i < 5; i++) k.add('stone', new THREE.CylinderGeometry(0.42, 0.45, 0.06, 8), { p: [(i % 2 ? 0.15 : -0.15), 0.02, PZ1 + 1.3 + i * 0.75], color: 0xd9d0c0, uv: 0.8 });
  flowerCluster(k, -2.8, 0, D / 2 + 4.6, 1.4, 0.6, 5); flowerCluster(k, 2.2, 0, D / 2 + 4.8, 1.2, 0.5, 5);
  k.colBox(0, (y3 + 0.6) / 2 - 0.3, 0, W + 0.4, y3 + 0.6, D + 0.4);
  k.door(0, P, PZ0 + 0.9, PI, 'captain', 'ورود به خانه‌ی ناخدا');
  k.spot('door', 0, P, PZ0 + 0.9, PI); k.spot('porch', -2.4, P, PZ0 + 1.2, 0.5); k.spot('balcony', 1.6, BY + 0.09, PZ0 + 1.0, 0.5); k.spot('yard', 0, 0, D / 2 + 3.8, PI); k.spot('gate', 0, 0, FZ + 1.2, PI);
}
export function captainHouse() { const k = new Kit(31); drawCaptainHouse(k); return k.finish(); }

// ---------------------------------------------------------------- museum «موزه‌ی گنج‌ها»
function bannerMat(kind, bg) {
  return mat('bldbanner:' + kind + bg, () => {
    const t = ctex('banner:' + kind + bg, 128, 256, (c, w, h) => {
      c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = '#e8b830'; c.fillRect(0, 0, w, 10); c.fillRect(0, 0, 10, h); c.fillRect(w - 10, 0, 10, h);
      c.beginPath(); c.moveTo(0, h - 40); c.lineTo(w / 2, h); c.lineTo(w, h - 40); c.lineTo(w, h); c.lineTo(0, h); c.fillStyle = '#000'; c.globalCompositeOperation = 'destination-out'; c.fill(); c.globalCompositeOperation = 'source-over';
      c.strokeStyle = '#e8b830'; c.lineWidth = 8; c.beginPath(); c.moveTo(4, h - 44); c.lineTo(w / 2, h - 6); c.lineTo(w - 4, h - 44); c.stroke();
      drawEmblem(c, kind, w / 2, h * 0.42, 70, '#ffd75e', '#3a2a10');
    }, { repeat: false });
    return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 });
  });
}
function columnGeo(k, x, y, z, h, rad = 0.38, col = 0xf3ead8) {
  k.add('stone', new THREE.BoxGeometry(rad * 2.6, 0.25, rad * 2.6), { p: [x, y + 0.125, z], color: col, uv: 0.8 });
  k.add('paint', new THREE.CylinderGeometry(rad * 1.15, rad * 1.2, 0.2, 14), { p: [x, y + 0.35, z], color: col });
  k.add('paint', new THREE.CylinderGeometry(rad * 0.92, rad, h - 0.9, 16), { p: [x, y + 0.45 + (h - 0.9) / 2, z], color: col, shade: (px, py, pz) => 0.82 + 0.18 * Math.abs(Math.sin(Math.atan2(pz, px) * 8)) });
  k.add('paint', new THREE.CylinderGeometry(rad * 1.25, rad * 0.95, 0.25, 14), { p: [x, y + h - 0.32, z], color: col });
  k.add('stone', new THREE.BoxGeometry(rad * 2.8, 0.2, rad * 2.8), { p: [x, y + h - 0.1, z], color: col, uv: 0.8 });
  for (const s of [-1, 1]) k.add('paint', new THREE.TorusGeometry(0.12, 0.05, 5, 10), { p: [x + s * rad * 1.15, y + h - 0.35, z + rad * 0.9], color: col });
}
function drawMuseum(k) {
  const marble = 0xf3ead8, M2 = 0xe8dcc4; const PY = 1.2;
  // podium & stairs
  k.box('stone', 16, PY + 0.5, 11.5, 0, (PY - 0.5) / 2, -1.25, { color: 0xe0d6c4, uv: 0.45 });
  k.box('stone', 16.2, 0.14, 11.7, 0, PY - 0.04, -1.25, { color: 0xf3ecdf });
  k.colBox(0, (PY - 0.5) / 2, -1.25, 16, PY + 0.5, 11.5, { walk: true });
  const N = 6, sr = PY / N, tread = 0.48;
  for (let i = 0; i < N; i++) { const top = (i + 1) * sr; const z0 = 4.5 + (N - 1 - i) * tread; const d = (N - i) * tread; k.box('stone', 9.5, top + 0.3, d, 0, (top - 0.3) / 2, 4.5 + d / 2 - 0.0 + (N - 1 - i) * 0, { color: i % 2 ? 0xf3ecdf : 0xe8dfcf, uv: 0.45 }); k.colBox(0, (top - 0.3) / 2, 4.5 + d / 2, 9.5, top + 0.3, d, { walk: true }); void z0; }
  for (const sx of [-1, 1]) { k.box('stone', 0.6, PY + 0.6, N * tread + 0.1, sx * 5.05, (PY + 0.6) / 2 - 0.3 + 0.3, 4.5 + N * tread / 2, { color: 0xe0d6c4 }); k.colBox(sx * 5.05, (PY + 0.6) / 2, 4.5 + N * tread / 2, 0.6, PY + 0.6, N * tread); k.push(sx * 5.05, PY + 0.6, 4.5 + N * tread - 0.4, 0); flowerPot(k, 0, 0, 0, 1.4, 2); k.pop(); }
  // main hall
  const HZ0 = -6.5, HZ1 = 1.0, HH = 6.0;
  k.box('plaster', 13, HH, HZ1 - HZ0, 0, PY + HH / 2, (HZ0 + HZ1) / 2, { color: marble, shade: aoBottom(HH, 0.9) });
  k.box('stone', 13.2, 0.6, HZ1 - HZ0 + 0.2, 0, PY + 0.3, (HZ0 + HZ1) / 2, { color: M2, uv: 0.5 });
  for (const sx of [-1, 1]) for (const z of [-5.5, -3, -0.5]) { k.push(sx * 6.5, PY, z, sx * PI / 2); windowUnit(k, 0, 1.4, { w: 1.1, h: 2.4, arch: true, trim: 0xe8d6b0 }); k.pop(); }
  for (const sx of [-1, 1]) for (const z of [-6.3, -4.25, -1.75, 0.8]) k.box('stone', 0.2, HH - 0.6, 0.5, sx * 6.55, PY + 0.6 + (HH - 0.6) / 2, z, { color: M2 });
  // front: door, banners
  k.push(0, PY, HZ1, 0);
  doorUnit(k, 0, { w: 2.0, h: 3.2, double: true, color: 0x7a3a1a, fan: true, step: false, frame: 0xe8d6b0 });
  for (const sx of [-1, 1]) { const bm = bannerMat(sx < 0 ? 'anchor' : 'star', sx < 0 ? '#b8322a' : '#1f4f9a'); k.add(bm, new THREE.PlaneGeometry(1.3, 2.6), { p: [sx * 3.4, 3.5, 0.08] }); k.box('metal', 1.6, 0.06, 0.06, sx * 3.4, 4.83, 0.1, { color: 0xc9a14a }); }
  k.pop();
  // portico columns + entablature + pediment
  const CZ = 3.4, CH = 5.0;
  for (const x of [-5.4, -3.4, -1.4, 1.4, 3.4, 5.4]) { columnGeo(k, x, PY, CZ, CH); k.colCyl(x, PY, CZ, 0.45, CH); }
  const EY = PY + CH; const EZ0 = HZ1 - 0.1, EZ1 = CZ + 0.55;
  k.box('plaster', 13.4, 1.0, EZ1 - EZ0, 0, EY + 0.5, (EZ0 + EZ1) / 2, { color: marble });
  k.box('stone', 13.6, 0.16, EZ1 - EZ0 + 0.1, 0, EY + 0.08, (EZ0 + EZ1) / 2, { color: 0xf8f2e6 });
  k.box('stone', 13.8, 0.25, EZ1 - EZ0 + 0.3, 0, EY + 1.12, (EZ0 + EZ1) / 2 + 0.05, { color: 0xf8f2e6 });
  for (let i = 0; i < 26; i++) if (Math.abs(-6.5 + i * 0.52) > 2.9) k.box('paint', 0.18, 0.5, 0.1, -6.5 + i * 0.52, EY + 0.55, EZ1 + 0.04, { color: 0xe8dcc4 });
  signBoard(k, 'موزه‌ی گنج‌ها', 0, EY + 0.55, EZ1 + 0.06, 0.72, { bg: 0x7a3a1a, fg: '#ffe08a', thick: 0.06, frame: 0xc9a14a });
  // roof (ridge along z) with front pediment
  const RY = EY + 1.25, RP = 0.32, RW = 13.8; const rise = RW / 2 * Math.tan(RP);
  k.push(0, 0, (HZ0 - 0.4 + EZ1 + 0.2) / 2, PI / 2); gableRoof(k, EZ1 + 0.2 - (HZ0 - 0.4), RW, RY, { color: 0x4f9e98, wall: marble, fascia: 0xf8f2e6, pitch: RP, ov: 0.25 }); k.pop();
  k.add('plaster', triPrism(RW - 0.3, rise, 0.3), { p: [0, RY, EZ1 + 0.08], color: marble });
  k.add('gold', new THREE.CylinderGeometry(0.55, 0.55, 0.12, 16), { p: [0, RY + rise * 0.42, EZ1 + 0.26], r: [PI / 2, 0, 0] });
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; k.add('gold', new THREE.ConeGeometry(0.1, 0.3, 4), { p: [Math.cos(a) * 0.72, RY + rise * 0.42 + Math.sin(a) * 0.72, EZ1 + 0.26], r: [0, 0, a - PI / 2] }); }
  for (const sx of [-1, 1]) k.add('stone', new THREE.ConeGeometry(0.35, 0.8, 8), { p: [sx * (RW / 2 - 0.3), RY + 0.4, EZ1 + 0.1], color: 0xf8f2e6 });
  k.add('stone', new THREE.SphereGeometry(0.3, 8, 6), { p: [0, RY + rise + 0.25, EZ1 + 0.1], color: 0xf8f2e6 });
  // dome
  const DX = 0, DZ = -2.8, DY = RY + rise - 0.2;
  k.add('plaster', new THREE.CylinderGeometry(3.0, 3.1, 1.6, 20), { p: [DX, DY + 0.8, DZ], color: marble });
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; k.push(DX + Math.sin(a) * 3.05, DY, DZ + Math.cos(a) * 3.05, a); k.add('window', new THREE.PlaneGeometry(0.5, 0.9), { p: [0, 0.85, 0.02], uv: false }); k.box('stone', 0.15, 1.6, 0.12, 0.45, 0.8, 0.02, { color: M2 }); k.pop(); }
  k.add('stone', new THREE.CylinderGeometry(3.3, 3.3, 0.22, 20), { p: [DX, DY + 1.7, DZ], color: 0xf8f2e6 });
  k.add('paint', new THREE.SphereGeometry(3.05, 20, 10, 0, TAU, 0, PI / 2), { p: [DX, DY + 1.8, DZ], s: [1, 1.05, 1], color: 0x4fb3a5, cfn: (px, py, pz) => (Math.abs(Math.sin(Math.atan2(pz, px) * 6)) < 0.12 ? _c.set(0xe8c04a) : _c.set(0x4fb3a5).multiplyScalar(0.85 + 0.15 * py / 3)) });
  k.add('plaster', new THREE.CylinderGeometry(0.5, 0.6, 0.8, 10), { p: [DX, DY + 5.0, DZ], color: marble });
  k.add('gold', new THREE.SphereGeometry(0.55, 12, 8, 0, TAU, 0, PI / 2), { p: [DX, DY + 5.4, DZ] });
  k.cyl('gold', 0.05, 0.05, 1.0, DX, DY + 6.3, DZ, { seg: 6 }); k.sph('gold', 0.2, DX, DY + 6.9, DZ);
  // lamp posts at the foot of the stairs, urns on the podium corners
  for (const sx of [-1, 1]) { k.push(sx * 5.3, 0, 7.8, 0); drawLampPost(k, 3.4); k.pop(); k.push(sx * 7.4, PY, 3.8, 0); k.add('stone', potGeo(1.0, 0.45, 0.55), { color: 0xe8dcc4, uv: 0.8 }); k.ico('leaf', 0.5, 0, 1.3, 0, { color: LEAF[0], detail: 1 }); k.colCyl(0, 0, 0, 0.5, 1.3); k.pop(); }
  k.colBox(0, PY + HH / 2, (HZ0 + HZ1) / 2, 13.2, HH, HZ1 - HZ0);
  k.door(0, PY, HZ1 + 1.0, PI, 'museum', 'ورود به موزه');
  k.spot('door', 0, PY, HZ1 + 1.3, PI); k.spot('stairs', 0, 0, 8.6, PI);
}
export function museum() { const k = new Kit(33); drawMuseum(k); return k.finish(); }

// ---------------------------------------------------------------- lighthouse
function ringSlab(r0, r1, y0, y1, phi0 = 0, phiL = TAU, seg = 32) { return new THREE.LatheGeometry([new THREE.Vector2(r0, y0), new THREE.Vector2(r1, y0), new THREE.Vector2(r1, y1), new THREE.Vector2(r0, y1), new THREE.Vector2(r0, y0)], seg, phi0, phiL); }
function drawLighthouse(k, H = 22) {
  const R0 = 3.3, R1 = 2.3; const R = (y) => lerp(R0, R1, clamp(y / H, 0, 1)); const RED = 0xd8382f, WHITE = 0xfaf6ee;
  k.add('stone', new THREE.CylinderGeometry(R0 + 0.15, R0 + 0.3, 0.85, 24), { p: [0, -0.2, 0], color: 0xcfc6b6, uv: 0.5 });
  const nb = 6; for (let i = 0; i < nb; i++) { const y0 = i * H / nb, y1 = (i + 1) * H / nb; k.add('plaster', new THREE.CylinderGeometry(R(y1), R(y0), H / nb, 28, 1, true), { p: [0, (y0 + y1) / 2, 0], color: i % 2 ? WHITE : RED, shade: (x, y) => 0.9 + 0.1 * (y / (H / nb) + 0.5) }); }
  for (let i = 1; i < nb; i++) k.add('paint', new THREE.TorusGeometry(R(i * H / nb) + 0.02, 0.06, 4, 28), { p: [0, i * H / nb, 0], r: [PI / 2, 0, 0], color: 0xf4efe4 });
  // door + small windows
  k.push(0, 0, R0 - 0.05, 0); doorUnit(k, 0, { w: 1.2, h: 2.3, color: 0x1f4f7a, step: false, fan: true }); wallLantern(k, 0.95, 2.1, 0.05); k.pop();
  for (const [y, a] of [[7, PI], [11, PI * 0.5 + 0.3], [15.5, -PI * 0.6], [4, -PI / 2]]) { k.push(Math.sin(a) * (R(y) - 0.02), 0, Math.cos(a) * (R(y) - 0.02), a); k.box('paint', 0.55, 0.95, 0.1, 0, y, 0.02, { color: WHITE }); k.add('window', new THREE.PlaneGeometry(0.4, 0.8), { p: [0, y, 0.075], uv: false }); k.pop(); }
  // external spiral staircase
  const N = Math.ceil(H / 0.3 - 1e-6), rise = H / N, dth = 0.118, th0 = 0.62, SW = 1.3;
  const rail = []; let thA = null;
  for (let i = 0; i < N; i++) {
    const top = (i + 1) * rise, th = th0 + i * dth; const ri = R(top) + 0.02, ro = ri + SW, rm = (ri + ro) / 2; const tread = rm * dth * 1.16;
    k.push(0, 0, 0, th);
    k.box('stone', tread, 0.16, SW, 0, top - 0.08, rm, { color: 0xe6ddcc, jit: 0.04, uv: 0.8 });
    k.box('stone', tread * 0.55, 0.42, 0.55, 0, top - 0.37, ri + 0.27, { color: 0xd0c6b4 });
    k.colBox(0, top - 0.15, rm, tread * 1.05, 0.3, SW, { walk: true });
    if (top < H - 0.01) k.colBox(0, top + 0.55, ro - 0.06, tread * 1.1, 1.1, 0.14);
    if (i % 2 === 0) k.box('metal', 0.06, 1.0, 0.06, 0, top + 0.5, ro - 0.08, { color: 0x2c3a44 });
    k.pop();
    rail.push(V3(Math.sin(th) * (ro - 0.08), top + 1.0, Math.cos(th) * (ro - 0.08)));
    if (thA === null && top > H - 2.05) thA = th - dth / 2;
  }
  for (let i = 0; i < rail.length - 1; i++) { k.beam('metal', rail[i], rail[i + 1], 0.07, 0.07, { color: 0x2c3a44, ext: 0.04 }); const a = rail[i].clone(), b = rail[i + 1].clone(); a.y -= 0.5; b.y -= 0.5; k.beam('metal', a, b, 0.04, 0.04, { color: 0x2c3a44 }); }
  const thEnd = th0 + (N - 1) * dth - dth / 2;
  // gallery (floor ring with a stairwell opening where the steps arrive)
  const RG = R1 + 2.1, roTop = R1 + 0.02 + SW;
  const holeL = thEnd - thA; const restL = TAU - holeL;
  k.add('stone', ringSlab(R1 - 0.05, RG, H - 0.25, H, thEnd, restL, 40), { color: 0xe6ddcc, uv: 0.7 });
  k.add('stone', ringSlab(roTop + 0.04, RG, H - 0.25, H, thA, holeL, 8), { color: 0xe6ddcc, uv: 0.7 });
  for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; if (wrapA(a - (thA + thEnd) / 2) > -holeL / 2 - 0.1 && wrapA(a - (thA + thEnd) / 2) < holeL / 2 + 0.1) continue; k.push(0, 0, 0, a); k.beam('stone', V3(0, H - 1.6, R1 + 0.05), V3(0, H - 0.28, RG - 0.4), 0.25, 0.3, { color: 0xd0c6b4 }); k.pop(); }
  const segN = 28;
  for (let i = 0; i < segN; i++) {
    const a0 = i / segN * TAU, a1 = (i + 1) / segN * TAU, am = (a0 + a1) / 2; const inHole = wrapA(am - (thA + thEnd) / 2) > -holeL / 2 && wrapA(am - (thA + thEnd) / 2) < holeL / 2;
    k.push(0, 0, 0, am);
    const r0 = inHole ? roTop + 0.04 : R1 - 0.05; const w = RG * (a1 - a0) * 1.08;
    k.colBox(0, H - 0.15, (r0 + RG) / 2, w, 0.3, RG - r0, { walk: true });
    k.colBox(0, H + 0.55, RG - 0.1, w, 1.1, 0.15);
    k.box('metal', 0.07, 1.05, 0.07, 0, H + 0.52, RG - 0.1, { color: 0x2c3a44 }); k.box('metal', 0.04, 1.0, 0.04, (w / 2) * 0.5, H + 0.5, RG - 0.1, { color: 0x2c3a44 });
    k.pop();
  }
  for (const yy of [H + 1.05, H + 0.55]) k.add('metal', new THREE.TorusGeometry(RG - 0.1, yy > H + 1 ? 0.05 : 0.03, 4, 48), { p: [0, yy, 0], r: [PI / 2, 0, 0], color: 0x2c3a44 });
  // lantern room
  const RL = R1 * 0.72;
  k.add('plaster', new THREE.CylinderGeometry(RL, RL + 0.05, 1.0, 20), { p: [0, H + 0.5, 0], color: RED });
  k.push(0, H, RL, 0); k.box('paint', 0.7, 0.9, 0.08, 0, 0.45, 0.02, { color: 0x1f4f7a }); k.pop();
  const glass = mat('bld:lhglass', () => new THREE.MeshStandardMaterial({ color: 0xcfefff, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.35, depthWrite: false }));
  k.add(glass, new THREE.CylinderGeometry(RL - 0.05, RL - 0.05, 1.9, 16, 1, true), { p: [0, H + 1.95, 0] });
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; k.box('metal', 0.08, 1.95, 0.08, Math.sin(a) * (RL - 0.04), H + 1.95, Math.cos(a) * (RL - 0.04), { color: 0x2c3a44 }); }
  k.add('metal', new THREE.TorusGeometry(RL, 0.07, 4, 24), { p: [0, H + 2.92, 0], r: [PI / 2, 0, 0], color: 0x2c3a44 });
  k.add('paint', new THREE.ConeGeometry(RL + 0.45, 1.3, 20), { p: [0, H + 3.55, 0], color: RED, shade: (x, y) => 0.85 + 0.15 * (y + 0.65) });
  k.sph('paint', 0.32, 0, H + 4.3, 0, { color: 0x2c3a44 }); k.cyl('metal', 0.03, 0.03, 1.0, 0, H + 4.9, 0, { color: 0x2c3a44, seg: 4 }); k.sph('gold', 0.1, 0, H + 5.4, 0);
  const lampM = mat('bld:lhlamp', () => { const m = new THREE.MeshStandardMaterial({ color: 0xfff6c8, emissive: 0xffd76a, emissiveIntensity: 0.6, roughness: 0.2 }); m.userData.dayIntensity = 0.6; m.userData.nightIntensity = 4.0; return m; });
  k.add(lampM, new THREE.CylinderGeometry(0.55, 0.55, 1.1, 8), { p: [0, H + 1.85, 0] }); k.add(lampM, new THREE.SphereGeometry(0.45, 10, 8), { p: [0, H + 2.5, 0] });
  k.add('metal', new THREE.CylinderGeometry(0.3, 0.45, 0.5, 8), { p: [0, H + 1.05, 0], color: 0x8a7340 });
  k.group.userData.lamp = lampM;
  // rotating beam
  const bm = mat('bld:beam', () => new THREE.MeshBasicMaterial({ map: beamTexture(), color: 0xfff2c0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  const beam = new THREE.Group(); beam.name = 'lighthouseBeam';
  for (const s of [-1, 1]) { const g = new THREE.ConeGeometry(4.0, 34, 18, 1, true); g.translate(0, -17, 0); g.rotateZ(s * PI / 2); const m = new THREE.Mesh(g, bm); m.renderOrder = 5; m.castShadow = false; beam.add(m); }
  beam.visible = false; k.attach(beam, 0, H + 1.9, 0); k.group.userData.beam = beam;
  // colliders: tower bands + lantern room + base
  k.colCyl(0, -0.6, 0, R0 + 0.3, 0.85);
  for (let y = 0; y < H; y += 2) k.colCyl(0, y, 0, R(y), Math.min(2, H - y));
  k.colCyl(0, H, 0, RL + 0.08, 3.0);
  k.light(0, H + 2.0, 0, 0xffe08a, 3); k.light(0.95, 2.2, R0 + 0.35, 0xffb050, 1);
  k.spot('keeper', -1.2, 0, R0 + 1.4, PI); k.spot('top', 0, H, -(R1 + 1.15), PI); k.spot('stairs', Math.sin(th0) * (R0 + 0.7), 0, Math.cos(th0) * (R0 + 0.7) + 0.6, 0);
}
export function lighthouse(o = {}) { const k = new Kit(35); drawLighthouse(k, o.height ?? 22); return k.finish(); }

// ---------------------------------------------------------------- pier
function drawPier(k, L = 30, W = 4) {
  const r = k.r; const DT = 0.22;
  k.box('planks', W, DT, L, 0, -DT / 2, L / 2, { color: 0xc8925a, uv: 0.42 });
  for (let z = 0.8; z < L - 0.4; z += 1.1 + r() * 1.6) k.box('planks', W + 0.06 + r() * 0.1, 0.035, 0.28, (r() - 0.5) * 0.08, 0.005, z, { r: [0, (r() - 0.5) * 0.06, 0], color: r.pick([0xd8a060, 0xb88048, 0xa87a50, 0xc8a070]), uv: 0.42 });
  for (const sx of [-1, 1]) k.box('wood', 0.22, 0.32, L, sx * (W / 2 - 0.08), -DT - 0.16, L / 2, { color: 0x6b4226 });
  const np = Math.round(L / 3) + 1;
  for (let i = 0; i < np; i++) {
    const z = Math.min(L - 0.2, 0.2 + i * (L - 0.4) / (np - 1));
    k.box('wood', W + 0.35, 0.26, 0.26, 0, -DT - 0.18, z, { color: 0x6b4226 });
    for (const sx of [-1, 1]) {
      const tall = i % 2 === 0; const top = tall ? 0.45 : -DT - 0.05, x = sx * (W / 2 + 0.1);
      k.add('wood', new THREE.CylinderGeometry(0.19, 0.21, top + 6, 9), { p: [x, (top - 6) / 2, z], color: 0x8a6040, uv: 0.6, shade: (px, py) => { const yy = py + (top - 6) / 2; return yy < -1.4 ? 0.55 : yy < -1.0 ? 0.8 : 1; } });
      if (tall) { k.add('wood', new THREE.SphereGeometry(0.2, 8, 5, 0, TAU, 0, PI / 2), { p: [x, top, z], color: 0x8a6040 }); k.colCyl(x, 0, z, 0.22, top); }
      if (r() < 0.5) k.add('paint', new THREE.TorusGeometry(0.22, 0.05, 5, 10), { p: [x, -0.9 - r() * 0.5, z], r: [PI / 2, 0, 0], color: 0xc9a46a });
      for (let b = 0; b < 3; b++) k.ico('paint', 0.06, x + Math.cos(b * 2) * 0.19, -1.55 - b * 0.12, z + Math.sin(b * 2) * 0.19, { color: 0xe8e0d0 });
    }
    if (i < np - 1) { const z2 = 0.2 + (i + 1) * (L - 0.4) / (np - 1); for (const sx of [-1, 1]) k.beam('wood', V3(sx * (W / 2 + 0.1), -0.45, z), V3(sx * (W / 2 + 0.1), -2.6, z2), 0.12, 0.16, { color: 0x6b4226 }); }
  }
  // bollards, coils, lantern posts, clutter
  for (let z = 4; z < L - 1; z += 7) { const sx = Math.round(z / 7) % 2 ? 1 : -1; const x = sx * (W / 2 - 0.35);
    k.cyl('metal', 0.18, 0.22, 0.45, x, 0.22, z, { color: 0x2c3a44, seg: 10 }); k.add('metal', new THREE.SphereGeometry(0.27, 10, 6, 0, TAU, 0, PI / 2), { p: [x, 0.44, z], s: [1, 0.6, 1], color: 0x2c3a44 }); k.colCyl(x, 0, z, 0.27, 0.6);
    coil(k, x - sx * 0.7, 0, z + 0.6, 0.32); }
  for (let z = 8; z < L; z += 10) { const sx = Math.round(z / 10) % 2 ? 1 : -1; const x = sx * (W / 2 - 0.15);
    k.box('wood', 0.18, 2.7, 0.18, x, 1.35, z, { color: 0x6b4226 }); k.box('wood', 0.7, 0.1, 0.1, x - sx * 0.3, 2.55, z, { color: 0x6b4226 }); k.beam('wood', V3(x, 2.1, z), V3(x - sx * 0.45, 2.52, z), 0.07, 0.07, { color: 0x6b4226 });
    lanternGeo(k, x - sx * 0.55, 2.5, z, 0.9); k.colCyl(x, 0, z, 0.15, 2.7); }
  crateAt(k, -W / 2 + 0.7, 0, 1.6, 0.8, 0.2); crateAt(k, -W / 2 + 0.75, 0.8, 1.6, 0.6, -0.3); k.colBox(-W / 2 + 0.7, 0.7, 1.6, 0.85, 1.4, 0.85, { rot: 0.2 });
  barrelAt(k, W / 2 - 0.6, 0, 2.6, { color: 0xb87a48 }); k.colCyl(W / 2 - 0.6, 0, 2.6, 0.45, 1);
  k.add('cloth', lumpGeo(0.6, 5, 1, 0.25), { p: [W / 2 - 0.7, 0.12, L * 0.55], s: [1.2, 0.25, 1], color: 0x8aa0a8, cfn: (px, py, pz) => (Math.abs(Math.sin(px * 18)) < 0.25 || Math.abs(Math.sin(pz * 18)) < 0.25 ? _c.set(0x4a5a60) : _c.set(0x9ab0b8)) });
  for (let i = 0; i < 3; i++) k.ico('paint', 0.07, W / 2 - 0.9 + i * 0.3, 0.2, L * 0.55 + 0.5, { color: 0xff7043 });
  k.cyl('wood', 0.17, 0.14, 0.32, -W / 2 + 0.8, 0.16, L * 0.4, { color: 0x6a8aa8, open: false });
  k.rod('wood', V3(-W / 2 + 0.4, 0.05, L * 0.4 + 0.6), V3(-W / 2 - 0.6, 2.2, L * 0.4 + 2.2), 0.02, { color: 0x8a5a33 });
  // ladder at the end
  for (const dx of [-0.25, 0.25]) k.box('wood', 0.07, 3.0, 0.07, W / 2 + 0.12, -1.35, L - 1.5 + dx, { color: 0x6b4226 });
  for (let i = 0; i < 8; i++) k.box('wood', 0.05, 0.05, 0.55, W / 2 + 0.12, -0.1 - i * 0.35, L - 1.5, { color: 0x8a5a33 });
  for (const sx of [-1, 1]) { k.add('wood', new THREE.CylinderGeometry(0.26, 0.28, 6.9, 10), { p: [sx * (W / 2 + 0.05), -2.95, L + 0.15], color: 0x7a5034, shade: (px, py) => (py < 1.6 ? 0.6 : 1) }); k.add('wood', new THREE.SphereGeometry(0.27, 8, 5, 0, TAU, 0, PI / 2), { p: [sx * (W / 2 + 0.05), 0.6, L + 0.15], color: 0x7a5034 }); k.colCyl(sx * (W / 2 + 0.05), 0, L + 0.15, 0.28, 0.6); }
  lifeRing(k, -W / 2 - 0.05, -0.3, L - 4, -PI / 2);
  // deck colliders
  const segs = Math.ceil(L / 10); for (let i = 0; i < segs; i++) { const z0 = i * L / segs, z1 = (i + 1) * L / segs; k.colBox(0, -DT / 2, (z0 + z1) / 2, W, DT, z1 - z0 + 0.01, { walk: true }); }
  k.spot('end', 0, 0, L - 1.5, 0); k.spot('mid', 0, 0, L / 2, 0); k.spot('start', 0, 0, 0.8, 0);
  k.spot('moorRight', W / 2 + 3.5, 0, L - 5, 0); k.spot('moorLeft', -W / 2 - 3.5, 0, L - 5, 0);
}
export function pier(o = {}) { const k = new Kit(37); drawPier(k, o.length ?? 30, o.width ?? 4); return k.finish(); }

// ---------------------------------------------------------------- shipyard «کارگاه کشتی‌سازی»
function drawShipyard(k) {
  const r = k.r; const SL = 0.2033; const rampY = (z) => 0.1 + Math.min(0, z - 8) * SL; // slipway top: y=0.1 at z>=8, -6 at z=-22
  const timber = 0xa87448, dark = 0x7a5030;
  // land platform
  k.box('planks', 20, 0.3, 8, 0, -0.05, 10, { color: 0xc89058, uv: 0.4 }); k.colBox(0, -0.05, 10, 20, 0.3, 8, { walk: true });
  // slipway ramp
  const z0 = 8, z1 = -22; const dz = z0 - z1, dy = 0.1 - rampY(z1); const ang = Math.atan2(dy, dz), Lr = Math.hypot(dy, dz);
  k.box('planks', 5.2, 0.3, Lr, 0, (rampY(z0) + rampY(z1)) / 2 - 0.15, (z0 + z1) / 2, { r: [-ang, 0, 0], color: 0xa8784a, uv: 0.4 });
  for (const sx of [-1, 1]) k.box('wood', 0.3, 0.25, Lr, sx * 1.2, (rampY(z0) + rampY(z1)) / 2 + 0.1, (z0 + z1) / 2, { r: [-ang, 0, 0], color: 0x6b4226 });
  for (let z = z0 - 0.5; z > z1; z -= 1.5) k.box('wood', 5.4, 0.12, 0.3, 0, rampY(z) + 0.02, z, { r: [-ang, 0, 0], color: 0x8a5a33 });
  for (let z = z0 - 2; z > z1; z -= 4) for (const sx of [-1, 1]) k.add('wood', new THREE.CylinderGeometry(0.2, 0.22, rampY(z) + 9, 8), { p: [sx * 2.3, (rampY(z) - 0.3 - 9) / 2, z], color: 0x7a5034, shade: (px, py) => (py + (rampY(z) - 9.3) / 2 < -2 ? 0.6 : 1) });
  for (let i = 0; i < 30; i++) { const zc = z0 - 0.5 - i; const top = rampY(zc) + 0.05; k.colBox(0, top - 0.25, zc, 5.2, 0.5, 1.02, { walk: true }); }
  // side walkways on piles, with railings
  for (const sx of [-1, 1]) {
    const xm = sx * 4.3;
    k.box('planks', 2.6, 0.22, 18.5, xm, -0.01, -3.25, { color: 0xc08a55, uv: 0.42 }); k.colBox(xm, -0.01, -3.25, 2.6, 0.22, 18.5, { walk: true });
    for (let z = 5; z >= -12; z -= 3) for (const ex of [-1.2, 1.2]) k.add('wood', new THREE.CylinderGeometry(0.17, 0.19, 9, 8), { p: [xm + ex, -4.6, z], color: 0x7a5034, shade: (px, py) => (py < 1.6 ? 0.6 : 1) });
    railing(k, V3(sx * 3.05, 0, 4.5), V3(sx * 3.05, 0, -12.4), 0.1, 1.0, { color: 0x8a5a33, gap: 1.0, mat: 'wood' });
    railing(k, V3(sx * 5.55, 0, 6), V3(sx * 5.55, 0, -12.4), 0.1, 1.0, { color: 0x8a5a33, gap: 1.0, mat: 'wood' });
    railing(k, V3(sx * 3.05, 0, -12.45), V3(sx * 5.55, 0, -12.45), 0.1, 1.0, { color: 0x8a5a33, gap: 1.0, mat: 'wood' });
  }
  // shed: posts, tie beams, gable roof (ridge along z)
  const PZ = [12.5, 6.5, 0.5, -5.5], PX = 6.4, PH = 7.4;
  for (const z of PZ) for (const sx of [-1, 1]) {
    const yb = z >= 6 ? 0.1 : 0.1; k.box('wood', 0.38, PH, 0.38, sx * PX, yb + PH / 2, z, { color: timber, wonk: 0.02 }); k.colCyl(sx * PX, 0, z, 0.27, PH);
    k.beam('wood', V3(sx * PX, PH - 1.3, z), V3(sx * (PX - 1.6), PH - 0.1, z), 0.18, 0.18, { color: timber });
    if (z > -5) k.beam('wood', V3(sx * PX, PH - 1.0, z), V3(sx * PX, PH - 0.1, z - 1.2), 0.15, 0.15, { color: timber });
    if (z < 6) k.add('wood', new THREE.CylinderGeometry(0.2, 0.22, 9, 8), { p: [sx * PX, -4.6, z], color: 0x7a5034, shade: (px, py) => (py < 1.6 ? 0.6 : 1) });
  }
  for (const z of PZ) { k.box('wood', PX * 2 + 0.6, 0.3, 0.3, 0, PH, z, { color: dark }); k.box('wood', 0.25, 3.6, 0.25, 0, PH + 1.9, z, { color: dark }); for (const sx of [-1, 1]) k.beam('wood', V3(0, PH + 0.1, z), V3(sx * PX * 0.55, PH + 2.3, z), 0.16, 0.16, { color: dark }); }
  for (const sx of [-1, 1]) k.box('wood', 0.3, 0.3, 18.6, sx * PX, PH, 3.5, { color: dark });
  k.push(0, 0, 3.5, PI / 2); const roof = gableRoof(k, 19.6, PX * 2 + 0.4, PH + 0.15, { color: 0xa0522d, pitch: 0.58, ov: 0.6, wall: 0xc89058, fascia: 0x6b4226 }); k.pop();
  // signs on both gables
  k.push(0, 0, 13.6, 0); signBoard(k, 'کارگاه کشتی‌سازی', 0, PH + 1.6, 0, 1.0, { bg: 0x6b3a1a, fg: '#ffe08a', thick: 0.12 }); k.pop();
  k.push(0, 0, -6.6, PI); signBoard(k, 'کارگاه کشتی‌سازی', 0, PH + 1.6, 0, 0.9, { bg: 0x6b3a1a, fg: '#ffe08a', thick: 0.12 }); k.pop();
  for (const z of [9.5, 3.5, -2.5]) lanternGeo(k, 0, PH - 0.15, z, 0.9);
  // back walls with tool racks (entrance gap in the middle)
  for (const sx of [-1, 1]) {
    const xm = sx * 4.0; k.add('planks', new THREE.BoxGeometry(3.2, 4.6, 0.15), { p: [xm, 1.7, 13.9], r: [0, 0, PI / 2], color: 0x5f9fbf, uv: 0.5 }); k.colBox(xm, 1.7, 13.9, 4.6, 3.2, 0.2);
    k.box('wood', 4.8, 0.16, 0.22, xm, 3.35, 13.9, { color: 0xf4efe4 }); k.box('wood', 4.8, 0.16, 0.22, xm, 0.18, 13.9, { color: 0xf4efe4 });
    k.push(xm + sx * 0.8, 0, 14.0, 0); lifeRing(k, 0, 2.2, 0); k.pop();
  }
  // tool rack (inner face of the left back wall)
  k.push(-4.0, 0.1, 13.75, PI);
  k.box('wood', 3.6, 0.1, 0.12, 0, 2.3, 0.05, { color: dark }); k.box('wood', 3.6, 0.1, 0.12, 0, 1.5, 0.05, { color: dark });
  for (let i = 0; i < 4; i++) { const x = -1.4 + i * 0.95; // saws, axes, hammers, mallets
    if (i === 0) { k.box('metal', 0.9, 0.28, 0.02, x, 2.0, 0.12, { color: 0xc8ccd4 }); k.box('wood', 0.2, 0.3, 0.06, x + 0.5, 2.05, 0.12, { color: 0xb05a2a }); }
    else if (i === 1) { k.box('wood', 0.06, 0.9, 0.06, x, 1.8, 0.14, { color: 0xc8904e }); k.box('metal', 0.3, 0.2, 0.04, x + 0.12, 2.15, 0.14, { color: 0x9aa0aa }); }
    else if (i === 2) { for (let j = 0; j < 2; j++) { k.box('wood', 0.05, 0.5, 0.05, x + j * 0.35, 1.95, 0.14, { color: 0xc8904e }); k.box('metal', 0.22, 0.1, 0.1, x + j * 0.35, 2.2, 0.14, { color: 0x555a60 }); } }
    else { k.cyl('wood', 0.12, 0.12, 0.3, x, 2.15, 0.14, { color: 0x9a6a3a, r: [0, 0, PI / 2] }); k.box('wood', 0.05, 0.5, 0.05, x, 1.9, 0.14, { color: 0xc8904e }); }
  }
  for (let i = 0; i < 3; i++) coil(k, -1.2 + i * 1.1, 1.15, 0.2, 0.2);
  k.pop();
  // builder's counter (plans, tools) facing +Z
  const CX = -4.6, CZ = 10.0;
  k.box('planks', 3.2, 0.12, 1.0, CX, 1.05, CZ, { color: 0xd9a066 }); k.box('planks', 3.0, 0.95, 0.08, CX, 0.55, CZ + 0.45, { color: 0x9a6234 }); for (const sx of [-1, 1]) k.box('planks', 0.08, 0.95, 0.9, CX + sx * 1.5, 0.55, CZ, { color: 0x9a6234 });
  const plan = mat('bld:plan', () => { const t = ctex('plan', 256, 160, (c, w, h) => { c.fillStyle = '#2c5fa0'; c.fillRect(0, 0, w, h); c.strokeStyle = '#dfefff'; c.lineWidth = 3; c.beginPath(); c.moveTo(20, 70); c.quadraticCurveTo(128, 150, 236, 70); c.lineTo(20, 70); c.stroke(); c.beginPath(); c.moveTo(128, 70); c.lineTo(128, 10); c.moveTo(80, 70); c.lineTo(80, 25); c.stroke(); c.strokeRect(6, 6, w - 12, h - 12); for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(40 + i * 35, 70); c.lineTo(40 + i * 35, 95 - Math.abs(i - 2.5) * 6); c.stroke(); } }, { repeat: false }); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }); });
  k.add(plan, new THREE.PlaneGeometry(1.1, 0.7), { p: [CX - 0.4, 1.115, CZ], r: [-PI / 2, 0, 0.1] });
  k.box('metal', 0.04, 0.04, 0.5, CX + 0.6, 1.14, CZ, { color: 0x555a60 }); k.box('wood', 0.3, 0.05, 0.05, CX + 0.6, 1.14, CZ + 0.3, { color: 0xc8904e }); mugGeo(k, CX + 1.1, 1.11, CZ - 0.2);
  k.colBox(CX, 0.55, CZ, 3.2, 1.1, 1.0);
  for (const sx of [-1, 1]) k.box('wood', 0.12, 2.9, 0.12, CX + sx * 1.55, 1.5, CZ - 1.3, { color: dark });
  k.push(CX, 3.0, CZ - 1.35, 0); awning(k, 0, 0, 3.4, 2.6, 0.6, AWNINGS[3], false); k.pop();
  bunting(k, V3(-PX, PH - 0.3, 12.6), V3(PX, PH - 0.3, 12.6), 0.8); bunting(k, V3(-PX, PH - 0.3, -5.6), V3(PX, PH - 0.3, -5.6), 0.8);
  k.spot('builder', CX, 0.1, CZ - 0.95, 0); k.spot('counter', CX, 0.1, CZ + 1.4, PI);
  // lumber stacks, logs, sawhorse, tar barrels
  const lumber = (x, z, n, len, ry) => { k.push(x, 0.1, z, ry); for (let l = 0; l < n; l++) { const along = l % 2 === 0; for (let i = 0; i < 5; i++) { const o = (i - 2) * 0.32; if (along) k.box('wood', 0.28, 0.12, len, o, 0.06 + l * 0.13, 0, { color: 0xd9a066, jit: 0.08 }); else k.box('wood', len * 0.45, 0.12, 0.28, 0, 0.06 + l * 0.13, (i - 2) * len * 0.22, { color: 0xc8904e, jit: 0.08 }); } } k.colBox(0, n * 0.065, 0, 1.7, n * 0.13, len, {}); k.pop(); };
  lumber(4.2, 10.4, 7, 3.6, 0); lumber(8.6, 7.8, 5, 3.0, 0.3);
  k.push(-8.4, 0.1, 9.0, 0.1); for (let l = 0; l < 3; l++) for (let i = 0; i < 3 - l; i++) k.add('wood', new THREE.CylinderGeometry(0.3, 0.3, 3.4, 10), { p: [(i - (2 - l) / 2) * 0.6, 0.3 + l * 0.52, 0], r: [PI / 2, 0, 0], color: 0xa0704a, cfn: (px, py, pz) => (Math.abs(py) > 1.69 ? _c.set(0xe8c890) : _c.set(0x8a5a3a)) }); k.colBox(0, 0.7, 0, 1.9, 1.4, 3.4); k.pop();
  k.push(1.8, 0.1, 9.0, 0.4); for (const sx of [-1, 1]) { k.beam('wood', V3(sx * 0.6, 0, -0.3), V3(sx * 0.6, 0.8, 0), 0.08, 0.08, { color: dark }); k.beam('wood', V3(sx * 0.6, 0, 0.3), V3(sx * 0.6, 0.8, 0), 0.08, 0.08, { color: dark }); } k.box('wood', 1.4, 0.1, 0.12, 0, 0.82, 0, { color: dark }); k.add('wood', new THREE.CylinderGeometry(0.18, 0.18, 2.2, 8), { p: [0.2, 1.05, 0], r: [0, 0, PI / 2], color: 0xa0704a }); k.colBox(0, 0.55, 0, 1.6, 1.1, 0.9); k.pop();
  for (const [x, z] of [[8.3, 11.6], [9.2, 12.3], [7.5, 12.6]]) { barrelAt(k, x, 0.1, z, { color: 0x3a3030 }); k.colCyl(x, 0, z, 0.45, 1.1); }
  // half-built ship skeleton on the slipway (bow towards the sea)
  const SA = Math.atan(SL), HL = 14, HB = 2.3, HD = 2.6, zMid = -3.0; const yKeel = rampY(zMid) + 0.75;
  const hm = new THREE.Matrix4().makeRotationX(-SA).setPosition(0, yKeel, zMid);
  k.pushM(hm);
  const half = (s) => HB * Math.sqrt(Math.max(0.04, 1 - Math.pow((s + 0.6) / (HL / 2 + 0.6), 2))) * (s > 0 ? 1 - 0.15 * s / (HL / 2) : 1);
  k.box('wood', 0.32, 0.4, HL, 0, 0.2, 0, { color: 0x8a5a33 });
  k.add('wood', new THREE.TorusGeometry(2.6, 0.17, 5, 10, PI / 2), { p: [0, 2.8, -HL / 2 + 0.2], r: [0, PI / 2, 0], color: 0x8a5a33 });
  k.box('wood', 0.3, 3.6, 0.3, 0, 1.9, HL / 2, { color: 0x8a5a33, r: [0.12, 0, 0] });
  const ribs = []; for (let i = 0; i < 11; i++) {
    const s = -HL / 2 + 1.2 + i * (HL - 2.2) / 10; const hw = half(s);
    k.add('wood', new THREE.TorusGeometry(1, 0.09, 5, 14, PI), { p: [0, HD, s], r: [0, 0, PI], s: [hw, HD - 0.2, 1], color: 0xc8904e, jit: 0.05 });
    for (const sx of [-1, 1]) k.box('wood', 0.16, 0.7, 0.16, sx * hw, HD + 0.3, s, { color: 0xc8904e });
    ribs.push([s, hw]);
    if (i % 3 === 1) k.box('wood', hw * 2, 0.15, 0.2, 0, HD - 0.05, s, { color: 0xa87848 });
  }
  for (let j = 0; j < 5; j++) { const phi = 0.25 + j * 0.22; const lim = j < 3 ? 10 : 6; for (let i = 3; i < lim; i++) for (const sx of [-1, 1]) { const [s0, w0] = ribs[i], [s1, w1] = ribs[i + 1]; const a = V3(sx * w0 * Math.sin(phi) * 1.02, HD - (HD - 0.2) * Math.cos(phi) * 1.0 + 0.05, s0), b = V3(sx * w1 * Math.sin(phi) * 1.02, HD - (HD - 0.2) * Math.cos(phi) + 0.05, s1); k.beam('planks', a, b, 0.06, 0.3, { color: 0xd9a066, ext: 0.1, roll: -sx * (PI / 2 - phi) }); } }
  for (let s = -5; s <= 5; s += 2.5) k.box('wood', 0.6, 0.6, 0.6, 0, -0.3, s, { color: 0x6b4226 });
  k.pop();
  for (let i = 0; i < 4; i++) { const z = zMid + 5 - i * 3.5; const yb = rampY(z); k.colBox(0, (yb + yb + 0.75 + HD + 0.3) / 2, z, 4.6, 0.75 + HD + 0.3, 3.6); }
  // ladder against the hull
  k.beam('wood', V3(2.9, 0.1, 1.2), V3(2.0, 3.0, 1.5), 0.08, 0.08, { color: dark }); k.beam('wood', V3(2.9, 0.1, 1.9), V3(2.0, 3.0, 2.2), 0.08, 0.08, { color: dark });
  for (let i = 1; i < 6; i++) { const t = i / 6; k.box('wood', 0.06, 0.06, 0.7, lerp(2.9, 2.0, t), lerp(0.1, 3.0, t), lerp(1.55, 1.85, t), { color: 0x8a5a33 }); }
  // crane (rotatable arm) at the end of the right walkway
  const CRX = 4.4, CRZ = -11.0;
  k.box('wood', 1.6, 0.4, 1.6, CRX, 0.3, CRZ, { color: dark }); k.box('wood', 0.4, 8.0, 0.4, CRX, 4.4, CRZ, { color: timber }); for (const [dx, dz] of [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) k.beam('wood', V3(CRX + dx, 0.5, CRZ + dz), V3(CRX, 2.6, CRZ), 0.14, 0.14, { color: timber });
  k.colCyl(CRX, 0, CRZ, 0.9, 8.4);
  const ck = new Kit(77);
  ck.box('wood', 6.2, 0.3, 0.3, -2.6, 0, 0, { color: timber }); ck.beam('wood', V3(0, -1.6, 0), V3(-3.2, -0.1, 0), 0.16, 0.16, { color: timber }); ck.box('wood', 0.3, 0.7, 0.3, 0, 0.2, 0, { color: timber });
  ck.add('metal', new THREE.TorusGeometry(0.2, 0.05, 5, 10), { p: [-5.4, -0.3, 0], color: 0x444444 });
  ck.cyl('paint', 0.02, 0.02, 3.6, -5.4, -2.2, 0, { color: 0xc9a46a, seg: 4 });
  ck.box('wood', 0.3, 0.35, 0.2, -5.4, -4.1, 0, { color: dark }); ck.add('metal', new THREE.TorusGeometry(0.22, 0.06, 5, 10, PI * 1.4), { p: [-5.4, -4.55, 0], r: [0, 0, PI * 0.8], color: 0x555a60 });
  for (let i = 0; i < 4; i++) ck.box('wood', 2.4, 0.12, 0.25, -5.4, -5.0 - i * 0.13, (i % 2 - 0.5) * 0.1, { color: 0xd9a066 });
  const arm = ck.finish().group; arm.name = 'craneArm'; arm.position.set(CRX, 8.4, CRZ); arm.rotation.y = 0.35; k.group.add(arm); k.group.userData.crane = arm;
  k.light(0, PH - 0.5, 3.5, 0xffb050, 1.2); k.light(0, PH - 0.5, 9.5, 0xffb050, 1);
  k.spot('slipwayTop', 0, 0.1, 6.5, PI); k.spot('slipwayEnd', 0, rampY(-21), -21.5, PI); k.spot('entrance', 0, 0.1, 13.2, PI);
}
export function shipyard() { const k = new Kit(39); drawShipyard(k); return k.finish(); }

// ---------------------------------------------------------------- island structures
// carved cartoon sun face (disc + rays + smiling face) facing +z at (x,y,z)
export function sunFace(k, x, y, z, R = 1, o = {}) {
  const m = o.mat || 'paint', c = o.color ?? 0xf2c14e, d = o.dark ?? 0x7a4a10;
  k.push(x, y, z, o.ry || 0);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; k.add(m, new THREE.ConeGeometry(R * 0.22, R * 0.5, 4), { p: [Math.cos(a) * R * 1.12, Math.sin(a) * R * 1.12, -0.05], r: [0, 0, a - PI / 2], s: [1, 1, 0.5], color: o.ray ?? c }); }
  k.add(m, new THREE.CylinderGeometry(R, R, 0.3 * R, 20), { r: [PI / 2, 0, 0], color: c });
  k.add(m, new THREE.TorusGeometry(R * 0.95, R * 0.06, 5, 24), { p: [0, 0, 0.15 * R], color: o.rim ?? 0xd99a2a });
  for (const sx of [-1, 1]) { k.add(m, new THREE.SphereGeometry(R * 0.15, 8, 6), { p: [sx * R * 0.36, R * 0.18, 0.16 * R], s: [1, 1.2, 0.5], color: d }); k.add(m, new THREE.SphereGeometry(R * 0.14, 8, 6), { p: [sx * R * 0.55, -R * 0.18, 0.15 * R], s: [1, 0.7, 0.4], color: o.cheek ?? 0xf08a5a }); }
  k.add(m, new THREE.TorusGeometry(R * 0.33, R * 0.06, 5, 12, PI), { p: [0, -R * 0.12, 0.16 * R], r: [0, 0, PI], color: d });
  k.pop();
}
function vine(k, x, y, z, len, ry = 0, sway = 0.3) { // hangs down from (x,y,z) on a face whose outward normal is yaw ry
  const pts = []; const n = 6; for (let i = 0; i <= n; i++) { const t = i / n; pts.push(V3(Math.sin(t * 5 + x) * sway * t, -t * len, 0.12 + Math.sin(t * 3) * 0.08)); }
  k.push(x, y, z, ry); k.tube('leaf', new THREE.CatmullRomCurve3(pts), 0.04, { seg: 8, color: 0x3d8a3a });
  for (let i = 1; i <= n; i++) { const p = pts[i]; k.add('leaf', new THREE.SphereGeometry(0.16, 5, 4), { p: [p.x + 0.08, p.y, p.z + 0.05], s: [1, 0.5, 0.35], r: [0, 0, 0.6], color: k.r.pick(LEAF) }); }
  k.pop();
}
function brazier(k, x, y, z) {
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; k.beam('metal', V3(x + Math.cos(a) * 0.4, y, z + Math.sin(a) * 0.4), V3(x + Math.cos(a) * 0.15, y + 1.0, z + Math.sin(a) * 0.15), 0.06, 0.06, { color: 0x3a3028 }); }
  k.add('stone', new THREE.SphereGeometry(0.5, 12, 6, 0, TAU, PI / 2, PI / 2), { p: [x, y + 1.35, z], color: 0xc8a060, uv: 0.8 });
  flameGeo(k, x, y + 1.3, z, 0.55);
  k.light(x, y + 1.9, z, 0xff9a3a, 1.4);
}
export function flameGeo(k, x, y, z, s = 1) {
  const fc = (px, py) => _c.set(0xffe36b).lerp(new THREE.Color(0xff4a10), clamp(py / (0.9 * s) + 0.4, 0, 1)).multiplyScalar(1.45);
  k.add('fire', new THREE.ConeGeometry(0.35 * s, 1.0 * s, 7), { p: [x, y + 0.45 * s, z], cfn: fc });
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; k.add('fire', new THREE.ConeGeometry(0.18 * s, 0.6 * s, 6), { p: [x + Math.cos(a) * 0.2 * s, y + 0.3 * s, z + Math.sin(a) * 0.2 * s], r: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3], cfn: fc }); }
}
function doorSunTexture() {
  return ctex('templeDoor', 256, 256, (c, w, h) => {
    c.fillStyle = '#b89a6a'; c.fillRect(0, 0, w, h); const r = rng(4);
    for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(80,60,30,${r() * 0.12})`; c.beginPath(); c.arc(r() * w, r() * h, r() * 8, 0, 7); c.fill(); }
    c.strokeStyle = '#6a5030'; c.lineWidth = 6; c.strokeRect(10, 10, w - 20, h - 20);
    c.save(); c.translate(w / 2, h / 2); c.fillStyle = '#e8b840'; for (let i = 0; i < 12; i++) { c.rotate(TAU / 12); c.beginPath(); c.moveTo(-14, -52); c.lineTo(0, -92); c.lineTo(14, -52); c.fill(); }
    c.beginPath(); c.arc(0, 0, 54, 0, TAU); c.fill(); c.strokeStyle = '#8a5a18'; c.lineWidth = 6; c.stroke();
    c.fillStyle = '#5a3a10'; c.beginPath(); c.arc(-18, -10, 7, 0, TAU); c.arc(18, -10, 7, 0, TAU); c.fill(); c.beginPath(); c.lineWidth = 6; c.arc(0, 4, 22, 0.2, PI - 0.2); c.stroke(); c.restore();
  }, { repeat: false });
}
function drawTempleExterior(k) {
  const r = k.r; const SAND = 0xe0cfa0, MOSS = 0x6aa84f;
  const tiers = [[22, 0, 3], [17, 3, 3], [12.5, 6, 2.5], [8.5, 8.5, 2], [5, 10.5, 1.5]];
  const DW = 3.0, DH = 2.7, NZ0 = 6.9; // door notch in tier 2 front face
  tiers.forEach(([S, y0, h], i) => {
    const c = { color: SAND, jit: 0.04, uv: 0.33, shade: (x, y) => 0.86 + 0.14 * clamp((y + h / 2) / h, 0, 1) };
    if (i === 1) {
      const side = (S / 2 - DW / 2);
      for (const sx of [-1, 1]) { k.box('stone', side, h, S, sx * (DW / 2 + side / 2), y0 + h / 2, 0, c); k.colBox(sx * (DW / 2 + side / 2), y0 + h / 2, 0, side, h, S); }
      k.box('stone', DW, h, NZ0 + S / 2, 0, y0 + h / 2, (NZ0 - S / 2) / 2, c); k.colBox(0, y0 + h / 2, (NZ0 - S / 2) / 2, DW, h, NZ0 + S / 2);
      k.box('stone', DW, h - DH, S / 2 - NZ0, 0, y0 + DH + (h - DH) / 2, (NZ0 + S / 2) / 2, c);
      k.add('black', new THREE.PlaneGeometry(DW, DH), { p: [0, y0 + DH / 2, NZ0 + 0.01], uv: false });
    } else { k.box('stone', S, h, S, 0, y0 + h / 2, 0, c); k.colBox(0, y0 + h / 2, 0, S, h, S, { walk: i === 0 }); }
    k.box('stone', S + 0.35, 0.3, S + 0.35, 0, y0 + h - 0.15, 0, { color: 0xc8b07a, uv: 0.5 });
    // zigzag frieze on the front + moss along the top edges
    for (let j = 0; j < Math.floor(S / 1.2); j++) { const x = -S / 2 + 0.6 + j * 1.2; if (i === 1 && Math.abs(x) < DW / 2 + 0.5) continue; k.add('stone', new THREE.BoxGeometry(0.5, 0.5, 0.1), { p: [x, y0 + h - 0.7, S / 2 + 0.03], r: [0, 0, PI / 4], color: 0xb89a6a }); }
    for (let j = 0; j < S * 0.8; j++) { const side = r.int(0, 3); const t = r.range(-S / 2, S / 2); const [mx, mz] = [[t, S / 2], [S / 2, t], [t, -S / 2], [-S / 2, t]][side]; if (side === 0 && Math.abs(mx) < 3) continue; k.add('leaf', lumpGeo(0.35 + r() * 0.3, j + i * 40, 0, 0.3), { p: [mx, y0 + h + 0.05, mz], s: [1.4, 0.45, 1.4], color: r.pick([MOSS, 0x5a9a3f, 0x7ab85a]) }); }
    if (i < 4) for (let j = 0; j < 4 + i; j++) { const side = r.int(0, 3); const t = r.range(-S / 2 + 1, S / 2 - 1); if (side === 0 && Math.abs(t) < 3.5) continue; const ang = [0, PI / 2, PI, -PI / 2][side]; const [vx, vz] = [[t, S / 2], [S / 2, -t], [-t, -S / 2], [-S / 2, t]][side]; vine(k, vx, y0 + h, vz, r.range(1.2, h * 0.9), ang); }
  });
  // big smiling sun on tier 3 + small ones on tier 1
  sunFace(k, 0, 7.25, 6.25 + 0.2, 1.1, { color: 0xf2c14e }); for (const sx of [-1, 1]) sunFace(k, sx * 7.5, 1.6, 11.12, 0.8, { color: 0xe8b848, ry: 0 });
  // golden sun disc on the shrine
  k.box('stone', 1.4, 1.2, 0.8, 0, 12.6, 0, { color: SAND }); sunFace(k, 0, 14.2, 0.2, 1.3, { mat: 'gold', color: 0xffd34a, rim: 0xffe680, dark: 0x8a5a10, cheek: 0xffb070 });
  // door frame + stone door
  k.push(0, 3, 8.5, 0);
  for (const sx of [-1, 1]) k.box('stone', 0.6, DH + 0.3, 0.4, sx * (DW / 2 + 0.3), DH / 2 + 0.15, 0.2, { color: 0xc8b07a, uv: 0.6 });
  k.box('stone', DW + 1.6, 0.6, 0.5, 0, DH + 0.45, 0.25, { color: 0xc8b07a, uv: 0.6 });
  for (let j = 0; j < 7; j++) k.sph('paint', 0.12, -1.8 + j * 0.6, DH + 0.45, 0.52, { color: 0xf2c14e, ws: 6, hs: 4 });
  k.pop();
  const doorMat = mat('bld:templeDoor', () => new THREE.MeshStandardMaterial({ map: doorSunTexture(), roughness: 0.9 }));
  const dg = new THREE.BoxGeometry(DW + 0.1, DH + 0.05, 0.5); const door = new THREE.Mesh(dg, [mat('bld:tdside', () => new THREE.MeshStandardMaterial({ color: 0xa88a5a, roughness: 0.9 })), mat('bld:tdside', () => null), mat('bld:tdside', () => null), mat('bld:tdside', () => null), doorMat, doorMat]);
  door.castShadow = true; door.receiveShadow = true; door.name = 'templeDoor';
  const doorY = 3 + DH / 2; k.attach(door, 0, doorY, NZ0 + 0.3); k.group.userData.door = door;
  const dc = k.colBox(0, doorY, NZ0 + 0.3, DW, DH, 0.5, { id: 'templeDoor' });
  const ud = k.group.userData; ud.doorOpen = 0;
  ud.setDoorOpen = (t) => { t = clamp(t, 0, 1); ud.doorOpen = t; door.position.y = doorY + t * (DH + 0.1); door.rotation.z = Math.sin(t * PI) * 0.02; const open = t > 0.9; dc.disabled = open; if (ud.onColliderToggle) ud.onColliderToggle('templeDoor', !open); };
  // front stairs with balustrades ending in cute stone serpent heads
  const N = 10, rise = 0.3, tread = 0.52, SW = 5;
  for (let i = 0; i < N; i++) { const top = (i + 1) * rise; const z0 = 11 + (N - 1 - i) * tread; const d = (i + 1) * tread; k.box('stone', SW, top + 0.3, tread, 0, (top - 0.3) / 2, z0 + tread / 2, { color: i % 2 ? 0xe8d8b0 : 0xd8c49a, uv: 0.5 }); k.colBox(0, (top - 0.3) / 2, z0 + tread / 2, SW, top + 0.3, tread + 0.01, { walk: true }); void d; }
  for (const sx of [-1, 1]) {
    for (let i = 0; i < N; i++) { const top = (i + 1) * rise + 0.7; const z0 = 11 + (N - 1 - i) * tread; k.box('stone', 0.7, top + 0.3, tread, sx * (SW / 2 + 0.35), (top - 0.3) / 2, z0 + tread / 2, { color: 0xc8b07a, uv: 0.5 }); k.colBox(sx * (SW / 2 + 0.35), (top - 0.3) / 2, z0 + tread / 2, 0.7, top + 0.3, tread); }
    const hz = 11 + N * tread + 0.25; k.add('stone', new THREE.SphereGeometry(0.55, 10, 8), { p: [sx * (SW / 2 + 0.35), 0.9, hz], s: [1, 0.85, 1.25], color: 0x8ab85a });
    for (const ex of [-1, 1]) { k.sph('paint', 0.13, sx * (SW / 2 + 0.35) + ex * 0.22, 1.12, hz + 0.45, { color: 0xffffff, ws: 6, hs: 5 }); k.sph('paint', 0.07, sx * (SW / 2 + 0.35) + ex * 0.22, 1.13, hz + 0.56, { color: 0x111111, ws: 5, hs: 4 }); }
    k.add('paint', new THREE.TorusGeometry(0.22, 0.04, 4, 10, PI), { p: [sx * (SW / 2 + 0.35), 0.78, hz + 0.6], r: [0, 0, PI], color: 0x3a2a10 });
    k.colCyl(sx * (SW / 2 + 0.35), 0, hz, 0.6, 1.4);
    brazier(k, sx * 3.4, 3, 9.9); k.colCyl(sx * 3.4, 3, 9.9, 0.5, 1.6);
  }
  k.door(0, 3, 9.4, PI, 'temple', 'ورود به معبد خورشید');
  k.spot('door', 0, 3, 9.6, PI); k.spot('stairs', 0, 0, 11 + N * tread + 1.5, PI); k.spot('terrace', -2.2, 3, 10.2, PI);
}
export function templeExterior() { const k = new Kit(41); drawTempleExterior(k); return k.finish(); }

// ---------------------------------------------------------------- cave entrances
const CAVE_PAL = { rock: [0xa89c90, 0x8a8078], crystal: [0x8a7ab0, 0x6a5a90], skull: [0xeadfc4, 0xd8cab0], waterfall: [0x8a9a7a, 0x6a8a5a] };
function crystalCluster(k, x, y, z, s, col, n = 5) {
  const cm = k.M.crystal(col);
  for (let i = 0; i < n; i++) { const a = i / n * TAU + k.r() * 0.5; const t = i === 0 ? 0 : 0.35 + k.r() * 0.3; const h = s * (i === 0 ? 1.4 : 0.7 + k.r() * 0.5);
    const g = new THREE.CylinderGeometry(0.16 * s, 0.2 * s, h, 6); const tip = new THREE.ConeGeometry(0.16 * s, 0.35 * s, 6); tip.translate(0, h / 2 + 0.175 * s, 0); const merged = [g, tip];
    for (const gg of merged) k.add(cm, gg, { p: [x + Math.cos(a) * t * s * 0.5, y + h / 2 * Math.cos(t), z + Math.sin(a) * t * s * 0.5], r: [Math.sin(a) * t, 0, -Math.cos(a) * t] }); }
}
function drawCaveEntrance(k, style = 'rock') {
  const r = k.r; const [C1, C2] = CAVE_PAL[style] || CAVE_PAL.rock; const MW = 3.8, MH = 4.4;
  const lump = (x, y, z, s, sc = [1, 1, 1], col = C1, coll = true) => { k.add('rock', lumpGeo(s, Math.round(x * 13 + y * 7 + z * 3), 1, 0.28), { p: [x, y, z], s: sc, color: col, jit: 0.05, shade: (px, py) => 0.8 + 0.2 * clamp(py / s + 0.5, 0, 1) }); if (coll && y - s * sc[1] < 1.9) k.colCyl(x, Math.max(-0.5, y - s * sc[1]), z, s * Math.min(sc[0], sc[2]) * 0.85, s * sc[1] * 2); };
  // arch
  for (const sx of [-1, 1]) { lump(sx * (MW / 2 + 1.1), 1.3, 0.2, 1.5, [1, 1.1, 1]); lump(sx * (MW / 2 + 1.0), 3.4, -0.1, 1.35); lump(sx * (MW / 2 + 0.6), 5.0, -0.1, 1.2, [1, 1, 1], C2); lump(sx * (MW / 2 + 2.8), 1.0, -0.8, 1.4, [1.2, 0.8, 1], C2); }
  lump(0, MH + 1.3, 0, 1.5, [1.4, 0.9, 1.1]); lump(-1.4, MH + 0.9, 0.2, 1.0, [1, 1, 1], C2); lump(1.5, MH + 1.0, 0.1, 1.0, [1, 1, 1], C2);
  // hill behind
  lump(0, 3.0, -4.5, 4.2, [1.3, 1.0, 0.9], C2); lump(-5.2, 2.0, -3.8, 3.0, [1, 0.9, 1]); lump(5.2, 2.2, -3.8, 3.1, [1, 0.9, 1]);
  // dark tunnel + mouth
  k.add('rock', new THREE.CylinderGeometry(MW / 2 + 0.2, MW / 2 + 0.2, 3.2, 12, 1, true, -PI / 2, PI), { p: [0, MH - MW / 2 - 0.2, -1.2], r: [PI / 2, 0, 0], color: 0x3a3430, uv: 0.3, cfn: undefined });
  const sh = new THREE.Shape(); sh.moveTo(-MW / 2 - 0.2, -0.1); sh.lineTo(MW / 2 + 0.2, -0.1); sh.lineTo(MW / 2 + 0.2, MH - MW / 2 - 0.2); sh.absarc(0, MH - MW / 2 - 0.2, MW / 2 + 0.2, 0, PI, false); sh.lineTo(-MW / 2 - 0.2, -0.1);
  const mg = new THREE.ShapeGeometry(sh, 10); const pos = mg.attributes.position; const uv = new Float32Array(pos.count * 2); for (let i = 0; i < pos.count; i++) { uv[i * 2] = pos.getX(i) / (MW + 0.4) + 0.5; uv[i * 2 + 1] = pos.getY(i) / MH; } mg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  k.add('dark', mg, { p: [0, 0, -2.6], uv: false });
  k.add('rock', new THREE.BoxGeometry(MW + 0.4, 3.2, 0.2), { p: [0, -0.05, -1.2], r: [PI / 2, 0, 0], color: 0x5a524a });
  k.colBox(0, MH / 2, -2.4, MW + 0.6, MH, 0.4);
  for (let i = 0; i < 9; i++) k.add('rock', lumpGeo(0.25 + r() * 0.35, i + 50, 0, 0.3), { p: [r.range(-4, 4), 0.05, r.range(1, 3.5)], s: [1, 0.5, 1], color: C2 });
  if (style === 'rock') {
    for (const sx of [-1, 1]) k.box('wood', 0.25, MH - 0.6, 0.25, sx * (MW / 2 - 0.1), (MH - 0.6) / 2, 0.4, { color: 0x7a4a26, wonk: 0.04 });
    k.box('wood', MW + 0.4, 0.3, 0.3, 0, MH - 0.5, 0.4, { color: 0x6b4226 }); lanternGeo(k, 0.8, MH - 0.65, 0.4, 0.9);
    crateAt(k, 2.9, 0, 1.8, 0.8, 0.3); k.colBox(2.9, 0.4, 1.8, 0.9, 0.8, 0.9, { rot: 0.3 }); barrelAt(k, -2.7, 0, 1.9); k.colCyl(-2.7, 0, 1.9, 0.45, 1);
    k.push(-3.2, 0, 3.4, 0.4); signBoard(k, 'غار قاچاقچی‌ها', 0, 1.6, 0, 0.35, { back: true, bg: 0x5a3a22, thick: 0.05 }); k.cyl('wood', 0.06, 0.07, 1.5, 0, 0.75, -0.05, { color: 0x6b4226 }); k.pop(); k.colCyl(-3.2, 0, 3.4, 0.12, 1.6);
  } else if (style === 'crystal') {
    const cc = [0xc05aff, 0x4ae0ff, 0xff5ac8, 0x6aff9a];
    for (const [x, y, z, s] of [[-2.9, 0.1, 1.4, 1.5], [3.0, 0.2, 1.3, 1.8], [-2.3, 5.6, 1.0, 1.0], [2.0, 5.8, 0.9, 1.2], [-5.5, 2.8, -0.8, 1.6], [5.6, 3.0, -0.6, 1.5], [0.4, 6.4, 0.6, 1.3], [-4.4, 0.0, 2.3, 0.9]]) crystalCluster(k, x, y, z, s, cc[Math.abs(Math.round(x * 3)) % 4]);
    const inner = mat('bld:cglow', () => new THREE.MeshBasicMaterial({ color: 0x8a4ad8, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    k.add(inner, new THREE.CircleGeometry(1.6, 16), { p: [0, 1.8, -2.5] }); k.light(0, 1.6, -1.6, 0xb070ff, 1.4);
  } else if (style === 'skull') {
    k.add('rock', new THREE.SphereGeometry(2.6, 18, 14), { p: [0, MH + 1.8, 0.2], s: [1.25, 1.0, 0.9], color: 0xf2e8d0 });
    for (const sx of [-1, 1]) { k.add('dark', new THREE.CircleGeometry(0.65, 12), { p: [sx * 1.15, MH + 2.2, 2.55], r: [0, sx * 0.3, 0], s: [1, 1.15, 1] }); k.add('rock', new THREE.TorusGeometry(0.7, 0.14, 5, 12), { p: [sx * 1.15, MH + 2.2, 2.5], r: [0, sx * 0.3, 0], s: [1, 1.15, 1], color: 0xd8cab0 }); k.sph('paint', 0.14, sx * 1.15 - 0.15, MH + 2.45, 2.62, { color: 0xffffff, ws: 6, hs: 4 }); }
    k.add('dark', new THREE.CircleGeometry(0.35, 3), { p: [0, MH + 1.45, 2.7], r: [0, 0, -PI / 2] });
    for (let i = 0; i < 8; i++) { const x = -1.75 + i * 0.5; k.add('paint', new THREE.BoxGeometry(0.42, 0.62, 0.3), { p: [x, MH + 0.42 + Math.abs(x) * 0.08, 0.95 + 0.1 * Math.cos(x)], color: 0xfffaf0 }); }
    k.add('cloth', new THREE.SphereGeometry(2.7, 16, 8, 0, TAU, 0, PI * 0.32), { p: [0, MH + 2.0, 0.2], s: [1.27, 1.05, 0.95], r: [-0.25, 0, 0], color: 0xd1442f, cfn: (px, py, pz) => (Math.hypot(px % 0.9, pz % 0.9) < 0.18 ? _c.set(0xffffff) : _c.set(0xd1442f)) });
    for (let i = 0; i < 4; i++) k.add('paint', new THREE.CylinderGeometry(0.1, 0.12, 0.3, 8), { p: [-2.6 + i * 1.7 + (i > 1 ? 0.4 : 0), 0.15, 1.6], color: 0xfff6e0 });
    for (let i = 0; i < 4; i++) flameGeo(k, -2.6 + i * 1.7 + (i > 1 ? 0.4 : 0), 0.3, 1.6, 0.18);
    k.light(0, 1.0, 1.6, 0xffb050, 1);
  } else if (style === 'waterfall') {
    const fw = MW + 1.6;
    k.add('fall', new THREE.PlaneGeometry(fw, MH + 3.2, 1, 4), { p: [0, (MH + 3.2) / 2 - 0.2, 1.25], uv: false });
    k.add('fall', new THREE.CylinderGeometry(fw / 2, fw / 2, MH + 3.0, 10, 1, true, -PI / 2, PI), { p: [0, (MH + 3) / 2 - 0.2, 1.0], s: [1, 1, 0.25], uv: false });
    k.add('water', new THREE.CircleGeometry(3.2, 18), { p: [0, 0.06, 2.6], r: [-PI / 2, 0, 0], s: [1.3, 1, 1], uv: false });
    for (let i = 0; i < 12; i++) k.add('paint', lumpGeo(0.28 + r() * 0.2, i + 30, 0, 0.3), { p: [-fw / 2 + 0.3 + i * (fw - 0.6) / 11, 0.08, 1.35 + r() * 0.2], s: [1.2, 0.45, 1], color: 0xf4fbff });
    for (let i = 0; i < 8; i++) vine(k, -3.5 + i, MH + 2.2, 0.8 + (i % 2) * 0.4, 1.5 + r() * 2.5, 0);
    for (let i = 0; i < 14; i++) k.add('leaf', lumpGeo(0.5, i + 9, 0, 0.3), { p: [r.range(-5, 5), r.range(3, 7.5), r.range(-1, 0.8)], s: [1.2, 0.5, 1], color: r.pick(LEAF) });
    for (let i = 0; i < 5; i++) { const x = r.range(-4.5, 4.5); k.cyl('paint', 0.05, 0.07, 0.3, x, 0.15, r.range(2.5, 4), { color: 0xf0e6d0, seg: 6 }); }
    k.group.userData.splash = { x: 0, y: 0.2, z: 1.6 };
  }
  k.door(0, 0, 1.0, PI, 'cave_' + style, 'ورود به غار');
  k.spot('mouth', 0, 0, 2.2, PI); k.spot('front', 0, 0, 4.5, PI);
}
export function caveEntrance(o = {}) { const k = new Kit(43); drawCaveEntrance(k, typeof o === 'string' ? o : (o.style || 'rock')); return k.finish(); }

// ---------------------------------------------------------------- the laughing skull rock (~25 m)
function displacedSphere(R, ws, hs, seed, amp) { const g = new THREE.SphereGeometry(R, ws, hs); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + amp * n3(x / R * 2 + seed, y / R * 2, z / R * 2 - seed); p.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals(); return g; }
function drawSkullRock(k) {
  const r = k.r; const BONE = 0xeee2c6; const CY = 15.5, RX = 10, RY = 9.2, RZ = 8.8;
  const zs = (x, y) => RZ * Math.sqrt(Math.max(0, 1 - (x / RX) ** 2 - ((y - CY) / RY) ** 2));
  const boneShade = (px, py, pz) => { const n = n3(px * 0.25, py * 0.25, pz * 0.25); return 0.84 + 0.2 * n; };
  k.add('rock', displacedSphere(1, 40, 28, 3, 0.05), { p: [0, CY, 0], s: [RX, RY, RZ], color: BONE, uv: 0.12,
    cfn: (px, py, pz) => (py > 0.55 && n3(px * 3, py * 3, pz * 3) > -0.05 ? _c.set(0x6aa84f).multiplyScalar(0.9 + 0.2 * py) : _c.set(BONE).multiplyScalar(boneShade(px * 10, py * 10, pz * 10))) });
  // cheekbones, brow ridges, temples
  for (const sx of [-1, 1]) {
    k.add('rock', lumpGeo(1, sx > 0 ? 5 : 6, 2, 0.12), { p: [sx * 6.0, 10.6, 5.6], s: [3.0, 2.4, 2.8], color: BONE, uv: 0.15 });
    k.add('rock', lumpGeo(1, sx > 0 ? 7 : 8, 2, 0.1), { p: [sx * 3.9, 18.6, zs(sx * 3.9, 18.6) - 0.6], r: [0, 0, -sx * 0.25], s: [2.8, 0.9, 1.2], color: 0xe4d6b6, uv: 0.15 });
  }
  // eye sockets (cave openings) with rims + happy little highlights
  const eyes = [];
  for (const sx of [-1, 1]) {
    const ex = sx * 3.9, ey = 15.3, ez = zs(ex, ey); const yaw = Math.atan2(ex / RX * 1.1, 1) * 0.9, pitch = -0.05;
    k.push(ex, 0, ez + 0.15, yaw);
    k.add('dark', new THREE.CircleGeometry(2.25, 20), { p: [0, ey, 0.0], r: [pitch, 0, 0], s: [1, 1.18, 1] });
    k.add('rock', new THREE.TorusGeometry(2.3, 0.42, 6, 22), { p: [0, ey, -0.1], r: [pitch, 0, 0], s: [1, 1.18, 1], color: 0xe0d0ae, uv: 0.4 });
    k.pop(); eyes.push([ex, ey, ez]);
  }
  // nose (upside-down heart)
  k.push(0, 0, zs(0, 11.8) + 0.25, 0);
  for (const sx of [-1, 1]) k.add('dark', new THREE.CircleGeometry(0.75, 12), { p: [sx * 0.55, 12.2, 0.05], r: [-0.2, sx * 0.2, 0] });
  k.add('dark', new THREE.CircleGeometry(1.0, 3), { p: [0, 11.6, 0.08], r: [-0.2, 0, -PI / 2], s: [1, 1.3, 1] });
  k.pop();
  // laughing mouth: upper jaw band, teeth, open dark mouth with a pink tongue, lower jaw on the ground
  k.add('rock', lumpGeo(1, 11, 2, 0.08), { p: [0, 8.7, 5.4], s: [7.2, 1.6, 3.2], color: BONE, uv: 0.15 });
  k.add('dark', new THREE.SphereGeometry(1, 20, 10, 0, TAU, 0, PI), { p: [0, 6.0, 5.8], s: [6.2, 2.0, 2.4], r: [0.1, 0, 0] });
  k.add('rock', lumpGeo(1, 12, 2, 0.08), { p: [0, 2.9, 4.9], s: [6.8, 2.6, 3.4], color: BONE, uv: 0.15 });
  k.add('paint', new THREE.SphereGeometry(1, 14, 8), { p: [0, 4.7, 7.0], s: [3.2, 0.7, 1.4], color: 0xff7a8a });
  k.add('paint', new THREE.BoxGeometry(0.08, 0.08, 1.6), { p: [0, 5.15, 7.4], color: 0xd85060 });
  for (let i = 0; i < 9; i++) { const t = (i - 4) / 4; const x = t * 5.2; const yU = 7.55 + t * t * 0.9, zU = 7.6 - t * t * 2.2; const yL = 4.55 + t * t * 0.7, zL = 7.4 - t * t * 2.2;
    k.add('paint', new THREE.CapsuleGeometry(0.55, 0.8, 3, 8), { p: [x, yU - 0.1, zU + 0.5], r: [0, -t * 0.5, 0], s: [1, 1, 0.7], color: 0xfffbf0 });
    if (i % 2 === 0 || Math.abs(t) < 0.6) k.add('paint', new THREE.CapsuleGeometry(0.5, 0.6, 3, 8), { p: [x, yL + 0.1, zL + 0.5], r: [0, -t * 0.5, 0], s: [1, 1, 0.7], color: 0xfffbf0 }); }
  // rubble base & sand
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + r() * 0.2; const d = 9 + r() * 2.5; const s = 1.2 + r() * 1.6; k.add('rock', lumpGeo(s, i + 70, 1, 0.3), { p: [Math.sin(a) * d, s * 0.35, Math.cos(a) * d * 0.85], s: [1, 0.7, 1], color: i % 3 ? 0xd8cab0 : 0xc8b898, uv: 0.3 }); if (Math.cos(a) < 0.6) k.colCyl(Math.sin(a) * d, 0, Math.cos(a) * d * 0.85, s * 0.8, s * 1.1); }
  // a little palm tuft & pirate flag on top
  k.cyl('wood', 0.12, 0.16, 3.0, 2.0, CY + RY + 1.0, -1.0, { color: 0x6b4226, r: [0, 0, 0.1] });
  const fm = mat('bldflag:skulltop', () => waveFlag(new THREE.MeshStandardMaterial({ map: flagTexture('skull', '#161616', '#ffffff'), side: THREE.DoubleSide, roughness: 0.9 })));
  const fg = new THREE.PlaneGeometry(2.4, 1.6, 12, 4); fg.translate(1.2, 0, 0); const flag = new THREE.Mesh(fg, fm); k.attach(flag, 1.85, CY + RY + 1.9, -1.0); k.group.userData.flag = flag;
  // wooden pirate staircase up to the left eye + platform
  const [ex, ey, ez] = eyes[0]; const PT = ey - 2.15; const PX0 = ex - 2.6, PX1 = ex + 2.4, PZ0 = ez - 0.1, PZ1 = ez + 2.6;
  k.box('planks', PX1 - PX0, 0.2, PZ1 - PZ0, (PX0 + PX1) / 2, PT - 0.1, (PZ0 + PZ1) / 2, { color: 0xc08a55, uv: 0.4 }); k.colBox((PX0 + PX1) / 2, PT - 0.1, (PZ0 + PZ1) / 2, PX1 - PX0, 0.2, PZ1 - PZ0, { walk: true });
  for (const [x, z] of [[PX0 + 0.2, PZ1 - 0.2], [PX1 - 0.2, PZ1 - 0.2], [PX0 + 0.2, PZ0 + 0.6], [PX1 - 0.2, PZ0 + 0.6]]) { k.box('wood', 0.25, PT, 0.25, x, PT / 2, z, { color: 0x7a4a26 }); k.colCyl(x, 0, z, 0.18, PT); }
  railing(k, V3(PX0 + 1.7, 0, PZ1 - 0.05), V3(PX1 - 0.05, 0, PZ1 - 0.05), PT, 1.0, { color: 0x8a5a33, gap: 0.5, mat: 'wood' });
  railing(k, V3(PX1 - 0.05, 0, PZ0 + 0.2), V3(PX1 - 0.05, 0, PZ1 - 0.05), PT, 1.0, { color: 0x8a5a33, gap: 0.5, mat: 'wood' });
  lanternGeo(k, PX1 - 0.05, PT + 1.6, PZ1 - 0.05, 0.9); k.box('wood', 0.12, 1.6, 0.12, PX1 - 0.05, PT + 0.8, PZ1 - 0.05, { color: 0x7a4a26 });
  const SZ = PZ1 - 0.9, SWd = 1.6; const N = Math.ceil(PT / 0.3); const sr = PT / N, tr = 0.44; const SX1 = PX0, SX0 = SX1 - N * tr;
  for (let i = 0; i < N; i++) { const top = (i + 1) * sr; const x = SX0 + (i + 0.5) * tr; k.box('planks', tr + 0.02, 0.1, SWd, x, top - 0.05, SZ, { color: 0xc89058, jit: 0.06 }); k.colBox(x, top - 0.15, SZ, tr + 0.02, 0.3, SWd, { walk: true }); }
  for (const sz of [-1, 1]) { k.beam('wood', V3(SX0, 0, SZ + sz * (SWd / 2 + 0.05)), V3(SX1, PT, SZ + sz * (SWd / 2 + 0.05)), 0.12, 0.3, { color: 0x6b4226 }); railing(k, V3(SX0, 0, SZ + sz * (SWd / 2 + 0.08)), V3(SX1, 0, SZ + sz * (SWd / 2 + 0.08)), 0, 1, { color: 0x8a5a33, mat: 'wood', collide: false, mid: false, gap: 2.0 }); }
  for (let i = 0; i < N; i += 1) { const x = SX0 + (i + 0.5) * tr; const top = (i + 1) * sr; for (const sz of [-1, 1]) k.colBox(x, top + 0.55, SZ + sz * (SWd / 2 + 0.08), tr + 0.02, 1.1, 0.12); }
  for (let x = SX0 + 2; x < SX1; x += 3) { const t = (x - SX0) / (SX1 - SX0); for (const sz of [-1, 1]) k.box('wood', 0.18, t * PT, 0.18, x, t * PT / 2, SZ + sz * 0.7, { color: 0x7a4a26 }); }
  // rail beam along the top of the stair railings (sloped)
  for (const sz of [-1, 1]) k.beam('wood', V3(SX0, 1.0, SZ + sz * (SWd / 2 + 0.08)), V3(SX1, PT + 1.0, SZ + sz * (SWd / 2 + 0.08)), 0.08, 0.08, { color: 0x9a6a3a });
  // colliders: cranium as stacked bands of two overlapping cylinders, jaw boxes
  for (let y = CY - RY + 3; y < CY + RY - 1; y += 2) { const yy = Math.abs(y + 1 - CY) < Math.abs(y - CY) ? y + 1 : y; const t = 1 - ((yy - CY) / RY) ** 2; if (t <= 0) continue; const rx = RX * Math.sqrt(t), rz = RZ * Math.sqrt(t) * 0.97; if (rz < 1) continue; const off = Math.max(0, rx - rz); for (const sx of [-1, 1]) k.colCyl(sx * off, y, 0, rz, 2); }
  k.colBox(0, 4.6, 3.0, 13.5, 9.2, 8.5); k.colBox(0, 4.6, 6.0, 10.0, 4.0, 3.0);
  k.door(ex, PT, PZ0 + 1.2, PI, 'cave_skull', 'ورود به جمجمه‌ی خندان');
  k.spot('eyeL', ex, PT, PZ0 + 1.2, PI); k.spot('eyeR', eyes[1][0], eyes[1][1], eyes[1][2] + 1, 0); k.spot('stairs', SX0 - 1.2, 0, SZ, PI / 2); k.spot('mouth', 0, 0, 10.5, PI); k.spot('top', 0, CY + RY, 0, 0);
  k.light(PX1 - 0.05, PT + 1.2, PZ1 - 0.05, 0xffb050, 1);
}
export function skullRock() { const k = new Kit(45); drawSkullRock(k); return k.finish(); }

// ---------------------------------------------------------------- small island props
function drawTotem(k) {
  const cols = [[0x2aa198, 0xf2c14e], [0xd1442f, 0x2f80c8], [0xf2c14e, 0x3c9a5a], [0x8e44ad, 0xff8a3a]]; const R = 0.62;
  k.add('stone', new THREE.CylinderGeometry(0.9, 1.0, 0.4, 10), { p: [0, 0.2, 0], color: 0xb8a888, uv: 0.6 });
  cols.forEach(([c, a], i) => {
    const y = 0.4 + i * 1.25;
    k.add('wood', new THREE.CylinderGeometry(R, R * 1.05, 1.2, 12), { p: [0, y + 0.6, 0], color: c, uv: 0.8 });
    k.add('wood', new THREE.TorusGeometry(R + 0.02, 0.07, 5, 14), { p: [0, y + 1.17, 0], r: [PI / 2, 0, 0], color: a });
    for (const sx of [-1, 1]) { k.sph('paint', 0.17, sx * 0.24, y + 0.78, R - 0.02, { color: 0xffffff, s: [1, 1.15, 0.6] }); k.sph('paint', 0.09, sx * 0.24, y + 0.76, R + 0.08, { color: 0x111111, s: [1, 1, 0.5] }); k.add('paint', new THREE.BoxGeometry(0.28, 0.06, 0.08), { p: [sx * 0.24, y + 1.0, R - 0.02], r: [0, 0, sx * (i % 2 ? 0.25 : -0.2)], color: a }); }
    if (i % 2) k.add('paint', new THREE.TorusGeometry(0.2, 0.06, 5, 10, PI), { p: [0, y + 0.42, R - 0.02], r: [0, 0, PI], color: 0x2a1a10 }); else { k.add('paint', new THREE.BoxGeometry(0.42, 0.18, 0.12), { p: [0, y + 0.4, R - 0.02], color: 0x2a1a10 }); for (let t = 0; t < 3; t++) k.box('paint', 0.1, 0.08, 0.06, -0.12 + t * 0.12, y + 0.46, R + 0.04, { color: 0xffffff }); }
    k.add('paint', new THREE.ConeGeometry(0.11, 0.3, 6), { p: [0, y + 0.6, R + 0.08], r: [PI / 2, 0, 0], color: a });
  });
  const top = 0.4 + cols.length * 1.25;
  for (const sx of [-1, 1]) k.add('wood', new THREE.BoxGeometry(1.6, 0.5, 0.12), { p: [sx * 1.25, top - 0.5, 0], r: [0, 0, sx * 0.35], color: 0xf2c14e, cfn: (px) => (Math.abs(px) > 0.5 ? _c.set(0xd1442f) : _c.set(0xf2c14e)) });
  k.add('wood', new THREE.ConeGeometry(0.5, 0.7, 10), { p: [0, top + 0.35, 0], color: 0x2aa198 }); k.add('paint', new THREE.ConeGeometry(0.15, 0.5, 4), { p: [0, top + 0.05, R + 0.1], r: [PI / 2 + 0.4, 0, 0], color: 0xff8a3a });
  k.colCyl(0, 0, 0, 0.95, top + 0.7);
}
export const totem = single(47, (k) => drawTotem(k));

function drawRuinColumn(k, seed) {
  const r = rng(seed * 13 + 1); const H = r.range(2.2, 5.2); const R = 0.5; const MARB = 0xe8e0d0; const broken = r() < 0.75;
  k.add('stone', new THREE.BoxGeometry(1.4, 0.35, 1.4), { p: [0, 0.17, 0], color: 0xd8cfbe, uv: 0.7, r: [0, r() * 0.3, 0] });
  k.add('paint', new THREE.CylinderGeometry(R * 0.92, R, H, 16), { p: [0, 0.35 + H / 2, 0], r: [r.range(-0.04, 0.04), 0, r.range(-0.04, 0.04)], color: MARB, shade: (px, py, pz) => 0.8 + 0.2 * Math.abs(Math.sin(Math.atan2(pz, px) * 8)) });
  if (broken) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.add('paint', new THREE.ConeGeometry(0.18, 0.3 + r() * 0.4, 4), { p: [Math.cos(a) * R * 0.6, 0.35 + H + 0.1, Math.sin(a) * R * 0.6], color: MARB }); }
  else { k.add('paint', new THREE.CylinderGeometry(R * 1.3, R * 0.95, 0.3, 14), { p: [0, 0.35 + H + 0.15, 0], color: MARB }); k.box('stone', 1.4, 0.25, 1.4, 0, 0.35 + H + 0.42, 0, { color: MARB }); }
  for (let i = 0; i < r.int(1, 3); i++) { const a = r() * TAU, d = 1.2 + r() * 1.3; k.add('paint', new THREE.CylinderGeometry(R * 0.92, R * 0.92, 0.7 + r() * 0.5, 14), { p: [Math.cos(a) * d, R * 0.9, Math.sin(a) * d], r: [PI / 2, a, 0], color: 0xddd4c2 }); k.colBox(Math.cos(a) * d, R * 0.9, Math.sin(a) * d, 1.0, R * 1.8, 1.0, { rot: -a }); }
  const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; const a = t * 9; pts.push(V3(Math.cos(a) * (R + 0.03), 0.35 + t * H * 0.85, Math.sin(a) * (R + 0.03))); } k.tube('leaf', new THREE.CatmullRomCurve3(pts), 0.04, { seg: 30, color: 0x3d8a3a });
  for (let i = 1; i < 10; i++) { const p = pts[i]; k.add('leaf', new THREE.SphereGeometry(0.14, 5, 4), { p: [p.x * 1.1, p.y, p.z * 1.1], s: [1, 0.5, 0.4], color: r.pick(LEAF) }); }
  for (let i = 0; i < 5; i++) k.add('leaf', lumpGeo(0.3, i + seed, 0, 0.3), { p: [r.range(-0.8, 0.8), 0.37, r.range(-0.8, 0.8)], s: [1.2, 0.4, 1.2], color: r.pick(LEAF) });
  k.colCyl(0, 0, 0, 0.75, 0.35 + H + (broken ? 0.3 : 0.6));
}
export function ruinColumn(seed = 1) { const k = new Kit(seed); drawRuinColumn(k, seed); return k.finish(); }

function drawCampfire(k) {
  for (let i = 0; i < 11; i++) { const a = i / 11 * TAU; k.add('rock', lumpGeo(0.22, i + 20, 0, 0.3), { p: [Math.cos(a) * 0.75, 0.12, Math.sin(a) * 0.75], s: [1.2, 0.8, 1], color: 0x9a948c }); }
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; k.add('wood', new THREE.CylinderGeometry(0.07, 0.09, 1.0, 6), { p: [Math.cos(a) * 0.22, 0.35, Math.sin(a) * 0.22], r: [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7], color: 0x6b4226, cfn: (px, py) => (py > 0.4 ? _c.set(0x2a1a10) : _c.set(0x7a4a26)) }); }
  k.add('paint', new THREE.CircleGeometry(0.6, 10), { p: [0, 0.03, 0], r: [-PI / 2, 0, 0], color: 0x2a2220 });
  for (let i = 0; i < 6; i++) k.ico('fire', 0.06, (k.r() - 0.5) * 0.7, 0.06, (k.r() - 0.5) * 0.7, { cfn: () => _c.setRGB(1.6, 0.4, 0.08) });
  const fk = new Kit(51); flameGeo(fk, 0, 0.05, 0, 0.9); const flame = fk.finish().group; flame.name = 'campfireFlame'; k.group.add(flame); k.group.userData.flame = flame;
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; const x = Math.cos(a) * 2.2, z = Math.sin(a) * 2.2; k.add('wood', new THREE.CylinderGeometry(0.28, 0.3, 1.8, 10), { p: [x, 0.28, z], r: [PI / 2, -a + PI / 2, 0], color: 0x8a5a3a, cfn: (px, py, pz) => (Math.abs(py) > 0.88 ? _c.set(0xe8c890) : _c.set(0x8a5a3a)) }); k.colBox(x, 0.28, z, 1.8, 0.56, 0.6, { rot: -a + PI / 2 }); k.spot('seat' + i, Math.cos(a) * 2.0, 0, Math.sin(a) * 2.0, Math.atan2(-Math.cos(a), -Math.sin(a))); }
  k.add('metal', new THREE.CylinderGeometry(0.25, 0.2, 0.3, 10, 1, true), { p: [0.0, 1.15, 0], color: 0x2b2d31 }); k.beam('wood', V3(-0.9, 0, 0), V3(-0.1, 1.5, 0), 0.05, 0.05, { color: 0x6b4226 }); k.beam('wood', V3(0.9, 0, 0), V3(0.1, 1.5, 0), 0.05, 0.05, { color: 0x6b4226 }); k.box('wood', 0.04, 0.04, 0.1, 0, 1.5, 0, { color: 0x6b4226 });
  k.colCyl(0, 0, 0, 0.95, 0.5);
  k.light(0, 0.9, 0, 0xff8a3a, 1.6);
}
export const campfireRing = single(49, (k) => drawCampfire(k));

function drawHut(k) {
  const R = 2.3, WH = 2.3; const r = k.r;
  k.add('wood', new THREE.CylinderGeometry(R + 0.3, R + 0.4, 0.35, 14), { p: [0, 0.17, 0], color: 0x9a6a40 });
  const n = 26; for (let i = 0; i < n; i++) { const a = i / n * TAU; if (Math.abs(wrapA(a)) < 0.3) continue; k.add('wood', new THREE.CylinderGeometry(0.13, 0.14, WH, 6), { p: [Math.sin(a) * R, 0.35 + WH / 2, Math.cos(a) * R], color: r.pick([0xd8b070, 0xc8a060, 0xe0c080]), shade: (px, py) => (Math.abs(py - 0.3) < 0.08 || Math.abs(py + 0.5) < 0.08 ? 0.6 : 1) }); }
  k.add('dark', new THREE.PlaneGeometry(1.2, 1.9), { p: [0, 0.35 + 0.95, R - 0.3] });
  k.add('straw', new THREE.ConeGeometry(R + 1.0, 2.6, 16, 3, true), { p: [0, 0.35 + WH + 1.15, 0], color: 0xf2d27a, uv: 0.6 });
  k.add('straw', new THREE.CylinderGeometry(R + 1.0, R + 1.05, 0.35, 16, 1, true), { p: [0, 0.35 + WH - 0.25, 0], color: 0xe8c060 });
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; k.add('straw', new THREE.ConeGeometry(0.2, 0.5, 4), { p: [Math.sin(a) * (R + 1.0), 0.35 + WH - 0.55, Math.cos(a) * (R + 1.0)], r: [PI, 0, 0], color: 0xe8c060 }); }
  k.add('straw', new THREE.CylinderGeometry(0.1, 0.35, 0.6, 8), { p: [0, 0.35 + WH + 2.5, 0], color: 0xd8b060 }); k.add('paint', new THREE.TorusGeometry(0.28, 0.06, 4, 10), { p: [0, 0.35 + WH + 2.3, 0], r: [PI / 2, 0, 0], color: 0xd1442f });
  for (let i = 0; i < 5; i++) k.add('gloss', new THREE.TorusGeometry(0.15, 0.04, 5, 8, 1.6), { p: [1.2 + i * 0.06, 1.9, R + 0.35], r: [0, 0.3 * i, 1.6], color: 0xffd93b });
  for (const [x, z] of [[-1.5, 2.6], [1.9, 2.0]]) { k.sph('wood', 0.22, x, 0.22, z, { color: 0x6b4226 }); }
  k.box('wood', 1.4, 0.12, 0.5, 0, 0.06, R + 0.6, { color: 0x9a6a40 });
  k.colCyl(0, 0, 0, R + 0.35, WH + 0.5); k.spot('door', 0, 0, R + 1.2, PI);
}
export const hut = single(53, (k) => drawHut(k));

function drawIgloo(k) {
  const R = 2.7;
  const g = new THREE.SphereGeometry(R, 14, 7, 0, TAU, 0, PI / 2);
  k.add('snow', g, { color: 0xffffff, uv: 0.4, cfn: (px, py, pz, i) => { const row = Math.floor(Math.asin(clamp(py / R, 0, 1)) / (PI / 2) * 7); const col = Math.floor((Math.atan2(pz, px) + PI) / TAU * 14 + row * 0.5); return _c.set((row + col) % 2 ? 0xf4fbff : 0xdde9f5); } });
  for (let i = 1; i < 7; i++) { const y = Math.sin(i / 7 * PI / 2) * R; const rr = Math.cos(i / 7 * PI / 2) * R; k.add('snow', new THREE.TorusGeometry(rr + 0.01, 0.035, 3, 28), { p: [0, y, 0], r: [PI / 2, 0, 0], color: 0xb8cce0 }); }
  k.add('snow', new THREE.CylinderGeometry(1.0, 1.0, 1.6, 10, 1, true, -PI / 2, PI), { p: [0, 0, R + 0.4], r: [PI / 2, 0, 0], color: 0xf0f8ff, uv: 0.4 });
  k.add('snow', new THREE.BoxGeometry(2.0, 0.1, 1.6), { p: [0, 0.0, R + 0.4], color: 0xe8f0f8 });
  k.add('dark', new THREE.CircleGeometry(0.85, 12, 0, PI), { p: [0, 0.02, R + 0.9] });
  // snowman friend
  const sx = 2.9, sz = 2.2; for (const [y, rr] of [[0.55, 0.6], [1.35, 0.45], [1.95, 0.32]]) k.add('snow', new THREE.SphereGeometry(rr, 12, 8), { p: [sx, y, sz], color: 0xffffff, uv: 0.4 });
  for (const e of [-1, 1]) k.sph('paint', 0.05, sx + e * 0.12, 2.02, sz + 0.28, { color: 0x111111, ws: 5, hs: 4 }); k.add('paint', new THREE.ConeGeometry(0.06, 0.3, 6), { p: [sx, 1.95, sz + 0.42], r: [PI / 2, 0, 0], color: 0xff7a1a });
  k.add('cloth', new THREE.TorusGeometry(0.33, 0.08, 5, 12), { p: [sx, 1.68, sz], r: [PI / 2, 0, 0], color: 0xd1442f }); k.add('paint', new THREE.CylinderGeometry(0.2, 0.25, 0.3, 10), { p: [sx, 2.32, sz], color: 0x2a2a3a }); k.add('paint', new THREE.CylinderGeometry(0.34, 0.34, 0.04, 12), { p: [sx, 2.18, sz], color: 0x2a2a3a });
  k.add('snow', new THREE.CircleGeometry(0.5, 10), { p: [-3.2, 0.02, 2.4], r: [-PI / 2, 0, 0], color: 0x2a6a9a }); k.add('wood', new THREE.CylinderGeometry(0.02, 0.02, 1.4, 4), { p: [-3.0, 0.6, 2.2], r: [0, 0, 0.6], color: 0x6b4226 });
  k.colCyl(0, 0, 0, R, R); k.colBox(0, 0.7, R + 0.4, 2.0, 1.4, 1.6); k.colCyl(sx, 0, sz, 0.6, 2.4);
  k.spot('door', 0, 0, R + 1.8, PI);
}
export const igloo = single(55, (k) => drawIgloo(k));

function drawShipwreck(k, seed = 1, size = 1) {
  const r = rng(seed * 97 + 3); const L = 16 * size, B = 2.5 * size, D = 3.2 * size;
  const roll = r.range(0.3, 0.5) * r.sign(), pitch = r.range(-0.08, 0.12); const breakAt = r.range(0.25, 0.4);
  const hw = (t) => B * Math.pow(Math.max(0, Math.sin(Math.min(1, t * 1.05 + 0.02) * PI)), 0.55);
  const m = new THREE.Matrix4().compose(V3(0, D * 0.62, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, roll, 'YXZ')), V3(1, 1, 1));
  k.pushM(m);
  // hull shell from planks (quads), broken at the stern part and with holes
  const NS = 18, NA = 10; const pos = []; const col = [];
  const P = (t, a) => { const w = hw(t); return [Math.sin(a) * w, -Math.cos(a) * D * (0.4 + 0.6 * Math.sin(Math.min(1, t * 1.1) * PI) ** 0.3) + D * 0.15 + (t > 0.85 ? (t - 0.85) * D * 2 : 0), (t - 0.5) * L]; };
  for (let i = 0; i < NS; i++) for (let j = 0; j < NA; j++) {
    const t0 = i / NS, t1 = (i + 1) / NS; const a0 = -PI / 2 + j / NA * PI, a1 = -PI / 2 + (j + 1) / NA * PI;
    const jag = breakAt + Math.sin(j * 2.3 + seed) * 0.06; if (t0 < jag - 0.04) continue; if (r() < 0.06 && j > 1 && j < NA - 2) continue;
    const q = [P(t0, a0), P(t1, a0), P(t1, a1), P(t0, a1)]; const c = (j % 2 ? 0.85 : 1) * (0.75 + 0.25 * j / NA);
    for (const idx of [0, 1, 2, 0, 2, 3]) { pos.push(...q[idx]); col.push(c); }
  }
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.computeVertexNormals();
  const shell = mat('bld:wreckShell', () => new THREE.MeshStandardMaterial({ vertexColors: true, map: woodPlanks({ base: 0xf2dfc4, planks: 8, seed: 21 }), side: THREE.DoubleSide, roughness: 0.9 }));
  { const p = hg.attributes.position; const cc = new Float32Array(p.count * 3); const base = new THREE.Color(0xb08a62), alg = new THREE.Color(0x5a8a6a); for (let i = 0; i < p.count; i++) { const k0 = col[i] ?? 1; const y = p.getY(i); const c = base.clone().lerp(alg, clamp(-(y - D * 0.1) / D, 0, 0.7)); cc[i * 3] = c.r * k0; cc[i * 3 + 1] = c.g * k0; cc[i * 3 + 2] = c.b * k0; } hg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); boxUV(hg, 0.35); }
  k.add(shell, hg, { uv: false });
  // exposed ribs at the break, keel, broken deck, mast stump
  for (let i = 0; i < 6; i++) { const t = breakAt - 0.08 + i * 0.12; if (t > 0.95) break; const w = hw(t); k.add('wood', new THREE.TorusGeometry(1, 0.08 * size, 4, 10, PI), { p: [0, D * 0.15, (t - 0.5) * L], r: [0, 0, PI], s: [w, D * 0.85, 1], color: 0x6b4a30 }); }
  k.box('wood', 0.35 * size, 0.4 * size, L * (1 - breakAt + 0.05), 0, -D * 0.82, (breakAt + 1) / 2 * L - L / 2, { color: 0x5a4030 });
  for (let i = 0; i < 9; i++) { const t = breakAt + 0.06 + i * 0.07; if (r() < 0.3) continue; const w = hw(t) * 0.92; k.box('planks', w * 2 * r.range(0.5, 1), 0.08, 0.35 * size, (r() - 0.5) * w * 0.4, D * 0.15, (t - 0.5) * L, { color: 0x9a7a5a, r: [0, (r() - 0.5) * 0.2, 0] }); }
  const mz = (0.6 - 0.5) * L; k.cyl('wood', 0.28 * size, 0.32 * size, 3.2 * size, 0, D * 0.15 + 1.5 * size, mz, { color: 0x7a5a3a });
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.add('wood', new THREE.ConeGeometry(0.1 * size, 0.5 * size * (0.6 + r()), 4), { p: [Math.cos(a) * 0.18 * size, D * 0.15 + 3.1 * size + 0.1, mz + Math.sin(a) * 0.18 * size], color: 0xc8a070 }); }
  for (let i = 0; i < 14; i++) { const t = r.range(breakAt, 0.95), a = r.range(-1.2, 1.2); const p = P(t, a); k.ico('paint', 0.08 * size + r() * 0.05, p[0] * 1.03, p[1], p[2], { color: r.pick([0xe8e0d0, 0xc8d8c0, 0xb0a090]) }); }
  for (let i = 0; i < 8; i++) { const t = r.range(breakAt, 0.95); const p = P(t, r.range(-1.3, 1.3)); k.add('leaf', new THREE.ConeGeometry(0.12 * size, 1.2 * size, 4), { p: [p[0] * 1.02, p[1] + 0.5 * size, p[2]], r: [r.range(-0.3, 0.3), 0, r.range(-0.3, 0.3)], s: [1, 1, 0.3], color: r.pick([0x3d8a5a, 0x5aa86a, 0x2a7a4a]) }); }
  k.pop();
  // scattered planks & a cannon nearby
  for (let i = 0; i < 4; i++) { const x = r.range(-4, 4) * size, z = r.range(-L * 0.7, -L * 0.3); k.box('planks', 0.3 * size, 0.08, r.range(1.5, 3) * size, x, 0.05, z, { r: [0, r() * PI, r.range(-0.1, 0.1)], color: 0x8a6a4a }); }
  cannonGeo(k, B * 1.8, 0, r.range(-2, 2) * size, r() * TAU, size); k.colBox(B * 1.8, 0.4 * size, 0, 1.2 * size, 0.8 * size, 1.6 * size);
  // colliders (yaw only): hull sections
  for (let i = 0; i < 3; i++) { const t0 = breakAt + i * (1 - breakAt) / 3, t1 = t0 + (1 - breakAt) / 3; const tm = (t0 + t1) / 2; const w = hw(tm) * 2 * Math.cos(roll) + D * Math.abs(Math.sin(roll)); k.colBox(Math.sin(roll) * -D * 0.25, D * 0.45, (tm - 0.5) * L, w, D * 1.1, (t1 - t0) * L); }
  k.colCyl(0, D * 0.6, mz, 0.4 * size, 3.5 * size);
  k.spot('inside', 0, D * 0.2, ((breakAt + 0.15) - 0.5) * L, 0); k.spot('treasure', B * 0.3, 0, (breakAt - 0.5) * L - 1.5 * size, 0); k.spot('deck', 0, D * 0.55, 0.1 * L, 0);
}
export function shipwreck(o = {}) { const k = new Kit(57); drawShipwreck(k, o.seed ?? 1, o.size ?? 1); return k.finish(); }

// helpers shared with src/world/interiors.js
export { lanternGeo, flowerPot, flowerCluster, barrelAt, crateAt, sack, coil, signBoard, crystalCluster, vine, cannonGeo, cannonballs, fishGeo, vase, bunting, hangLanterns, hangingCloth, ctex, boxUV, railing, telescopeGeo, lifeRing, displacedSphere, ropeCurve, triPrism, stripesY, awning, windowUnit, doorUnit, roundWindow, brazier, spokeWheel, fruitPile, tray, spiceMound, n3, FLOWER, LEAF, AWNINGS, FRUIT };
