// «قلعه‌ی ریش‌قرمز» — a cartoon pirate fortress on a cliff plateau above a deep bay: crenellated stone walls,
// round towers with turrets and waving Redbeard flags, a gate that swings open when you walk up the cliff road,
// a wall-walk reached by stairs, cannons that fire a friendly confetti salute when your ship sails into the bay,
// and a keep whose treasure room (interior 'fortress_vault') hides a three-lever puzzle and a golden chest.
// Night: lanterns, braziers and glowing keep windows (emissive + additive halos, no outdoor lights).
import * as THREE from 'three';
import { Mk, tpl, frame, install, Glow, lantern, winMat, glowVC, dock, npc, folkLazy, walkPts, bindUniforms, relocateSites, V3, PI } from './pack-a.js';
import { rng, clamp } from '../../core/util.js';
import { mat, shaderTime } from '../../core/materials.js';
import { signBoard, cannonGeo, cannonballs, ctex, barrelAt, crateAt } from '../../models/buildings.js';
import { treasureChest } from '../../models/props.js';

const YF = 24, YQ = 2.6, WW = 6.05; // plateau level, quay level, wall-walk height above the plateau (55 steps × 0.11)
const fy = (isl) => isl._fy ?? (isl._fy = Math.atan2(-isl.x, 420 - isl.z)); // the bay faces Coral Port
const FX = { u0: -36, u1: 36, v0: -30, v1: 34, T: 4.6 }; // curtain wall centre lines + thickness
const GATE = { v: 2, w: 5, h: 4.6 }, GT = { R: 4.2 }; // gate in the left wall; gatehouse towers
const ROAD = { a: [-50, 2], b: [-85, 64], hw: 4.6 };
const QUAY = { u: -73, v0: 58, v1: 92 }; // quay wall line (faces +u into the bay)
const JET = { v: 76, u1: -50, w: 6 };
const STONE = 0xbdb2a0, STONE2 = 0xa89c88, CAP = 0xd2c7b2, RED = 0xd63a2a;
const CS = 1.3; // cannon scale
const PU2 = (B, D, x, y, z, ry = 0) => { B.push(x, y, z, ry); D.push(x, y, z, ry); }, PO2 = (B, D) => { B.pop(); D.pop(); };
let GAME = null, rbMet = false;
const _v = new THREE.Vector3(), _d = new THREE.Vector3();

// ---------------------------------------------------------------- terrain
export const biome = { sand: 0xe8d6a8, wet: 0xc9b483, grass: 0x8fbf5a, grass2: 0x76a94a, rock: 0x9c8f80, under: 0xd9c89c };
export const veg = [
  ['pine', 30, 'high', [0.8, 1.3]], ['bush', 26, 'land', [0.8, 1.2]], ['grass', 60, 'land'], ['flowers', 22, 'land'], ['rock', 26, 'any', [0.8, 2.2]], ['boulder', 14, 'high', [1, 2]],
  ['palm', 8, 'beach', [0.8, 1.1]], ['shell', 10, 'beach'], ['coral', 20, 'shallow'], ['seaweed', 20, 'shallow'],
];
function loc(isl, x, z) { const a = fy(isl); const dx = x - isl.x, dz = z - isl.z; const c = Math.cos(a), s = Math.sin(a); return { u: dx * c - dz * s, v: dx * s + dz * c }; }
function shape(isl, c) {
  const { x, z, N, under, smoothstep: ss, lerp } = c; const { u, v } = loc(isl, x, z);
  // a green skirt around the cliff plateau (+ a lobe for the harbour shelf), sandy beaches, then open sea
  const n = N.fbm(x * 0.02 + 3, z * 0.02, 3); const e = Math.hypot(u / 80, (v + 4) / 74);
  const ed = Math.min(e / (1.42 + n * 0.1), Math.hypot((u + 87) / 27, (v - 72) / 32) / (1 + n * 0.08));
  let h = ed < 1 ? 0.3 + ss(1.0, 0.84, ed) * 3.4 + Math.max(0, N.fbm(x * 0.035 + 7, z * 0.035, 3)) * 3 * ss(0.9, 0.62, ed) : under(1 + (ed - 1) * 2.5);
  const bay = ss(-74.6, -72.8, u) * ss(78, 70, u) * ss(54, 64, v); if (bay > 0) h = Math.min(h, lerp(h, -8, bay)); // deep bay under the cliffs
  const rim = N.n2(x * 0.045, z * 0.045) * 0.05;
  const pl = YF * (1 - ss(0.86 + rim, 1.0 + rim, e)) + (e > 0.8 ? N.ridge(x * 0.06, z * 0.06, 2) * 2.5 * ss(0.8, 0.9, e) * (1 - ss(0.95, 1.05, e)) : 0);
  if (pl > 0) h = Math.max(h, pl); // (pl is exactly 0 off the plateau: never lift the sea floor)
  // cliff road: a straight ramp cut into the plateau, then an embankment down the cliff to the quay
  const [ax, az] = ROAD.a, [bx, bz] = ROAD.b; const dx = bx - ax, dz = bz - az; const L2 = dx * dx + dz * dz;
  const s = clamp(((u - ax) * dx + (v - az) * dz) / L2, 0, 1); const d = Math.hypot(u - ax - dx * s, v - az - dz * s);
  if (d < ROAD.hw + 6) { const hr = lerp(YF, YQ, s); h = lerp(hr, h, ss(ROAD.hw, ROAD.hw + 6, d)); }
  const q = ss(-104, -98, u) * ss(-72.8, -74.2, u) * ss(48, 55, v) * ss(99, 93, v); if (q > 0) h = lerp(h, YQ, q); // quay shelf
  return h;
}
function plan(c) {
  const { isl, path } = c; const F = frame(isl, fy(isl));
  const keep = (u, v, r) => { const p = F.w(u, v); isl.keep.push({ x: p.x, z: p.z, r }); };
  const P = (u1, v1, u2, v2, wd) => { const a = F.w(u1, v1), b = F.w(u2, v2); path(a.x, a.z, b.x, b.z, wd); };
  for (let u = -52; u <= 52; u += 8) for (let v = -44; v <= 50; v += 8) keep(u, v, 6.5);
  for (let s = 0; s <= 1.001; s += 0.08) keep(ROAD.a[0] + (ROAD.b[0] - ROAD.a[0]) * s, ROAD.a[1] + (ROAD.b[1] - ROAD.a[1]) * s, 7.5);
  for (let v = 52; v <= 96; v += 7) for (let u = -98; u <= -74; u += 7) keep(u, v, 6);
  P(ROAD.a[0], ROAD.a[1], ROAD.b[0], ROAD.b[1], 4.2); P(-52, 2, -33, 2, 3.6); P(-33, 2, 0, -10, 3);
  c.L('fortGate', { ...F.w(-44, 2), y: YF });
}

// ---------------------------------------------------------------- flags: Redbeard emblem, vertex wave (shared shader time)
function flagMat() {
  return mat('pa:fortFlag', () => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, map: ctex('pa:fortFlagTex', 256, 160, (c, w, h) => {
      c.fillStyle = '#d63a2a'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd23f'; c.fillRect(0, 0, w, 10); c.fillRect(0, h - 10, w, 10);
      const cx = w * 0.5, cy = h * 0.54;
      c.fillStyle = '#ff7a2e'; c.beginPath(); for (let i = 0; i <= 10; i++) { const a = PI * 0.05 + i / 10 * PI * 0.9; c.moveTo(cx + Math.cos(a) * 26 + 13, cy + 8 + Math.sin(a) * 26); c.arc(cx + Math.cos(a) * 26, cy + 8 + Math.sin(a) * 26, 13, 0, PI * 2); } c.fill(); // beard
      c.fillStyle = '#ffd9b0'; c.beginPath(); c.arc(cx, cy, 24, 0, PI * 2); c.fill();
      c.fillStyle = '#2a1a10'; c.beginPath(); c.arc(cx - 9, cy - 4, 3.5, 0, PI * 2); c.fill(); c.beginPath(); c.arc(cx + 9, cy - 4, 3.5, 0, PI * 2); c.fill();
      c.strokeStyle = '#7a2a10'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy + 4, 9, 0.15 * PI, 0.85 * PI); c.stroke();
      c.fillStyle = '#1e1a2a'; c.beginPath(); c.moveTo(cx - 42, cy - 14); c.quadraticCurveTo(cx, cy - 62, cx + 42, cy - 14); c.quadraticCurveTo(cx, cy - 26, cx - 42, cy - 14); c.fill(); // tricorn
      c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(cx, cy - 32, 5, 0, PI * 2); c.fill();
    }, { repeat: false }) });
    m.onBeforeCompile = (sh) => { sh.uniforms.uTime = shaderTime; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.z += sin(uv.x * 6.0 - uTime * 4.5 + position.x * 0.31 + position.y * 0.17) * 0.22 * uv.x;'); };
    m.customProgramCacheKey = () => 'paFortFlag'; return m;
  });
}
const flagGeo = () => tpl('pa:flagPlane', () => new THREE.PlaneGeometry(1, 0.62, 8, 1).translate(0.5, 0, 0));
// pole standing at (x,y,z), flag (size s) flying towards +x, facing ±z
function flag(B, x, y, z, s = 2) { B.cyl('paint', 0.06, 0.08, s * 1.6, x, y + s * 0.8, z, { color: 0x5a3418, seg: 5 }); B.sph('paint', 0.1, x, y + s * 1.62, z, { color: 0xffd23f, ws: 5, hs: 3 }); B.add(flagMat(), flagGeo(), { p: [x + 0.06, y + s * 1.6 - s * 0.31, z], sc: [s, s, 1], uv: false }); }

