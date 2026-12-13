// Gameplay props (treasure chests, museum items, floating loot, dig spots, tools, camp & beach things) and
// water / weather effect meshes (waterfall, lava flow, rainbow, lightning, storm wall, whirlpool, quest marker).
// Everything is procedural; static parts are merged per material, animated parts are separate children.
import * as THREE from 'three';
import { rng, clamp, lerp, TAU } from '../core/util.js';
import { parchmentCanvas, makeCanvas, lavaTexture, cloudTexture, tileNoise, drawEmblem } from '../core/textures.js';
import { mat, std, GeoBatch } from '../core/materials.js';
import { variantMesh } from './nature.js';
import { ITEMS } from '../world/data.js';

const V3 = THREE.Vector3;
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
// matrix from position / euler rotation / scale
function M(p = [0, 0, 0], r = [0, 0, 0], s = 1) {
  return new THREE.Matrix4().compose(new V3(...p), _q.setFromEuler(_e.set(r[0], r[1], r[2], r[3] || 'XYZ')).clone(), Array.isArray(s) ? new V3(...s) : new V3(s, s, s));
}
const C = (h) => new THREE.Color(h);
function canvasTex(canvas, { srgb = true, repeat = false } = {}) {
  const t = new THREE.CanvasTexture(canvas); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const texCache = new Map();
const ctex = (key, fn) => { if (!texCache.has(key)) texCache.set(key, fn()); return texCache.get(key); };
// vertex-colour a geometry: color = hex | fn(c, x, y, z) (local coords)
function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo; const P = g.attributes.position; const arr = new Float32Array(P.count * 3); const c = new THREE.Color();
  for (let i = 0; i < P.count; i++) { if (typeof color === 'function') { c.setRGB(1, 1, 1); color(c, P.getX(i), P.getY(i), P.getZ(i), i); } else c.set(color); arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); return g;
}
const vcMat = (rough = 0.65, extra = {}) => mat(`propsVC:${rough}:${JSON.stringify(extra)}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, ...extra }));
function build(fn, target = new THREE.Group(), opts) { const b = new GeoBatch(); fn(b); b.build(target, opts); return target; }
function shadowAll(g, cast = true, recv = true) { g.traverse((o) => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = recv; } }); return g; }


// ---------------------------------------------------------------- props palette
// Grayscale detail maps multiplied by material colour (colour stays exactly the hex given), and metals tuned to
// read bright without an environment map (the game has none).
function grayTex(key, size, fill) {
  return ctex('gray:' + key, () => {
    const { canvas, ctx } = makeCanvas(size); const img = ctx.createImageData(size, size); const d = img.data;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const v = clamp(fill(x, y), 0, 1) * 255; const o = (y * size + x) * 4; d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255; }
    ctx.putImageData(img, 0, 0); return canvasTex(canvas, { srgb: true, repeat: true });
  });
}
const N128 = (() => { let n = null; return () => n || (n = tileNoise(128, 4, 4, 77)); })();
const N256 = (() => { let n = null; return () => n || (n = tileNoise(256, 5, 4, 78)); })();
const grainTex = () => grayTex('grain', 128, (x, y) => { const n = N128()[y * 128 + x]; const g = Math.sin(y * 0.55 + n * 12) * 0.5 + 0.5; return 0.74 + g * 0.16 + (n - 0.5) * 0.22; });
function plankFill(planks, x, y) {
  const ph = 256 / planks; const i = Math.floor(y / ph), py = (y % ph) / ph; const n = N256()[y * 256 + x];
  const g = Math.sin(x * 0.05 + i * 7 + Math.sin(y * 0.3 + i) * 1.6 + n * 9) * 0.5 + 0.5;
  let k = (0.84 + ((i * 37) % 7) * 0.025) * (0.82 + 0.18 * g) * (0.9 + n * 0.2);
  if (py < 0.05) k *= 0.45; else if (py < 0.11) k *= 1.07; else if (py > 0.93) k *= 0.85;
  const jx = ((i * 97) % 200) + 28; if (Math.abs(x - jx) < 1.2) k *= 0.45;
  for (const s of [-6, 6]) for (const yy of [0.3, 0.7]) { const dx = x - (jx + s), dy = y - (i * ph + ph * yy); if (dx * dx + dy * dy < 5) k = 0.35; }
  return k;
}
const plankTex = (planks = 4) => grayTex('planks' + planks, 256, (x, y) => plankFill(planks, x, y));
const staveTex = (n = 8) => grayTex('staves' + n, 256, (x, y) => plankFill(n, y, x)); // vertical boards
const noiseTex = () => grayTex('noise', 128, (x, y) => 0.8 + N128()[y * 128 + x] * 0.3);
const ropeTex = () => grayTex('rope', 64, (x, y) => { const t = ((x + y * 1.0) % 16) / 16; return 0.6 + Math.sin(t * Math.PI) * 0.4; });
const WOOD = (color = 0x9a6434) => mat(`pWood:${color}`, () => new THREE.MeshStandardMaterial({ color, map: grainTex(), roughness: 0.82 }));
const PLANKS = (color = 0xa8743f, n = 4) => mat(`pPlanks:${color}:${n}`, () => new THREE.MeshStandardMaterial({ color, map: plankTex(n), roughness: 0.85 }));
const STAVES = (color = 0xa8743f, n = 8) => mat(`pStaves:${color}:${n}`, () => new THREE.MeshStandardMaterial({ color, map: staveTex(n), roughness: 0.85 }));
const IRON = (color = 0x4a4d55) => mat(`pIron:${color}`, () => new THREE.MeshStandardMaterial({ color, map: noiseTex(), roughness: 0.42, metalness: 0.55 }));
const ROPE = (color = 0xc9a066) => mat(`pRope:${color}`, () => { const t = ropeTex().clone(); t.needsUpdate = true; t.repeat.set(1, 6); return new THREE.MeshStandardMaterial({ color, map: t, roughness: 0.95 }); });
const GOLD = () => mat('pGold', () => new THREE.MeshStandardMaterial({ color: 0xffc23a, roughness: 0.28, metalness: 0.62, emissive: 0x8a5200, emissiveIntensity: 0.42 }));
const SILVER = () => mat('pSilver', () => new THREE.MeshStandardMaterial({ color: 0xe6eef6, roughness: 0.22, metalness: 0.55, emissive: 0x2a3440, emissiveIntensity: 0.4 }));

// ---------------------------------------------------------------- shared materials & textures
const gemMat = (color, glow = 0.35) => mat(`gem:${color}:${glow}`, () => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.1, metalness: 0.25, flatShading: true }));
const velvetMat = (color) => mat(`velvet:${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.95 }));
const pearlMat = () => mat('pearl', () => new THREE.MeshStandardMaterial({ color: 0xfaf3e8, roughness: 0.18, metalness: 0.1, emissive: 0x302820, emissiveIntensity: 0.3 }));
const brassMat = () => mat('brass', () => new THREE.MeshStandardMaterial({ color: 0xd9a845, roughness: 0.32, metalness: 0.9, emissive: 0x2a1800, emissiveIntensity: 0.3 }));
const darkMat = () => std(0x1a1410, { roughness: 0.9 });
function glowBasic(color, opacity = 1, key = '') {
  return mat(`glowBasic:${color}:${opacity}:${key}`, () => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
}
function gradientTex(stops = [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']], vertical = true) {
  return ctex('grad:' + JSON.stringify(stops) + vertical, () => {
    const { canvas, ctx } = makeCanvas(vertical ? 8 : 128, vertical ? 128 : 8);
    const g = vertical ? ctx.createLinearGradient(0, 128, 0, 0) : ctx.createLinearGradient(0, 0, 128, 0);
    for (const [o, c] of stops) g.addColorStop(o, c);
    ctx.fillStyle = g; ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvasTex(canvas, { srgb: false });
  });
}
function radialTex() {
  return ctex('radial', () => { const { canvas, ctx } = makeCanvas(64); const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64); return canvasTex(canvas, { srgb: false }); });
}
function coinFaceTex() {
  return ctex('coinFace', () => {
    const S = 128; const { canvas, ctx } = makeCanvas(S);
    const g = ctx.createRadialGradient(S * 0.4, S * 0.4, 4, S / 2, S / 2, S / 2); g.addColorStop(0, '#fff2b0'); g.addColorStop(0.7, '#f5c63a'); g.addColorStop(1, '#b8861a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = '#a8761a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.43, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#ffe58a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.38, 0, TAU); ctx.stroke();
    drawEmblem(ctx, 'skull', S / 2, S / 2, S * 0.48, '#c18f24', '#8a5e10');
    return canvasTex(canvas);
  });
}
const coinGeo = (() => { let g = null; return () => g || (g = new THREE.CylinderGeometry(0.1, 0.1, 0.022, 18)); })();
const coinMats = () => mat('coinMats', () => { const face = new THREE.MeshStandardMaterial({ map: coinFaceTex(), metalness: 0.45, roughness: 0.32, emissive: 0xffffff, emissiveMap: coinFaceTex(), emissiveIntensity: 0.18 }); return [GOLD(), face, face]; });


// ---------------------------------------------------------------- crate & barrel (bright, merged into a GeoBatch)
function crate(b, m, s = 0.9) {
  b.add(PLANKS(0xc68a4c, 4), new THREE.BoxGeometry(s, s, s).translate(0, s / 2, 0), m);
  const edge = WOOD(0x7a4c26); const e = 0.075 * s / 0.9;
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.add(edge, new THREE.BoxGeometry(e, s + 0.02, e).translate(x * (s / 2), s / 2, z * (s / 2)), m);
  for (const y of [0, s]) for (const [w, d] of [[s + 0.04, e], [e, s + 0.04]]) for (const o of [-1, 1]) b.add(edge, new THREE.BoxGeometry(w, e, d).translate(w > d ? 0 : o * s / 2, y, w > d ? o * s / 2 : 0), m);
  // diagonal braces on two faces
  const L = s * Math.SQRT2 * 0.92;
  b.add(edge, new THREE.BoxGeometry(L, e * 0.8, e * 0.4).rotateZ(Math.PI / 4).translate(0, s / 2, s / 2 + e * 0.15), m);
  b.add(edge, new THREE.BoxGeometry(e * 0.4, e * 0.8, L).rotateX(Math.PI / 4).translate(s / 2 + e * 0.15, s / 2, 0), m);
}
const _barrelGeo = (() => { let g = null; return () => g || (g = new THREE.LatheGeometry(Array.from({ length: 11 }, (_, i) => new THREE.Vector2(0.36 + Math.sin((i / 10) * Math.PI) * 0.08, i / 10)), 16)); })();
function barrel(b, m, color = 0xb97a42) {
  b.add(STAVES(color, 8), _barrelGeo(), m);
  const hoop = IRON(0x5a5e66);
  for (const y of [0.1, 0.9]) b.add(hoop, new THREE.CylinderGeometry(0.4, 0.4, 0.06, 16, 1, true).translate(0, y, 0), m);
  for (const y of [0.33, 0.67]) b.add(hoop, new THREE.CylinderGeometry(0.445, 0.445, 0.05, 16, 1, true).translate(0, y, 0), m);
  for (const y of [0.0, 1.0]) b.add(PLANKS(0x9a6434, 3), new THREE.CircleGeometry(0.37, 16).rotateX(y ? -Math.PI / 2 : Math.PI / 2).translate(0, y * 0.985 + 0.0075, 0), m);
  b.add(WOOD(0x6a4020), new THREE.CylinderGeometry(0.04, 0.04, 0.02, 8).translate(0.15, 0.995, 0.05), m); // bung
}

// ================================================================= TREASURE CHEST
const CHEST_KINDS = {
  wood: { wood: 0x9a6434, band: () => IRON(0x3d3f44), trim: () => GOLD(), rivet: () => IRON(0x6a6d74) },
  gold: { wood: 0x8a2e24, band: () => GOLD(), trim: () => GOLD(), rivet: () => GOLD() },
  sunken: { wood: 0x6f7560, band: () => IRON(0x6b4a30), trim: () => std(0x9a8a5a, { roughness: 0.5, metalness: 0.6 }), rivet: () => IRON(0x5a4030) },
};
export function treasureChest({ kind = 'wood' } = {}) {
  const K = CHEST_KINDS[kind] || CHEST_KINDS.wood; const r = rng(kind.length * 31 + 7);
  const group = new THREE.Group(); group.name = 'treasureChest';
  const wood = PLANKS(K.wood, 4);
  const inner = kind === 'gold' ? velvetMat(0x7a1f4a) : PLANKS(0x7a5034, 4);
  const band = K.band(), trim = K.trim(), rivet = K.rivet();
  const W = 1.0, D = 0.64, H = 0.5, t = 0.05, LR = D / 2;
  // body: open box (walls) so the inside shows when opened
  build((b) => {
    b.add(wood, new THREE.BoxGeometry(W, t, D).translate(0, t / 2, 0));
    b.add(wood, new THREE.BoxGeometry(W, H, t).translate(0, H / 2, D / 2 - t / 2));
    b.add(wood, new THREE.BoxGeometry(W, H, t).translate(0, H / 2, -D / 2 + t / 2));
    for (const s of [-1, 1]) b.add(wood, new THREE.BoxGeometry(t, H, D - 2 * t).translate(s * (W / 2 - t / 2), H / 2, 0));
    b.add(inner, new THREE.BoxGeometry(W - 2 * t - 0.002, H * 0.7, D - 2 * t - 0.002).translate(0, H * 0.35 + t, 0));
    // straps, corners, rims, feet
    for (const x of [-0.3, 0.3]) b.add(band, new THREE.BoxGeometry(0.075, H + 0.012, D + 0.024).translate(x, H / 2, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(trim, new THREE.BoxGeometry(0.07, H + 0.02, 0.07).translate(sx * W / 2, H / 2, sz * D / 2));
    b.add(band, new THREE.BoxGeometry(W + 0.03, 0.05, 0.03).translate(0, H - 0.02, D / 2 + 0.005)); b.add(band, new THREE.BoxGeometry(W + 0.03, 0.05, 0.03).translate(0, H - 0.02, -D / 2 - 0.005));
    b.add(band, new THREE.BoxGeometry(W + 0.03, 0.05, 0.03).translate(0, 0.03, D / 2 + 0.005)); b.add(band, new THREE.BoxGeometry(W + 0.03, 0.05, 0.03).translate(0, 0.03, -D / 2 - 0.005));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(trim, new THREE.SphereGeometry(0.055, 8, 6).scale(1, 0.6, 1).translate(sx * (W / 2 - 0.02), 0.0, sz * (D / 2 - 0.02)));
    // rivets on the straps and corners
    for (const x of [-0.3, 0.3]) for (const y of [0.1, 0.25, 0.4]) { b.add(rivet, new THREE.SphereGeometry(0.016, 6, 4).translate(x, y, D / 2 + 0.014)); b.add(rivet, new THREE.SphereGeometry(0.016, 6, 4).translate(x, y, -D / 2 - 0.014)); }
    // side handles
    for (const s of [-1, 1]) { b.add(band, new THREE.TorusGeometry(0.07, 0.014, 5, 10, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI).translate(s * (W / 2 + 0.03), H * 0.62, 0)); b.add(band, new THREE.BoxGeometry(0.02, 0.06, 0.18).translate(s * (W / 2 + 0.01), H * 0.66, 0)); }
    // lock plate + keyhole
    b.add(trim, new THREE.BoxGeometry(0.17, 0.17, 0.03).translate(0, H - 0.09, D / 2 + 0.02));
    b.add(darkMat(), new THREE.CylinderGeometry(0.018, 0.018, 0.012, 8).rotateX(Math.PI / 2).translate(0, H - 0.075, D / 2 + 0.037));
    b.add(darkMat(), new THREE.BoxGeometry(0.014, 0.04, 0.012).translate(0, H - 0.105, D / 2 + 0.037));
  }, group);
  // treasure heap (per chest emissive material so the game can pulse it)
  const heapMat = new THREE.MeshStandardMaterial({ color: 0xffc83a, roughness: 0.3, metalness: 1, emissive: 0xffa21a, emissiveIntensity: 0.25 });
  const heap = new THREE.Group(); group.add(heap);
  build((b) => {
    const dome = new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI / 2); dome.scale((W - 2 * t) * 0.5, 0.14, (D - 2 * t) * 0.5); b.add(heapMat, dome.translate(0, H - 0.07, 0));
    for (let i = 0; i < 18; i++) { const a = r() * TAU, d = Math.sqrt(r()); const x = Math.cos(a) * d * (W / 2 - 0.1), z = Math.sin(a) * d * (D / 2 - 0.1); const y = H - 0.07 + 0.14 * Math.sqrt(Math.max(0, 1 - d * d)); b.add(heapMat, new THREE.CylinderGeometry(0.06, 0.06, 0.012, 10).applyMatrix4(M([x, y + 0.005, z], [r() * 0.8, r() * 3, r() * 0.8]))); }
    const gems = [0xe0245e, 0x2b6cd6, 0x2fbf71, 0xdff6ff, 0x9b59d0];
    for (let i = 0; i < 5; i++) { const a = r() * TAU, d = r() * 0.7; b.add(gemMat(gems[i], 0.9), new THREE.OctahedronGeometry(0.05, 0).scale(1, 1.3, 1).applyMatrix4(M([Math.cos(a) * d * 0.35, H + 0.06, Math.sin(a) * d * 0.2], [r(), r(), r()]))); }
    // pearl strand lying in a loop on top of the treasure
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; const x = 0.12 + Math.cos(a) * 0.16, z = 0.02 + Math.sin(a) * 0.09; const d2 = (x / (W / 2 - t)) ** 2 + (z / (D / 2 - t)) ** 2; b.add(pearlMat(), new THREE.SphereGeometry(0.022, 6, 5).translate(x, H - 0.07 + 0.14 * Math.sqrt(Math.max(0, 1 - d2)) + 0.012, z)); }
  }, heap);
  // lid hinged at the back top edge
  const lid = new THREE.Group(); lid.position.set(0, H, -D / 2); group.add(lid);
  const half = (rad, len, open = false) => new THREE.CylinderGeometry(rad, rad, len, 16, 1, open, 0, Math.PI).rotateZ(Math.PI / 2); // arc over +Y, z in [-rad, rad]
  const lidWood = STAVES(K.wood, 6);
  build((b) => {
    b.add(lidWood, half(LR, W).translate(0, 0, LR));
    b.add(inner, new THREE.BoxGeometry(W - 0.01, 0.02, D - 0.01).translate(0, 0.01, LR));
    for (const x of [-0.3, 0.3]) b.add(band, half(LR + 0.012, 0.075, true).translate(x, 0, LR));
    for (const x of [-W / 2, W / 2]) b.add(trim, half(LR + 0.016, 0.06, true).translate(x, 0, LR));
    for (const x of [-0.3, 0.3]) for (let k = 1; k < 6; k++) { const a = (k / 6) * Math.PI; b.add(rivet, new THREE.SphereGeometry(0.016, 6, 4).translate(x, Math.sin(a) * (LR + 0.02), LR - Math.cos(a) * (LR + 0.02))); }
    b.add(band, new THREE.BoxGeometry(W + 0.03, 0.04, 0.03).translate(0, 0.02, D + 0.005));
    b.add(trim, new THREE.BoxGeometry(0.1, 0.13, 0.025).translate(0, -0.04, D + 0.02)); // hasp
    if (kind === 'gold') b.add(gemMat(0xe0245e, 0.6), new THREE.OctahedronGeometry(0.045, 0).scale(1, 1.2, 0.6).translate(0, LR * 0.75, LR + LR * 0.66));
  }, lid);
  if (kind === 'sunken') {
    // barnacles, algae and a little starfish friend
    const barn = std(0xd8d2c0, { roughness: 0.8 }); const algae = vcMat(0.8, { side: THREE.DoubleSide });
    build((b) => {
      for (let i = 0; i < 26; i++) { const side = r(); let p; if (side < 0.5) p = [r.range(-W / 2, W / 2), r.range(0.03, H * 0.7), (r() < 0.5 ? 1 : -1) * (D / 2 + 0.01)]; else p = [(r() < 0.5 ? 1 : -1) * (W / 2 + 0.01), r.range(0.03, H * 0.6), r.range(-D / 2, D / 2)]; const s = r.range(0.018, 0.04); const n = new V3(Math.abs(p[2]) > D / 2 ? 0 : Math.sign(p[0]), 0, Math.abs(p[2]) > D / 2 ? Math.sign(p[2]) : 0); const g = new THREE.ConeGeometry(s, s * 1.3, 6, 1, true).translate(0, s * 0.65, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), n)); b.add(barn, g.translate(...p)); }
      for (let i = 0; i < 5; i++) { const x = r.range(-W / 2, W / 2), z = (r() < 0.5 ? 1 : -1) * (D / 2 + 0.03); const h = r.range(0.25, 0.5); const g = new THREE.PlaneGeometry(0.05, h, 1, 4); const p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) + Math.sin(p.getY(k) * 12 + i) * 0.03); b.add(algae, paint(g.translate(x, h / 2, z), (c, xx, y) => c.set(0x3f8a3a).lerp(C(0x9ccf4a), y / h))); }
    }, group);
    const sf = variantMesh('starfish', 4, { size: 0.5 }); sf.position.set(0.22, LR * Math.cos(0.5) + 0.0, LR + LR * Math.sin(0.5)); sf.rotation.set(0.5, 0.4, 0); lid.add(sf);
  }
  // light beam rising from the treasure (additive), animated by the game via glow.material.opacity
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd76a, map: gradientTex([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.32, 1.8, 16, 1, true).translate(0, 0.9, 0), beamMat);
  glow.position.y = H - 0.05; glow.visible = false; glow.renderOrder = 5; glow.name = 'chestGlow'; group.add(glow);
  shadowAll(group); glow.castShadow = false;
  const setOpen = (k) => {
    k = clamp(k, 0, 1); lid.rotation.x = -k * 1.95;
    beamMat.opacity = k * 0.6; glow.visible = k > 0.01; glow.scale.set(1, 0.3 + 0.7 * k, 1);
    heapMat.emissiveIntensity = 0.25 + k * 0.9;
  };
  setOpen(0);
  group.userData = { lid, heapMaterial: heapMat, setOpen };
  return { group, setOpen, glow, lid, heapMaterial: heapMat };
}

