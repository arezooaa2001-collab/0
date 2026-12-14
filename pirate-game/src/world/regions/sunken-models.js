// Sunken coral city models: fluted columns (whole / broken / fallen), arches, temple front, amphitheatre seating,
// dolphin & mermaid statues, glowing corals and anemones, swaying kelp, light shafts. Pale sea-worn marble with
// moss and coral crust baked into vertex colours.
import * as THREE from 'three';
import { rng } from '../../core/util.js';
import { shaderTime } from '../../core/materials.js';
import { Geo, vcMat, glowMat, creatureMat, eye, PI, TAU } from './packb.js';

export const SEA = { marble: 0xe6dfcf, marble2: 0xcfc6b2, moss: 0x7fa86a, crust: 0xe39a8a, gold: 0xe6c25a, teal: 0x5fd0c0 };
export const stone = () => vcMat(0.78);
const _c = new THREE.Color(); const cM = new THREE.Color(SEA.marble), cM2 = new THREE.Color(SEA.marble2), cMoss = new THREE.Color(SEA.moss), cCrust = new THREE.Color(SEA.crust);
// sea-worn marble: lighter on top, moss & coral crust patches low down
export function worn(seed = 1, mossLow = 1.5) {
  return (x, y, z) => { const n = Math.sin(x * 2.1 + seed) * Math.sin(z * 1.7 + y * 1.3 + seed * 2); _c.copy(n > 0.2 ? cM : cM2); if (y < mossLow && n < -0.35) _c.lerp(cMoss, 0.7); else if (n > 0.75) _c.lerp(cCrust, 0.5); return _c; };
}