// ---------------------------------------------------------------- decorate
function decorate(c) {
  const { game, isl } = c; GAME = game; const g = game; const W = game.world; const r = rng(isl.seed * 7 + 5); const yaw = fy(isl); const F = frame(isl, yaw);
  bindUniforms(game);
  const B = new Mk(isl.seed, { remap: { gold: ['gloss', 0xf2c14e], metal: 'paint', doorwood: 'wood' } });
  const D = new Mk(isl.seed + 1, { remap: { gold: ['gloss', 0xf2c14e], metal: 'paint', wood: 'paint', planks: 'paint', stone: 'paint', roof: 'paint', cloth: 'paint' } }), G = new Glow();
  const FG = new THREE.Group(); FG.name = 'fortress'; FG.position.set(isl.x, 0, isl.z); FG.rotation.y = yaw; isl.meshes.group.add(FG);
  const spots = [], qspots = []; const sp = (list, u, y, v, rot, kind = 'look') => { const p = F.w(u, v); list.push({ x: p.x, z: p.z, y, rot: rot + yaw, kind }); };
  const wpos = (u, y, v) => { const p = F.w(u, v); return { x: p.x, y, z: p.z }; };
  const { u0, u1, v0, v1, T } = FX; const gv0 = GATE.v - GATE.w / 2, gv1 = GATE.v + GATE.w / 2;
  const gtA = gv0 - GT.R - 0.05, gtB = gv1 + GT.R + 0.05; // gatehouse tower centres (v)

  // ---- curtain wall segment a→b (top = wall-walk): out = which local-x side faces outside; o: y0, ta/tb trims (towers), emb (embrasures), gap (rail opening)
  const wall = (ua, va, ub, vb, out, o = {}) => {
    const y0 = o.y0 ?? -3; const L = Math.hypot(ub - ua, vb - va), ry = Math.atan2(ub - ua, vb - va); const h = WW - y0, yc = (WW + y0) / 2;
    PU2(B, D, (ua + ub) / 2, YF, (va + vb) / 2, ry);
    B.box('stone', T, h, L, 0, yc, 0, { color: STONE, uv: 0.3, jit: 0.03, shade: (x, y) => 0.78 + 0.22 * clamp((y + h / 2) / 4, 0, 1) });
    B.colBox(0, yc, 0, T, h, L, { walk: true });
    B.box('stone', T + 0.24, 0.24, L, 0, WW - 0.12, 0, { color: CAP });
    const s0 = -L / 2 + (o.ta ?? 0), s1 = L / 2 - (o.tb ?? 0), Lp = s1 - s0, sm = (s0 + s1) / 2;
    if (Lp > 0.5) {
      const ox = out * (T / 2 - 0.35); B.box('stone', 0.7, 0.55, Lp, ox, WW + 0.275, sm, { color: STONE2, uv: 0.3 });
      const n = Math.max(1, Math.round(Lp / 2.1));
      for (let k = 0; k < n; k++) { const z = s0 + (k + 0.5) * Lp / n; if (o.emb && o.emb.some((e) => Math.abs(e - z) < 1.0)) continue; B.box('stone', 0.72, 0.85, 1.15, ox, WW + 0.975, z, { color: STONE2, uv: 0.3 }); }
      B.colBox(ox, WW + 0.7, sm, 0.7, 1.4, Lp);
      const ix = -out * (T / 2 - 0.2); const segs = o.gap ? [[s0, o.gap[0]], [o.gap[1], s1]] : [[s0, s1]];
      for (const [a, b] of segs) if (b - a > 0.3) { B.box('stone', 0.4, 0.5, b - a, ix, WW + 0.25, (a + b) / 2, { color: STONE2, uv: 0.3 }); B.colBox(ix, WW + 0.45, (a + b) / 2, 0.4, 0.9, b - a); }
    }
    PO2(B, D);
  };
  // ---- round tower: walkable top at `top`, merlon ring with gaps (angles in local u→v), optional turret + flag
  const tower = (u, v, R, top, o = {}) => {
    PU2(B, D, u, YF, v);
    B.cyl('stone', R, R + 0.3, top + 3, 0, (top - 3) / 2, 0, { color: STONE, seg: 16, uv: 0.3, shade: (x, y) => 0.78 + 0.22 * clamp((y + (top + 3) / 2) / 4, 0, 1) });
    B.cyl('stone', R + 0.3, R + 0.3, 0.3, 0, top - 0.15, 0, { color: CAP, seg: 16 }); B.colCyl(0, -3, 0, R, top + 3);
    const rr = R - 0.15, nm = Math.round(R * 2.2), da = PI * 2 / nm; const gaps = o.gaps || [];
    const inGap = (a) => gaps.some(([ga, hw]) => { let d = Math.abs(a - ga) % (PI * 2); if (d > PI) d = PI * 2 - d; return d < hw; });
    for (let i = 0; i < nm; i++) { const a = (i + 0.5) * da; if (inGap(a)) continue; const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      B.box('stone', 0.7, 1.4, 1.15, x, top + 0.7, z, { r: [0, -a, 0], color: STONE2, uv: 0.3 }); B.colBox(x, top + 0.7, z, 0.7, 1.4, 2 * rr * Math.sin(da / 2) + 0.12, { rot: -a }); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2 + 0.4; if (inGap(a)) continue; D.box('paint', 0.45, 0.9, 0.12, Math.cos(a) * (R + 0.04), top - 2.3, Math.sin(a) * (R + 0.04), { r: [0, -a + PI / 2, 0], color: 0x2a2530 }); }
    if (o.turret) { const tr = o.turret; B.cyl('stone', tr, tr, 5.5, 0, top + 2.75, 0, { color: 0xc9bea9, seg: 12, uv: 0.3 }); B.cyl('roof', 0, tr + 0.6, 3.0, 0, top + 7.0, 0, { color: RED, seg: 12 }); B.colCyl(0, top, 0, tr, 8.5); flag(B, 0, top + 8.4, 0, 2.2);
      D.box('paint', 0.5, 0.9, 0.1, 0, top + 3.4, tr + 0.02, { color: 0x2a2530 }); D.box('paint', 0.1, 0.9, 0.5, tr + 0.02, top + 3.4, 0, { color: 0x2a2530 }); }
    PO2(B, D);
  };
  const CT = 6.4, ctTrim = Math.sqrt((CT - 0.15) ** 2 - (T / 2) ** 2), gtTrim = Math.sqrt((GT.R - 0.15) ** 2 - (T / 2) ** 2);
  const cg = Math.asin((T / 2 - 0.25) / (CT - 0.15)) + 0.09, gg = Math.asin((T / 2 - 0.25) / (GT.R - 0.15)) + 0.14; // merlon-ring gap half widths
  const frontEmb = [-24, -12, 0, 12, 24];
  wall(u0, v0, u1, v0, 1, { ta: ctTrim, tb: ctTrim }); // back
  wall(u0, v1, u1, v1, -1, { ta: ctTrim, tb: ctTrim, emb: frontEmb }); // front (cannons)
  wall(u1, v0, u1, v1, 1, { ta: ctTrim, tb: ctTrim }); // right
  wall(u0, v0, u0, gtA, -1, { ta: ctTrim, tb: gtTrim }); // left, below the gate
  const stV0 = 13.5, NST = Math.round(WW / 0.11), RUN = 0.19, stTop = stV0 + NST * RUN, lmid = (gtB + v1) / 2;
  wall(u0, gtB, u0, v1, -1, { ta: gtTrim, tb: ctTrim, gap: [stTop - lmid - 0.1, stTop + 2.6 - lmid + 0.1] }); // left, above the gate (stairs land here)
  wall(u0, gtA, u0, gtB, -1, { y0: GATE.h, ta: gtTrim, tb: gtTrim }); // over the gate passage
  const ang = (du, dv) => Math.atan2(dv, du);
  const cannonA = { [`${u0},${v1}`]: ang(-Math.sin(0.6), Math.cos(0.6)), [`${u1},${v1}`]: ang(Math.sin(0.6), Math.cos(0.6)) };
  for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) { const gaps = [[ang(-Math.sign(u), 0), cg], [ang(0, -Math.sign(v)), cg]]; const ca = cannonA[`${u},${v}`]; if (ca != null) gaps.push([ca, 0.3]); tower(u, v, CT, WW, { gaps, turret: 2.6 }); }
  for (const v of [gtA, gtB]) { tower(u0, v, GT.R, WW, { gaps: [[PI / 2, gg], [-PI / 2, gg]] }); flag(B, u0 - GT.R + 1.0, YF + WW, v, 1.7); }
  // gate passage: jambs, sign, lanterns, threshold
  for (const v of [gv0 - 0.45, gv1 + 0.45]) { B.box('stone', T, GATE.h, 0.9, u0, YF + GATE.h / 2, v, { color: CAP, uv: 0.3 }); B.colBox(u0, YF + GATE.h / 2, v, T, GATE.h, 0.9); }
  PU2(B, D, u0, YF, GATE.v, -PI / 2); // local +z = -u (outside), local +x = +v
  B.box('stone', GATE.w + 1.8, 0.4, 0.3, 0, GATE.h + 0.2, T / 2 + 0.1, { color: CAP });
  signBoard(D, 'قلعه‌ی ریش‌قرمز', 0, GATE.h + 0.88, T / 2 + 0.12, 0.8, { bg: 0x7a2a1a, fg: '#ffe08a', frame: 0x3a2516, thick: 0.08 });
  for (const s of [-1, 1]) { D.box('paint', 0.06, 0.06, 0.55, s * 1.55, GATE.h + 0.13, T / 2 + 0.27, { color: 0x2f2a24 }); lantern(D, s * 1.55, GATE.h + 0.1, T / 2 + 0.52, 1.1, 0xffb347, G, { y: 0.06, r: 4.5 }); }
  D.box('paint', GATE.w, 0.1, T, 0, 0.05, 0, { color: 0x8a7a66 });
  PO2(B, D);
  // gate leaves (animated): hinge on the outer face, swing inwards; collider 'fortGate' toggled when open
  const leafMk = new Mk(31, { remap: { metal: 'doorwood', wood: 'doorwood', gold: 'doorwood' } });
  const lw = GATE.w / 2, lh = GATE.h - 0.08;
  leafMk.box('doorwood', 0.26, lh, lw, 0, lh / 2, lw / 2, { color: 0xa0623a, uv: 0.7 });
  for (const yy of [0.7, lh / 2, lh - 0.7]) leafMk.box('doorwood', 0.32, 0.16, lw - 0.04, 0, yy, lw / 2, { color: 0x3a3230 });
  for (const yy of [0.7, lh / 2, lh - 0.7]) for (let k = 0; k < 4; k++) leafMk.sph('doorwood', 0.06, -0.17, yy, 0.3 + k * (lw - 0.6) / 3, { color: 0x3a3230, ws: 4, hs: 3 });
  leafMk.torus('doorwood', 0.17, 0.035, -0.2, lh * 0.45, lw - 0.35, { r: [0, PI / 2, 0], color: 0xe0b040, ts: 10, rs: 3 });
  const lres = leafMk.finish(); const leaves = [];
  for (const [v, a0, side] of [[gv0, 0, 1], [gv1, PI, -1]]) {
    const piv = new THREE.Group(); piv.position.set(u0 - T / 2 + 0.25, YF + 0.04, v); piv.rotation.y = a0;
    const m = new THREE.Group(); m.position.x = -0.15 * side; m.scale.x = side; for (const ms of lres.meshes) { const mm = new THREE.Mesh(ms.geometry, ms.material); mm.castShadow = true; mm.receiveShadow = true; m.add(mm); }
    piv.add(m); FG.add(piv); leaves.push({ piv, a0, side });
  }
  B.colBox(u0 - T / 2 + 0.25, YF + GATE.h / 2, GATE.v, 0.5, GATE.h, GATE.w, { id: 'fortGate' });

  // ---- stairs up to the wall-walk (inside the left wall): 55 steps of 0.11 m
  { const su0 = u0 + T / 2, su1 = su0 + 2.4, uc = (su0 + su1) / 2, sw = su1 - su0;
    for (let i = 0; i < NST; i++) { const top = (i + 1) * WW / NST; const v = stV0 + i * RUN; B.box('stone', sw, top + 0.2, RUN + 0.01, uc, YF + top / 2 - 0.1, v + RUN / 2, { color: i % 2 ? 0xc4b8a4 : 0xbcb09c, uv: 0.4 }); B.colBox(uc, YF + top / 2 - 0.1, v + RUN / 2, sw, top + 0.2, RUN, { walk: true }); }
    B.box('stone', sw, WW + 0.2, 2.6, uc, YF + WW / 2 - 0.1, stTop + 1.3, { color: 0xbcb09c, uv: 0.4 }); B.colBox(uc, YF + WW / 2 - 0.1, stTop + 1.3, sw, WW + 0.2, 2.6, { walk: true });
    for (let i = 0; i <= NST; i += 11) { const top = i * WW / NST; D.cyl('paint', 0.05, 0.05, 1.0, su1 - 0.12, YF + top + 0.5, stV0 + i * RUN + 0.1, { color: 0x5a3418, seg: 4 }); }
    D.rod('paint', V3(su1 - 0.12, YF + 1.0, stV0 + 0.1), V3(su1 - 0.12, YF + WW + 1.0, stTop + 0.1), 0.045, { color: 0xc9a46a, seg: 4 });
    sp(spots, su1 + 1.4, YF, stV0 - 1.2, PI / 2); }

  // ---- cannons on the front wall + front corner towers (salute)
  const muzzles = [];
  const cannon = (u, v, ry, y = YF + WW) => { PU2(B, D, u, y, v, ry); cannonGeo(D, 0, 0, 0, 0, CS); B.colBox(0, 0.5 * CS, 0.19 * CS, 0.8 * CS, 1.0 * CS, 1.68 * CS); PO2(B, D); muzzles.push({ u: u + 1.05 * CS * Math.sin(ry), y: y + 0.79 * CS, v: v + 1.05 * CS * Math.cos(ry), ry }); };
  for (const u of frontEmb) cannon(u, v1 + T / 2 - 1.05 * CS, 0);
  for (const s of [-1, 1]) { const a = s * 0.6; cannon(s * u1 + Math.sin(a) * 4.6, v1 + Math.cos(a) * 4.6, a); }
  for (const u of [-18, 6, 18]) cannonballs(D, u, YF + WW, v1 - 0.8, 0.17);

  // ---- keep (door to the treasure room)
  { const kw = 26, kv0 = v0 + T / 2, kv1 = -13, KH = 12, kd = kv1 - kv0, kc = (kv0 + kv1) / 2;
    B.box('stone', kw, KH + 3, kd, 0, YF + (KH - 3) / 2, kc, { color: 0xc6bba7, uv: 0.3, jit: 0.02, shade: (x, y) => 0.8 + 0.2 * clamp((y + (KH + 3) / 2) / 5, 0, 1) }); B.colBox(0, YF + (KH - 3) / 2, kc, kw, KH + 3, kd);
    B.box('stone', kw + 0.4, 0.35, kd + 0.4, 0, YF + KH - 0.1, kc, { color: CAP });
    { const n = Math.round(kw / 2.1); for (let k = 0; k < n; k++) B.box('stone', 1.1, 0.9, 0.7, -kw / 2 + (k + 0.5) * kw / n, YF + KH + 0.45, kv1 - 0.15, { color: STONE2, uv: 0.3 }); }
    for (const s of [-1, 1]) { const n = Math.round(kd / 2.1); for (let k = 0; k < n; k++) B.box('stone', 0.7, 0.9, 1.1, s * (kw / 2 - 0.15), YF + KH + 0.45, kv0 + (k + 0.5) * kd / n, { color: STONE2, uv: 0.3 }); }
    tower(12, kv1 - 1, 3.6, KH, { turret: 1.5 });
    const wm = winMat(); for (const x of [-10, -6.5, 6.5]) for (const y of [4.4, 8.6]) { D.box(wm, 1.0, 1.6, 0.1, x, YF + y, kv1 + 0.04); D.box('paint', 1.3, 0.16, 0.3, x, YF + y - 0.88, kv1 + 0.12, { color: CAP }); D.box('paint', 1.25, 0.2, 0.18, x, YF + y + 0.9, kv1 + 0.08, { color: CAP }); }
    PU2(B, D, 0, YF, kv1, 0);
    B.box('stone', 4.6, 5.6, 0.6, 0, 2.8, 0.25, { color: CAP }); D.box('doorwood', 3.0, 4.2, 0.12, 0, 2.1, 0.58, { color: 0x8a4a26, uv: 0.7 }); D.box('paint', 0.12, 4.2, 0.14, 0, 2.1, 0.62, { color: 0x2f2a28 });
    for (const yy of [0.8, 2.1, 3.4]) D.box('paint', 3.0, 0.14, 0.16, 0, yy, 0.62, { color: 0x2f2a28 });
    for (const s of [-1, 1]) D.torus('gloss', 0.2, 0.04, s * 0.45, 2.1, 0.7, { color: 0xf2c14e, ts: 10, rs: 3 });
    D.sph('gloss', 0.32, 0, 4.7, 0.62, { sc: [1, 1, 0.4], color: 0xf2c14e }); // gold boss above the door
    for (const s of [-1, 1]) { D.add(flagMat(), flagGeo(), { p: [s * 3.6, 8.6, 0.3], r: [0, 0, -PI / 2], sc: [3.4, 2.6, 1], uv: false }); D.box('paint', 0.07, 0.07, 0.55, s * 2.9, 4.3, 0.3, { color: 0x2f2a24 }); lantern(D, s * 2.9, 4.27, 0.55, 1.2, 0xffb347, G, { y: 0.06, r: 4.4 }); }
    B.box('stone', 5.2, 0.11, 1.4, 0, 0.055, 1.25, { color: 0xb8ab98 }); B.colBox(0, 0.055, 1.25, 5.2, 0.11, 1.4, { walk: true });
    PO2(B, D);
    const kdp = wpos(0, YF + 0.11, kv1 + 1.6); c.addDoor({ x: kdp.x, y: kdp.y, z: kdp.z, rot: yaw + PI, target: 'fortress_vault' }, { label: 'ورود به خزانه‌ی ریش‌قرمز 🗝️' });
  }
  // shelter with bunks along the right wall
  PU2(B, D, u1 - T / 2 - 3.3, YF, 4, 0);
  B.box('roof', 6.8, 0.25, 26, 0, 3.6, 0, { r: [0, 0, 0.32], color: 0xb84a2a, uv: 0.45 });
  for (let z = -12; z <= 12; z += 4) { B.cyl('wood', 0.16, 0.16, 2.6, -3, 1.3, z, { color: 0x6b4226, seg: 6 }); B.colCyl(-3, 0, z, 0.22, 2.6); }
  for (let i = 0; i < 4; i++) { const z = -10 + i * 3.2; D.box('wood', 2.2, 0.5, 0.9, 0.6, 0.25, z, { color: 0x8a5a33 }); D.box('cloth', 2.0, 0.16, 0.8, 0.6, 0.56, z, { color: [0xd8423a, 0x2f62b8, 0xe8b84a, 0x3f8a5a][i] }); D.sph('cloth', 0.22, 1.4, 0.7, z, { sc: [1, 0.5, 1.4], color: 0xfff1d6, ws: 6, hs: 4 }); B.colBox(0.6, 0.35, z, 2.2, 0.7, 0.9); }
  for (let i = 0; i < 2; i++) { barrelAt(D, 1.6, 0, 4 + i * 1.0, { color: 0x8a5230 }); } crateAt(D, 1.4, 0, 7.2, 0.9, 0.3); B.colBox(1.5, 0.5, 5.6, 1.2, 1.0, 4.4);
  PO2(B, D);
  for (const [u, v] of [[22, -16], [-20, -16], [-26, 26]]) { if (r() < 0.5) barrelAt(D, u, YF, v, { color: 0x8a5230 }); else crateAt(D, u, YF, v); B.colCyl(u, YF, v, 0.6, 1.1); }
  for (const [u, v] of [[-22, 24], [-17, -14]]) cannonballs(D, u, YF, v, 0.2);
  // courtyard: well, flagpole, training dummy, benches
  PU2(B, D, 18, YF, 16, 0);
  B.cyl('stone', 1.4, 1.5, 1.0, 0, 0.5, 0, { color: STONE, seg: 12, uv: 0.4 }); D.cyl('paint', 1.15, 1.15, 0.05, 0, 0.88, 0, { color: 0x2a6f9a, seg: 12 });
  for (const s of [-1, 1]) D.box('wood', 0.16, 2.2, 0.16, s * 1.2, 1.6, 0, { color: 0x6b4226 }); D.box('wood', 2.6, 0.16, 0.16, 0, 2.7, 0, { color: 0x6b4226 });
  for (const s of [-1, 1]) D.box('roof', 3.0, 0.12, 1.4, 0, 3.0, s * 0.42, { r: [s * 0.55, 0, 0], color: RED });
  D.cyl('wood', 0.18, 0.18, 0.3, 0, 2.2, 0, { color: 0x8a5a33, seg: 6 }); B.colCyl(0, 0, 0, 1.5, 1.0); PO2(B, D);
  sp(spots, 18, YF, 13.6, 0);
  flag(B, 6, YF + 0.45, 8, 4.2); B.cyl('stone', 0.8, 0.9, 0.5, 6, YF + 0.25, 8, { color: STONE2, seg: 8 }); B.colCyl(6, YF, 8, 0.5, 6.5);
  PU2(B, D, -16, YF, 18, 0.4); D.cyl('wood', 0.08, 0.08, 1.8, 0, 0.9, 0, { color: 0x6b4226, seg: 5 }); D.sph('cloth', 0.45, 0, 1.4, 0, { sc: [1, 1.2, 0.8], color: 0xe6d0a0, ws: 7, hs: 5 }); D.sph('cloth', 0.28, 0, 2.15, 0, { color: 0xe6d0a0, ws: 7, hs: 5 });
  D.box('wood', 1.4, 0.1, 0.1, 0, 1.55, 0, { color: 0x6b4226 }); D.cone('cloth', 0.34, 0.3, 0, 2.52, 0, { color: RED, seg: 3 }); D.sph('paint', 0.05, -0.1, 2.2, 0.25, { color: 0x222222, ws: 4, hs: 3 }); D.sph('paint', 0.05, 0.1, 2.2, 0.25, { color: 0x222222, ws: 4, hs: 3 });
  B.colCyl(0, 0, 0, 0.45, 2.3); PO2(B, D); sp(spots, -16, YF, 20, PI);
  for (const [u, v, ry] of [[-6, 20, 0], [12, 24, 0], [-20, 4, PI / 2]]) { PU2(B, D, u, YF, v, ry); D.box('wood', 2.0, 0.12, 0.5, 0, 0.45, 0, { color: 0x9a6234 }); for (const s of [-1, 1]) D.box('wood', 0.12, 0.45, 0.45, s * 0.8, 0.22, 0, { color: 0x6b4226 }); B.colBox(0, 0.25, 0, 2.0, 0.5, 0.5); PO2(B, D); sp(spots, u - Math.sin(ry) * 0.0, YF, v, ry + PI, 'bench'); }
  // wall-walk lanterns (inner face) and corner-tower braziers
  for (const [vv, s] of [[v1 - T / 2, -1], [v0 + T / 2, 1]]) for (let k = 0; k <= 4; k++) { const u = -28 + k * 14; if (s > 0 && Math.abs(u) < 16) continue; D.box('paint', 0.06, 0.06, 0.5, u, YF + WW - 0.86, vv + s * 0.25, { color: 0x2f2a24 }); lantern(D, u, YF + WW - 0.9, vv + s * 0.5, 1.1, 0xffb347, G, { y: YF + 0.06, r: 4.2 }); }
  for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) { const bx = u - Math.sign(u) * 3.2, bv = v - Math.sign(v) * 3.2; D.cyl('paint', 0.45, 0.3, 0.5, bx, YF + WW + 0.25, bv, { color: 0x2f2a24, seg: 8 }); D.cyl(glowVC('ember', 0.9, 2.6), 0.38, 0.38, 0.08, bx, YF + WW + 0.52, bv, { color: 0xff7a2e, seg: 8 }); G.add(V3(bx, YF + WW + 1.0, bv), 0xff9a3a, 2.4); G.add(V3(bx, YF + WW + 2.2, bv), 0xff8a30, 4.2); /* wide bloom: reads from the sea at night */ B.colCyl(bx, YF + WW, bv, 0.5, 0.6); }

  // ---- cliff road lanterns; quay + jetty
  { const [ax, az] = ROAD.a, [bx, bz] = ROAD.b; const L = Math.hypot(bx - ax, bz - az); const nx = (bz - az) / L, nz = -(bx - ax) / L;
    B.beam('stone', V3(ax, YF + 0.03, az), V3(bx, YQ + 0.03, bz), ROAD.hw * 2 - 1.2, 0.1, { color: 0xc8b89a, uv: 0.45, ext: 0.4 }); // paved ramp (the terrain is exactly linear under it)
    B.box('stone', 12.1, 0.06, 7.2, -44.35, YF + 0.02, GATE.v, { color: 0xc8b89a, uv: 0.45 }); B.box('stone', 4.9, 0.06, GATE.w - 0.2, -35.85, YF + 0.02, GATE.v, { color: 0xbfae90, uv: 0.45 }); // paving up to + through the gate
    for (let k = 1; k < 7; k++) { const s = k / 7, sd = k % 2 ? 1 : -1; const cu = ax + (bx - ax) * s, cv = az + (bz - az) * s, y = YF + (YQ - YF) * s;
      const pu = cu + nx * sd * (ROAD.hw - 0.3), pv = cv + nz * sd * (ROAD.hw - 0.3), lu = cu + nx * sd * (ROAD.hw - 0.95), lv = cv + nz * sd * (ROAD.hw - 0.95);
      B.cyl('paint', 0.1, 0.13, 3.4, pu, y + 1.6, pv, { color: 0x3a2a1e, seg: 5 }); B.colCyl(pu, y - 0.2, pv, 0.18, 3.6);
      D.beam('paint', V3(pu, y + 3.25, pv), V3(lu, y + 3.25, lv), 0.07, 0.07, { color: 0x3a2a1e }); lantern(D, lu, y + 3.22, lv, 1, 0xffb347, G, { y: y + 0.06, r: 3.8 }); G.add(V3(lu, y + 2.8, lv), 0xffa040, 2.2); } }
  { const qv0 = QUAY.v0, qv1 = QUAY.v1, qm = (qv0 + qv1) / 2, ql = qv1 - qv0, qu = QUAY.u;
    B.box('stone', 1.8, YQ + 8.4, ql, qu, (YQ - 8.4) / 2 + 0.1, qm, { color: STONE, uv: 0.35, shade: (x, y) => (y > 4.5 ? 1 : 0.62) }); B.colBox(qu, (YQ - 8.4) / 2 + 0.1, qm, 1.8, YQ + 8.4, ql, { walk: true });
    B.box('stone', 20, 0.25, ql, qu - 10, YQ - 0.1, qm, { color: 0xcfc4b0, uv: 0.3 }); B.colBox(qu - 10, YQ - 0.6, qm, 20, 1.2, ql, { walk: true });
    const jl = JET.u1 - qu, jm = (qu + JET.u1) / 2; B.box('planks', jl, 0.3, JET.w, jm, YQ - 0.03, JET.v, { color: 0xc89058, uv: 0.5 }); B.colBox(jm, (YQ - 8.4) / 2 + 0.1, JET.v, jl, YQ + 8.4, JET.w, { walk: true });
    for (let u = qu + 3; u <= JET.u1 - 0.5; u += 4.5) for (const s of [-1, 1]) B.cyl('wood', 0.22, 0.22, YQ + 8.4, u, (YQ - 8.4) / 2 - 0.1, JET.v + s * (JET.w / 2 - 0.25), { color: 0x5a3a26, seg: 6 });
    for (const u of [qu + 8, JET.u1 - 2]) for (const s of [-1, 1]) { D.cyl('paint', 0.2, 0.26, 0.55, u, YQ + 0.4, JET.v + s * (JET.w / 2 - 0.4), { color: 0x2f2a28, seg: 6 }); B.colCyl(u, YQ, JET.v + s * (JET.w / 2 - 0.4), 0.28, 0.7); }
    for (const v of [qv0 + 4, qv1 - 4]) { B.cyl('paint', 0.12, 0.15, 3.6, qu - 1.4, YQ + 1.7, v, { color: 0x3a2a1e, seg: 5 }); D.beam('paint', V3(qu - 1.4, YQ + 3.45, v), V3(qu - 0.75, YQ + 3.45, v), 0.07, 0.07, { color: 0x3a2a1e }); lantern(D, qu - 0.75, YQ + 3.42, v, 1.1, 0xffb347, G, { y: YQ + 0.15, r: 4.5 }); B.colCyl(qu - 1.4, YQ, v, 0.18, 3.6); }
    crateAt(D, qu - 4, YQ + 0.03, qv0 + 8); barrelAt(D, qu - 5.4, YQ + 0.03, qv0 + 8.4, { color: 0x8a5230 }); barrelAt(D, qu - 4.6, YQ + 0.03, qv0 + 9.6, { color: 0x8a5230 }); B.colBox(qu - 4.8, YQ + 0.6, qv0 + 8.8, 2.8, 1.2, 2.4);
    flag(B, qu - 2, YQ + 0.1, qv1 - 1.5, 1.8); sp(qspots, qu - 2, YQ, JET.v - 7, PI / 2); sp(qspots, qu - 2, YQ, JET.v + 7, PI / 2); }

  // ---- install static geometry + glow
  install(c, B.finish(), isl.x, 0, isl.z, yaw, 'group');
  install(c, D.finish({ noShadow: true }), isl.x, 0, isl.z, yaw, 'deco');
  const gl = G.build({ size: 1.6 }); gl.position.set(isl.x, 0, isl.z); gl.rotation.y = yaw; isl.meshes.deco.add(gl);

  // ---- gate opens for anyone walking up; cannons salute your ship in the bay
  const gc = wpos(u0 - 2, YF, GATE.v); const GS = { k: 0, open: false, col: true };
  const bayC = wpos(0, 0, 100); const SA = { cd: -1e9, n: 0, t: 0, greeted: false };
  const mw = muzzles.map((m) => { const p = F.w(m.u, m.v); const d = F.dir(Math.sin(m.ry), Math.cos(m.ry)); return { x: p.x, y: m.y, z: p.z, dx: d.x, dz: d.z }; });
  c.animate({ update(dt) {
    const p = g.player.pos; const near = g.mode === 'foot' && Math.abs(p.x - gc.x) + Math.abs(p.z - gc.z) < 22 && Math.hypot(p.x - gc.x, p.z - gc.z) < 16 && Math.abs(p.y - YF) < 8;
    if (near !== GS.open) { GS.open = near; g.audio.play('creak', { vol: 0.7 }); }
    const k = clamp(GS.k + (GS.open ? dt : -dt) * 0.9, 0, 1);
    if (k !== GS.k) { GS.k = k; const e = k * k * (3 - 2 * k); leaves[0].piv.rotation.y = leaves[0].a0 + e * PI / 2; leaves[1].piv.rotation.y = leaves[1].a0 - e * PI / 2; const col = k < 0.6; if (col !== GS.col) { GS.col = col; W.colliders.setEnabled('fortGate', col); } }
    const s = g.ship.pos;
    if (g.mode === 'ship' && g.time > SA.cd + 75 && !SA.n && Math.hypot(s.x - bayC.x, s.z - bayC.z) < 150) {
      SA.cd = g.time; SA.n = mw.length; SA.t = 0.8;
      if (!SA.greeted) { SA.greeted = true; g.toast('💥 بوم! بوم! توپ‌های قلعه‌ی ریش‌قرمز با کاغذرنگی بهت سلام نظامی دادن! 🎉', 'gold'); }
    }
    if (SA.n) { SA.t -= dt; if (SA.t <= 0) { const m = mw[mw.length - SA.n]; SA.n--; SA.t = 0.45;
      _v.set(m.x, m.y, m.z); _d.set(m.dx, 0, m.dz); g.particles.cannonSmoke(_v, _d); _v.x += m.dx * 4; _v.z += m.dz * 4; _v.y += 1.5; g.particles.confetti(_v, 0.7); g.audio.play('cannon', { vol: 0.5 }); } }
  } });

  // ---- people: old Redbeard (vault hint) + crew in the courtyard, sailors on the quay
  const rb = wpos(5, YF, -9.6);
  npc(game, 'fortRedbeard', { name: 'ریش‌قرمز پیر', role: 'صاحب قلعه', look: { skin: 0xf0c29a, beard: 0xd6402a, hat: 'tricorn', coat: 0x7a1f2a, shirt: 0xfff1d6, pants: 0x2f2a44, belt: 0xd4a33a, size: 1.12, fat: true, mustache: true } },
    { x: rb.x, y: YF, z: rb.z, rot: yaw, pose: 'idle' }, () => redbeardTalk(g), 'صحبت با ریش‌قرمز 🏴‍☠️');
  folkLazy(game, isl, 6, () => ({ pts: walkPts(game, F, u0 + 5, u1 - 8, v0 + 5, v1 - 5, 4, (u, v) => !(Math.abs(u) < 15 && v < -11)), spots }), isl.seed);
  folkLazy(game, isl, 2, () => ({ pts: walkPts(game, F, -92, -77, 60, 90, 3), spots: qspots }), isl.seed + 3);
  const step = wpos(JET.u1 - 1.4, YQ + 0.12, JET.v); const moor = F.w(JET.u1 + 13, JET.v + 4);
  dock(game, { id: 'fortress', x: moor.x, z: moor.z, r: 22, step: { x: step.x, y: step.y, z: step.z, heading: yaw - PI / 2 } });
  const pc = F.w(-20, 84); game.world.portInfo?.ports?.push({ id: 'fortress', x: pc.x, z: pc.z, r: 120 });
  relocateSites(game, isl, (x, z) => { const l = F.l(x, z); return !(l.u > u0 - 16 && l.u < u1 + 10 && l.v > v0 - 10 && l.v < v1 + 10) && !(l.u < -70 && l.u > -102 && l.v > 52 && l.v < 98); });
}