// ================================================================= COINS
export function coin() { const m = new THREE.Mesh(coinGeo(), coinMats()); m.name = 'coin'; m.castShadow = true; return m; }
export function coinPile(n = 20) {
  const r = rng(n * 13 + 5); const g = new THREE.Group(); g.name = 'coinPile';
  const R = 0.18 + Math.sqrt(n) * 0.06, Hh = R * 0.45;
  build((b) => {
    const dome = new THREE.SphereGeometry(1, 14, 7, 0, TAU, 0, Math.PI / 2); dome.scale(R, Hh, R); b.add(GOLD(), dome);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * 1.08; const y = Hh * Math.sqrt(Math.max(0, 1 - Math.min(1, d) ** 2));
      b.add(GOLD(), new THREE.CylinderGeometry(0.06, 0.06, 0.012, 10).applyMatrix4(M([Math.cos(a) * d * R, y + 0.004, Math.sin(a) * d * R], [r() * 0.9 - 0.45, r() * 3, r() * 0.9 - 0.45])));
    }
    for (let i = 0; i < 3; i++) { const a = r() * TAU; const h = r.int(3, 6); for (let k = 0; k < h; k++) b.add(GOLD(), new THREE.CylinderGeometry(0.06, 0.06, 0.012, 10).translate(Math.cos(a) * R * 1.15 + r.range(-0.004, 0.004), 0.006 + k * 0.013, Math.sin(a) * R * 1.15)); }
    if (n > 15) for (let i = 0; i < 2; i++) { const a = r() * TAU; b.add(gemMat(r.pick([0xe0245e, 0x2fbf71, 0x2b6cd6]), 0.8), new THREE.OctahedronGeometry(0.04, 0).scale(1, 1.3, 1).translate(Math.cos(a) * R * 0.4, Hh * 0.9, Math.sin(a) * R * 0.4)); }
  }, g);
  return shadowAll(g);
}
function coinStack(n = 6) { const g = new THREE.Group(); build((b) => { for (let k = 0; k < n; k++) b.add(GOLD(), new THREE.CylinderGeometry(0.06, 0.06, 0.014, 12).translate(Math.sin(k * 2.1) * 0.004, 0.007 + k * 0.015, Math.cos(k * 1.7) * 0.004)); for (let k = 0; k < Math.max(1, n - 3); k++) b.add(GOLD(), new THREE.CylinderGeometry(0.06, 0.06, 0.014, 12).translate(0.11 + Math.sin(k) * 0.004, 0.007 + k * 0.015, 0.03)); }, g); const c = coin(); c.position.set(-0.08, 0.02, 0.06); c.rotation.set(0.25, 0, 0.1); c.scale.setScalar(0.6); g.add(c); return shadowAll(g); }