// fluted column (base at y=0) into G; broken: jagged top at height h
export function column(G, x, y, z, h = 3.6, o = {}) {
  const m = stone(); const r = o.r || 0.42; const paint = worn(o.seed || 1, 1.2);
  G.push(x, y, z, o.yaw || 0);
  if (o.lying) { G.push(0, r, 0, 0); G.add(m, flutedGeo(r, h, o.broken), { r: [0, 0, PI / 2], p: [h / 2, 0, 0], paint }); G.pop(); G.colBox(h / 2, r, 0, h, r * 2, r * 2); G.pop(); return; }
  G.box(m, r * 2.6, 0.3, r * 2.6, 0, 0.15, 0, { paint }); G.box(m, r * 2.3, 0.2, r * 2.3, 0, 0.4, 0, { paint });
  G.add(m, flutedGeo(r, h - 0.5, o.broken), { p: [0, 0.5 + (h - 0.5) / 2, 0], paint });
  if (!o.broken) { G.box(m, r * 2.7, 0.35, r * 2.7, 0, h + 0.15, 0, { paint }); G.add(m, new THREE.CylinderGeometry(r * 1.25, r, 0.3, 12), { p: [0, h - 0.12, 0], paint }); }
  G.colCyl(0, -1, 0, r * 1.15, h + 1, o.col || {});
  G.pop();
}
const FL = new Map();
function flutedGeo(r, h, broken) {
  const key = `${r},${h},${broken}`; if (FL.has(key)) return FL.get(key);
  const g = new THREE.CylinderGeometry(r * 0.94, r, h, 16, 3, false); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const a = Math.atan2(z, x); const k = 1 - 0.06 * Math.max(0, Math.cos(a * 8)); let yy = y; if (broken && y > h / 2 - 0.01) yy = y - (0.2 + 0.5 * Math.abs(Math.sin(a * 3 + 1))) ; p.setXYZ(i, x * k, yy, z * k); }
  g.computeVertexNormals(); FL.set(key, g); return g;
}
// round arch (two piers + semicircular top) spanning w, height h (to the top of the arch)
export function arch(G, x, y, z, yaw, w = 5, h = 5.5, seed = 1) {
  const m = stone(); const paint = worn(seed, 1.5); const t = 0.9;
  G.push(x, y, z, yaw);
  for (const sd of [-1, 1]) { G.box(m, t, h - w / 2, t, sd * w / 2, (h - w / 2) / 2, 0, { paint }); G.colBox(sd * w / 2, (h - w / 2) / 2, 0, t, h - w / 2, t); }
  const ag = new THREE.TorusGeometry(w / 2, t / 2, 6, 16, PI); G.add(m, ag, { p: [0, h - w / 2, 0], s: [1, 1, 1.6], paint });
  G.box(m, 0.9, 0.8, 1.2, 0, h - 0.05, 0, { paint, color: SEA.marble }); // keystone
  G.pop();
}
// temple front: 3 steps, 4 columns, architrave and a broken pediment
export function templeFront(G, x, y, z, yaw) {
  const m = stone(); const paint = worn(5, 1.2);
  G.push(x, y, z, yaw);
  for (let i = 0; i < 3; i++) { G.box(m, 15 - i * 1.2, 0.5, 9 - i * 1.2, 0, 0.25 + i * 0.5, 0, { paint }); }
  G.colBox(0, 0.75, 0, 12.6, 1.5, 6.6);
  for (let i = 0; i < 4; i++) column(G, -5.1 + i * 3.4, 1.5, 2.4, 4.2, { seed: i + 3, broken: i === 3 });
  G.box(m, 12.5, 0.7, 1.4, -0.5, 6.05, 2.4, { paint }); G.box(m, 2.6, 0.6, 1.2, 4.2, 0.25 + 1.5, -1.0, { paint, r: [0.2, 0.4, 0.3] });
  const tri = new THREE.Shape(); tri.moveTo(-6.4, 0); tri.lineTo(3.0, 0); tri.lineTo(1.4, 1.5); tri.lineTo(0, 2.4); tri.lineTo(-6.4, 0);
  G.add(m, new THREE.ExtrudeGeometry(tri, { depth: 1.0, bevelEnabled: false }), { p: [0, 6.4, 1.9], paint });
  // a dolphin relief disc on the pediment
  G.add(vcMat(0.5), new THREE.CylinderGeometry(0.55, 0.55, 0.12, 14).rotateX(PI / 2), { p: [-1.6, 7.25, 2.95], color: SEA.gold });
  G.pop();
}
// amphitheatre: stepped half-ring of seats (radius r0..r1), floor at y=0, facing +z
export function amphitheatre(G, x, y, z, yaw, rows = 5) {
  const m = stone(); const paint = worn(9, 0.8);
  G.push(x, y, z, yaw);
  for (let i = 0; i < rows; i++) {
    const R = 7 + i * 2.2; const n = 10 + i * 2; const hh = 0.75 * (i + 1);
    for (let k = 0; k < n; k++) { const a = -PI * 0.55 + (k + 0.5) / n * PI * 1.1; const seg = (PI * 1.1 * R) / n + 0.08;
      G.add(m, new THREE.BoxGeometry(seg, hh, 2.3), { p: [Math.sin(a) * R, hh / 2, -Math.cos(a) * R], r: [0, -a, 0], paint });
      if (k % 3 === 0) G.colBox(Math.sin(a) * R, hh / 2, -Math.cos(a) * R, seg * 3, hh, 2.3, { rot: -a });
    }
  }
  // stage
  G.add(m, new THREE.CylinderGeometry(4.6, 4.8, 0.5, 20, 1, false, -PI / 2, PI), { p: [0, 0.25, 0.5], r: [0, PI, 0], paint });
  G.pop();
}
// dolphin statue leaping out of a wave plinth (~3.4 m)
export function dolphinStatue(G, x, y, z, yaw, s = 1) {
  const m = stone(); const paint = worn(12, 0.9);
  G.push(x, y, z, yaw);
  G.add(m, new THREE.CylinderGeometry(1.2 * s, 1.4 * s, 1.2 * s, 10), { p: [0, 0.6 * s, 0], paint });
  const pts = [new THREE.Vector3(0, 1.2, -0.9), new THREE.Vector3(0, 2.4, -0.6), new THREE.Vector3(0, 3.1, 0.3), new THREE.Vector3(0, 2.9, 1.3)].map((v) => v.multiplyScalar(s));
  G.taper(m, pts, 0.28 * s, 0.5 * s, { seg: 10, rs: 9, paint, caps: false });
  G.sph(m, 0.5 * s, 0, 2.9 * s, 1.3 * s, { paint, s: [1, 0.9, 1.15] });
  G.add(m, new THREE.CylinderGeometry(0.12 * s, 0.2 * s, 0.6 * s, 7), { p: [0, 2.75 * s, 1.95 * s], r: [PI / 2 + 0.2, 0, 0], paint }); // snout
  G.add(m, new THREE.ConeGeometry(0.22 * s, 0.7 * s, 6), { p: [0, 3.5 * s, 0.2 * s], r: [-0.5, 0, 0], paint }); // dorsal fin
  for (const sd of [-1, 1]) { G.sph(m, 0.25 * s, sd * 0.55 * s, 2.3 * s, 0.6 * s, { paint, s: [1.4, 0.4, 0.8] }); G.sph(m, 0.35 * s, sd * 0.35 * s, 1.15 * s, -1.05 * s, { paint, s: [1.3, 0.35, 0.8] }); }
  for (const sd of [-1, 1]) G.sph(stone(), 0.08 * s, sd * 0.36 * s, 3.05 * s, 1.55 * s, { color: 0x3a3a3a });
  G.colCyl(0, -1, 0, 1.3 * s, 4 * s);
  G.pop();
}
// mermaid statue on a rock with a shell (~4.2 m), facing +z
export function mermaidStatue(G, x, y, z, yaw) {
  const m = stone(); const paint = worn(21, 1.0); const gold = vcMat(0.4);
  G.push(x, y, z, yaw);
  G.add(m, new THREE.DodecahedronGeometry(1.6, 0), { p: [0, 0.9, 0], s: [1.3, 0.75, 1.1], paint });
  G.taper(m, [new THREE.Vector3(0.9, 1.5, -0.4), new THREE.Vector3(0.2, 1.7, 0.4), new THREE.Vector3(-0.3, 2.2, 0.3), new THREE.Vector3(-0.2, 2.9, 0.0)], 0.22, 0.42, { seg: 10, rs: 8, paint, caps: false });
  for (const sd of [-1, 1]) G.add(m, new THREE.ConeGeometry(0.35, 0.7, 6), { p: [1.15, 1.6, -0.55 + sd * 0.3], r: [sd * 0.8, 0, -1.2], paint, s: [1, 1, 0.4] }); // fluke
  G.add(m, new THREE.CapsuleGeometry(0.36, 0.7, 3, 8), { p: [-0.2, 3.35, 0], paint });
  G.sph(m, 0.34, -0.2, 4.15, 0.05, { paint });
  for (let i = 0; i < 7; i++) { const a = -1.6 + i * 0.45; G.sph(m, 0.16, -0.2 + Math.sin(a) * 0.3, 4.1 - i * 0.12, -0.15 - Math.abs(Math.cos(a)) * 0.15, { paint }); }
  for (const sd of [-1, 1]) G.tube(m, [new THREE.Vector3(-0.2 + sd * 0.38, 3.65, 0), new THREE.Vector3(-0.2 + sd * 0.55, 3.25, 0.25), new THREE.Vector3(-0.2 + sd * 0.3, 3.3, 0.55)], 0.09, { seg: 6, rs: 5, paint });
  // raised scallop shell held up front
  const sh = new THREE.SphereGeometry(0.4, 10, 5, 0, PI, 0, PI / 2); G.add(gold, sh, { p: [-0.2, 3.35, 0.65], r: [-0.2, 0, 0], color: SEA.gold });
  G.colCyl(0, -1, 0, 1.7, 3.2);
  G.pop();
}
// broken watchtower on the islet (stone blocks, jagged top, door & window holes) — base at y=0
export function brokenTower(G, x, y, z, yaw) {
  const m = stone(); const R = 3.2, Ht = 8.5; const dark = vcMat(0.9);
  G.push(x, y, z, yaw);
  const g = new THREE.CylinderGeometry(R * 0.92, R, Ht, 18, 8, true); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const xx = p.getX(i), yy = p.getY(i), zz = p.getZ(i); const a = Math.atan2(zz, xx); if (yy > Ht / 2 - 0.01) p.setY(i, yy - (1.2 + Math.sin(a * 3) * 1.4 + Math.sin(a * 7) * 0.5) - (a > 0.5 && a < 2.2 ? 2.5 : 0)); }
  g.computeVertexNormals();
  const blk = (xx, yy, zz) => { const row = Math.floor((yy + Ht / 2) / 0.55); const col = Math.floor((Math.atan2(zz, xx) + PI) / TAU * 18 + (row % 2) * 0.5); return (row * 7 + col * 3) % 5 === 0 ? cM2 : (yy < -Ht / 2 + 1.2 ? _c.copy(cM).lerp(cMoss, 0.45) : cM); };
  G.add(vcMat(0.85, { side: THREE.DoubleSide }), g, { p: [0, Ht / 2, 0], paint: blk });
  G.add(m, new THREE.CylinderGeometry(R + 0.3, R + 0.4, 0.6, 18), { p: [0, 0.3, 0], paint: worn(3, 0.5) });
  G.box(dark, 1.3, 2.3, 0.4, 0, 1.25, R - 0.05, { color: 0x2a2a30 });
  for (const [a, yy] of [[0.6, 4.2], [-1.4, 5.0], [2.6, 3.4]]) G.box(dark, 0.6, 1.0, 0.4, Math.sin(a) * (R - 0.05), yy, Math.cos(a) * (R - 0.05), { color: 0x2a2a30, r: [0, a, 0] });
  // fallen blocks at the foot
  for (let i = 0; i < 6; i++) { const a = i * 1.1 + 0.4, d = R + 1.2 + (i % 2); G.box(m, 0.9, 0.5, 0.6, Math.sin(a) * d, 0.25, Math.cos(a) * d, { r: [0, a * 2, 0.1 * i], paint: worn(i, 0.4) }); }
  G.colCyl(0, -1, 0, R + 0.2, Ht + 1, { noWalk: false });
  G.pop();
}

