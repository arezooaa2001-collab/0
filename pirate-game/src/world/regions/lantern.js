// «تالاب فانوس‌ها» — Lantern Lagoon: a ring-shaped island around a clear, shallow lagoon. By day: lily pads, lotus
// flowers, reeds and blossom trees. At dusk paper lanterns float up from the water, the lagoon sparkles with
// bioluminescence and cute glowing jellyfish pulse below the surface. The lantern maker's hut has a pier where you can
// release your own wish lantern (once a night, with a small gift). Glow = emissive / additive only (no real lights).
import * as THREE from 'three';
import { rng, lerp, smoothstep, clamp } from '../../core/util.js';
import { Character } from '../../models/character.js';
import { Butterflies, FishSchool } from '../../models/animals.js';
import { Geo, vcMat, glowMat, creatureMat, instanced, glowPoints, registerNight, regionState, talk, signMat, trackNight, waveFloat, waveUniforms, paintTerrain, day, sfx, WAVE_GLSL, NIGHT, PI, TAU } from './packb.js';
import { mat, shaderTime } from '../../core/materials.js';

const chanA = (isl) => Math.atan2(-isl.x, 420 - isl.z); // the channel opens toward the port
const hutA = (isl) => chanA(isl) + 2.3;
export const biome = { sand: 0xf4e6c4, wet: 0xd6c194, grass: 0x6fbf5a, grass2: 0x4fa64e, rock: 0x8d877c, under: 0xcfc49a };
export const veg = [
  ['flowerTree', 36, 'land', [0.9, 1.4]], ['bamboo', 34, 'land', [0.9, 1.3]], ['palm', 22, 'beach'], ['reeds', 50, 'beach', [0.9, 1.4]], ['bush', 30, 'land'],
  ['grass', 70, 'land'], ['flowers', 40, 'land', [0.9, 1.2], { colors: [0xff9ac8, 0xffffff, 0xffd86a] }], ['rock', 12, 'any'],
];

export function shape(isl, c) {
  const { t } = c; if (t >= 1) return c.under(t);
  const lx = c.x - isl.x, lz = c.z - isl.z; const d = Math.hypot(lx, lz);
  let y;
  if (t < 0.5) y = -2.6 - 2.4 * smoothstep(0.4, 0.08, t) + c.N.n2(lx * 0.05, lz * 0.05) * 0.6 + smoothstep(0.42, 0.5, t) * 1.5; // lagoon bowl rising to the inner beach
  else { const k = 1 - Math.abs((t - 0.75) / 0.25); const n = c.N.fbm(lx * 0.03, lz * 0.03, 3) * 0.5 + 0.5;
    y = 0.25 + 1.3 * smoothstep(0, 0.3, k) + (isl.h - 1.5) * Math.pow(smoothstep(0.2, 1, k), 1.3) * (0.6 + 0.6 * n); if (t < 0.53) y = lerp(-1.1, y, smoothstep(0.5, 0.53, t)); }
  // channel through the ring toward the port
  const ca = chanA(isl); const along = lx * Math.sin(ca) + lz * Math.cos(ca), across = Math.abs(lx * Math.cos(ca) - lz * Math.sin(ca));
  if (along > 0 && d > isl.r * 0.35) { const w = smoothstep(14, 7, across); y = lerp(y, Math.min(y, -3.6), w); }
  return y;
}

export function plan(c) {
  const { isl, H } = c; const a = hutA(isl); const R = isl.r;
  const hut = { x: isl.x + Math.sin(a) * R * 0.66, z: isl.z + Math.cos(a) * R * 0.66 }; const hy = Math.max(1.5, H(hut.x, hut.z)); c.zone(hut.x, hut.z, 9, hy, 8);
  c.L('hut', { ...hut, y: hy, yaw: a + PI });
  c.L('lagoon', { x: isl.x, z: isl.z, y: 0, r: R * 0.5 });
  // pier from the hut toward the lagoon centre
  const p0 = { x: isl.x + Math.sin(a) * R * 0.55, z: isl.z + Math.cos(a) * R * 0.55 }; c.L('pier', { ...p0, y: H(p0.x, p0.z), yaw: a + PI });
  isl.keep.push({ x: hut.x, z: hut.z, r: 12 }, { x: p0.x, z: p0.z, r: 6 });
  // ring path along the inner shore (stone lanterns line it)
  c.L('ringPath', { r: R * 0.6 });
}