// ================================================================= MUSEUM / QUEST ITEMS
function cushion(color = 0x8a1f3a, w = 0.22) {
  const g = new THREE.Group();
  build((b) => {
    const s = new THREE.SphereGeometry(1, 14, 8); s.scale(w * 0.5, w * 0.16, w * 0.5); b.add(velvetMat(color), s.translate(0, w * 0.13, 0));
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.add(GOLD(), new THREE.SphereGeometry(w * 0.05, 6, 4).translate(x * w * 0.36, w * 0.13, z * w * 0.36));
    b.add(GOLD(), new THREE.TorusGeometry(w * 0.47, w * 0.022, 5, 24).rotateX(Math.PI / 2).translate(0, w * 0.12, 0));
  }, g);
  g.userData.top = w * 0.27; return g;
}
function brilliantGeo(rad, h, sides = 8) {
  return new THREE.LatheGeometry([new THREE.Vector2(0.0001, 0), new THREE.Vector2(rad, h * 0.55), new THREE.Vector2(rad, h * 0.62), new THREE.Vector2(rad * 0.62, h), new THREE.Vector2(0.0001, h)], sides);
}
function looseGem(color, { shape = 'brilliant', size = 0.11, cushionCol = 0x8a1f3a, glow = 0.45 } = {}) {
  const g = cushion(cushionCol, size * 2.1); let geo;
  if (shape === 'brilliant') geo = brilliantGeo(size * 0.62, size * 0.85, 10).rotateX(-0.5);
  else if (shape === 'oval') geo = brilliantGeo(size * 0.6, size * 0.8, 8).scale(1, 1, 1.35).rotateX(-0.5);
  else if (shape === 'emerald') { // step cut: octagonal, long, flat table
    geo = new THREE.LatheGeometry([new THREE.Vector2(0.0001, 0), new THREE.Vector2(size * 0.42, size * 0.3), new THREE.Vector2(size * 0.55, size * 0.4), new THREE.Vector2(size * 0.55, size * 0.48), new THREE.Vector2(size * 0.47, size * 0.6), new THREE.Vector2(size * 0.36, size * 0.68), new THREE.Vector2(0.0001, size * 0.68)], 8, Math.PI / 8);
    geo.scale(1.3, 1, 0.85).rotateX(-0.5);
  }
  const m = gemMat(color, glow);
  const mesh = new THREE.Mesh(geo, m); mesh.position.y = g.userData.top + size * 0.05; g.add(mesh);
  return g;
}
function crownModel({ storm = false } = {}) {
  const g = new THREE.Group(); const metal = storm ? SILVER() : GOLD(); const R = 0.16, Hh = 0.13;
  const pts = storm ? 7 : 8; const gemCols = storm ? [0xff3b3b, 0x2fe07a, 0x3b8bff] : [0xe0245e, 0x2b6cd6, 0x2fbf71];
  build((b) => {
    b.add(velvetMat(storm ? 0x1d2d6a : 0x9a1a2e), new THREE.SphereGeometry(R * 0.95, 16, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.75, 1).translate(0, Hh * 0.5, 0));
    b.add(metal, new THREE.CylinderGeometry(R, R * 0.92, Hh, 24, 1, true));
    b.add(metal, new THREE.CylinderGeometry(R * 0.985, R * 0.905, Hh, 24, 1, true).scale(-1, 1, 1)); // inner wall
    b.add(metal, new THREE.TorusGeometry(R * 0.93, 0.012, 5, 28).rotateX(Math.PI / 2).translate(0, -Hh * 0.48, 0));
    b.add(metal, new THREE.TorusGeometry(R * 1.0, 0.012, 5, 28).rotateX(Math.PI / 2).translate(0, Hh * 0.45, 0));
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * TAU; const x = Math.cos(a) * R, z = Math.sin(a) * R;
      if (storm) { // lightning-bolt points
        const s = new THREE.Shape(); s.moveTo(-0.03, 0); s.lineTo(0.02, 0); s.lineTo(0.0, 0.05); s.lineTo(0.035, 0.05); s.lineTo(-0.015, 0.13); s.lineTo(0.0, 0.07); s.lineTo(-0.03, 0.07); s.lineTo(-0.03, 0);
        b.add(metal, new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006).applyMatrix4(M([x, Hh * 0.45, z], [0, -a + Math.PI / 2, 0])));
      } else {
        b.add(metal, new THREE.ConeGeometry(0.035, 0.1, 4).applyMatrix4(M([x, Hh * 0.5 + 0.05, z], [0, -a, 0])));
        b.add(pearlMat(), new THREE.SphereGeometry(0.017, 8, 6).translate(x * 1.0, Hh * 0.5 + 0.11, z * 1.0));
      }
      const gc = gemCols[i % 3];
      b.add(gemMat(gc, storm ? 1.6 : 0.6), new THREE.OctahedronGeometry(0.022, 0).scale(1, 1.3, 0.6).applyMatrix4(M([x * 1.03, 0, z * 1.03], [0, -a + Math.PI / 2, 0])));
    }
    b.add(metal, new THREE.SphereGeometry(0.025, 8, 6).translate(0, Hh * 0.5 + R * 0.72, 0));
    b.add(metal, new THREE.CylinderGeometry(0.006, 0.006, 0.07, 5).translate(0, Hh * 0.5 + R * 0.78, 0));
    b.add(metal, new THREE.BoxGeometry(0.05, 0.012, 0.012).translate(0, Hh * 0.5 + R * 0.8, 0));
  }, g);
  g.position.y = Hh / 2; const w = new THREE.Group(); w.add(g); return w;
}
function mapTexture(kind = 'treasure') {
  return ctex('map:' + kind, () => {
    const Wd = 512, Hd = 384; const { canvas, ctx } = parchmentCanvas(Wd, Hd, kind === 'temple' ? 9 : 5); const r = rng(kind === 'temple' ? 4 : 2);
    ctx.lineCap = 'round';
    const island = (cx, cy, s) => { ctx.fillStyle = '#d9c38a'; ctx.strokeStyle = '#7a5a2a'; ctx.lineWidth = 3; ctx.beginPath(); for (let i = 0; i <= 14; i++) { const a = (i / 14) * TAU; const rr = s * (0.75 + r() * 0.4); ctx.lineTo(cx + Math.cos(a) * rr * 1.3, cy + Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#6a9a4a'; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(cx + (r() - 0.5) * s, cy + (r() - 0.5) * s * 0.6, s * 0.14, 0, TAU); ctx.fill(); } };
    // waves
    ctx.strokeStyle = 'rgba(70,110,140,0.45)'; ctx.lineWidth = 2; for (let k = 0; k < 26; k++) { const x = r() * Wd, y = r() * Hd; ctx.beginPath(); ctx.arc(x, y, 8, Math.PI * 1.1, Math.PI * 1.9); ctx.arc(x + 14, y, 8, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
    island(130, 120, 55); island(370, 250, 70); island(390, 90, 30);
    if (kind === 'temple') { ctx.fillStyle = '#8a6a3a'; ctx.beginPath(); ctx.moveTo(330, 280); ctx.lineTo(370, 220); ctx.lineTo(410, 280); ctx.fill(); ctx.fillStyle = '#e0a020'; ctx.beginPath(); ctx.arc(370, 210, 14, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = '#a8321e'; ctx.lineWidth = 4; ctx.setLineDash([12, 10]); ctx.beginPath(); ctx.moveTo(130, 140); ctx.bezierCurveTo(220, 260, 260, 120, 360, 250); ctx.stroke(); ctx.setLineDash([]);
    ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(345, 235); ctx.lineTo(375, 265); ctx.moveTo(375, 235); ctx.lineTo(345, 265); ctx.stroke();
    // compass rose
    ctx.save(); ctx.translate(70, 310); ctx.fillStyle = '#5a3a1a'; for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, -40); ctx.lineTo(8, 0); ctx.lineTo(-8, 0); ctx.fill(); } ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU); ctx.stroke(); ctx.restore();
    ctx.strokeStyle = 'rgba(90,60,25,0.6)'; ctx.lineWidth = 5; ctx.strokeRect(10, 10, Wd - 20, Hd - 20);
    return canvasTex(canvas);
  });
}
function scrollModel(kind = 'treasure') {
  const g = new THREE.Group(); const w = 0.42, h = 0.3;
  const sheet = mat('mapSheet:' + kind, () => new THREE.MeshStandardMaterial({ map: mapTexture(kind), roughness: 0.9, side: THREE.DoubleSide }));
  const pg = new THREE.PlaneGeometry(w, h, 12, 1); const p = pg.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin((x / w + 0.5) * Math.PI * 2) * 0.008); }
  pg.computeVertexNormals();
  const sheetM = new THREE.Mesh(pg.rotateX(-Math.PI / 2 + 0.55).translate(0, h * 0.25 + 0.06, 0), sheet); g.add(sheetM);
  const paper = std(kind === 'temple' ? 0xd8c79a : 0xe9d6a6, { roughness: 0.9 });
  build((b) => {
    for (const s of [-1, 1]) {
      const z = s > 0 ? -Math.cos(0.55) * h * 0.5 : Math.cos(0.55) * h * 0.5; const y = h * 0.25 + 0.06 + (s > 0 ? 1 : -1) * Math.sin(0.55) * h * 0.5;
      b.add(paper, new THREE.CylinderGeometry(0.035, 0.035, w + 0.01, 12).rotateZ(Math.PI / 2).translate(0, y, z));
      for (const x of [-1, 1]) b.add(kind === 'temple' ? WOOD(0x5a3418) : GOLD(), new THREE.CylinderGeometry(0.02, 0.02, 0.04, 8).rotateZ(Math.PI / 2).translate(x * (w / 2 + 0.02), y, z));
    }
    b.add(std(0xb8261e, { roughness: 0.7 }), new THREE.TorusGeometry(0.038, 0.008, 5, 12).rotateY(Math.PI / 2).translate(0.08, h * 0.25 + 0.06 - Math.sin(0.55) * h * 0.5, Math.cos(0.55) * h * 0.5));
    b.add(WOOD(0x6b4020), new THREE.BoxGeometry(w + 0.12, 0.04, 0.12).translate(0, 0.02, 0.06));
  }, g);
  return g;
}
function compassFaceTex(storm) {
  return ctex('compassFace:' + storm, () => {
    const S = 256; const { canvas, ctx } = makeCanvas(S);
    ctx.fillStyle = storm ? '#1d2a52' : '#f3e6c4'; ctx.fillRect(0, 0, S, S);
    ctx.translate(S / 2, S / 2); ctx.strokeStyle = storm ? '#8fd0ff' : '#6a4a22'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, S * 0.45, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, S * 0.38, 0, TAU); ctx.stroke();
    for (let i = 0; i < 32; i++) { ctx.save(); ctx.rotate((i / 32) * TAU); ctx.fillStyle = storm ? '#8fd0ff' : '#6a4a22'; ctx.fillRect(-1, -S * 0.45, 2, i % 4 === 0 ? 16 : 8); ctx.restore(); }
    for (let i = 0; i < 8; i++) { ctx.save(); ctx.rotate((i / 8) * TAU); ctx.fillStyle = i % 2 ? (storm ? '#4a7ad0' : '#b58a3a') : (storm ? '#cfe8ff' : '#7a2e1e'); ctx.beginPath(); ctx.moveTo(0, -S * (i % 2 ? 0.25 : 0.36)); ctx.lineTo(10, 0); ctx.lineTo(-10, 0); ctx.fill(); ctx.restore(); }
    if (storm) { ctx.strokeStyle = '#ffe14a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-12, -30); ctx.lineTo(6, -4); ctx.lineTo(-6, 2); ctx.lineTo(12, 30); ctx.stroke(); }
    return canvasTex(canvas);
  });
}
function compassModel({ storm = false } = {}) {
  const g = new THREE.Group(); const case_ = storm ? SILVER() : brassMat(); const R = 0.14;
  build((b) => {
    b.add(case_, new THREE.CylinderGeometry(R, R * 1.05, 0.06, 28).translate(0, 0.03, 0));
    b.add(case_, new THREE.TorusGeometry(R, 0.012, 6, 28).rotateX(Math.PI / 2).translate(0, 0.06, 0));
    b.add(mat('compFace:' + storm, () => new THREE.MeshStandardMaterial({ map: compassFaceTex(storm), roughness: 0.6, emissive: storm ? 0x3060ff : 0x000000, emissiveIntensity: storm ? 0.25 : 0, emissiveMap: storm ? compassFaceTex(true) : null })), new THREE.CircleGeometry(R * 0.92, 28).rotateX(-Math.PI / 2).translate(0, 0.061, 0));
    b.add(case_, new THREE.TorusGeometry(0.03, 0.009, 5, 12).translate(0, 0.04, -R - 0.025));
    b.add(case_, new THREE.CylinderGeometry(0.015, 0.015, 0.03, 8).rotateX(Math.PI / 2).translate(0, 0.04, -R - 0.005));
    // open lid standing behind
    b.add(case_, new THREE.CylinderGeometry(R, R, 0.02, 28).rotateX(Math.PI / 2 - 0.25).translate(0, R + 0.06, -R - 0.03));
    b.add(mat('compLidIn', () => std(0x2a3a5a, { roughness: 0.6 })), new THREE.CircleGeometry(R * 0.85, 24).rotateX(-0.25).translate(0, R + 0.06, -R - 0.018));
  }, g);
  const needle = new THREE.Group(); needle.position.y = 0.068; g.add(needle);
  build((b) => {
    b.add(storm ? mat('stormNeedle', () => new THREE.MeshStandardMaterial({ color: 0x9fe0ff, emissive: 0x6fd0ff, emissiveIntensity: 2.2 })) : std(0xc0281e, { roughness: 0.4 }), new THREE.ConeGeometry(0.018, R * 0.8, 4).rotateX(Math.PI / 2).translate(0, 0, -R * 0.4).scale(1, 0.3, 1));
    b.add(std(0xf0f0f0, { roughness: 0.4 }), new THREE.ConeGeometry(0.018, R * 0.8, 4).rotateX(-Math.PI / 2).translate(0, 0, R * 0.4).scale(1, 0.3, 1));
    b.add(case_, new THREE.SphereGeometry(0.014, 8, 6));
  }, needle);
  needle.rotation.y = 0.6;
  // glass
  const glass = new THREE.Mesh(new THREE.SphereGeometry(R * 0.95, 20, 6, 0, TAU, 0, 0.35), mat('glassClear', () => new THREE.MeshStandardMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.2, depthWrite: false })));
  glass.position.y = 0.06 - R * 0.95 * Math.cos(0.35) + 0.005; glass.renderOrder = 2; g.add(glass);
  g.userData.needle = needle;
  return g;
}
function swordModel() {
  const g = new THREE.Group(); const Y = 0.2;
  build((b) => {
    // display rack with two forked rests
    const rw = WOOD(0x8a5a30);
    b.add(rw, new THREE.BoxGeometry(0.64, 0.04, 0.16).translate(0, 0.02, 0));
    for (const x of [-0.17, 0.2]) { b.add(rw, new THREE.BoxGeometry(0.04, Y - 0.04, 0.05).translate(x, Y / 2, 0)); for (const z of [-1, 1]) b.add(rw, new THREE.BoxGeometry(0.035, 0.06, 0.016).translate(x, Y - 0.01, z * 0.022)); }
    b.add(velvetMat(0x8a1f3a), new THREE.BoxGeometry(0.6, 0.008, 0.14).translate(0, 0.044, 0));
    // chunky curved cutlass, flat side facing +Z
    const s = new THREE.Shape(); s.moveTo(0, -0.028); s.quadraticCurveTo(0.28, -0.045, 0.48, 0.035); s.quadraticCurveTo(0.42, 0.03, 0.3, 0.035); s.quadraticCurveTo(0.15, 0.03, 0, 0.028); s.lineTo(0, -0.028);
    b.add(SILVER(), new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.006, bevelSegments: 1, curveSegments: 10 }).translate(-0.15, Y, -0.003));
    b.add(std(0x8d98a6, { roughness: 0.3, metalness: 0.5 }), new THREE.BoxGeometry(0.3, 0.008, 0.002).translate(0.02, Y + 0.008, 0.012));
    // basket guard, grip, pommel
    b.add(GOLD(), new THREE.TorusGeometry(0.06, 0.009, 5, 14, Math.PI * 1.1).rotateZ(-Math.PI * 0.55).translate(-0.2, Y - 0.01, 0));
    b.add(GOLD(), new THREE.BoxGeometry(0.022, 0.1, 0.04).translate(-0.155, Y, 0));
    b.add(std(0x4a2a18, { roughness: 0.8 }), new THREE.CylinderGeometry(0.016, 0.016, 0.11, 8).rotateZ(Math.PI / 2).translate(-0.22, Y, 0));
    for (let i = 0; i < 5; i++) b.add(GOLD(), new THREE.TorusGeometry(0.017, 0.003, 4, 8).rotateY(Math.PI / 2).translate(-0.18 - i * 0.02, Y, 0));
    b.add(GOLD(), new THREE.SphereGeometry(0.024, 10, 8).translate(-0.285, Y, 0));
    b.add(gemMat(0xe0245e, 0.7), new THREE.OctahedronGeometry(0.016, 0).scale(1, 1.3, 0.7).translate(-0.155, Y, 0.024));
  }, g);
  return g;
}
function gobletModel() {
  const g = new THREE.Group();
  const prof = [[0.0001, 0], [0.1, 0], [0.1, 0.015], [0.06, 0.03], [0.022, 0.06], [0.02, 0.13], [0.035, 0.145], [0.02, 0.16], [0.03, 0.18], [0.09, 0.23], [0.11, 0.3], [0.112, 0.33], [0.104, 0.33], [0.1, 0.3], [0.08, 0.24], [0.0001, 0.21]].map(([x, y]) => new THREE.Vector2(x, y));
  build((b) => {
    b.add(GOLD(), new THREE.LatheGeometry(prof, 24));
    b.add(std(0x7a1020, { roughness: 0.2 }), new THREE.CircleGeometry(0.098, 20).rotateX(-Math.PI / 2).translate(0, 0.295, 0));
    const cols = [0xe0245e, 0x2b6cd6, 0x2fbf71, 0x9b59d0];
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; b.add(gemMat(cols[i % 4], 0.6), new THREE.OctahedronGeometry(0.016, 0).scale(1, 1.3, 0.6).applyMatrix4(M([Math.cos(a) * 0.1, 0.262, Math.sin(a) * 0.1], [0, -a + Math.PI / 2, 0]))); }
    b.add(gemMat(0xe0245e, 0.6), new THREE.SphereGeometry(0.02, 8, 6).translate(0, 0.145, 0.03));
  }, g);
  return g;
}
function statueModel() {
  // chubby golden island idol (smiling), on a stone plinth
  const g = new THREE.Group(); const gold = GOLD(); const st = std(0x8f877a, { roughness: 0.9 });
  build((b) => {
    b.add(st, new THREE.BoxGeometry(0.22, 0.06, 0.2).translate(0, 0.03, 0));
    b.add(gold, new THREE.CapsuleGeometry(0.075, 0.08, 4, 12).scale(1, 1, 0.85).translate(0, 0.16, 0));
    b.add(gold, new THREE.BoxGeometry(0.15, 0.17, 0.12).translate(0, 0.32, 0.0));
    b.add(gold, new THREE.BoxGeometry(0.17, 0.035, 0.14).translate(0, 0.39, 0.0));
    b.add(gold, new THREE.BoxGeometry(0.04, 0.08, 0.04).translate(0, 0.31, 0.075)); // nose
    for (const s of [-1, 1]) {
      b.add(gold, new THREE.BoxGeometry(0.03, 0.1, 0.03).translate(s * 0.09, 0.31, 0));
      b.add(darkMat(), new THREE.SphereGeometry(0.014, 6, 5).translate(s * 0.035, 0.345, 0.061));
      b.add(gold, new THREE.CapsuleGeometry(0.022, 0.06, 3, 6).rotateZ(s * 0.5).translate(s * 0.075, 0.18, 0.04));
    }
    b.add(darkMat(), new THREE.TorusGeometry(0.03, 0.007, 4, 10, Math.PI).rotateZ(Math.PI).translate(0, 0.27, 0.061));
    b.add(gemMat(0x2fbf71, 0.8), new THREE.OctahedronGeometry(0.018, 0).translate(0, 0.39, 0.075));
  }, g);
  return g;
}
function maskModel() {
  const g = new THREE.Group(); const gold = GOLD();
  build((b) => {
    const s = new THREE.Shape(); s.absellipse(0, 0, 0.11, 0.14, 0, TAU, false, 0);
    for (const x of [-1, 1]) { const h = new THREE.Path(); h.absellipse(x * 0.045, 0.03, 0.028, 0.018, 0, TAU, true, x * 0.25); s.holes.push(h); }
    const mouth = new THREE.Path(); mouth.absellipse(0, -0.065, 0.035, 0.012, 0, TAU, true, 0); s.holes.push(mouth);
    const face = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 20 });
    const p = face.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) - (x * x * 4 + y * y * 1.5)); } face.computeVertexNormals();
    b.add(gold, face.translate(0, 0.27, 0.02));
    b.add(gold, new THREE.ConeGeometry(0.016, 0.06, 4).scale(1, 1, 0.5).rotateX(0.2).translate(0, 0.27, 0.04));
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; b.add(gold, new THREE.ConeGeometry(0.018, 0.06, 4).scale(1, 1, 0.3).applyMatrix4(M([Math.cos(a) * 0.15, 0.27 + Math.sin(a) * 0.18, -0.005], [0, 0, a - Math.PI / 2]))); }
    b.add(gemMat(0x2b6cd6, 0.8), new THREE.OctahedronGeometry(0.018, 0).scale(1, 1.3, 0.6).translate(0, 0.37, 0.025));
    for (const x of [-1, 1]) b.add(gemMat(0xe0245e, 0.8), new THREE.SphereGeometry(0.01, 6, 5).translate(x * 0.075, 0.18, 0.012));
    // stand
    const st = WOOD(0x5a3418); b.add(st, new THREE.CylinderGeometry(0.08, 0.09, 0.03, 14).translate(0, 0.015, 0)); b.add(st, new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6).translate(0, 0.1, -0.02));
  }, g);
  return g;
}
function shellHornModel() {
  const g = new THREE.Group(); const shellM = std(0xf7dcc0, { roughness: 0.4 }); const band = std(0xd99a6a, { roughness: 0.45 }); const pink = std(0xff9db0, { roughness: 0.3, side: THREE.DoubleSide });
  const L = 0.34; const rad = (t) => 0.012 + Math.pow(t, 1.4) * 0.085; // t: 0 tip .. 1 mouth
  const axis = (t) => new V3(-0.17 + t * L, 0.16 + t * 0.03, 0);
  build((b) => {
    const prof = []; for (let i = 0; i <= 18; i++) { const t = i / 18; prof.push(new THREE.Vector2(rad(t) * (1 + 0.1 * Math.max(0, Math.sin(t * 34))), t * L)); }
    b.add(shellM, new THREE.LatheGeometry(prof, 16).rotateZ(-Math.PI / 2 + Math.atan2(0.03, L)).translate(-0.17, 0.16, 0));
    // spiral band and knobs following the body
    const hp = []; for (let i = 0; i <= 60; i++) { const t = i / 60 * 0.92; const a = t * TAU * 3.2; const c = axis(t); const rr = rad(t) * 1.02; hp.push(new V3(c.x, c.y + Math.cos(a) * rr, Math.sin(a) * rr)); }
    b.add(band, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hp), 90, 0.007, 4));
    for (let i = 0; i < 7; i++) { const t = 0.3 + i * 0.09; const c = axis(t); b.add(shellM, new THREE.ConeGeometry(0.012, 0.04, 6).translate(0, 0.02, 0).translate(c.x, c.y + rad(t) * 0.95, 0)); }
    // flared pink mouth
    const lip = []; for (let i = 0; i <= 6; i++) { const t = i / 6; lip.push(new THREE.Vector2(0.09 + t * t * 0.05, -t * 0.03 + 0.0)); }
    b.add(pink, new THREE.LatheGeometry(lip, 18).rotateZ(-Math.PI / 2).translate(0.17 + 0.0, 0.19, 0));
    b.add(std(0xffc0cc, { roughness: 0.3 }), new THREE.CircleGeometry(0.085, 18).rotateY(Math.PI / 2).translate(0.15, 0.19, 0));
    b.add(std(0xd06a7a, { roughness: 0.6 }), new THREE.CircleGeometry(0.05, 14).rotateY(Math.PI / 2).translate(0.152, 0.19, 0));
    // gold mouthpiece and rings
    b.add(GOLD(), new THREE.CylinderGeometry(0.02, 0.014, 0.06, 10).rotateZ(Math.PI / 2).translate(-0.195, 0.16, 0));
    b.add(GOLD(), new THREE.TorusGeometry(0.022, 0.006, 5, 12).rotateY(Math.PI / 2).translate(-0.225, 0.16, 0));
    b.add(GOLD(), new THREE.TorusGeometry(rad(0.35) + 0.004, 0.006, 5, 16).rotateY(Math.PI / 2).translate(axis(0.35).x, axis(0.35).y, 0));
    // cradle stand
    const st = WOOD(0x8a5a30); b.add(st, new THREE.BoxGeometry(0.34, 0.02, 0.12).translate(0, 0.01, 0));
    for (const t of [0.25, 0.72]) { const c = axis(t); b.add(st, new THREE.BoxGeometry(0.025, c.y - rad(t) - 0.01, 0.09).translate(c.x, (c.y - rad(t)) / 2, 0)); }
  }, g);
  return g;
}
function necklaceModel() {
  const g = new THREE.Group(); const v = velvetMat(0x24356e);
  build((b) => {
    // jewellery bust
    b.add(v, new THREE.CylinderGeometry(0.07, 0.085, 0.03, 18).translate(0, 0.015, 0));
    b.add(GOLD(), new THREE.TorusGeometry(0.08, 0.006, 4, 22).rotateX(Math.PI / 2).translate(0, 0.03, 0));
    b.add(v, new THREE.CylinderGeometry(0.018, 0.025, 0.08, 10).translate(0, 0.07, 0));
    b.add(v, new THREE.CylinderGeometry(0.105, 0.04, 0.15, 18).scale(1, 1, 0.55).translate(0, 0.185, 0));
    b.add(v, new THREE.SphereGeometry(0.105, 18, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.35, 0.55).translate(0, 0.26, 0));
    b.add(v, new THREE.CylinderGeometry(0.034, 0.04, 0.08, 14).translate(0, 0.3, 0));
    b.add(v, new THREE.SphereGeometry(0.034, 14, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.4, 1).translate(0, 0.34, 0));
    // pearl strand: around the neck base, dipping down the front
    const N = 30;
    for (let i = 0; i < N; i++) { const a = (i / N) * TAU; const fr = Math.max(0, Math.cos(a)); const x = Math.sin(a) * (0.05 + fr * 0.012), z = Math.cos(a) * 0.032 + fr * 0.03; const y = 0.275 - fr * fr * 0.07; b.add(pearlMat(), new THREE.SphereGeometry(0.0115, 6, 4).translate(x, y, z)); }
    b.add(GOLD(), new THREE.TorusGeometry(0.018, 0.005, 5, 12).translate(0, 0.186, 0.066));
    b.add(gemMat(0x2b6cd6, 0.9), brilliantGeo(0.02, 0.028, 8).rotateX(Math.PI / 2).translate(0, 0.186, 0.058));
    b.add(pearlMat(), new THREE.SphereGeometry(0.012, 8, 6).translate(0, 0.16, 0.068));
  }, g);
  return g;
}
function pearlInShell() {
  const g = new THREE.Group();
  const outer = mat('oysterOut', () => new THREE.MeshStandardMaterial({ color: 0xb9a6cf, roughness: 0.55, side: THREE.DoubleSide }));
  const nacre = mat('oysterIn', () => new THREE.MeshStandardMaterial({ color: 0xf4eefc, roughness: 0.15, metalness: 0.15, emissive: 0x3a3048, emissiveIntensity: 0.35, side: THREE.DoubleSide }));
  const valve = (R) => { const geo = new THREE.SphereGeometry(R, 22, 6, 0, TAU, Math.PI / 2, Math.PI / 2); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); const k = 1 + 0.07 * Math.sin(a * 11); p.setXYZ(i, p.getX(i) * k, p.getY(i) * 0.42, p.getZ(i) * k * 0.92); } geo.computeVertexNormals(); return geo; };
  build((b) => {
    // bottom valve (a bowl) and the lid hinged open at the back
    b.add(outer, valve(0.13).translate(0, 0.055, 0)); b.add(nacre, valve(0.122).translate(0, 0.058, 0));
    const lidO = valve(0.13).rotateX(Math.PI), lidI = valve(0.122).rotateX(Math.PI);
    const hinge = (geo) => geo.translate(0, 0, 0.12).rotateX(-1.05).translate(0, 0.055, -0.12);
    b.add(outer, hinge(lidO)); b.add(nacre, hinge(lidI.translate(0, -0.003, 0)));
    b.add(pearlMat(), new THREE.SphereGeometry(0.045, 20, 14).translate(0, 0.07, 0.015));
    b.add(velvetMat(0x24356e), new THREE.CylinderGeometry(0.1, 0.12, 0.012, 20).translate(0, 0.006, 0));
  }, g);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex(), color: 0xfff3e0, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })); halo.position.set(0, 0.075, 0.015); halo.scale.setScalar(0.18); g.add(halo);
  return g;
}
function geode(color) {
  const g = new THREE.Group(); const r = rng(7);
  const rockM = std(0x9a9088, { roughness: 0.9, flatShading: true }); const lining = mat('geodeLining:' + color, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.55), roughness: 0.4, emissive: color, emissiveIntensity: 0.25, flatShading: true }));
  const bowl = (R) => { const geo = new THREE.SphereGeometry(R, 12, 6, 0, TAU, Math.PI / 2, Math.PI / 2); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.09 * Math.sin(p.getX(i) * 60 + p.getZ(i) * 41); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } geo.computeVertexNormals(); return geo; };
  const tilt = new THREE.Matrix4().makeRotationX(0.75).setPosition(0, 0.12, 0);
  build((b) => {
    b.add(rockM, bowl(0.13).applyMatrix4(tilt));
    const inner = bowl(0.112); const ii = inner.index.array; for (let k = 0; k < ii.length; k += 3) { const t = ii[k]; ii[k] = ii[k + 1]; ii[k + 1] = t; } inner.computeVertexNormals(); b.add(lining, inner.applyMatrix4(tilt));
    b.add(std(0xf0ece6, { roughness: 0.5, flatShading: true }), new THREE.TorusGeometry(0.121, 0.011, 4, 16).rotateX(Math.PI / 2).applyMatrix4(tilt));
    // crystals growing from the inside wall towards the opening
    for (let i = 0; i < 16; i++) { const a = r() * TAU, el = r.range(0.25, 1.2); const n = new V3(Math.cos(a) * Math.sin(el), -Math.cos(el), Math.sin(a) * Math.sin(el)); const h = r.range(0.04, 0.075); const geo = new THREE.ConeGeometry(0.016, h, 6).translate(0, h / 2, 0); geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), n.clone().negate())); b.add(gemMat(color, 0.75), geo.translate(n.x * 0.105, n.y * 0.105, n.z * 0.105).applyMatrix4(tilt)); }
    b.add(std(0x8a8078, { flatShading: true }), new THREE.DodecahedronGeometry(0.05, 0).scale(1.4, 0.6, 1).translate(0.02, 0.02, -0.03));
  }, g);
  return g;
}
function stormGem(color) {
  const g = new THREE.Group();
  build((b) => {
    b.add(SILVER(), new THREE.CylinderGeometry(0.07, 0.1, 0.05, 6).translate(0, 0.025, 0));
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; b.add(SILVER(), new THREE.TorusGeometry(0.09, 0.009, 4, 8, Math.PI * 0.45).applyMatrix4(M([0, 0.14, 0], [0, -a, Math.PI / 2 + 0.25]))); }
    b.add(gemMat(color, 1.8), new THREE.IcosahedronGeometry(0.085, 0).scale(1, 1.25, 1).translate(0, 0.15, 0));
  }, g);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex(), color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })); halo.position.y = 0.15; halo.scale.setScalar(0.5); g.add(halo);
  return g;
}
function crystalLanternModel() {
  const g = new THREE.Group(); const frame = SILVER();
  build((b) => {
    b.add(frame, new THREE.CylinderGeometry(0.09, 0.1, 0.03, 6).translate(0, 0.015, 0));
    b.add(frame, new THREE.ConeGeometry(0.11, 0.08, 6).translate(0, 0.33, 0));
    b.add(frame, new THREE.TorusGeometry(0.035, 0.008, 5, 12).translate(0, 0.39, 0));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.add(frame, new THREE.BoxGeometry(0.012, 0.27, 0.012).translate(Math.cos(a) * 0.085, 0.165, Math.sin(a) * 0.085)); }
    b.add(frame, new THREE.TorusGeometry(0.085, 0.007, 4, 6).rotateX(Math.PI / 2).translate(0, 0.17, 0));
    b.add(gemMat(0x7fe6ff, 1.8), new THREE.CylinderGeometry(0.0, 0.05, 0.11, 6).translate(0, 0.215, 0));
    b.add(gemMat(0x7fe6ff, 1.8), new THREE.CylinderGeometry(0.05, 0.0, 0.08, 6).translate(0, 0.12, 0));
    b.add(gemMat(0xb38cff, 1.6), new THREE.CylinderGeometry(0.0, 0.025, 0.07, 6).rotateZ(0.5).translate(0.035, 0.1, 0.01));
    b.add(gemMat(0xb38cff, 1.6), new THREE.CylinderGeometry(0.0, 0.02, 0.06, 6).rotateZ(-0.6).translate(-0.035, 0.09, -0.01));
  }, g);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.26, 6, 1, true), mat('lanternGlass', () => new THREE.MeshStandardMaterial({ color: 0xbfefff, transparent: true, opacity: 0.12, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide })));
  glass.position.y = 0.165; glass.renderOrder = 2; g.add(glass);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex(), color: 0x7fe6ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })); halo.position.y = 0.17; halo.scale.setScalar(0.45); g.add(halo);
  return g;
}
function letterModel() {
  const g = new THREE.Group();
  const tex = ctex('letterTex', () => { const { canvas, ctx } = parchmentCanvas(256, 192, 12); ctx.strokeStyle = 'rgba(60,40,20,0.7)'; ctx.lineWidth = 2; for (let y = 40; y < 170; y += 16) { ctx.beginPath(); for (let x = 30; x < 226; x += 6) ctx.lineTo(x, y + Math.sin(x * 0.3 + y) * 2); ctx.stroke(); } return canvasTex(canvas); });
  build((b) => {
    const paper = mat('letterPaper', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide }));
    const pg = new THREE.PlaneGeometry(0.3, 0.22, 6, 1); const p = pg.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) * 0.12); pg.computeVertexNormals();
    b.add(paper, pg.rotateX(-Math.PI / 2).translate(0, 0.012, 0));
    b.add(std(0xead8b0, { roughness: 0.9 }), new THREE.BoxGeometry(0.26, 0.01, 0.17).translate(0.02, 0.005, -0.02).rotateY(0.25));
    b.add(std(0xb01e1e, { roughness: 0.45 }), new THREE.CylinderGeometry(0.03, 0.033, 0.012, 14).translate(0.07, 0.03, 0.03));
    b.add(std(0x8a1414, { roughness: 0.45 }), new THREE.TorusGeometry(0.016, 0.004, 4, 10).rotateX(Math.PI / 2).translate(0.07, 0.037, 0.03));
    b.add(std(0x1d3a6a, { roughness: 0.6 }), new THREE.BoxGeometry(0.008, 0.005, 0.2).translate(0.07, 0.034, 0.0));
  }, g);
  return g;
}
function journalModel() {
  const g = new THREE.Group();
  const cover = mat('journalCover', () => { const t = ctex('journalTex', () => { const { canvas, ctx } = makeCanvas(256); ctx.fillStyle = '#2d3a6a'; ctx.fillRect(0, 0, 256, 256); for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3); } ctx.strokeStyle = '#d9b24a'; ctx.lineWidth = 6; ctx.strokeRect(18, 18, 220, 220); ctx.strokeStyle = '#ffe14a'; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(110, 60); ctx.lineTo(140, 120); ctx.lineTo(115, 125); ctx.lineTo(145, 195); ctx.stroke(); return canvasTex(canvas); }); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 }); });
  build((b) => {
    b.add(cover, new THREE.BoxGeometry(0.24, 0.015, 0.3).translate(0, 0.0075, 0));
    b.add(cover, new THREE.BoxGeometry(0.24, 0.015, 0.3).translate(0, 0.0725, 0));
    b.add(std(0xf3e6c4, { roughness: 0.95 }), new THREE.BoxGeometry(0.225, 0.05, 0.285).translate(0.006, 0.04, 0));
    b.add(std(0x1f2a4e, { roughness: 0.7 }), new THREE.CylinderGeometry(0.04, 0.04, 0.3, 10, 1, false, Math.PI, Math.PI).rotateX(Math.PI / 2).translate(-0.12, 0.04, 0));
    b.add(std(0x5a3418, { roughness: 0.8 }), new THREE.BoxGeometry(0.03, 0.084, 0.032).translate(0.1, 0.04, 0.0));
    b.add(GOLD(), new THREE.BoxGeometry(0.02, 0.03, 0.04).translate(0.121, 0.04, 0));
    for (const [x, z] of [[1, 1], [1, -1]]) b.add(GOLD(), new THREE.BoxGeometry(0.035, 0.09, 0.035).translate(x * 0.105, 0.04, z * 0.135));
    b.add(std(0xb8261e, { roughness: 0.7 }), new THREE.BoxGeometry(0.015, 0.003, 0.1).translate(-0.03, 0.081, 0.19));
  }, g);
  g.rotation.y = 0.3;
  const w = new THREE.Group(); w.add(g); return w;
}