// ---------------------------------------------------------------- instanced sea life
export const coralGlow = () => glowMat('sunkenCoral', 0.3, 1.25, { roughness: 0.55 });
export const anemoneMat = () => creatureMat('anemone', 0.5, {}, [0.4, 1.4]);
// branching coral (~1.4 m), white -> instance colour
export function branchCoral(seed) {
  const G = new Geo(); const r = rng(seed); const M = coralGlow();
  const grow = (p, dir, len, rad, depth) => { const e = p.clone().addScaledVector(dir, len); G.tube(M, [p, p.clone().lerp(e, 0.5).add(new THREE.Vector3((r() - 0.5) * 0.1, 0, (r() - 0.5) * 0.1)), e], rad, { seg: 3, rs: 5, shade: () => 0.85 + depth * 0.1 }); G.sph(M, rad * 1.25, e.x, e.y, e.z, { ws: 6, hs: 4, shade: () => 1.15 });
    if (depth < 2) for (let k = 0; k < 2 + (depth ? 0 : 1); k++) { const nd = dir.clone().add(new THREE.Vector3((r() - 0.5) * 1.2, 0.3, (r() - 0.5) * 1.2)).normalize(); grow(e, nd, len * 0.7, rad * 0.72, depth + 1); } };
  grow(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 0.55, 0.09, 0);
  return G.parts();
}
// sea anemone: a stubby stalk with a crown of glowing tentacles (sway)
export function anemone(seed) {
  const G = new Geo({ anim: true }); const r = rng(seed); const M = anemoneMat();
  G.add(M, new THREE.CylinderGeometry(0.28, 0.34, 0.4, 9), { p: [0, 0.2, 0], shade: () => 0.6, swing: 0 });
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, rr = 0.12 + (i % 3) * 0.07; G.add(M, new THREE.ConeGeometry(0.045, 0.55, 4), { p: [Math.sin(a) * rr, 0.62, Math.cos(a) * rr], r: [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5], swing: 6, pivot: [0, 0.4, 0], shade: () => 1.1 }); }
  void r; return G.parts();
}
// tall kelp ribbon (sways from the root)
export function kelp(seed) {
  const G = new Geo({ anim: true }); const r = rng(seed); const M = creatureMat('kelp', 0.8, { side: THREE.DoubleSide });
  for (let k = 0; k < 3; k++) { const h = 3 + r() * 2.5; const g = new THREE.PlaneGeometry(0.35, h, 1, 8).translate(0, h / 2, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y / h * 0.5) + Math.sin(y * 1.3 + k) * 0.2); }
    g.computeVertexNormals(); G.add(M, g, { r: [0, k * 2.1, 0], p: [(k - 1) * 0.25, 0, 0], swing: 5 + 0.6, pivot: [0, 0, 0], paint: (x, y) => new THREE.Color(0x3f8a3a).lerp(new THREE.Color(0x9ac85a), y / h), tint: 0 }); }
  return G.parts();
}
// brain coral dome
export function brainCoral() {
  const G = new Geo(); const M = coralGlow(); const g = new THREE.SphereGeometry(0.7, 14, 8, 0, TAU, 0, PI / 2);
  G.add(M, g, { s: [1, 0.75, 1], shade: (x, y, z) => 0.8 + 0.25 * Math.sin(x * 14 + Math.sin(z * 9) * 2) });
  return G.parts();
}
// light shafts: tall translucent wedges from the surface, swaying, shown underwater
export function shaftMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uT: shaderTime, uK: { value: 1 } },
    vertexShader: `uniform float uT; varying float vA; varying float vY; varying float vX;
void main(){ vec3 p = position; vX = uv.x; vec4 w = modelMatrix * vec4(p, 1.0); float sway = sin(uT * 0.4 + w.x * 0.05 + w.z * 0.03); w.x += sway * (1.0 - uv.y) * 1.5; vY = uv.y; vA = 0.6 + 0.4 * sin(uT * 0.7 + w.x * 0.2);
  gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uK; varying float vA; varying float vY; varying float vX;
void main(){ float a = smoothstep(0.0, 0.6, vY) * (1.0 - smoothstep(0.92, 1.0, vY)) * sin(vX * 3.14159) * 0.24 * vA * uK; gl_FragColor = vec4(vec3(0.55, 0.9, 1.0) * a, a); }`,
  });
}
export { eye };