export function decorate(c) {
  const { game, isl } = c; const W = game.world; const L = isl.landmarks; const H = (x, z) => game.terrain.heightAt(x, z);
  const r = rng(isl.seed * 9 + 5); const ox = isl.x, oz = isl.z; const S = () => regionState(game, 'lantern'); const R = isl.r;
  trackNight(game);
  game.ocean?.setClearZone?.(1, ox, oz, R * 0.52, 0.85);
  // lagoon floor: sea-green sand with darker sea-grass meadows (reads as a jade lagoon through the clear water)
  { const jade = new THREE.Color(0x58a38c), sg = new THREE.Color(0x3e7c52); paintTerrain(isl, (x, z, y, col) => { if (y > -0.3 || Math.hypot(x - ox, z - oz) > R * 0.55) return false; const k = smoothstep(-0.3, -1.8, y); col.lerp(jade, 0.75 * k); const g = Math.sin(x * 0.23 + Math.sin(z * 0.17) * 2) * Math.sin(z * 0.21 + Math.sin(x * 0.13) * 2); if (g > 0.25) col.lerp(sg, smoothstep(0.25, 0.6, g) * 0.7 * k); return true; }, [{ x: ox, z: oz, r: R * 0.55 }]); }
  const M = vcMat(0.8), wood = vcMat(0.85), paper = glowMat('lanternPaper', 0.25, 2.2, { side: THREE.DoubleSide, roughness: 0.7 }), lampG = glowMat('lagoonLamp', 0.3, 2.6);
  const thatch = vcMat(0.95); registerNight(game, paper, lampG);
  const G = new Geo(); const D = new Geo(); const pcol = [0xff5a4a, 0xffa23a, 0xffd84a, 0xff6ab0, 0x7ad0ff];
  const hut = L.hut; const hx = hut.x - ox, hz = hut.z - oz; const lh = (lx, lz) => H(ox + lx, oz + lz);
  // ================================================================ lantern maker's hut (round, thatched, lanterns under the eaves)
  G.push(hx, hut.y, hz, hut.yaw);
  G.add(wood, new THREE.CylinderGeometry(3.6, 3.8, 0.5, 18), { p: [0, 0.25, 0], color: 0x8a6a48 });
  G.add(M, new THREE.CylinderGeometry(3.2, 3.3, 3.0, 18, 1, true), { p: [0, 2.0, 0], color: 0xf2dcb0 });
  for (let i = 0; i < 9; i++) { const a = (i + 0.5) / 9 * TAU; if (Math.abs(Math.sin(a / 2)) < 0.2) continue; G.box(wood, 0.22, 3.0, 0.16, Math.sin(a) * 3.27, 2.0, Math.cos(a) * 3.27, { r: [0, a, 0], color: 0x8a5a34 }); }
  G.add(wood, new THREE.TorusGeometry(3.28, 0.09, 4, 24), { p: [0, 3.45, 0], r: [PI / 2, 0, 0], color: 0x7a4a2a }); G.add(wood, new THREE.TorusGeometry(3.3, 0.09, 4, 24), { p: [0, 0.6, 0], r: [PI / 2, 0, 0], color: 0x7a4a2a });
  G.add(thatch, new THREE.ConeGeometry(4.6, 3.2, 18, 3), { p: [0, 5.0, 0], paint: (x, y) => (Math.sin(y * 9) > 0.6 ? new THREE.Color(0xb08a4a) : new THREE.Color(0xd2aa5e)) });
  G.add(thatch, new THREE.ConeGeometry(0.6, 1.0, 8), { p: [0, 6.9, 0], color: 0xa07a3a });
  G.box(M, 1.3, 2.2, 0.2, 0, 1.6, 3.2, { color: 0x6b3e22 }); G.add(wood, new THREE.TorusGeometry(0.66, 0.08, 4, 12, PI), { p: [0, 2.68, 3.28], color: 0x5a3a1e }); G.box(M, 1.6, 0.1, 0.5, 0, 0.55, 3.55, { color: 0x9a7048 });
  for (const a of [-0.8, 0.8, PI - 0.9, PI + 0.9]) { const x = Math.sin(a) * 3.27, z = Math.cos(a) * 3.27; G.add(lampG, Geo.prim('lnWin', () => new THREE.CircleGeometry(0.42, 12)), { p: [x, 2.25, z], r: [0, a, 0], color: 0xffc36a });
    G.add(wood, Geo.prim('lnWinF', () => new THREE.TorusGeometry(0.44, 0.06, 4, 12)), { p: [x, 2.25, z], r: [0, a, 0], color: 0x5a3a1e }); G.box(wood, 0.06, 0.84, 0.05, x * 1.004, 2.25, z * 1.004, { r: [0, a, 0], color: 0x5a3a1e }); G.box(wood, 0.84, 0.06, 0.05, x * 1.004, 2.25, z * 1.004, { r: [0, a, 0], color: 0x5a3a1e });
    G.box(M, 1.0, 0.22, 0.3, x * 1.05, 1.72, z * 1.05, { r: [0, a, 0], color: 0x8a5a34 }); for (let k = -1; k <= 1; k++) G.add(M, Geo.prim('lnFl', () => new THREE.SphereGeometry(0.13, 6, 4)), { p: [x * 1.05 + Math.cos(a) * k * 0.3, 1.9, z * 1.05 - Math.sin(a) * k * 0.3], color: [0xff6ab0, 0xffd84a, 0xff8a4a][k + 1] }); }
  // drying rack of fresh paper lanterns + a string of lanterns to a pole
  G.push(-4.6, 0, 1.6, -0.5); for (const sx of [-1.2, 1.2]) G.cyl(wood, 0.07, 0.08, 2.2, sx, 1.1, 0, { color: 0x6b4a2a, seg: 5 }); G.cyl(wood, 0.05, 0.05, 2.6, 0, 2.15, 0, { r: [0, 0, PI / 2], color: 0x6b4a2a, seg: 5 });
  for (let i = 0; i < 4; i++) G.add(paper, new THREE.CylinderGeometry(0.2, 0.2, 0.55, 8, 1, true), { p: [-0.9 + i * 0.6, 1.75, 0], color: pcol[(i + 2) % 5] }); G.colBox(0, 1.1, 0, 2.6, 2.2, 0.3); G.pop();
  G.cyl(wood, 0.09, 0.11, 4.2, 4.5, 2.1, 6.5, { color: 0x6b4a2a, seg: 6 }); G.colCyl(4.5, -0.3, 6.5, 0.2, 4.5);
  { const sag = (u) => [lerp(3.2, 4.5, u), lerp(3.6, 4.1, u) - Math.sin(u * PI) * 0.7, lerp(2.6, 6.5, u)]; G.tube(wood, [0, 0.25, 0.5, 0.75, 1].map((u) => new THREE.Vector3(...sag(u))), 0.035, { color: 0x2a1a10, seg: 10, rs: 4 });
    for (let k = 1; k < 7; k++) { const [x, y, z] = sag(k / 7); G.add(paper, Geo.prim('lnStr', () => new THREE.SphereGeometry(0.2, 8, 6)), { p: [x, y - 0.24, z], s: [1, 1.25, 1], color: pcol[k % 5] }); } }
  // paper lanterns hanging from the eaves
  const pc = pcol;
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; const x = Math.sin(a) * 4.1, z = Math.cos(a) * 4.1; G.cyl(M, 0.015, 0.015, 0.5, x, 3.25, z, { color: 0x3a2a1a, seg: 3 }); G.add(paper, new THREE.SphereGeometry(0.32, 10, 7), { p: [x, 2.8, z], s: [1, 1.25, 1], color: pc[i % pc.length], shade: (xx, yy) => (Math.abs(Math.sin(yy * 22)) > 0.9 ? 0.7 : 1) }); }
  // workbench with lanterns in progress + sign
  G.box(wood, 2.2, 0.12, 0.9, 2.6, 1.0, 4.4, { color: 0xa87a48 }); for (const sx of [-1, 1]) G.box(wood, 0.12, 1.0, 0.8, 2.6 + sx * 1.0, 0.5, 4.4, { color: 0x8a5a2a });
  for (let i = 0; i < 3; i++) G.add(paper, new THREE.CylinderGeometry(0.22, 0.26, 0.5, 10, 1, true), { p: [2.0 + i * 0.6, 1.33, 4.4], color: pc[i] });
  G.colBox(2.6, 0.55, 4.4, 2.2, 1.1, 0.9);
  G.box(signMat('فانوس‌سازی', 0x6b4226, '#ffe9b0', '🏮'), 2.4, 0.8, 0.1, -2.6, 2.5, 4.0, { r: [0, 0.35, 0] }); G.box(wood, 0.12, 2.2, 0.12, -2.6, 1.1, 3.95, { color: 0x6b4a2a });
  G.colCyl(0, -0.5, 0, 3.5, 4.2);
  G.pop();
  // ================================================================ pier into the lagoon (wish lanterns are released at its end)
  const pr = L.pier; const pyaw = pr.yaw; const deckY = Math.max(pr.y, 0.5) + 0.35; const plen = 16;
  G.push(pr.x - ox, deckY, pr.z - oz, pyaw);
  for (let i = 0; i < plen / 0.5; i++) G.box(wood, 2.0, 0.14, 0.44, 0, 0, i * 0.5 + 0.25, { color: i % 2 ? 0xa8763e : 0x96683a });
  for (let i = 0; i <= 4; i++) for (const sd of [-1, 1]) G.cyl(wood, 0.11, 0.13, 4.5, sd * 0.95, -2.2, i * plen / 4, { color: 0x6b4a2a, seg: 6 });
  for (const zz of [plen * 0.33, plen * 0.66, plen - 0.3]) for (const sd of [-1, 1]) { G.cyl(wood, 0.05, 0.05, 1.6, sd * 1.0, 0.8, zz, { color: 0x6b4a2a, seg: 5 }); G.add(paper, new THREE.SphereGeometry(0.22, 9, 6), { p: [sd * 1.0, 1.75, zz], s: [1, 1.3, 1], color: pc[(Math.round(zz) + (sd > 0 ? 1 : 0)) % pc.length] }); }
  G.colBox(0, -0.1, plen / 2, 2.0, 0.3, plen);
  const pierEnd = G.pt(0, 0.2, plen - 0.6); G.pop();
  pierEnd.x += ox; pierEnd.z += oz;
  // ================================================================ stone lamp posts around the inner shore (glowing caps)
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + 0.1; const d = R * 0.56; const x = Math.sin(a) * d, z = Math.cos(a) * d; const y = lh(x, z); if (y < 0.4 || Math.hypot(x - hx, z - hz) < 10) continue;
    G.box(M, 0.6, 0.25, 0.6, x, y + 0.12, z, { color: 0x9a948a }); G.cyl(M, 0.16, 0.2, 1.1, x, y + 0.75, z, { color: 0xb0aa9e, seg: 6 }); G.box(lampG, 0.42, 0.42, 0.42, x, y + 1.5, z, { color: 0xffc36a }); G.add(M, new THREE.ConeGeometry(0.42, 0.35, 4), { p: [x, y + 1.88, z], r: [0, PI / 4, 0], color: 0x7a746a });
    G.colCyl(x, y - 0.5, z, 0.3, 2.4); }
  const gs = G.group(true, true); gs.position.set(ox, 0, oz); isl.meshes.deco.add(gs);
  W.colliders.addLocal(G.cols, ox, 0, oz, 0, 'lantern');

  // ================================================================ lily pads + lotus flowers (ride the waves)
  { const padM = waveFloat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), game, 'lily');
    const lotM = waveFloat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.18 }), game, 'lotus');
    const pad = new THREE.CircleGeometry(0.75, 14, 0.25, TAU - 0.5).rotateX(-PI / 2); const pg = new Geo(); pg.add(padM, pad, { p: [0, 0.03, 0], paint: (x, y, z) => new THREE.Color(0x3f9a3a).lerp(new THREE.Color(0x7ac85a), Math.hypot(x, z) / 0.75) });
    const lg = new Geo(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; lg.add(lotM, new THREE.SphereGeometry(0.2, 6, 4, 0, PI), { p: [Math.sin(a) * 0.12, 0.18, Math.cos(a) * 0.12], r: [-0.6, a, 0], s: [0.6, 1.2, 0.35], paint: (x, y) => new THREE.Color(0xffffff).lerp(new THREE.Color(0xff7ab0), clamp(y * 3 + 0.5, 0, 1)) }); }
    lg.add(lotM, new THREE.SphereGeometry(0.09, 6, 4), { p: [0, 0.2, 0], color: 0xffd84a });
    // pads grow in patches (mostly along the inner shore and around the pier)
    const pads = [], lots = []; const patches = [{ x: pierEnd.x - ox, z: pierEnd.z - oz, r: 7 }]; for (let k = 0; k < 13; k++) { const a = r() * TAU, d = R * (0.2 + r() * 0.24); patches.push({ x: Math.sin(a) * d, z: Math.cos(a) * d, r: 4 + r() * 6 }); }
    for (const pt of patches) for (let i = 0, n = Math.round(pt.r * 2.6); i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * pt.r; const x = ox + pt.x + Math.sin(a) * d, z = oz + pt.z + Math.cos(a) * d; if (H(x, z) > -0.9 || Math.hypot(x - pierEnd.x, z - pierEnd.z) < 2.5) continue; const s = 0.9 + r() * 1.0; const m = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * TAU, 0)), new THREE.Vector3(s, 1, s)); pads.push(m); if (r() < 0.3) lots.push(new THREE.Matrix4().compose(new THREE.Vector3(x + 0.25 * s, 0, z + 0.1 * s), new THREE.Quaternion(), new THREE.Vector3(1.5, 1.5, 1.5))); }
    const pi = instanced(pg.parts(), pads, {}); pi.name = 'lilyPads'; isl.meshes.deco.add(pi); for (const m of pi.children) m.frustumCulled = false;
    const li = instanced(lg.parts(), lots, {}); li.name = 'lotus'; isl.meshes.deco.add(li); for (const m of li.children) m.frustumCulled = false; }

  // ================================================================ glowing jellyfish (pulse, drift slowly under the surface)
  const jellyM = creatureMat('lagoonJelly', 0.3, { transparent: true, opacity: 0.88 }, [0.6, 2.8]); registerNight(game, jellyM);
  const jg = new Geo({ anim: true });
  jg.add(jellyM, new THREE.SphereGeometry(0.45, 14, 8, 0, TAU, 0, PI / 2), { p: [0, 0.2, 0], s: [1, 0.85, 1], shade: (x, y) => 1 + y * 0.4, swing: 0 });
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; jg.add(jellyM, new THREE.ConeGeometry(0.035, 0.9, 4), { p: [Math.sin(a) * 0.28, -0.25, Math.cos(a) * 0.28], r: [PI, 0, 0], swing: 5.8, pivot: [0, 0.2, 0], shade: () => 0.8 }); }
  for (const sd of [-1, 1]) { jg.add(jellyM, new THREE.SphereGeometry(0.06, 6, 5), { p: [sd * 0.14, 0.32, 0.36], color: 0x1a1030, tint: 0, swing: 0 }); }
  jg.add(jellyM, new THREE.TorusGeometry(0.06, 0.015, 4, 8, PI), { p: [0, 0.22, 0.41], r: [0, 0, PI], color: 0x3a1a3a, tint: 0, swing: 0 });
  const jellies = Array.from({ length: 14 }, (_, i) => ({ a: r() * TAU, d: 8 + r() * R * 0.36, ph: r() * 10, spd: (r() - 0.5) * 0.02, depth: 0.7 + r() * 1.0 }));
  const JI = instanced(jg.parts(), jellies.map(() => new THREE.Matrix4()), { colors: [0x9ad8ff, 0xff9ad8, 0xc8a8ff, 0x9affd0], dynamic: true, anim: true }); const jMesh = JI.children[0]; jMesh.frustumCulled = false; jMesh.renderOrder = 2; isl.meshes.deco.add(jMesh);

  // ================================================================ rising paper lanterns at dusk (+ the player's wish lantern)
  const lanM = mat('lagoonSkyLantern', () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.8, side: THREE.DoubleSide }); m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); }; m.customProgramCacheKey = () => 'pbskylan'; return m; });
  const lan = new Geo(); lan.add(lanM, new THREE.CylinderGeometry(0.42, 0.32, 0.8, 10, 2, true), { p: [0, 0.4, 0], shade: (x, y) => 0.75 + (y + 0.4) * 0.4 });
  lan.add(lanM, new THREE.CylinderGeometry(0.3, 0.3, 0.05, 8), { p: [0, 0.02, 0], color: 0xffe8a0 }); lan.add(lanM, new THREE.CircleGeometry(0.42, 10).rotateX(-PI / 2), { p: [0, 0.8, 0], shade: () => 0.6 });
  const NL = 44; const lanterns = Array.from({ length: NL }, () => ({ a: r() * TAU, d: r() * R * 0.42, t: -1, life: 70 + r() * 30, sway: r() * 10 })); let wasActive = false;
  const wishL = { t: -1, x: 0, z: 0, y: 0, gift: null, giftT: 0 };
  const LI = instanced(lan.parts(), mk(NL + 1), { colors: [0xffb04a, 0xff7a4a, 0xffd86a, 0xff9ac8], dynamic: true }); const lMesh = LI.children[0]; lMesh.frustumCulled = false; isl.meshes.deco.add(lMesh);
  // ================================================================ bioluminescent sparkles riding the waves + fireflies on the ring
  { const pts = []; for (let i = 0; i < 700; i++) { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.47; const x = ox + Math.sin(a) * d, z = oz + Math.cos(a) * d; if (H(x, z) > -0.5) continue; pts.push({ x, y: 0.06, z }); }
    const gp = glowPoints(game, pts, { colors: [0x5ff8ff, 0x7affc8, 0x9ab8ff], size: 0.5, wave: true, twinkle: 2.4, drift: 0.6, seed: 51 }); gp.name = 'bioluminescence'; isl.meshes.deco.add(gp);
    const ff = []; for (let i = 0; i < 120; i++) { const a = r() * TAU, d = R * (0.55 + r() * 0.35); const x = ox + Math.sin(a) * d, z = oz + Math.cos(a) * d; const h = H(x, z); if (h < 0.5) continue; ff.push({ x, y: h + 0.8 + r() * 2.5, z }); }
    isl.meshes.deco.add(lagoonGlow(game, ox, oz, R * 0.5));
    const gf = glowPoints(game, ff, { colors: [0xfff07a, 0xd8ff6a], size: 0.26, drift: 1.4, twinkle: 3, seed: 52 }); gf.name = 'fireflies'; isl.meshes.deco.add(gf); }
  { const f = new FishSchool({ count: 16, colors: [0xff9a4a, 0xffffff, 0xffd84a], radius: 9 }); f.group.position.set(ox + 15, -1.6, oz - 10); isl.meshes.deco.add(f.group); c.animate(f); }
  { const b = new Butterflies(10, 8); b.group.position.set(hut.x, hut.y + 1, hut.z); isl.meshes.deco.add(b.group); c.animate(b); }

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
  c.animate({ update: (dt) => {
    const t = game.time; const n = NIGHT.value; const ia = JI.userData.iAnim.array;
    // jellies
    for (let i = 0; i < jellies.length; i++) { const j = jellies[i]; j.a += j.spd * dt; const pulse = Math.sin(t * 1.8 + j.ph); const x = ox + Math.sin(j.a) * j.d, z = oz + Math.cos(j.a) * j.d; const y = -j.depth + pulse * 0.12;
      ia[i * 3] = t; ia[i * 3 + 1] = 0; ia[i * 3 + 2] = 0;
      jMesh.setMatrixAt(i, _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(0, j.a + PI / 2, 0)), _s.set(1 + pulse * 0.08, 1 - pulse * 0.1, 1 + pulse * 0.08))); }
    jMesh.instanceMatrix.needsUpdate = true; JI.userData.iAnim.needsUpdate = true;
    // sky lanterns: only from dusk; they start on the water, rise and drift off
    const active = n > 0.25;
    if (active !== wasActive) { wasActive = active; for (const L2 of lanterns) L2.t = active ? (n > 0.6 ? r() * L2.life * 0.9 : -r() * 40) : -1; } // arriving at night: the sky is already full
    for (let i = 0; i < NL; i++) {
      const L2 = lanterns[i]; if (active) L2.t += dt;
      if (L2.t > L2.life) { L2.t = -r() * 10; L2.a = r() * TAU; L2.d = r() * R * 0.42; }
      const tt = Math.max(0, L2.t); const show = L2.t > 0; const up = tt < 4 ? 0 : (tt - 4) * 0.9; const s = show ? 1.5 * Math.min(1, tt / 2) * (1 - smoothstep(L2.life - 8, L2.life, tt)) : 0.0001;
      const x = ox + Math.sin(L2.a) * L2.d + Math.sin(tt * 0.2 + L2.sway) * up * 0.15 + up * 0.25, z = oz + Math.cos(L2.a) * L2.d + up * 0.1;
      lMesh.setMatrixAt(i, _m.compose(_v.set(x, 0.05 + up + Math.sin(t * 2 + L2.sway) * 0.05, z), _q.setFromEuler(_e.set(Math.sin(t + L2.sway) * 0.08, 0, 0)), _s.setScalar(s)));
    }
    // the player's wish lantern
    if (wishL.gift && (wishL.giftT -= dt) <= 0) { const msg = wishL.gift.give(); wishL.gift = null; game.ui.hud?.banner?.('🏮 آرزوت به آسمون رفت!', msg); game.audio.play('questComplete'); }
    if (wishL.t >= 0) { wishL.t += dt; const up = wishL.t * 1.3; const s = Math.min(1.4, wishL.t * 2) * (1 - smoothstep(50, 60, wishL.t)); lMesh.setMatrixAt(NL, _m.compose(_v.set(wishL.x + Math.sin(wishL.t * 0.4) * up * 0.1, wishL.y + up, wishL.z), _q.identity(), _s.setScalar(Math.max(0.0001, s)))); if (wishL.t > 60) wishL.t = -1; if (Math.random() < dt * 4) game.particles.sparkle(_v, 2, 0xffe08a); }
    else lMesh.setMatrixAt(NL, _m.makeScale(0.0001, 0.0001, 0.0001));
    lMesh.instanceMatrix.needsUpdate = true;
  } });

  // ================================================================ lantern maker + wish lantern
  const who = 'بی‌بی فانوس';
  { const px = hut.x + Math.sin(hut.yaw) * 4.6 - Math.cos(hut.yaw) * 1.5, pz = hut.z + Math.cos(hut.yaw) * 4.6 + Math.sin(hut.yaw) * 1.5;
    const ch = new Character({ skin: 0xe0b08a, hair: 0xd8d8d8, hairStyle: 'bun', shirt: 0xd84a4a, coat: 0xffd86a, pants: 0x5a3a6a, skirt: true, scarf: 0xff9ac8, size: 0.92, glasses: true }, { name: 'lanternMaker' });
    ch.group.position.set(px, H(px, pz), pz); ch.group.rotation.y = hut.yaw; ch.group.traverse((o) => { o.castShadow = false; }); isl.meshes.deco.add(ch.group); ch.play('idle');
    c.animate({ update: (dt) => { const cam = game.camera.position; const vis = Math.hypot(cam.x - px, cam.z - pz) < 90; ch.group.visible = vis; if (!vis) return; const P = game.player.pos; const d = Math.hypot(P.x - px, P.z - pz); if (d < 7) { let a = Math.atan2(P.x - px, P.z - pz) - ch.group.rotation.y; while (a > PI) a -= TAU; while (a < -PI) a += TAU; ch.group.rotation.y += a * Math.min(1, dt * 4); } ch.update(dt, 0); } });
    W.addInteract({ id: 'lanternMaker', x: px, y: H(px, pz), z: pz, r: 2.6, label: 'صحبت با بی‌بی فانوس 🏮', icon: '🏮', use: () => {
      const ev = isEveningNow(); talk(game, [[who, 'سلام نوه‌ی عزیزم! من سال‌هاست برای این تالاب فانوس می‌سازم. 🏮'], [who, ev ? 'غروب شده! برو سر اسکله و یه فانوس آرزو هوا کن. آرزوهای قشنگ همیشه برآورده می‌شن! ✨' : 'وقتی خورشید غروب کنه، فانوس‌ها از روی آب بلند می‌شن و تالاب برق می‌زنه. اون موقع بیا سر اسکله یه آرزو کن!'], ['parrot', 'قار! من آرزو می‌کنم یه عالمه بیسکویت داشته باشم!']]);
    } }); }
  const isEveningNow = () => { const h = game.sky?.hour ?? 12; return h >= 18 || h < 5.5; };
  const nightKey = () => { const h = game.sky?.hour ?? 12; return day(game) - (h < 12 ? 1 : 0); };
  const WISHES = [
    { text: 'دریای آروم و بادِ موافق 🌊', icon: '🌊', give: () => { game.addXP(40); return 'دریا همیشه باهات مهربون باشه! (+۴۰ تجربه)'; } },
    { text: 'یه گنج بزرگ 💰', icon: '💰', give: () => { game.addGold(45); return 'یه کیسه سکه از آسمون افتاد! 💰'; } },
    { text: 'دوست‌های خوب 🤝', icon: '🤝', give: () => { game.addItem('pearl', 1); game.addXP(15); return 'یه مروارید درخشان، نشونه‌ی دوستی! 🦪'; } },
  ];
  W.addInteract({ id: 'wishLantern', x: pierEnd.x, y: pierEnd.y, z: pierEnd.z, r: 2.4, label: 'فانوس آرزو 🏮', icon: '🏮', use: () => {
    const st = S();
    if (!isEveningNow()) { talk(game, [['parrot', 'قار! فانوس‌ها رو غروب هوا می‌کنن! وقتی آسمون نارنجی شد برگرد. 🌅']]); return; }
    if (st.wishNight === nightKey()) { talk(game, [['parrot', 'امشب آرزوت رو کردی! فانوست هنوز داره بالا می‌ره... ببینش! ✨']]); return; }
    talk(game, [[who, 'فانوست آماده‌ست! چشم‌هات رو ببند و یه آرزو کن...']], { choices: WISHES.map((w) => ({ text: w.text, icon: w.icon, onPick: () => {
      st.wishNight = nightKey(); wishL.t = 0; wishL.x = pierEnd.x + Math.sin(pyaw) * 1.2; wishL.z = pierEnd.z + Math.cos(pyaw) * 1.2; wishL.y = pierEnd.y + 0.4;
      sfx(game, 'magic', _vv.set(wishL.x, wishL.y, wishL.z)); game.particles.sparkle(_vv, 20, 0xffe08a);
      wishL.gift = w; wishL.giftT = 1.8; // granted while the lantern rises (game time)
    } })) });
  } });
  void D; void mk;
}
const _vv = new THREE.Vector3();
function mk(n) { return Array.from({ length: n }, () => new THREE.Matrix4().makeScale(0.0001, 0.0001, 0.0001)); }