const ITEM_BUILDERS = {
  ruby: () => looseGem(ITEMS.ruby.color, { shape: 'oval', cushionCol: 0x1d2d5a }),
  sapphire: () => looseGem(ITEMS.sapphire.color, { shape: 'brilliant', cushionCol: 0x8a1f3a }),
  emerald: () => looseGem(ITEMS.emerald.color, { shape: 'emerald', cushionCol: 0x5a1a4a }),
  amethyst: () => geode(ITEMS.amethyst.color),
  diamond: () => looseGem(ITEMS.diamond.color, { shape: 'brilliant', size: 0.13, cushionCol: 0x1d2d5a, glow: 0.7 }),
  pearl: () => pearlInShell(),
  crown: () => crownModel(),
  necklace: () => necklaceModel(),
  oldSword: () => swordModel(),
  goblet: () => gobletModel(),
  statue: () => statueModel(),
  ancientMap: () => scrollModel('treasure'),
  compass: () => compassModel(),
  mask: () => maskModel(),
  shellHorn: () => shellHornModel(),
  redGem: () => stormGem(0xff3b3b),
  greenGem: () => stormGem(0x2fe07a),
  blueGem: () => stormGem(0x3b8bff),
  crystalLantern: () => crystalLanternModel(),
  stormCompass: () => compassModel({ storm: true }),
  stormCrown: () => crownModel({ storm: true }),
  templeMap: () => scrollModel('temple'),
  letter: () => letterModel(),
  journal: () => journalModel(),
};
export const ITEM_MODEL_IDS = Object.keys(ITEM_BUILDERS);
// Small display model (0.2..0.6 m) for museum pedestals / pickups. Origin at base centre, facing +Z.
export function itemModel(id) {
  const g = (ITEM_BUILDERS[id] || (() => coinStack(6)))();
  g.name = 'item:' + id; shadowAll(g); g.traverse((o) => { if (o.isSprite) o.castShadow = false; });
  return g;
}