function redbeardTalk(g) {
  const D = g.ui.dialog; g.audio.play('click'); if (!D) return;
  if (g.state.opened?.fortress_vault) { D.show([{ who: 'fortRedbeard', text: 'آفرین! تو از منم زرنگ‌تری! گنجم مال تو... ولی ریشمو بهت نمی‌دم! 😂' }]); return; }
  if (!rbMet) { rbMet = true; D.show([{ who: 'fortRedbeard', text: 'هوهوهو! به قلعه‌ی من خوش اومدی ناخدا کوچولو! این ریش قرمزو می‌بینی؟ هر شب با سس گوجه شونه‌ش می‌کنم! 😄' }, { who: 'fortRedbeard', text: 'خزانه‌م توی همین برج بزرگه. درِ گنجش سه تا اهرم داره... رمزشو توی تابلوی نقاشیم قایم کردم! 🖼️' }]); return; }
  D.show([{ who: 'fortRedbeard', text: 'یادت باشه: اول چیزی که توی آسمون می‌درخشه، بعد چیزی که توی آب شنا می‌کنه، آخرش چیزی که کشتی رو نگه می‌داره! 😉' }]);
}

// ---------------------------------------------------------------- interior: Redbeard's treasure room (three-lever puzzle)
// symbols: 0 anchor, 1 sun, 2 fish. The painting shows ۱ sun → ۲ fish → ۳ anchor; the levers (left → right) carry anchor, sun, fish.
const SOLUTION = [1, 2, 0], LEVER_SYM = [0, 1, 2];
function drawSym(c, k, x, y, s) {
  c.save(); c.translate(x, y); c.lineCap = 'round'; c.lineJoin = 'round';
  if (k === 0) { c.strokeStyle = '#2b3a55'; c.lineWidth = s * 0.1; c.beginPath(); c.moveTo(0, -s * 0.34); c.lineTo(0, s * 0.36); c.moveTo(-s * 0.2, -s * 0.18); c.lineTo(s * 0.2, -s * 0.18); c.stroke(); c.beginPath(); c.arc(0, s * 0.04, s * 0.32, 0.12 * PI, 0.88 * PI); c.stroke(); c.beginPath(); c.arc(0, -s * 0.41, s * 0.08, 0, PI * 2); c.stroke(); }
  else if (k === 1) { c.fillStyle = '#ffb300'; c.strokeStyle = '#ffb300'; c.lineWidth = s * 0.06; for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; c.beginPath(); c.moveTo(Math.cos(a) * s * 0.3, Math.sin(a) * s * 0.3); c.lineTo(Math.cos(a) * s * 0.45, Math.sin(a) * s * 0.45); c.stroke(); } c.beginPath(); c.arc(0, 0, s * 0.26, 0, PI * 2); c.fill(); c.fillStyle = '#7a4a10'; c.beginPath(); c.arc(-s * 0.08, -s * 0.04, s * 0.03, 0, PI * 2); c.fill(); c.beginPath(); c.arc(s * 0.08, -s * 0.04, s * 0.03, 0, PI * 2); c.fill(); c.strokeStyle = '#7a4a10'; c.lineWidth = s * 0.03; c.beginPath(); c.arc(0, s * 0.03, s * 0.1, 0.2 * PI, 0.8 * PI); c.stroke(); }
  else { c.fillStyle = '#ff7a2e'; c.beginPath(); c.ellipse(-s * 0.05, 0, s * 0.3, s * 0.18, 0, 0, PI * 2); c.fill(); c.beginPath(); c.moveTo(s * 0.2, 0); c.lineTo(s * 0.44, -s * 0.18); c.lineTo(s * 0.44, s * 0.18); c.closePath(); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(-s * 0.2, -s * 0.04, s * 0.06, 0, PI * 2); c.fill(); c.fillStyle = '#222'; c.beginPath(); c.arc(-s * 0.21, -s * 0.04, s * 0.03, 0, PI * 2); c.fill(); }
  c.restore();
}
const FUNNY = ['بووووینگ! 🙃 اهرم‌ها پریدن بالا! انگار قلعه داره قلقلکت می‌ده... یه بار دیگه به تابلو نگاه کن!', 'قیژژژ! یه موش از سوراخ دیوار گفت: «اشتباه شد!» 🐭 اهرم‌ها برگشتن سر جاشون.', 'تق تق تق! اهرم‌ها مثل فنر برگشتن! ترتیب عکس‌های تابلو رو یادت باشه 😉'];
function buildVault() {
  const k = new Mk(77, { remap: { metal: 'paint' } }); const Wd = 13, Dp = 16, Hh = 6, PZ = -4.6; const stoneC = 0x8f8474;
  const lights = [], interactables = [];
  // ---- shell: floor, walls, ceiling + beams, doorway glow
  k.box('stone', Wd + 1.2, 0.3, Dp + 1.2, 0, -0.15, 0, { color: 0x7d7264, uv: 0.45 }); k.colBox(0, -0.25, 0, Wd + 1, 0.5, Dp + 1, { walk: true });
  const wallB = (x, z, w, d, y0 = 0, y1 = Hh, col = true) => { const h = y1 - y0; k.box('stone', w, h, d, x, (y0 + y1) / 2, z, { color: stoneC, uv: 0.4, shade: (px, py) => 0.7 + 0.3 * clamp((py + h / 2 + y0) / 2.5, 0, 1) }); if (col) k.colBox(x, (y0 + y1) / 2, z, w, h, d); };
  wallB(0, -Dp / 2 - 0.3, Wd + 1.2, 0.6); wallB(-Wd / 2 - 0.3, 0, 0.6, Dp); wallB(Wd / 2 + 0.3, 0, 0.6, Dp);
  const dw = 1.3, fw = Wd / 2 + 0.6 - dw; wallB(-(dw + Wd / 2 + 0.6) / 2, Dp / 2 + 0.3, fw, 0.6); wallB((dw + Wd / 2 + 0.6) / 2, Dp / 2 + 0.3, fw, 0.6); wallB(0, Dp / 2 + 0.3, dw * 2, 0.6, 3.4, Hh);
  for (const s of [-1, 1]) k.box('wood', 0.25, 3.5, 0.75, s * (dw + 0.05), 1.75, Dp / 2 + 0.2, { color: 0x6b4226 }); k.box('wood', dw * 2 + 0.6, 0.3, 0.75, 0, 3.5, Dp / 2 + 0.2, { color: 0x6b4226 });
  k.add(glowVC('vaultDoor', 1.1, 1.1), new THREE.PlaneGeometry(2.6, 3.4), { p: [0, 1.7, Dp / 2 + 0.58], r: [0, PI, 0], color: 0xfff0c8, uv: false });
  k.box('wood', Wd + 1.2, 0.3, Dp + 1.2, 0, Hh + 0.15, 0, { color: 0x3e2a1c }); for (const z of [-6.4, -2, 2, 6]) k.box('wood', Wd, 0.4, 0.45, 0, Hh - 0.2, z, { color: 0x6b4226 });
  for (const x of [-Wd / 2 + 0.25, Wd / 2 - 0.25]) for (const z of [-Dp / 2 + 0.3, 6.6]) k.box('wood', 0.45, Hh, 0.45, x, Hh / 2, z, { color: 0x6b4226 });
  k.box('stone', Wd, 0.5, 0.12, 0, 0.25, -Dp / 2 + 0.02, { color: 0x6f6558 }); for (const s of [-1, 1]) k.box('stone', 0.12, 0.5, Dp, s * (Wd / 2 - 0.02), 0.25, 0, { color: 0x6f6558 });
  // carpet + barrels + crates
  k.box('cloth', 2.8, 0.02, 10.6, 0, 0.01, 1.6, { color: 0xb02a2a }); k.box('cloth', 2.3, 0.025, 10.1, 0, 0.012, 1.6, { color: 0xe0a83a }); k.box('cloth', 2.0, 0.03, 9.8, 0, 0.015, 1.6, { color: 0xb02a2a });
  for (const [x, z] of [[-5.4, 6.6], [-4.6, 7.2], [5.5, 6.4]]) { barrelAt(k, x, 0, z, { color: 0x8a5230 }); k.colCyl(x, 0, z, 0.45, 1.0); }
  crateAt(k, 4.6, 0, 7.1, 0.9, 0.3); k.colBox(4.6, 0.45, 7.1, 1.0, 0.9, 1.0);
  // ---- the painting (left wall): ۱ sun → ۲ fish → ۳ anchor (read right to left)
  const pm = mat('pa:vaultPainting', () => new THREE.MeshStandardMaterial({ roughness: 0.85, emissive: 0xffffff, emissiveIntensity: 0.12, map: ctex('pa:vaultPaintingTex', 384, 192, (c, w, h) => {
    c.fillStyle = '#f3e2b8'; c.fillRect(0, 0, w, h); c.strokeStyle = '#b48a4a'; c.lineWidth = 6; c.strokeRect(6, 6, w - 12, h - 12);
    c.fillStyle = '#7a2a1a'; c.font = '800 24px Vazirmatn, sans-serif'; c.textAlign = 'center'; c.direction = 'rtl'; c.fillText('رمز خزانه‌ی ریش‌قرمز', w / 2, 36);
    SOLUTION.forEach((sym, i) => { const x = w * (0.8 - 0.3 * i); c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.arc(x, 104, 40, 0, PI * 2); c.fill(); drawSym(c, sym, x, 104, 74); c.fillStyle = '#5a3a1a'; c.font = '800 28px Vazirmatn, sans-serif'; c.fillText(['۱', '۲', '۳'][i], x, 174);
      if (i < 2) { c.fillStyle = '#b4532a'; c.beginPath(); c.moveTo(x - 50, 96); c.lineTo(x - 64, 104); c.lineTo(x - 50, 112); c.fill(); } });
  }, { repeat: false }) }));
  k.push(-Wd / 2 + 0.02, 0, 1, PI / 2); k.box('gloss', 4.3, 2.3, 0.12, 0, 3.0, 0.06, { color: 0xd4a33a }); k.add(pm, new THREE.PlaneGeometry(4.0, 2.0), { p: [0, 3.0, 0.13], uv: false }); k.pop();
  interactables.push({ id: 'vaultPainting', x: -Wd / 2 + 1.3, y: 0, z: 1, r: 1.6, label: 'نگاه به تابلو 🖼️', icon: '🖼️', use: (game) => game.say('روی تابلو نوشته: ۱ خورشید ☀️ ← ۲ ماهی 🐟 ← ۳ لنگر ⚓ ... شاید رمز اهرم‌ها همینه! 🤔', 5) });
  // ---- levers (right wall): plate + symbol above, handle pivots (animated)
  const sm = mat('pa:vaultSyms', () => new THREE.MeshStandardMaterial({ roughness: 0.7, emissive: 0xffffff, emissiveIntensity: 0.12, map: ctex('pa:vaultSymTex', 384, 128, (c) => { c.fillStyle = '#f3e2b8'; c.fillRect(0, 0, 384, 128); for (let i = 0; i < 3; i++) { c.strokeStyle = '#8a6a3a'; c.lineWidth = 5; c.strokeRect(i * 128 + 6, 6, 116, 116); drawSym(c, i, i * 128 + 64, 64, 100); } }, { repeat: false }) }));
  const hk = new Mk(78, { remap: { metal: 'paint' } }); hk.cyl('paint', 0.05, 0.06, 0.95, 0, 0.47, 0, { color: 0x3a3a40, seg: 6 }); hk.sph('gloss', 0.13, 0, 0.98, 0, { color: 0xd63a2a, ws: 8, hs: 6 }); const hres = hk.finish();
  const LZ = [-1.5, 1, 3.5], levers = [];
  const V = { solved: false, seq: [], barsK: 0, chestK: 0, chestT: -1, resetT: -1, opened: false };
  for (let i = 0; i < 3; i++) {
    const z = LZ[i]; k.push(Wd / 2 - 0.02, 0, z, -PI / 2);
    k.box('paint', 0.9, 1.3, 0.2, 0, 1.3, 0.1, { color: 0x4a4a52 }); k.box('paint', 0.18, 0.9, 0.3, 0, 1.3, 0.3, { color: 0x26262c });
    const pg = new THREE.PlaneGeometry(0.8, 0.8); const uv = pg.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setX(j, (LEVER_SYM[i] + uv.getX(j)) / 3);
    k.box('gloss', 0.95, 0.95, 0.08, 0, 2.55, 0.04, { color: 0xd4a33a }); k.add(sm, pg, { p: [0, 2.55, 0.09], uv: false });
    k.colBox(0, 1.0, 0.25, 1.0, 2.0, 0.5); k.pop();
    const piv = new THREE.Group(); piv.position.set(Wd / 2 - 0.34, 1.3, z); piv.rotation.z = 0.7; for (const ms of hres.meshes) piv.add(new THREE.Mesh(ms.geometry, ms.material)); levers.push({ piv, down: false, k: 0 });
    interactables.push({ id: 'vaultLever' + i, x: Wd / 2 - 1.2, y: 0, z, r: 1.2, label: 'کشیدن اهرم 🕹️', icon: '🕹️', enabled: () => !V.solved && !levers[i].down && V.resetT < 0, use: (game) => pull(game, i) });
  }
  // ---- the vault alcove: partition with iron bars (slide up when solved), chest + gold behind
  wallB(-(Wd / 2 + 3.8) / 2, PZ, Wd / 2 - 3.8, 0.8); wallB((Wd / 2 + 3.8) / 2, PZ, Wd / 2 - 3.8, 0.8); wallB(0, PZ, 7.6, 0.8, 3.9, Hh, false);
  k.box('gloss', 2.6, 0.5, 0.1, 0, 4.6, PZ + 0.42, { color: 0xd4a33a }); for (const s of [-1, 1]) k.box('gloss', 0.12, 1.6, 0.06, s * 0.3, 4.6, PZ + 0.5, { r: [0, 0, s * 0.7], color: 0xdfe6ee });
  const gk = new Mk(79, { remap: { metal: 'paint' } }); for (let i = 0; i < 9; i++) { gk.cyl('paint', 0.06, 0.06, 3.7, -3.6 + i * 0.9, 2.05, 0, { color: 0x34343a, seg: 6 }); gk.cone('paint', 0.1, 0.25, -3.6 + i * 0.9, 0.12, 0, { r: [PI, 0, 0], color: 0x34343a, seg: 6 }); }
  for (const y of [0.7, 2.1, 3.5]) gk.box('paint', 7.6, 0.12, 0.12, 0, y, 0, { color: 0x34343a });
  const bars = gk.finish().group; bars.position.set(0, 0, PZ);
  const barCol = { type: 'box', x: 0, y: 1.95, z: PZ, w: 7.6, h: 3.9, d: 0.4, rot: 0, id: 'vaultBars' };
  const goldM = glowVC('vaultGold', 0.3, 0.3, { metalness: 0.3, roughness: 0.3 });
  for (let i = 0; i < 34; i++) { const a = i * 2.39996, d = 0.6 + (i % 7) * 0.42; k.cyl(goldM, 0.12, 0.12, 0.04, Math.cos(a) * d * 1.6, 0.02 + (i % 3) * 0.02, -6.7 + Math.sin(a) * d * 0.55, { r: [(i % 5) * 0.08, 0, 0], color: 0xffc83a, seg: 8 }); }
  for (const [x, s] of [[-3.3, 0.9], [3.2, 1.0], [-2.0, 0.55], [2.0, 0.6]]) k.cone(goldM, s * 0.95, s * 0.7, x, s * 0.35, -7.0, { color: 0xffc83a, seg: 9 });
  k.torus(goldM, 0.3, 0.06, 3.2, 0.5, -7.0, { r: [PI / 2, 0, 0], color: 0xffd84a, ts: 12, rs: 4 }); for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2; k.cone(goldM, 0.07, 0.2, 3.2 + Math.cos(a) * 0.3, 0.64, -7.0 + Math.sin(a) * 0.3, { color: 0xffd84a, seg: 4 }); } // crown
  for (const x of [-5.2, 5.2]) { barrelAt(k, x, 0, -7.0, { color: 0x8a5230 }); k.colCyl(x, 0, -7.0, 0.45, 1.0); }
  // ---- torches (emissive flames) + three fixed point lights
  const flame = glowVC('vaultFlame', 2.2, 2.2);
  for (const [x, z, ry] of [[-Wd / 2, 4.6, PI / 2], [-Wd / 2, -2.6, PI / 2], [Wd / 2, 5.7, -PI / 2], [Wd / 2, -3.3, -PI / 2], [-Wd / 2, -6.4, PI / 2], [Wd / 2, -6.4, -PI / 2]]) {
    k.push(x, 0, z, ry); k.box('paint', 0.14, 0.32, 0.14, 0, 2.6, 0.08, { color: 0x3a3028 }); k.cyl('wood', 0.06, 0.04, 0.55, 0, 2.85, 0.22, { r: [0.35, 0, 0], color: 0x6b4226, seg: 5 }); k.cone(flame, 0.13, 0.38, 0, 3.24, 0.32, { color: 0xffa53a, seg: 6 }); k.pop(); }
  const pl = (cc, it, d, x, y, z) => { const l = new THREE.PointLight(cc, it, d, 1.4); l.position.set(x, y, z); l.castShadow = false; l.userData.base = it; lights.push(l); };
  pl(0xffb060, 14, 16, -3, 3.6, 3); pl(0xffb060, 12, 16, 3.5, 3.6, 0.5); pl(0xffd27a, 10, 12, 0, 2.8, -6.4);
  const res = k.finish(); const group = res.group; group.add(bars); for (const lo of levers) group.add(lo.piv); for (const l of lights) group.add(l);
  const ch = treasureChest({ kind: 'gold' }); ch.group.position.set(0, 0, -6.4); group.add(ch.group);
  const colliders = [...res.colliders, barCol, { type: 'box', x: 0, y: 0.45, z: -6.4, w: 1.3, h: 0.9, d: 0.9, rot: 0 }];
  interactables.push({ id: 'vaultChest', x: 0, y: 0, z: -5.3, r: 1.5, label: 'باز کردن صندوق ریش‌قرمز 🧰', icon: '🧰', enabled: () => V.solved && !V.opened, use: (game) => openChest(game) });
  const out = { id: 'fortress_vault', group, colliders, spawn: { x: 0, y: 0, z: Dp / 2 - 1.8, rot: PI }, exit: { x: 0, y: 0, z: Dp / 2 - 0.5, r: 1.4, label: 'خروج از خزانه 🚪' }, spots: {}, lights, ceiling: Hh,
    ambient: { sky: 0xffe0b0, ground: 0x3a2a1a, intensity: 0.9 }, background: 0x120c08, interactables, update: (dt) => update(dt) };
  // ---- puzzle state (persisted in state.opened)
  const setBars = (on) => { barCol.enabled = on; out.onColliderToggle?.('vaultBars', on); };
  const sync = () => { const O = GAME?.state?.opened || {}; V.solved = !!O.fortress_vault_gate; V.opened = !!O.fortress_vault; V.seq = []; V.resetT = -1; V.barsK = V.solved ? 1 : 0; bars.position.y = V.barsK * 3.85; setBars(!V.solved);
    for (const lo of levers) { lo.down = V.solved; lo.k = lo.down ? 1 : 0; lo.piv.rotation.z = 0.7 + lo.k * 1.74; } V.chestK = V.opened ? 1 : 0; V.chestT = -1; ch.setOpen(V.chestK); };
  function pull(game, i) {
    const lo = levers[i]; if (lo.down || V.solved || V.resetT > 0) return; lo.down = true; game.audio.play('click'); game.audio.play('creak', { vol: 0.45 });
    V.seq.push(LEVER_SYM[i]); const n = V.seq.length;
    if (!V.seq.every((s, j) => s === SOLUTION[j])) { V.resetT = 1.0; return; }
    game.particles.sparkle(_v.set(lo.piv.position.x - 0.3, 2.6, lo.piv.position.z), 10);
    if (n === 3) { V.solved = true; (game.state.opened || (game.state.opened = {})).fortress_vault_gate = 1; setBars(false); game.audio.play('unlock'); game.audio.play('magic', { vol: 0.6 }); game.cameraCtl?.shake?.(0.3);
      game.ui.hud?.banner?.('🗝️ رمز درست بود!', 'میله‌های خزانه بالا رفتند'); game.say('آفرین! خورشید، ماهی، لنگر! میله‌ها رفتن بالا! 🎉', 4); game.stat?.('puzzles'); game.addXP?.(60); }
  }
  function openChest(game) {
    const O = game.state.opened || (game.state.opened = {}); if (O.fortress_vault || !V.solved) return; O.fortress_vault = Date.now(); V.opened = true; V.chestT = 0;
    game.audio.play('chestOpen'); game.player.doAction('cheer', 2);
    const T = game.sys.treasure; const rw = T ? T.rollRewards({ table: 'big', items: {}, gold: 180 }) : { items: {}, gold: 250 };
    if (T) T.give(rw, { kind: 'cave', id: 'fortress_vault' }); else game.addGold(rw.gold);
  }
  function update(dt) {
    const game = GAME; if (!game) return; const O = game.state.opened || {};
    if (!!O.fortress_vault_gate !== V.solved && V.resetT < 0 && !V.seq.length) sync(); // loaded / new game
    for (const lo of levers) { const tk = lo.down ? 1 : 0; if (lo.k !== tk) { lo.k = clamp(lo.k + Math.sign(tk - lo.k) * dt * 4, 0, 1); lo.piv.rotation.z = 0.7 + lo.k * 1.74; } }
    if (V.resetT > 0) { V.resetT -= dt; if (V.resetT <= 0) { V.resetT = -1; V.seq = []; for (const lo of levers) lo.down = false; const p = game.player.pos;
      game.audio.play('trap'); game.audio.play('poof', { vol: 0.5 }); game.particles.dust(_v.set(p.x, p.y + 3, p.z), 0xb8a890, 18); game.particles.stars(_v.set(p.x, p.y + 2, p.z), 6); game.player.doAction('hit', 0.7);
      game.say(FUNNY[Math.floor(Math.random() * FUNNY.length)], 4.5); } }
    if (V.solved && V.barsK < 1) { V.barsK = Math.min(1, V.barsK + dt * 0.6); bars.position.y = V.barsK * V.barsK * (3 - 2 * V.barsK) * 3.85; }
    if (V.chestT >= 0 && V.chestK < 1) { V.chestT += dt; V.chestK = clamp(V.chestT / 0.7, 0, 1); ch.setOpen(V.chestK); if (V.chestK >= 1) { game.particles.coins(_v.set(0, 1.2, -6.4), 40); game.particles.sparkle(_v, 30); } }
  }
  sync();
  return out;
}

export default { biome, veg, shape, plan, decorate, interiors: { fortress_vault: buildVault },
  surface: (x, z, y, isl) => { const l = loc(isl, x, z); if (l.u > -42 && l.u < 42 && l.v > -38 && l.v < 42 && y > YF - 0.5) return y > YF + 0.3 ? 'stone' : 'grass'; if (l.u < -73 && l.u > -100 && l.v > 56 && l.v < 94 && y > 2 && y < 3.4) return 'stone'; if (l.v > 72 && l.v < 80 && l.u > -74 && l.u < -48 && y > 2) return 'wood'; return null; } };