// the whole lagoon glows softly at night: one additive sheet riding the waves, masked by water depth (no lights)
function lagoonGlow(game, cx, cz, rad) {
  const geo = new THREE.PlaneGeometry(rad * 2, rad * 2, 36, 36).rotateX(-PI / 2);
  const U = { uT: shaderTime, uNightK: NIGHT, uC: { value: new THREE.Vector2(cx, cz) }, uR: { value: rad } }; waveUniforms({ uniforms: U }, game);
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    vertexShader: `${WAVE_GLSL}
varying vec2 vW; varying float vD;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); w.xyz += pbWave(w.xz); w.y += 0.06; vW = w.xz;
  vec2 duv = (w.xz + uWorldSize) / (2.0 * uWorldSize); vD = -(texture2D(uDepthTex, duv).r * 40.0 - 30.0);
  gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uT, uNightK, uR; uniform vec2 uC; varying vec2 vW; varying float vD;
void main(){ vec2 p = vW - uC; float r = length(p) / uR; float n = smoothstep(0.15, 0.7, uNightK); if (r > 1.0 || n < 0.01) discard;
  float a1 = sin(p.x * 0.21 + uT * 0.35 + sin(p.y * 0.13 + uT * 0.2) * 2.0), a2 = sin(p.y * 0.19 - uT * 0.3 + sin(p.x * 0.11 - uT * 0.25) * 2.0);
  float pat = 0.5 + 0.5 * a1 * a2; pat *= pat;
  float a = n * smoothstep(0.3, 1.8, vD) * (1.0 - smoothstep(0.75, 1.0, r)) * (0.16 + 0.42 * pat);
  gl_FragColor = vec4(mix(vec3(0.05, 0.5, 0.62), vec3(0.25, 1.0, 0.8), pat) * a, a); }`,
  });
  const mesh = new THREE.Mesh(geo, m); mesh.position.set(cx, 0, cz); mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.name = 'lagoonGlow';
  return mesh;
}