// ================================================================= MAP PIECES
const MAP_W = 0.9, MAP_H = 0.68;
function tearLine(seed, x0) { const r = rng(seed); const pts = []; for (let i = 0; i <= 10; i++) pts.push([x0 + (r() - 0.5) * 0.07 + (i % 2 ? 0.02 : -0.02), MAP_H / 2 - (i / 10) * MAP_H]); return pts; }
// Torn third of the treasure map (index 0..2); the three pieces fit together side by side. Origin at its centre.
export function mapPiece(index = 0) {
  index = clamp(index | 0, 0, 2);
  const left = index === 0 ? null : tearLine(101 + index, -MAP_W / 2 + (MAP_W / 3) * index);
  const right = index === 2 ? null : tearLine(102 + index, -MAP_W / 2 + (MAP_W / 3) * (index + 1));
  const s = new THREE.Shape(); const r = rng(index + 50);
  const top = MAP_H / 2, bot = -MAP_H / 2;
  if (left) { s.moveTo(left[0][0], left[0][1]); } else s.moveTo(-MAP_W / 2, top);
  const rx = right ? right[0][0] : MAP_W / 2;
  // ragged top edge
  const lx = left ? left[0][0] : -MAP_W / 2;
  for (let i = 1; i <= 5; i++) s.lineTo(lerp(lx, rx, i / 5), top - (i < 5 ? r() * 0.015 : 0));
  if (right) for (const p of right) s.lineTo(p[0], p[1]); else s.lineTo(MAP_W / 2, bot);
  const lxb = left ? left[left.length - 1][0] : -MAP_W / 2; const rxb = right ? right[right.length - 1][0] : MAP_W / 2;
  for (let i = 1; i <= 5; i++) s.lineTo(lerp(rxb, lxb, i / 5), bot + (i < 5 ? r() * 0.015 : 0));
  if (left) for (let i = left.length - 1; i >= 0; i--) s.lineTo(left[i][0], left[i][1]); else s.lineTo(-MAP_W / 2, top);
  const geo = new THREE.ShapeGeometry(s, 4); const p = geo.attributes.position; const uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i) / MAP_W + 0.5, p.getY(i) / MAP_H + 0.5); p.setZ(i, Math.sin(p.getX(i) * 9 + index) * 0.01); }
  geo.computeVertexNormals();
  const g = new THREE.Group(); g.name = 'mapPiece' + index;
  const sheet = mat('mapPieceSheet', () => new THREE.MeshStandardMaterial({ map: mapTexture('treasure'), roughness: 0.85, side: THREE.DoubleSide, emissive: 0x3a2a10, emissiveIntensity: 0.25, emissiveMap: mapTexture('treasure') }));
  const m = new THREE.Mesh(geo, sheet); m.castShadow = true; g.add(m);
  const edge = new THREE.Mesh(geo.clone().scale(1.07, 1.09, 1).translate(0, 0, -0.006), mat('mapGlowEdge', () => new THREE.MeshBasicMaterial({ color: 0xffd66a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
  // centre of the piece for nice grouping
  const cx = (lerp(lx, rx, 0.5)); m.position.x = -cx; edge.position.x = -cx; g.add(edge);
  g.userData.edge = edge; g.userData.offsetX = cx; // place at offsetX to re-assemble the full map
  return g;
}

// ================================================================= FLOATING THINGS
export function messageBottle() {
  const g = new THREE.Group(); g.name = 'messageBottle';
  const prof = [[0.0001, -0.17], [0.07, -0.17], [0.078, -0.15], [0.078, 0.05], [0.06, 0.1], [0.028, 0.13], [0.026, 0.2], [0.032, 0.21], [0.03, 0.22]].map(([x, y]) => new THREE.Vector2(x, y));
  const inner = new THREE.Group(); g.add(inner);
  build((b) => {
    const note = mat('bottleNote', () => new THREE.MeshStandardMaterial({ color: 0xf2dfae, roughness: 0.9 }));
    b.add(note, new THREE.CylinderGeometry(0.035, 0.035, 0.2, 10).translate(0, -0.04, 0));
    b.add(std(0xc0281e, { roughness: 0.6 }), new THREE.CylinderGeometry(0.037, 0.037, 0.02, 10).translate(0, -0.04, 0));
    b.add(WOOD(0xb08050), new THREE.CylinderGeometry(0.03, 0.025, 0.05, 10).translate(0, 0.225, 0));
    b.add(ROPE(), new THREE.TorusGeometry(0.03, 0.006, 4, 10).rotateX(Math.PI / 2).translate(0, 0.195, 0));
  }, inner);
  const glass = new THREE.Mesh(new THREE.LatheGeometry(prof, 16), mat('bottleGlass', () => new THREE.MeshStandardMaterial({ color: 0x3fae6a, transparent: true, opacity: 0.5, roughness: 0.08, metalness: 0.1, emissive: 0x0a3018, emissiveIntensity: 0.3, depthWrite: false })));
  glass.renderOrder = 2; g.add(glass);
  const glint = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.16), glowBasic(0xffffff, 0.35, 'glint')); glint.position.set(0.055, -0.03, 0.055); glint.rotation.y = Math.PI / 4; g.add(glint);
  g.rotation.z = Math.PI / 2 - 0.25; g.scale.setScalar(1.4); // floats lying down, neck slightly up (~0.6 m, chunky)
  const w = new THREE.Group(); w.add(g); w.name = 'messageBottle'; shadowAll(w, true, false); glint.castShadow = false;
  return w;
}
export function floatingCrate() {
  const g = new THREE.Group(); g.name = 'floatingCrate';
  build((b) => {
    crate(b, M([0, -0.45, 0]), 0.9);
    b.add(ROPE(), new THREE.BoxGeometry(0.94, 0.04, 0.04).translate(0, 0.0, 0.465)); b.add(ROPE(), new THREE.BoxGeometry(0.04, 0.04, 0.94).translate(0.465, 0.0, 0));
    b.add(ROPE(), new THREE.BoxGeometry(0.94, 0.04, 0.04).translate(0, 0.0, -0.465)); b.add(ROPE(), new THREE.BoxGeometry(0.04, 0.04, 0.94).translate(-0.465, 0.0, 0));
    const sea = mat('seaweedProp', () => new THREE.MeshStandardMaterial({ color: 0x4f9a3a, roughness: 0.8, side: THREE.DoubleSide }));
    for (let i = 0; i < 3; i++) { const pg = new THREE.PlaneGeometry(0.06, 0.4, 1, 4); const p = pg.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(p.getY(k) * 10 + i) * 0.03); b.add(sea, pg.translate(0, -0.2, 0).applyMatrix4(M([-0.3 + i * 0.25, 0.46, 0.46], [0.9, 0, 0.2 * i]))); }
  }, g);
  return shadowAll(g);
}
export function floatingBarrel() {
  const g = new THREE.Group(); g.name = 'floatingBarrel';
  build((b) => { barrel(b, M([0, 0, -0.5], [Math.PI / 2, 0, 0])); b.add(std(0xd8d2c0, { roughness: 0.8 }), new THREE.ConeGeometry(0.03, 0.04, 6).translate(0.25, -0.3, 0.2)); }, g);
  return shadowAll(g);
}
export function lootBundle() {
  const g = new THREE.Group(); g.name = 'lootBundle';
  build((b) => {
    // little raft of planks under the cluster
    for (let i = 0; i < 5; i++) b.add(WOOD(0x8a5a30), new THREE.BoxGeometry(0.28, 0.08, 2.0).translate(-0.6 + i * 0.3, -0.05, 0).applyMatrix4(M([0, 0, 0], [0, 0.1 * (i - 2), 0])));
    b.add(WOOD(0x5a3418), new THREE.BoxGeometry(1.6, 0.07, 0.2).translate(0, 0.02, 0.7)); b.add(WOOD(0x5a3418), new THREE.BoxGeometry(1.6, 0.07, 0.2).translate(0, 0.02, -0.7));
    crate(b, M([-0.35, 0.02, 0.3], [0, 0.3, 0]), 0.75);
    barrel(b, M([0.45, 0.02, 0.35], [0, 0, 0]));
    barrel(b, M([0.25, 0.42, -0.45], [Math.PI / 2, 0, 0.4]));
    crate(b, M([-0.3, 0.78, 0.25], [0, -0.2, 0]), 0.45);
  }, g);
  const ch = treasureChest({ kind: 'wood' }); ch.group.scale.setScalar(0.55); ch.group.position.set(-0.35, 0.02, -0.5); ch.group.rotation.y = 0.5; ch.setOpen(0.25); g.add(ch.group);
  const pile = coinPile(10); pile.scale.setScalar(0.7); pile.position.set(0.5, 1.02, 0.35); g.add(pile);
  g.userData.chest = ch;
  return shadowAll(g);
}

// ================================================================= DIG SPOTS
const sandMat = () => vcMat(0.95);
function sandColor(c, x, y, z) { const n = Math.sin(x * 23 + z * 17) * Math.sin(x * 7 - z * 11); c.set(0xeed9a6).multiplyScalar(0.9 + n * 0.06 + y * 0.6); }
export function digMound() {
  const g = new THREE.Group(); g.name = 'digMound'; const r = rng(3);
  const geo = new THREE.SphereGeometry(0.75, 20, 8, 0, TAU, 0, Math.PI / 2); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); const k = 1 + 0.08 * Math.sin(a * 5 + 1) + 0.05 * Math.sin(a * 11); p.setXYZ(i, p.getX(i) * k, p.getY(i) * 0.32, p.getZ(i) * k); }
  geo.computeVertexNormals();
  build((b) => {
    b.add(sandMat(), paint(geo, sandColor));
    for (let i = 0; i < 7; i++) { const a = r() * TAU, d = r.range(0.75, 1.0); b.add(sandMat(), paint(new THREE.SphereGeometry(r.range(0.06, 0.12), 6, 4).scale(1, 0.45, 1).translate(Math.cos(a) * d, 0, Math.sin(a) * d), sandColor)); }
    for (const s of [-1, 1]) { const bar = new THREE.BoxGeometry(0.7, 0.03, 0.12, 6, 1, 1); const bp = bar.attributes.position; for (let i = 0; i < bp.count; i++) { const x = bp.getX(i); bp.setY(i, bp.getY(i) + 0.24 * Math.sqrt(Math.max(0, 1 - (x / 0.75) ** 2)) - 0.005); } bar.computeVertexNormals(); b.add(mat('xPaint', () => new THREE.MeshStandardMaterial({ color: 0xd8261e, roughness: 0.6 })), bar.rotateY(s * Math.PI / 4)); }
  }, g);
  return shadowAll(g, false, true);
}
// Freshly dug hole: raised sand rim around a dark pit (sits on top of the terrain, nothing below y=0).
export function digHole() {
  const g = new THREE.Group(); g.name = 'digHole'; const r = rng(4);
  const prof = [[1.08, 0.0], [0.9, 0.2], [0.76, 0.3], [0.66, 0.3], [0.58, 0.2], [0.46, 0.07], [0.3, 0.028], [0.0001, 0.025]].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(prof, 26); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); const rr = Math.hypot(p.getX(i), p.getZ(i)); const k = 1 + (rr > 0.55 ? 0.09 * Math.sin(a * 4 + 2) + 0.04 * Math.sin(a * 9) : 0.03 * Math.sin(a * 3)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); if (rr > 0.6) p.setY(i, p.getY(i) * (1 + 0.25 * Math.sin(a * 5 + 1))); }
  geo.computeVertexNormals();
  build((b) => {
    b.add(sandMat(), paint(geo, (c, x, y, z) => { sandColor(c, x, y, z); const rr = Math.hypot(x, z); if (rr < 0.68) { const k = clamp((rr - 0.05) / 0.6, 0, 1); c.set(0x5a3e22).lerp(C(0xc9a46a), k * k); } }));
    for (let i = 0; i < 10; i++) { const a = r() * TAU, d = r.range(1.0, 1.45); b.add(sandMat(), paint(new THREE.SphereGeometry(r.range(0.07, 0.16), 7, 4).scale(1, 0.45, 1).translate(Math.cos(a) * d, 0, Math.sin(a) * d), sandColor)); }
    // a lump of dug sand piled to one side
    const pile = new THREE.SphereGeometry(0.5, 12, 6, 0, TAU, 0, Math.PI / 2); pile.scale(1.2, 0.55, 0.8); b.add(sandMat(), paint(pile.translate(1.3, 0, 0.5), sandColor));
  }, g);
  return shadowAll(g, false, true);
}
export function xMarkDecal(size = 1.2) {
  const tex = ctex('xmark', () => {
    const S = 256; const { canvas, ctx } = makeCanvas(S); ctx.clearRect(0, 0, S, S); ctx.lineCap = 'round';
    const stroke = (x0, y0, x1, y1) => { for (let k = 0; k < 6; k++) { ctx.strokeStyle = `rgba(${200 + k * 6},${30 + k * 4},${24},${0.55 + k * 0.07})`; ctx.lineWidth = 46 - k * 6; ctx.beginPath(); ctx.moveTo(x0 + Math.sin(k) * 3, y0); ctx.quadraticCurveTo(S / 2 + k * 2, S / 2 - k * 3, x1, y1 + Math.cos(k) * 3); ctx.stroke(); } };
    stroke(40, 46, 216, 214); stroke(214, 40, 44, 212);
    for (let i = 0; i < 30; i++) { ctx.fillStyle = 'rgba(210,40,30,0.6)'; ctx.beginPath(); ctx.arc(S / 2 + (Math.random() - 0.5) * S * 0.8, S / 2 + (Math.random() - 0.5) * S * 0.8, Math.random() * 4, 0, TAU); ctx.fill(); }
    return canvasTex(canvas);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), mat('xDecal', () => new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  m.position.y = 0.02; m.renderOrder = 1; m.name = 'xMark'; m.receiveShadow = true;
  return m;
}

// ================================================================= AMMO, FISHING
export function cannonBall(kind = 'normal') {
  const g = new THREE.Group(); g.name = 'cannonBall:' + kind;
  if (kind === 'chain') {
    build((b) => {
      const iron = IRON(0x2b2d31);
      for (const x of [-0.32, 0.32]) b.add(iron, new THREE.SphereGeometry(0.13, 14, 10).translate(x, 0, 0));
      for (let i = 0; i < 5; i++) b.add(IRON(0x55585e), new THREE.TorusGeometry(0.035, 0.011, 4, 10).scale(1.5, 1, 1).rotateX(i % 2 ? Math.PI / 2 : 0).translate(-0.18 + i * 0.09, 0, 0));
    }, g);
  } else if (kind === 'color') {
    const tex = ctex('rainbowBall', () => { const { canvas, ctx } = makeCanvas(128, 64); const cols = ['#ff3b3b', '#ff9a1f', '#ffe23a', '#3fd04a', '#2f9bff', '#8a4dff', '#ff4fd8']; cols.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(0, (i * 64) / 7, 128, 64 / 7 + 1); }); for (let i = 0; i < 18; i++) { ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(Math.random() * 128, Math.random() * 64, 2 + Math.random() * 3, 0, TAU); ctx.fill(); } return canvasTex(canvas); });
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 12), mat('colorBall', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.15, metalness: 0.1, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 })));
    g.add(m);
  } else {
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), mat('cannonIron', () => new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.35, metalness: 0.8 }))));
  }
  return shadowAll(g, true, false);
}
// Fishing float; origin at the water line.
export function bobber() {
  const g = new THREE.Group(); g.name = 'bobber';
  build((b) => {
    b.add(std(0xe8382c, { roughness: 0.3 }), new THREE.SphereGeometry(0.065, 16, 8, 0, TAU, 0, Math.PI / 2));
    b.add(std(0xfafaf5, { roughness: 0.3 }), new THREE.SphereGeometry(0.065, 16, 8, 0, TAU, Math.PI / 2, Math.PI / 2));
    b.add(std(0x202020), new THREE.TorusGeometry(0.065, 0.005, 4, 20).rotateX(Math.PI / 2));
    b.add(std(0xfafaf5, { roughness: 0.4 }), new THREE.CylinderGeometry(0.006, 0.01, 0.07, 6).translate(0, 0.09, 0));
    b.add(std(0xffe23a, { roughness: 0.3, emissive: 0xffc000, emissiveIntensity: 0.4 }), new THREE.SphereGeometry(0.014, 8, 6).translate(0, 0.13, 0));
    b.add(std(0xfafaf5), new THREE.CylinderGeometry(0.004, 0.004, 0.04, 4).translate(0, -0.08, 0));
  }, g);
  return shadowAll(g, true, false);
}
// Thin fishing line between two points with sag. line.userData.set(a, b, sag)
export function fishingLine(segments = 16) {
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((segments + 1) * 3), 3));
  const line = new THREE.Line(geo, mat('fishLine', () => new THREE.LineBasicMaterial({ color: 0xf5f5f0, transparent: true, opacity: 0.8 })));
  line.frustumCulled = false; line.name = 'fishingLine';
  line.userData.set = (a, b, sag = 0.5) => { const p = geo.attributes.position; for (let i = 0; i <= segments; i++) { const t = i / segments; p.setXYZ(i, lerp(a.x, b.x, t), lerp(a.y, b.y, t) - Math.sin(t * Math.PI) * sag, lerp(a.z, b.z, t)); } p.needsUpdate = true; };
  return line;
}

// ================================================================= CAMP & BEACH
export function campfire() {
  const g = new THREE.Group(); g.name = 'campfire'; const r = rng(9);
  build((b) => {
    const stone = vcMat(0.9, { flatShading: true });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; const s = r.range(0.13, 0.18); b.add(stone, paint(new THREE.DodecahedronGeometry(s, 0).scale(1.2, 0.75, 1).applyMatrix4(M([Math.cos(a) * 0.55, s * 0.4, Math.sin(a) * 0.55], [r(), r(), r()])), (c, x, y) => c.set(0x8f8a82).multiplyScalar(0.8 + 0.3 * r()))); }
    b.add(std(0x2a2522, { roughness: 1 }), new THREE.CircleGeometry(0.45, 16).rotateX(-Math.PI / 2).translate(0, 0.01, 0));
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.3; b.add(WOOD(0x6b4020), new THREE.CylinderGeometry(0.05, 0.06, 0.7, 7).applyMatrix4(M([Math.cos(a) * 0.17, 0.22, Math.sin(a) * 0.17], [Math.sin(a) * 0.65, 0, -Math.cos(a) * 0.65]))); b.add(std(0x1d1410, { roughness: 1 }), new THREE.CircleGeometry(0.05, 7).applyMatrix4(M([Math.cos(a) * 0.38, 0.05, Math.sin(a) * 0.38], [0, -a + Math.PI / 2, 0]))); }
    b.add(glowMatLocal(0xff5a10, 1.6), new THREE.SphereGeometry(0.16, 8, 5).scale(1, 0.35, 1).translate(0, 0.04, 0));
  }, g);
  const flameMats = [glowMatLocal(0xff6a10, 2.4), glowMatLocal(0xffa020, 2.8), glowMatLocal(0xffe066, 3.2)];
  const flames = [];
  const cone = new THREE.ConeGeometry(1, 1, 7, 1).translate(0, 0.5, 0);
  const defs = [[0, 0, 0.2, 0.75, 0], [0.08, 0.05, 0.12, 0.5, 0], [-0.07, -0.06, 0.13, 0.55, 0], [0.02, -0.08, 0.1, 0.45, 0], [0, 0.02, 0.13, 0.55, 1], [0.04, -0.02, 0.08, 0.38, 1], [0, 0, 0.07, 0.32, 2]];
  for (const [x, z, rad, h, k] of defs) { const f = new THREE.Mesh(cone, flameMats[k]); f.position.set(x, 0.05, z); f.scale.set(rad, h, rad); f.userData.base = { rad, h, ph: r() * 10 }; g.add(f); flames.push(f); }
  g.userData.flame = flames;
  let t = 0;
  g.userData.update = (dt) => { t += dt; for (const f of flames) { const b0 = f.userData.base; const k = 1 + Math.sin(t * 11 + b0.ph) * 0.12 + Math.sin(t * 17.3 + b0.ph * 2) * 0.08; f.scale.set(b0.rad * (2 - k) * 0.95 + b0.rad * 0.05, b0.h * k, b0.rad * (2 - k) * 0.95 + b0.rad * 0.05); f.rotation.y = t * 1.5 + b0.ph; f.rotation.z = Math.sin(t * 5 + b0.ph) * 0.12; } };
  shadowAll(g); flames.forEach((f) => { f.castShadow = false; });
  return g;
}
function glowMatLocal(color, intensity) { return mat(`propGlow:${color}:${intensity}`, () => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.5, flatShading: true })); }
export function shovel() {
  const g = new THREE.Group(); g.name = 'shovel';
  build((b) => {
    const s = new THREE.Shape(); s.moveTo(-0.11, 0.24); s.lineTo(0.11, 0.24); s.lineTo(0.12, 0.08); s.quadraticCurveTo(0.08, -0.04, 0, -0.07); s.quadraticCurveTo(-0.08, -0.04, -0.12, 0.08); s.lineTo(-0.11, 0.24);
    const blade = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.005, bevelSegments: 1, curveSegments: 6 });
    const p = blade.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + p.getX(i) * p.getX(i) * 1.6); blade.computeVertexNormals();
    b.add(mat('shovelBlade', () => new THREE.MeshStandardMaterial({ color: 0xaab2bd, map: noiseTex(), metalness: 0.35, roughness: 0.4 })), blade.translate(0, 0.07, -0.006));
    b.add(IRON(0x5a5f68), new THREE.CylinderGeometry(0.03, 0.04, 0.12, 8).translate(0, 0.36, 0));
    b.add(WOOD(0xa8743f), new THREE.CylinderGeometry(0.022, 0.024, 0.8, 8).translate(0, 0.8, 0));
    b.add(WOOD(0xa8743f), new THREE.TorusGeometry(0.06, 0.016, 5, 10, Math.PI).translate(0, 1.2, 0));
    b.add(WOOD(0x8a5a2a), new THREE.CylinderGeometry(0.018, 0.018, 0.13, 6).rotateZ(Math.PI / 2).translate(0, 1.26, 0));
  }, g);
  return shadowAll(g);
}
export function whiteFlag() {
  const g = new THREE.Group(); g.name = 'whiteFlag';
  build((b) => {
    b.add(WOOD(0x7a4a24), new THREE.CylinderGeometry(0.035, 0.045, 3, 7).translate(0, 1.5, 0));
    b.add(GOLD(), new THREE.SphereGeometry(0.06, 8, 6).translate(0, 3.03, 0));
  }, g);
  const geo = new THREE.PlaneGeometry(1.3, 0.85, 10, 5).translate(0.65, 0, 0); const base = Float32Array.from(geo.attributes.position.array);
  const cloth = new THREE.Mesh(geo, mat('whiteCloth', () => new THREE.MeshStandardMaterial({ color: 0xfbfaf4, roughness: 0.85, side: THREE.DoubleSide })));
  cloth.position.set(0.03, 2.5, 0); cloth.castShadow = true; g.add(cloth);
  let t = Math.random() * 5;
  const update = (dt) => { t += dt; const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = base[i * 3], y = base[i * 3 + 1]; const k = x / 1.3; p.setZ(i, Math.sin(x * 3.6 - t * 5 + y * 1.2) * 0.2 * (0.25 + k) + Math.sin(x * 8 - t * 8 + y * 2) * 0.05 * k); p.setY(i, y - k * k * 0.1 + Math.sin(x * 3 - t * 4) * 0.03 * k); } p.needsUpdate = true; geo.computeVertexNormals(); };
  update(0); g.userData.update = update;
  return shadowAll(g);
}
export function beachUmbrella(colors = [0xe8382c, 0xffffff]) {
  const g = new THREE.Group(); g.name = 'beachUmbrella';
  const N = 10; const R = 1.3;
  const canopy = new THREE.ConeGeometry(R, 0.45, N * 2, 2, true); const p = canopy.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0) { const a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, y - 0.04 * Math.abs(Math.sin(a * N / 2))); } }
  canopy.computeVertexNormals();
  build((b) => {
    b.add(vcMat(0.7, { side: THREE.DoubleSide }), paint(canopy.translate(0, 2.25, 0), (c, x, y, z) => { const a = Math.atan2(z, x); c.set(Math.floor(((a / TAU + 1) % 1) * N) % 2 ? colors[0] : colors[1]); }));
    b.add(std(0xf0f0f0), new THREE.CylinderGeometry(0.025, 0.03, 2.5, 7).translate(0, 1.2, 0).applyMatrix4(M([0, 0, 0], [0.0, 0, 0])));
    b.add(colors[0] === 0xffffff ? GOLD() : std(colors[0]), new THREE.SphereGeometry(0.06, 8, 6).translate(0, 2.5, 0));
    for (let i = 0; i < N; i++) { const a = (i / N) * TAU; b.add(std(0xdddddd), new THREE.CylinderGeometry(0.008, 0.008, R * 1.04, 4).applyMatrix4(M([Math.cos(a) * R * 0.5, 2.25, Math.sin(a) * R * 0.5], [0, -a, Math.PI / 2 - 0.33]))); }
    // striped towel
    b.add(vcMat(0.95), paint(new THREE.BoxGeometry(0.8, 0.015, 1.6, 1, 1, 12).translate(0.9, 0.008, 0.3), (c, x, y, z) => c.set(Math.floor((z + 2) * 6) % 2 ? 0x2f80c8 : 0xffe066)));
  }, g);
  g.rotation.z = 0.06;
  const w = new THREE.Group(); w.add(g); w.name = 'beachUmbrella'; return shadowAll(w);
}
// Small rowboat (3 m). Origin at the keel bottom centre, bow towards +Z.
export function rowboatSmall({ color = 0x2f74b5 } = {}) {
  const g = new THREE.Group(); g.name = 'rowboatSmall';
  const L = 3.0, B = 1.15, D = 0.5;
  const pos = [], uv = [], idx = []; const NS = 16, NA = 16;
  for (let i = 0; i <= NS; i++) {
    const t = i / NS; const z = (t - 0.5) * L;
    const w = (B / 2) * Math.pow(Math.sin(Math.PI * clamp(t * 0.9 + 0.1, 0, 1)), 0.55) * (t > 0.55 ? 1 - Math.pow((t - 0.55) / 0.45, 2.2) * 0.97 : 1);
    const sheer = D + Math.pow(Math.abs(t - 0.45) * 2, 2) * 0.16; const keel = Math.pow(Math.max(0, t - 0.7) / 0.3, 2) * 0.3;
    for (let j = 0; j <= NA; j++) { const u = (j / NA) * 2 - 1; const a = u * Math.PI / 2; pos.push(Math.sin(a) * w, keel + (sheer - keel) * (1 - Math.cos(a)) + 0 * a, z); uv.push(z / 1.0, (u + 1) * 1.5); }
  }
  const R = NA + 1; for (let i = 0; i < NS; i++) for (let j = 0; j < NA; j++) { const a = i * R + j; idx.push(a, a + R, a + 1, a + 1, a + R, a + R + 1); }
  const inner = new THREE.BufferGeometry(); inner.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); inner.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); inner.setIndex(idx); inner.computeVertexNormals();
  const outer = inner.clone(); const oi = outer.index.array; for (let k = 0; k < oi.length; k += 3) { const tmp = oi[k]; oi[k] = oi[k + 1]; oi[k + 1] = tmp; } outer.computeVertexNormals();
  const outerMat = mat('rowboatOuter', () => new THREE.MeshStandardMaterial({ vertexColors: true, map: plankTex(6), roughness: 0.7 }));
  build((b) => {
    b.add(outerMat, paint(outer, (c, x, y, z) => { const ti = (z / L) + 0.5; const sheer = D + Math.pow(Math.abs(ti - 0.45) * 2, 2) * 0.16; if (y > sheer - 0.07) c.set(0xf8f4ea); else if (y < 0.1) c.set(0xd8483a); else c.set(color); }));
    b.add(PLANKS(0xd09a62, 6), inner);
    // transom board closing the stern (fan from the centre of the stern section)
    const tp = []; for (let j = 0; j <= NA; j++) tp.push(new V3(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]));
    const cy = tp[0].y * 0.5 + tp[NA >> 1].y * 0.5; const tv = [];
    for (let j = 0; j < NA; j++) tv.push(0, cy, tp[0].z, tp[j].x, tp[j].y, tp[j].z, tp[j + 1].x, tp[j + 1].y, tp[j + 1].z);
    tv.push(0, cy, tp[0].z, tp[NA].x, tp[NA].y, tp[NA].z, tp[0].x, tp[0].y, tp[0].z);
    const tr = new THREE.BufferGeometry(); tr.setAttribute('position', new THREE.Float32BufferAttribute(tv, 3)); tr.computeVertexNormals();
    const trBack = tr.clone(); const ta = trBack.attributes.position.array; for (let k = 0; k < ta.length; k += 9) for (let c = 0; c < 3; c++) { const t0 = ta[k + 3 + c]; ta[k + 3 + c] = ta[k + 6 + c]; ta[k + 6 + c] = t0; } trBack.computeVertexNormals();
    b.add(std(0xc8925a, { roughness: 0.85 }), tr.translate(0, 0, 0.01)); b.add(std(color, { roughness: 0.6 }), trBack.translate(0, 0, -0.005));
    // gunwale rails following the sheer
    for (const s of [-1, 1]) { const pts = []; for (let i = 0; i <= NS; i++) { const k = i * R + (s > 0 ? NA : 0); pts.push(new V3(pos[k * 3], pos[k * 3 + 1] + 0.02, pos[k * 3 + 2])); } b.add(WOOD(0x7a4a24), new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.04, 5)); }
    b.add(WOOD(0x7a4a24), new THREE.BoxGeometry(0.12, 0.7, 0.12).translate(0, 0.35 + 0.18, L / 2 - 0.04).rotateX(-0.2));
    for (const z of [-0.55, 0.35]) b.add(WOOD(0xc08a52), new THREE.BoxGeometry(B * 0.9, 0.05, 0.26).translate(0, D * 0.72, z));
    b.add(WOOD(0xb07a44), new THREE.BoxGeometry(0.5, 0.04, 1.9).translate(0, 0.07, -0.1));
    for (const s of [-1, 1]) { b.add(WOOD(0xd8b07a), new THREE.CylinderGeometry(0.025, 0.025, 1.9, 6).rotateX(Math.PI / 2).applyMatrix4(M([s * 0.2, D * 0.78, 0.15], [0, -s * 0.05, 0]))); b.add(WOOD(0xd8b07a), new THREE.BoxGeometry(0.15, 0.02, 0.45).translate(s * 0.2 + s * 0.05, D * 0.78, -0.95)); }
    b.add(ROPE(), new THREE.TorusGeometry(0.15, 0.035, 5, 14).rotateX(Math.PI / 2).translate(0.1, 0.13, -1.0));
    b.add(IRON(0x5a5f68), new THREE.TorusGeometry(0.05, 0.012, 4, 10).translate(0, D + 0.2, L / 2 + 0.03));
  }, g);
  return shadowAll(g);
}

// Floating channel buoy with a bell; origin at the water line. userData.update(dt) swings the bell.
export function anchorBuoy(color = 0xe8382c) {
  const g = new THREE.Group(); g.name = 'anchorBuoy';
  const col = std(color, { roughness: 0.5 }), white = std(0xf6f4ee, { roughness: 0.5 }), dark = IRON(0x4a4d55);
  build((b) => {
    b.add(col, new THREE.CylinderGeometry(0.66, 0.7, 0.3, 20).translate(0, -0.3, 0));
    b.add(white, new THREE.CylinderGeometry(0.62, 0.66, 0.28, 20).translate(0, -0.01, 0));
    b.add(col, new THREE.CylinderGeometry(0.58, 0.62, 0.3, 20).translate(0, 0.28, 0));
    b.add(col, new THREE.SphereGeometry(0.7, 20, 6, 0, TAU, Math.PI / 2, Math.PI / 2).scale(1, 0.45, 1).translate(0, -0.45, 0));
    b.add(dark, new THREE.TorusGeometry(0.6, 0.045, 6, 24).rotateX(Math.PI / 2).translate(0, 0.43, 0));
    b.add(dark, new THREE.TorusGeometry(0.68, 0.05, 6, 24).rotateX(Math.PI / 2).translate(0, -0.15, 0));
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + Math.PI / 4; const x0 = Math.cos(a) * 0.45, z0 = Math.sin(a) * 0.45, x1 = Math.cos(a) * 0.12, z1 = Math.sin(a) * 0.12; const len = Math.hypot(x0 - x1, 1.3, z0 - z1); const leg = new THREE.CylinderGeometry(0.035, 0.035, len, 6).translate(0, len / 2, 0); leg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), new V3(x1 - x0, 1.3, z1 - z0).normalize())); b.add(col, leg.translate(x0, 0.43, z0)); }
    b.add(dark, new THREE.TorusGeometry(0.31, 0.03, 5, 16).rotateX(Math.PI / 2).translate(0, 1.05, 0));
    b.add(col, new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12).translate(0, 1.75, 0));
    b.add(dark, new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6).translate(0, 1.66, 0));
    b.add(std(0xfff1b0, { roughness: 0.3, emissive: 0xffd060, emissiveIntensity: 1.3 }), new THREE.SphereGeometry(0.09, 10, 8).translate(0, 1.86, 0));
    b.add(col, new THREE.ConeGeometry(0.12, 0.1, 12).translate(0, 1.99, 0));
    b.add(dark, new THREE.TorusGeometry(0.1, 0.03, 4, 12).translate(0.7, 0.05, 0));
  }, g);
  const bell = new THREE.Group(); bell.position.y = 1.58; g.add(bell);
  build((b) => {
    b.add(GOLD(), new THREE.LatheGeometry([new THREE.Vector2(0.0001, 0), new THREE.Vector2(0.07, -0.01), new THREE.Vector2(0.09, -0.12), new THREE.Vector2(0.15, -0.25), new THREE.Vector2(0.16, -0.28), new THREE.Vector2(0.14, -0.27), new THREE.Vector2(0.08, -0.13), new THREE.Vector2(0.0001, -0.03)], 16));
    b.add(GOLD(), new THREE.TorusGeometry(0.035, 0.012, 4, 8).translate(0, 0.02, 0));
    b.add(dark, new THREE.SphereGeometry(0.04, 8, 6).translate(0, -0.29, 0));
  }, bell);
  let t = Math.random() * 6;
  g.userData.bell = bell;
  g.userData.update = (dt) => { t += dt; bell.rotation.z = Math.sin(t * 2.1) * 0.25; bell.rotation.x = Math.sin(t * 1.3) * 0.12; };
  return shadowAll(g);
}

// ================================================================= EFFECTS
const noiseGLSL = /* glsl */`
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }`;

// fog support for our ShaderMaterials (scene fog applies like on MeshStandardMaterial)
const withFog = (uni) => Object.assign(uni, THREE.UniformsUtils.clone(THREE.UniformsLib.fog));
const FOG_V = '\n#include <fog_pars_vertex>\n', FOG_F = '\n#include <fog_pars_fragment>\n';
const VERT_STD = /* glsl */`varying vec2 vUv; ${FOG_V}
  void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
  }`;

// Waterfall for the jungle cliff: falls from y=height (lip at z=0) down to y=0, curving away from the cliff (+Z).
export function waterfall({ height = 24, width = 10 } = {}) {
  const group = new THREE.Group(); group.name = 'waterfall';
  const uni = withFog({ uTime: { value: 0 }, uH: { value: height } });
  const NW = 10, NH = 28; const geo = new THREE.PlaneGeometry(1, 1, NW, NH); const p = geo.attributes.position; const uv = geo.attributes.uv;
  const zOf = (v) => 0.8 + Math.sqrt(1 - v) * Math.min(3.5, height * 0.14); // v=1 top, 0 bottom
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5; const w = width * (1 + (1 - v) * 0.25);
    p.setXYZ(i, (u - 0.5) * w + Math.sin(v * 7 + u * 3) * 0.15, v * height, zOf(v) - Math.pow(Math.max(0, v - 0.93) / 0.07, 2) * 0.6 + Math.sin(u * 13) * 0.08);
    uv.setXY(i, u, v);
  }
  geo.computeVertexNormals();
  const sheetMat = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    vertexShader: VERT_STD,
    fragmentShader: /* glsl */`uniform float uTime, uH; varying vec2 vUv; ${FOG_F} ${noiseGLSL}
      void main(){
        vec2 q = vec2(vUv.x * 9.0, vUv.y * uH * 0.22 + uTime * 2.6);
        float streak = fbm(vec2(q.x * 1.6, q.y * 0.35));
        float fine = vn(vec2(vUv.x * 40.0, vUv.y * uH * 0.6 + uTime * 5.0));
        float foam = smoothstep(0.45, 0.75, streak + fine * 0.25);
        vec3 deep = vec3(0.25, 0.72, 0.85), light = vec3(0.75, 0.95, 1.0);
        vec3 col = mix(deep, light, foam * 0.8 + 0.15);
        col = mix(col, vec3(1.0), smoothstep(0.85, 1.0, vUv.y) * 0.6 + smoothstep(0.18, 0.0, vUv.y) * 0.7);
        float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        float a = (0.62 + foam * 0.35) * edge;
        a *= 0.7 + 0.3 * vn(vec2(vUv.x * 6.0, vUv.y * uH * 0.1 + uTime * 1.3));
        gl_FragColor = vec4(col * 1.05, a);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const sheet = new THREE.Mesh(geo, sheetMat); sheet.renderOrder = 3; group.add(sheet);
  // foamy lip at the top
  const lipMat = mat('waterFoam', () => new THREE.MeshStandardMaterial({ color: 0xf4fcff, roughness: 0.5, emissive: 0x9ad8e8, emissiveIntensity: 0.25 }));
  const r = rng(height * 7 + width);
  build((b) => {
    for (let i = 0; i < Math.round(width * 1.6); i++) { const x = (i / (width * 1.6) - 0.5) * width * 1.02; b.add(lipMat, new THREE.IcosahedronGeometry(r.range(0.35, 0.6), 1).scale(1.3, 0.6, 1).translate(x, height - 0.05, zOf(0.985) - 0.15)); }
    for (let i = 0; i < Math.round(width * 1.4); i++) { const a = r() * TAU, d = r.range(0.2, 0.9); const x = Math.cos(a) * d * width * 0.65, z = zOf(0) + Math.sin(a) * d * width * 0.3; b.add(lipMat, new THREE.IcosahedronGeometry(r.range(0.5, 1.1), 1).scale(1, 0.55, 1).translate(x, 0.05, z)); }
  }, group);
  // splash ring (scrolling radial foam)
  const ringMat = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, fog: true,
    vertexShader: /* glsl */`varying vec2 vP; ${FOG_V}
      void main(){ vP = vec2(position.x, -position.z); vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`uniform float uTime; varying vec2 vP; ${FOG_F} ${noiseGLSL}
      void main(){ float r = length(vP); float a = atan(vP.y, vP.x);
        float rings = vn(vec2(a * 4.0, r * 1.3 - uTime * 1.5)) * 0.7 + vn(vec2(a * 9.0, r * 3.0 - uTime * 2.4)) * 0.4;
        float k = smoothstep(0.55, 0.8, rings) ; float fade = smoothstep(1.0, 0.25, r / ${(width * 0.95).toFixed(2)});
        gl_FragColor = vec4(vec3(0.95, 1.0, 1.0), (k * 0.85 + 0.12) * fade);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const ring = new THREE.Mesh(new THREE.CircleGeometry(width * 0.95, 40).rotateX(-Math.PI / 2), ringMat); ring.position.set(0, 0.08, zOf(0)); ring.scale.set(1, 1, 0.6); ring.renderOrder = 2; group.add(ring);
  // mist cards
  const mistMat = new THREE.MeshBasicMaterial({ map: cloudTexture(), color: 0xeaf8ff, transparent: true, opacity: 0.55, depthWrite: false, fog: true });
  const mists = [];
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.9, width * 0.6), mistMat); m.position.set((i / 5 - 0.5) * width * 0.9, width * 0.22 + (i % 2) * 1.0, zOf(0) + 0.8 + (i % 3) * 0.6); m.rotation.y = (i % 2 ? 0.3 : -0.3); m.userData.ph = i * 1.7; m.renderOrder = 4; group.add(m); mists.push(m); }
  group.userData.splashPoint = new V3(0, 0.2, zOf(0));
  const update = (dt) => { uni.uTime.value += dt; const t = uni.uTime.value; for (const m of mists) { const k = 1 + Math.sin(t * 0.7 + m.userData.ph) * 0.12; m.scale.set(k, k, 1); m.position.y = width * 0.22 + Math.sin(t * 0.5 + m.userData.ph) * 0.6; } };
  return { group, update, splashPoint: group.userData.splashPoint };
}

// Flowing lava ribbon. Straight along +Z (length) or along `points` (Vector3[] path, local space).
export function lavaFlow({ length = 30, width = 4, points = null } = {}) {
  const pts = points || [new V3(0, 0, 0), new V3(0, 0, length * 0.5), new V3(0, 0, length)];
  const curve = new THREE.CatmullRomCurve3(pts); const N = Math.max(8, Math.round(curve.getLength() / 1.5)); const total = curve.getLength();
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) { const t = i / N; const p = curve.getPointAt(t); const tg = curve.getTangentAt(t); const side = new V3(-tg.z, 0, tg.x).normalize(); for (let j = 0; j <= 4; j++) { const u = j / 4 - 0.5; const w = width * (1 + 0.15 * Math.sin(t * 17 + j)); const q = p.clone().addScaledVector(side, u * w); q.y += 0.08 * Math.cos(u * Math.PI) ; pos.push(q.x, q.y, q.z); uv.push(u + 0.5, (t * total) / width); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j; idx.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const tex = lavaTexture();
  const uni = withFog({ uTime: { value: 0 }, uTex: { value: tex } });
  const mtl = new THREE.ShaderMaterial({
    uniforms: uni, fog: true,
    vertexShader: VERT_STD,
    fragmentShader: /* glsl */`uniform float uTime; uniform sampler2D uTex; varying vec2 vUv; ${FOG_F}
      void main(){
        vec2 uv1 = vec2(vUv.x * 0.8, vUv.y * 0.5 - uTime * 0.18);
        vec2 uv2 = vec2(vUv.x * 1.3 + 0.3, vUv.y * 0.8 - uTime * 0.27);
        float h1 = texture2D(uTex, uv1).r, h2 = texture2D(uTex, uv2).r;
        float heat = clamp(h1 * 0.6 + h2 * 0.6 - 0.2, 0.0, 1.0);
        float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
        float crust = smoothstep(0.55, 0.35, heat) * (1.0 - edge * 0.55);
        vec3 hot = mix(vec3(1.0, 0.32, 0.04), vec3(1.0, 0.85, 0.3), smoothstep(0.55, 0.95, heat));
        vec3 col = mix(hot * 1.9, vec3(0.16, 0.07, 0.05), clamp(crust + (1.0 - edge) * 0.7, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mtl); mesh.name = 'lavaFlow'; mesh.receiveShadow = false;
  return { mesh, group: mesh, update: (dt) => { uni.uTime.value += dt; } };
}

// Huge soft rainbow arc (radius ~600 m), centre at origin, arc in the XY plane rising to +Y.
export function rainbow({ radius = 600, thickness = 70 } = {}) {
  const geo = new THREE.RingGeometry(radius - thickness / 2, radius + thickness / 2, 96, 1, 0, Math.PI);
  const uni = { uAlpha: { value: 1 }, uR0: { value: radius - thickness / 2 }, uR1: { value: radius + thickness / 2 } };
  const mtl = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: /* glsl */`varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform float uAlpha, uR0, uR1; varying vec2 vP;
      vec3 band(float t){ // red outside -> violet inside
        vec3 c = vec3(0.0);
        c += vec3(1.0, 0.15, 0.15) * smoothstep(0.86, 0.95, t) * smoothstep(1.0, 0.95, t);
        c += vec3(1.0, 0.55, 0.1) * smoothstep(0.72, 0.8, t) * smoothstep(0.92, 0.84, t);
        c += vec3(1.0, 0.95, 0.2) * smoothstep(0.58, 0.67, t) * smoothstep(0.8, 0.71, t);
        c += vec3(0.2, 0.95, 0.3) * smoothstep(0.43, 0.53, t) * smoothstep(0.67, 0.58, t);
        c += vec3(0.2, 0.55, 1.0) * smoothstep(0.28, 0.38, t) * smoothstep(0.53, 0.44, t);
        c += vec3(0.55, 0.25, 1.0) * smoothstep(0.08, 0.2, t) * smoothstep(0.38, 0.28, t);
        return c; }
      void main(){
        float r = length(vP); float t = (r - uR0) / (uR1 - uR0);
        float ends = smoothstep(0.0, 0.35, vP.y / uR1);
        vec3 col = band(t); float m = max(col.r, max(col.g, col.b));
        float a = clamp(m, 0.0, 1.0) * 0.62 * uAlpha * ends;
        gl_FragColor = vec4(col / max(m, 0.001), a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mtl); mesh.name = 'rainbow'; mesh.frustumCulled = false; mesh.renderOrder = -1;
  return { mesh, setAlpha: (a) => { uni.uAlpha.value = clamp(a, 0, 1); mesh.visible = a > 0.001; } };
}

// Jagged branching lightning bolt (~150 m tall, from y=height down to 0). Additive bluish-white glow.
export function lightningBolt(seed = 1, { height = 150 } = {}) {
  const r = rng(seed * 977 + 3);
  const segs = [];
  const bolt = (from, dir, len, w, depth) => {
    let p = from.clone(); const n = Math.max(4, Math.round(len / 9));
    for (let i = 0; i < n; i++) {
      const step = dir.clone().multiplyScalar(len / n).add(new V3(r.range(-1, 1) * len / n * 0.7, 0, r.range(-1, 1) * len / n * 0.7));
      const q = p.clone().add(step); if (q.y < 0) q.y = 0;
      segs.push([p, q, w * (1 - (i / n) * 0.5)]);
      if (depth < 2 && i > 0 && r() < (depth ? 0.12 : 0.3)) bolt(q, new V3(r.range(-1, 1), -1, r.range(-1, 1)).normalize(), len * r.range(0.25, 0.45), w * 0.55, depth + 1);
      p = q; if (p.y <= 0) break;
    }
  };
  bolt(new V3(0, height, 0), new V3(0, -1, 0), height, 1, 0);
  const pos = [], uv = [], idx = [];
  const quad = (a, b, w, axis) => { const base = pos.length / 3; const d = b.clone().sub(a).normalize(); const s = new V3().crossVectors(d, axis).normalize().multiplyScalar(w); for (const [pt, v] of [[a, 0], [b, 1]]) { pos.push(pt.x - s.x, pt.y - s.y, pt.z - s.z, pt.x + s.x, pt.y + s.y, pt.z + s.z); uv.push(0, v, 1, v); } idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3); };
  for (const [a, b, w] of segs) { quad(a, b, w * 5.5, new V3(0, 0, 1)); quad(a, b, w * 5.5, new V3(1, 0, 0)); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  const uni = { uI: { value: 1 } };
  const mtl = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform float uI; varying vec2 vUv;
      void main(){ float d = abs(vUv.x - 0.5) * 2.0; float core = smoothstep(0.22, 0.0, d); float glow = pow(1.0 - d, 2.5);
        vec3 col = vec3(1.0) * core * 2.0 + vec3(0.45, 0.65, 1.0) * glow * 0.9;
        gl_FragColor = vec4(col * uI, 1.0); }`,
  });
  const mesh = new THREE.Mesh(geo, mtl); mesh.name = 'lightning'; mesh.frustumCulled = false; mesh.renderOrder = 6;
  return { mesh, setIntensity: (a) => { uni.uI.value = Math.max(0, a); mesh.visible = a > 0.001; } };
}

// Soft god-ray shafts (additive cones), e.g. through the jungle canopy. update(dt) gently breathes.
export function godRays({ count = 5, height = 30, spread = 10, color = 0xfff1c0 } = {}) {
  const group = new THREE.Group(); group.name = 'godRays'; const r = rng(count * 13);
  const mtl = new THREE.MeshBasicMaterial({ color, map: gradientTex([[0, 'rgba(255,255,255,0)'], [0.3, 'rgba(255,255,255,0.6)'], [1, 'rgba(255,255,255,0)']]), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
  const rays = [];
  for (let i = 0; i < count; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r.range(0.8, 1.6), r.range(2, 3.5), height, 10, 1, true).translate(0, -height / 2, 0), mtl); m.position.set(r.range(-1, 1) * spread, height, r.range(-1, 1) * spread); m.rotation.set(0.25, 0, 0.2); m.userData.ph = r() * 6; group.add(m); rays.push(m); }
  let t = 0;
  return { group, material: mtl, update: (dt) => { t += dt; rays.forEach((m) => { const k = 1 + Math.sin(t * 0.6 + m.userData.ph) * 0.15; m.scale.set(k, 1, k); }); } };
}

// Huge swirling cylindrical storm-cloud wall that hides the secret island (centre at the group origin, sea level y=0).
// update(dt) animates swirl + random lightning glows inside the clouds (group.userData.onFlash(u, v) is called on each
// flash so the game can add thunder / a real bolt). setOpen(t) dissolves it (0 closed .. 1 gone).
const periodicNoiseGLSL = /* glsl */`
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnp(vec2 p, float per){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float x0 = mod(i.x, per), x1 = mod(i.x + 1.0, per);
  return mix(mix(h21(vec2(x0, i.y)), h21(vec2(x1, i.y)), f.x), mix(h21(vec2(x0, i.y + 1.0)), h21(vec2(x1, i.y + 1.0)), f.x), f.y); }
float fbmp(vec2 p, float per){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnp(p, per); p = p * 2.0 + vec2(0.0, 3.7); per *= 2.0; a *= 0.5; } return s; }`;
export function stormWall({ radius = 260, height = 170 } = {}) {
  const group = new THREE.Group(); group.name = 'stormWall';
  const uni = { uTime: { value: 0 }, uFlash: { value: 0 }, uFlashPos: { value: new THREE.Vector2(0.3, 0.6) }, uOpen: { value: 0 },
    uHaze: { value: new THREE.Color().setRGB(0.62, 0.70, 0.80, THREE.SRGBColorSpace) }, uHazeRange: { value: new THREE.Vector2(600, 2400) } };
  // view-space normal/position for soft silhouettes and distance haze (the wall is seen from 1.5-2.5 km, fog:false)
  const vs = /* glsl */`varying vec2 vUv; varying vec3 vNView; varying vec3 vViewPos;
    void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vViewPos = mv.xyz; vNView = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`;
  const atmosGLSL = /* glsl */`uniform vec3 uHaze; uniform vec2 uHazeRange; varying vec3 vNView; varying vec3 vViewPos;
    // fade where the surface turns edge-on (cylinder sides read as soft cloud) and blend into the haze with distance
    vec4 atmos(vec4 c){
      c.a *= smoothstep(0.05, 0.4, abs(dot(normalize(vNView), normalize(-vViewPos))));
      float h = smoothstep(uHazeRange.x, uHazeRange.y, length(vViewPos));
      c.rgb = mix(c.rgb, uHaze, h); c.a *= mix(1.0, 0.75, h);
      return c;
    }`;
  const body = /* glsl */`uniform float uTime, uFlash, uOpen; uniform vec2 uFlashPos; varying vec2 vUv; ${periodicNoiseGLSL} ${atmosGLSL}
    // u around (0..1, periodic), v up
    vec4 storm(float u, float v, float layer){
      float P = 24.0; vec2 p = vec2(u * P, v * 5.0);
      float t = uTime * (0.025 + layer * 0.012);
      float warp = fbmp(vec2(p.x + t * P * 0.6, p.y * 0.8 - uTime * 0.05), P);
      float d = fbmp(vec2(p.x - t * P + warp * 2.2, p.y + warp * 1.4 - uTime * 0.03), P);
      float billow = fbmp(vec2(p.x * 2.0 + t * P * 1.5, p.y * 2.0 - uTime * 0.08), P * 2.0);
      float dens = d * 0.75 + billow * 0.4;
      vec3 deep = vec3(0.10, 0.11, 0.22), mid = vec3(0.26, 0.28, 0.43), lit = vec3(0.62, 0.64, 0.78);
      vec3 col = mix(deep, mid, smoothstep(0.38, 0.75, dens));
      col = mix(col, lit, smoothstep(0.72, 0.98, dens + v * 0.18) * 0.75);
      col *= 0.7 + 0.45 * smoothstep(0.0, 0.9, v);
      // lightning lighting up the clouds from inside
      vec2 fp = vec2(fract(u - uFlashPos.x + 0.5) - 0.5, v - uFlashPos.y);
      float fl = uFlash * exp(-dot(fp * vec2(26.0, 3.2), fp * vec2(26.0, 3.2)));
      col += vec3(0.55, 0.7, 1.0) * fl * (0.8 + dens) * 2.2 + vec3(0.18, 0.2, 0.3) * uFlash * 0.3;
      // billowy top silhouette + soft base
      float top = 0.78 + (billow - 0.5) * 0.35 + (d - 0.5) * 0.25;
      float a = (1.0 - smoothstep(top - 0.06, top + 0.04, v)) * smoothstep(0.0, 0.03, v);
      a *= smoothstep(uOpen - 0.12, uOpen + 0.02, dens * 0.95 + 0.04);
      return vec4(col, a);
    }`;
  const wallMat = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, vertexShader: vs,
    fragmentShader: body + /* glsl */`
      void main(){ vec4 c = storm(vUv.x, vUv.y, gl_FrontFacing ? 0.0 : 1.0); if (!gl_FrontFacing) c.rgb *= 0.8;
        gl_FragColor = atmos(c);
        #include <colorspace_fragment>
      }`,
  });
  const H = height * 1.15;
  // inner (far) side and outer (near) side as two meshes so the far side is always blended first
  const wallGeo = new THREE.CylinderGeometry(radius * 0.98, radius * 1.04, H, 96, 1, true).translate(0, H / 2 - 8, 0);
  const wallBackMat = wallMat.clone(); wallBackMat.uniforms = uni; wallBackMat.side = THREE.BackSide; wallMat.side = THREE.FrontSide;
  const wallBack = new THREE.Mesh(wallGeo, wallBackMat); wallBack.renderOrder = 2; wallBack.frustumCulled = false; group.add(wallBack);
  const wall = new THREE.Mesh(wallGeo, wallMat); wall.renderOrder = 3; wall.frustumCulled = false; group.add(wall);
  // cloud lid so it can't be seen into from above
  const capMat = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: /* glsl */`varying vec2 vUv; varying vec3 vNView; varying vec3 vViewPos;
      void main(){ vUv = vec2(atan(position.z, position.x) / 6.2831853 + 0.5, length(position.xz)); vec4 mv = modelViewMatrix * vec4(position, 1.0); vViewPos = mv.xyz; vNView = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: body + /* glsl */`
      uniform float uR;
      void main(){ float rr = vUv.y / uR; vec4 c = storm(vUv.x, 0.55 + rr * 0.18, 0.5); c.a = smoothstep(1.0, 0.9, rr) * (1.0 - uOpen);
        gl_FragColor = atmos(c);
        #include <colorspace_fragment>
      }`,
  });
  capMat.uniforms = { ...uni, uR: { value: radius } };
  const cap = new THREE.Mesh(new THREE.CircleGeometry(radius, 64).rotateX(Math.PI / 2), capMat); cap.position.y = height * 0.72; cap.renderOrder = 1; cap.frustumCulled = false; group.add(cap);
  // churning sea-spray skirt at the base
  const mistMat = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, vertexShader: vs,
    fragmentShader: /* glsl */`uniform float uTime, uOpen; varying vec2 vUv; ${periodicNoiseGLSL} ${atmosGLSL}
      void main(){ float n = fbmp(vec2(vUv.x * 64.0 - uTime * 0.6, vUv.y * 2.0 + uTime * 0.3), 64.0);
        float a = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.3, 1.0, vUv.y)) * smoothstep(0.35, 0.75, n) * 0.55 * (1.0 - uOpen);
        gl_FragColor = atmos(vec4(vec3(0.78, 0.84, 0.92), a));
        #include <colorspace_fragment>
      }`,
  });
  const skirtGeo = new THREE.CylinderGeometry(radius * 1.06, radius * 1.1, 16, 96, 1, true).translate(0, 6, 0);
  const mistBack = mistMat.clone(); mistBack.uniforms = uni; mistBack.side = THREE.BackSide; mistMat.side = THREE.FrontSide;
  const skirtBack = new THREE.Mesh(skirtGeo, mistBack); skirtBack.renderOrder = 1; skirtBack.frustumCulled = false; group.add(skirtBack);
  const skirt = new THREE.Mesh(skirtGeo, mistMat); skirt.renderOrder = 4; skirt.frustumCulled = false; group.add(skirt);
  let next = 1.5, flashT = 0, t = 0; const r = rng(77);
  const update = (dt) => {
    t += dt; uni.uTime.value = t;
    next -= dt; if (next <= 0) { flashT = 0.45; uni.uFlashPos.value.set(r(), r.range(0.3, 0.7)); next = r.range(0.8, 4.5); group.userData.onFlash?.(uni.uFlashPos.value.x, uni.uFlashPos.value.y); }
    flashT = Math.max(0, flashT - dt); uni.uFlash.value = flashT > 0 ? (0.55 + 0.45 * Math.sin(flashT * 55)) * Math.min(1, flashT / 0.25) : 0;
  };
  const setOpen = (k) => { uni.uOpen.value = clamp(k, 0, 1) * 1.15; group.visible = k < 0.999; };
  // feed the scene's fog colour (THREE.Color or hex) each frame so the far wall melts into the horizon;
  // optional near/far (metres) retune the haze range (default 600..2400)
  const setHaze = (color, near, far) => { if (color && color.isColor) uni.uHaze.value.copy(color); else if (color != null) uni.uHaze.value.set(color); if (near != null) uni.uHazeRange.value.x = near; if (far != null) uni.uHazeRange.value.y = far; };
  group.userData.update = update; group.userData.setOpen = setOpen; group.userData.setHaze = setHaze;
  return { group, update, setOpen, setHaze, uniforms: uni };
}

// Animated spiral whirlpool, drawn on top of the sea surface (depth is faked by shading: the water surface would hide a
// real funnel). Pass the Ocean's `uniforms` as `ocean` so the disc follows the same Gerstner waves as the sea; without it
// the disc is flat at y = 0.15. Put the mesh at sea level (y = 0) when following waves.
export function whirlpool(radius = 40, { ocean = null } = {}) {
  const geo = new THREE.RingGeometry(0.001, radius, 96, 24).rotateX(-Math.PI / 2);
  const uni = withFog({ uTime: { value: 0 }, uR: { value: radius }, uAlpha: { value: 1 } });
  if (ocean) Object.assign(uni, { uOTime: ocean.uTime, uWaveScale: ocean.uWaveScale, uWaves: ocean.uWaves, uDepthTex: ocean.uDepthTex, uWorldSize: ocean.uWorldSize });
  const mtl = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, fog: true, defines: { FOLLOW_WAVES: ocean ? 1 : 0 },
    vertexShader: /* glsl */`varying vec2 vP; ${FOG_V}
      #if FOLLOW_WAVES
      uniform float uOTime, uWaveScale, uWorldSize; uniform vec4 uWaves[5]; uniform sampler2D uDepthTex;
      #endif
      void main(){
        vP = position.xz; vec4 wp = modelMatrix * vec4(position, 1.0);
        #if FOLLOW_WAVES
        vec2 p = wp.xz; vec2 tuv = (p + uWorldSize) / (2.0 * uWorldSize); float depth = -(texture2D(uDepthTex, tuv).r * 40.0 - 30.0);
        float shoreFade = 0.15 + 0.85 * smoothstep(0.0, 8.0, depth); float dist = length(p - cameraPosition.xz);
        vec3 disp = vec3(0.0);
        for (int i = 0; i < 5; i++) { vec4 w = uWaves[i]; float fade = i >= 3 ? 1.0 - smoothstep(70.0, 240.0, dist) : 1.0;
          float steep = w.z * uWaveScale * shoreFade * fade; float k = 6.2831853 / w.w; float c = sqrt(9.8 / k);
          float f = k * (dot(w.xy, p) - c * uOTime); float a = steep / k; disp += vec3(w.x * a * cos(f), a * sin(f), w.y * a * cos(f)); }
        wp.xyz += disp; wp.y += 0.12;
        #else
        wp.y += 0.15;
        #endif
        vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`uniform float uTime, uR, uAlpha; varying vec2 vP; ${FOG_F} ${noiseGLSL}
      void main(){
        float r = length(vP) / uR; float a = atan(vP.y, vP.x);
        float sw = a * 3.0 + log(r + 0.03) * 7.0 + uTime * 2.4;            // log spiral, 3 arms
        float n = fbm(vec2(a * 2.0 + uTime * 0.7 + r * 5.0, r * 7.0 - uTime * 0.5));
        float arms = smoothstep(0.35, 0.95, sin(sw) * 0.65 + n * 0.6);
        float fine = smoothstep(0.6, 0.9, vn(vec2(a * 14.0 + uTime * 3.0 - r * 30.0, r * 18.0)));
        vec3 rim = vec3(0.14, 0.62, 0.72), mid = vec3(0.05, 0.36, 0.55), eye = vec3(0.01, 0.06, 0.16);
        vec3 col = mix(eye, mid, smoothstep(0.02, 0.45, r)); col = mix(col, rim, smoothstep(0.45, 1.0, r));
        col = mix(col, vec3(0.93, 0.99, 1.0), (arms * 0.75 + fine * 0.35) * smoothstep(0.06, 0.3, r) * (1.0 - smoothstep(0.85, 1.0, r) * 0.6));
        col += vec3(0.6, 0.9, 1.0) * smoothstep(0.14, 0.09, abs(r - 0.12)) * 0.25;  // glint ring at the throat
        float alpha = (1.0 - smoothstep(0.72, 1.0, r)) * 0.95 * uAlpha;
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mtl); mesh.name = 'whirlpool'; mesh.renderOrder = 2; mesh.frustumCulled = !ocean;
  return { mesh, group: mesh, update: (dt) => { uni.uTime.value += dt; }, setAlpha: (a) => { uni.uAlpha.value = clamp(a, 0, 1); mesh.visible = a > 0.001; } };
}

// Floating golden quest marker: spinning star + light beam + pulsing ground ring + orbiting sparkles.
export function sparkleMarker({ height = 3.2, color = 0xffb424 } = {}) {
  const group = new THREE.Group(); group.name = 'sparkleMarker';
  const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + Math.PI / 2; const rr = i % 2 ? 0.27 : 0.6; if (i === 0) s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  const starGeo = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2 }); starGeo.center();
  const star = new THREE.Mesh(starGeo, mat('markerStar:' + color, () => new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: color, emissiveIntensity: 1.15, metalness: 0.3, roughness: 0.3 })));
  star.position.y = height; group.add(star);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd66a, map: gradientTex([[0, 'rgba(255,255,255,0.9)'], [0.6, 'rgba(255,255,255,0.25)'], [1, 'rgba(255,255,255,0)']]), transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, height * 3.5, 16, 1, true).translate(0, height * 1.75, 0), beamMat); beam.renderOrder = 5; group.add(beam);
  const haloMat = new THREE.SpriteMaterial({ color, map: radialTex(), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 1.2, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb800, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  ring.position.y = 0.06; group.add(ring);
  const halo = new THREE.Sprite(haloMat); halo.position.y = height; halo.scale.setScalar(2.2); group.add(halo);
  const sparkMat = new THREE.SpriteMaterial({ color: 0xfff6c0, map: radialTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const sparks = []; for (let i = 0; i < 8; i++) { const m = new THREE.Sprite(sparkMat); m.userData.ph = (i / 8) * TAU; m.userData.h = (i % 4) * 0.5; group.add(m); sparks.push(m); }
  let t = 0;
  const update = (dt) => {
    t += dt; star.rotation.y = t * 2.2; star.position.y = height + Math.sin(t * 2.4) * 0.18;
    halo.position.y = star.position.y; halo.scale.setScalar(2.2 * (1 + Math.sin(t * 4) * 0.15));
    const rk = (t * 0.8) % 1; ring.scale.setScalar(0.6 + rk * 1.4); ring.material.opacity = 0.7 * (1 - rk);
    beamMat.opacity = 0.32 + Math.sin(t * 3) * 0.08;
    for (const m of sparks) { const a = m.userData.ph + t * 1.6; m.position.set(Math.cos(a) * 0.9, height * 0.35 + ((t * 0.6 + m.userData.h) % 2.2), Math.sin(a) * 0.9); m.scale.setScalar(0.28 * (0.6 + Math.sin(t * 6 + m.userData.ph) * 0.4)); }
  };
  update(0);
  return { group, update };
}
