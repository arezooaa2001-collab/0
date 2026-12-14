// «جزیره‌ی دایناسورهای مهربان» — friendly dinosaur island: a prehistoric jungle of giant ferns, cycads and tree ferns
// around a sunny meadow where a long-neck mum and baby munch treetops, three-horns graze and a gang of little runners
// dashes about (and flees, giggling, when you come close). A small smoking volcano, a nest of spotted eggs (one hatches
// each day when you visit), giant footprints, pterosaurs circling the crater and a fossil dig with three marked spots.
import * as THREE from 'three';
import { rng, clamp, smoothstep } from '../../core/util.js';
import { Character } from '../../models/character.js';
import { Butterflies } from '../../models/animals.js';
import { Geo, vcMat, instanced, scatter, paintTerrain, glowPoints, registerNight, regionState, talk, signMat, trackNight, day, sfx, PI, TAU } from './packb.js';
import * as DM from './dino-models.js';

const VOL = [-78, -72, 82, 44]; // volcano: local x, z, radius, peak
export const biome = { sand: 0xe9d49c, wet: 0xc7ab72, grass: 0x5aa83a, grass2: 0x3e8c30, rock: 0x6f6258, under: 0xd3bd86 };
export const veg = [
  ['jungleTree', 36, 'land', [1.1, 1.6]], ['fern', 44, 'land', [2.2, 3.4]], ['fern', 34, 'land', [1.0, 1.5]], ['bush', 36, 'land', [1, 1.6]],
  ['palm', 16, 'beach'], ['grass', 70, 'land', [0.9, 1.3]], ['flowers', 20, 'land', [0.8, 1.2], { colors: [0xff7a5a, 0xffd24a, 0xffffff] }],
  ['boulder', 10, 'high'], ['rock', 18, 'land', [0.8, 1.8]], ['shell', 10, 'beach'], ['coral', 20, 'shallow'], ['seaweed', 24, 'shallow'],
];

const coneAt = (d) => VOL[3] * Math.pow(Math.max(0, 1 - d / VOL[2]), 1.5);
export function shape(isl, c) {
  const { t } = c; if (t >= 1) return c.under(t);
  let y = c.land(t, 15);
  const lx = c.x - isl.x, lz = c.z - isl.z; const d = Math.hypot(lx - VOL[0], lz - VOL[1]);
  if (d < VOL[2]) {
    let v = d > 10 ? coneAt(d) : coneAt(10) - 8 * (1 - (d / 10) * (d / 10));
    v += c.N.n2(lx * 0.09, lz * 0.09) * 1.6 * (1 - d / VOL[2]);
    y = Math.max(y, v * smoothstep(1.0, 0.82, t));
  }
  return y;
}

export function plan(c) {
  const { isl, H } = c; const X = (lx) => isl.x + lx, Z = (lz) => isl.z + lz;
  const md = { x: X(38), z: Z(40) }; const my = Math.max(3, H(md.x, md.z)); c.zone(md.x, md.z, 34, my, 26); c.L('meadow', { ...md, y: my, r: 34 });
  const nest = { x: X(-28), z: Z(62) }; const ny = H(nest.x, nest.z); c.zone(nest.x, nest.z, 5, ny, 6); c.L('nest', { ...nest, y: ny });
  const dig = { x: X(74), z: Z(-26) }; const dy = H(dig.x, dig.z); c.zone(dig.x, dig.z, 15, dy, 8);
  isl.zones.push({ x: dig.x, z: dig.z, r: 9, y: dy - 1.3, fall: 4, carve: true }); c.L('dig', { x: dig.x, z: dig.z, y: dy - 1.3, rim: dy });
  c.L('volcano', { x: X(VOL[0]), z: Z(VOL[1]), y: coneAt(10) - 8 }); isl.keep.push({ x: X(VOL[0]), z: Z(VOL[1]), r: VOL[2] * 0.55 });
  // path from the meadow toward the port side beach
  const dir = c.dirTo(0, 0); let bd = 40; while (bd < 400 && H(md.x + dir.x * bd, md.z + dir.z * bd) > 0.5) bd += 2;
  c.path(md.x + dir.x * 30, md.z + dir.z * 30, md.x + dir.x * (bd + 2), md.z + dir.z * (bd + 2), 2.2); c.L('beach', { x: md.x + dir.x * bd, z: md.z + dir.z * bd, y: 0.6 });
  c.path(md.x, md.z, dig.x, dig.z, 1.8);
  isl.keep.push({ x: nest.x, z: nest.z, r: 9 }, { x: dig.x, z: dig.z, r: 18 }, { x: md.x, z: md.z, r: 36 });
}

export function surface(x, z, y, isl) {
  const L = isl.landmarks; if (L.dig && Math.hypot(x - L.dig.x, z - L.dig.z) < 10) return 'sand';
  return null;
}

export function decorate(c) {
  const { game, isl } = c; const W = game.world; const L = isl.landmarks; const H = (x, z) => game.terrain.heightAt(x, z);
  const r = rng(isl.seed * 5 + 3); const ox = isl.x, oz = isl.z; const S = () => regionState(game, 'dino');
  trackNight(game);
  const M = vcMat(0.8), Mb = vcMat(0.55), Mw = vcMat(0.9, { side: THREE.DoubleSide }); const lava = DM.lavaMat(); registerNight(game, lava);
  const G = new Geo(); const D = new Geo(); // G: shadow casters, D: flat details (footprints, ropes)
  const md = L.meadow, ns = L.nest, dg = L.dig, vo = L.volcano;
  // excavation pit floor: dug-up earth
  { const pc = new THREE.Color(0xb08a56); paintTerrain(isl, (x, z, y, col) => { const d = Math.hypot(x - dg.x, z - dg.z); if (d > 11) return false; col.lerp(pc, smoothstep(11, 8, d) * 0.85); return true; }, [{ x: dg.x, z: dg.z, r: 11 }]); }
  // volcano: ash-grey rock slopes darkening to the rim, with glowing-orange lava streaks running down
  { const vxw = ox + VOL[0], vzw = oz + VOL[1]; const ash = new THREE.Color(0x5b4c44), dark = new THREE.Color(0x33292a), lavaC = new THREE.Color(0xd8541c);
    paintTerrain(isl, (x, z, y, col) => { const d = Math.hypot(x - vxw, z - vzw); if (d > VOL[2] * 0.75 || y < 8) return false; const k = smoothstep(8, 20, y) * smoothstep(VOL[2] * 0.75, VOL[2] * 0.45, d); col.lerp(ash, k); col.lerp(dark, smoothstep(26, 36, y) * 0.8);
      const a = Math.atan2(x - vxw, z - vzw); const streak = Math.max(0, Math.cos(a * 3 + 0.6 + d * 0.02)); if (streak > 0.93 && d < 34) col.lerp(lavaC, (streak - 0.93) / 0.07 * smoothstep(34, 12, d)); return true; }, [{ x: vxw, z: vzw, r: VOL[2] * 0.75 }]); }
  const loc = (wx, wz) => [wx - ox, wz - oz]; const lh = (lx, lz) => H(ox + lx, oz + lz);

  // ================================================================ nest with spotted eggs
  const [nx, nz] = loc(ns.x, ns.z); const ny = ns.y;
  { const twig = new THREE.Color(0x8a6238), twig2 = new THREE.Color(0x6b4a2a);
    for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, rr = 2.2 + (i % 3) * 0.25; const a2 = a + 0.9; G.tube(M, [new THREE.Vector3(nx + Math.sin(a) * rr, ny + 0.25 + (i % 4) * 0.12, nz + Math.cos(a) * rr), new THREE.Vector3(nx + Math.sin(a + 0.45) * (rr + 0.35), ny + 0.55 + (i % 2) * 0.2, nz + Math.cos(a + 0.45) * (rr + 0.35)), new THREE.Vector3(nx + Math.sin(a2) * rr, ny + 0.3, nz + Math.cos(a2) * rr)], 0.11, { seg: 5, rs: 4, color: i % 2 ? twig : twig2 }); }
    G.add(M, new THREE.CylinderGeometry(2.3, 2.0, 0.35, 16), { p: [nx, ny + 0.12, nz], color: 0xb08a50 });
    const eggs = [[0.7, 0.3, 0x7ac0a8], [-0.6, 0.6, 0xff8fb1], [-0.2, -0.8, 0x8aa8f0], [0.9, -0.7, 0xffb04a]];
    eggs.forEach(([ex, ez, sc], i) => DM.egg(G, nx + ex, ny + 0.2, nz + ez, 1, 0xfff4dc, sc, 10 + i));
    G.colCyl(nx, ny - 0.5, nz, 2.6, 1.1); }
  // the hatching egg (own mesh) + the day's hatchling
  const hatch = { egg: null, baby: null, t: -1, x: ox + nx - 0.1, z: oz + nz + 0.05, y: ny + 0.2 };
  { const g = new Geo(); DM.egg(g, 0, 0, 0, 1.1, 0xfff4dc, 0xb07ad8, 31); hatch.egg = g.group(true, true); hatch.egg.position.set(hatch.x, hatch.y, hatch.z); isl.meshes.deco.add(hatch.egg);
    const bm = instanced(DM.runner(), [new THREE.Matrix4()], { colors: [DM.DINO.lime], dynamic: true, anim: true }); hatch.baby = bm.children[0]; hatch.ia = bm.userData.iAnim; hatch.baby.frustumCulled = false; isl.meshes.deco.add(hatch.baby); hatch.baby.visible = false; }

  // ================================================================ fossil dig site (pit, half-buried skeleton, tent, ropes)
  const [dx, dz] = loc(dg.x, dg.z); const pitY = dg.y; const rimY = dg.rim;
  { const B = DM.DINO.bone; const bm = vcMat(0.7);
    // big skull
    G.push(dx - 2.5, pitY, dz + 1.5, 0.6);
    G.add(bm, new THREE.SphereGeometry(1.4, 12, 9), { p: [0, 0.6, 0], s: [1, 0.8, 1.35], color: B });
    G.add(bm, new THREE.BoxGeometry(1.4, 0.5, 2.2), { p: [0, 0.2, 1.6], color: B });
    for (let i = 0; i < 6; i++) for (const sd of [-1, 1]) G.add(bm, new THREE.ConeGeometry(0.1, 0.4, 5), { p: [sd * 0.55, 0.0, 0.8 + i * 0.32], r: [PI, 0, 0], color: 0xfffaf0 });
    for (const sd of [-1, 1]) { G.sph(bm, 0.4, sd * 0.95, 0.95, 0.75, { color: 0x3a2a1a, s: [0.5, 1, 1] }); G.sph(bm, 0.16, sd * 0.3, 0.55, 2.7, { color: 0x3a2a1a }); }
    G.add(bm, new THREE.BoxGeometry(1.3, 0.3, 2.0), { p: [0, -0.15, 1.5], r: [0.12, 0, 0], color: 0xe8dcc0 });
    G.pop();
    // spine + ribs arching out of the ground
    const sp = []; for (let i = 0; i <= 10; i++) sp.push(new THREE.Vector3(dx - 0.8 + i * 0.75, pitY + 0.25 + Math.sin(i / 10 * PI) * 0.5, dz + 1.0 - i * 0.35));
    for (let i = 0; i < sp.length; i++) G.add(bm, new THREE.CylinderGeometry(0.22, 0.22, 0.42, 7), { p: [sp[i].x, sp[i].y, sp[i].z], r: [0, 0, PI / 2], color: B });
    for (let i = 2; i < 9; i++) for (const sd of [-1, 1]) { const p = sp[i]; const len = 2.4 - Math.abs(i - 5) * 0.2; G.tube(bm, [p, new THREE.Vector3(p.x + 0.1, p.y + 0.4, p.z + sd * len * 0.6), new THREE.Vector3(p.x + 0.2, p.y - 0.2, p.z + sd * len)], 0.09, { seg: 6, rs: 4, color: B }); }
    G.colBox(dx - 2.3, pitY + 0.5, dz + 1.6, 2.6, 1.2, 3.5, { rot: 0.6 });
    // loose bones lying around
    DM.bone(G, bm, new THREE.Vector3(dx + 3.5, pitY + 0.15, dz - 3), new THREE.Vector3(dx + 5, pitY + 0.15, dz - 2.2), 0.13);
    DM.bone(G, bm, new THREE.Vector3(dx - 4, pitY + 0.15, dz - 3.5), new THREE.Vector3(dx - 3.2, pitY + 0.15, dz - 5), 0.12);
    // rope fence around the rim (posts + sagging ropes)
    const posts = []; for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; if (Math.abs(((a - 0.9 + PI) % TAU) - PI) < 0.25) continue; posts.push([dx + Math.sin(a) * 11.5, dz + Math.cos(a) * 11.5]); }
    for (const [px, pz] of posts) { const y = lh(px, pz); G.cyl(M, 0.08, 0.1, 1.2, px, y + 0.55, pz, { color: 0x8a6238, seg: 5 }); D.colCyl(px, y - 0.4, pz, 0.12, 1.6); }
    for (let i = 0; i < posts.length - 1; i++) { const [ax, az] = posts[i], [bx, bz] = posts[i + 1]; if (Math.hypot(ax - bx, az - bz) > 7) continue; const ya = lh(ax, az) + 1.05, yb = lh(bx, bz) + 1.05; D.tube(M, [new THREE.Vector3(ax, ya, az), new THREE.Vector3((ax + bx) / 2, (ya + yb) / 2 - 0.2, (az + bz) / 2), new THREE.Vector3(bx, yb, bz)], 0.03, { seg: 6, rs: 3, color: 0xd9c08a }); }
    // little flags on the rope (pennants)
    // tent with striped canvas
    const tx = dx + 9, tz = dz + 9.5, ty = lh(dx + 9, dz + 9.5); G.push(tx, ty, tz, -2.3);
    const tri = new THREE.Shape(); tri.moveTo(-1.8, 0); tri.lineTo(1.8, 0); tri.lineTo(0, 2.4); tri.lineTo(-1.8, 0);
    const ca = new THREE.Color(0xf2e2b8), cb = new THREE.Color(0x4f9a6a);
    for (const sd of [-1, 1]) G.add(Mw, new THREE.PlaneGeometry(3.0, 3.6, 6, 1), { p: [sd * 0.9, 1.2, 0], r: [0, 0, sd * 0.64], paint: (x) => (Math.floor((x + 1.5) / 0.5) % 2 ? ca : cb) });
    G.add(Mw, new THREE.ShapeGeometry(tri), { p: [0, 0, -1.8], color: 0xe6d2a2 });
    G.box(M, 0.08, 2.5, 0.08, 0, 1.25, 1.8, { color: 0x8a6238 }); G.box(M, 0.08, 2.5, 0.08, 0, 1.25, -1.8, { color: 0x8a6238 });
    G.colBox(0, 1.1, 0, 3.4, 2.2, 3.6); G.pop();
    // crates, bucket, sieve, sign
    for (const [cx, cz, s, rot] of [[dx + 12.5, dz + 5, 0.9, 0.3], [dx + 12.2, dz + 6.3, 0.7, 0.9], [dx + 13.2, dz + 5.6, 0.6, 0.1]]) { const y = lh(cx, cz); G.box(M, s, s, s, cx, y + s / 2, cz, { color: 0xa87a48, r: [0, rot, 0] }); G.colBox(cx, y + s / 2, cz, s, s, s, { rot }); }
    G.cyl(M, 0.3, 0.24, 0.5, dx + 2.5, pitY + 0.25, dz - 4.8, { color: 0x6a8aa8, seg: 10 });
    G.cyl(M, 0.5, 0.5, 0.12, dx + 3.4, pitY + 0.08, dz - 4.0, { color: 0xc8a060, seg: 12 });
    const sgx = dx + Math.sin(0.9) * 13.5, sgz = dz + Math.cos(0.9) * 13.5, sgy = lh(sgx, sgz);
    G.push(sgx, sgy, sgz, 0.9 + PI); G.box(M, 0.12, 1.8, 0.12, -0.9, 0.9, 0, { color: 0x6b4a2a }); G.box(M, 0.12, 1.8, 0.12, 0.9, 0.9, 0, { color: 0x6b4a2a }); G.box(signMat('کاوش فسیل', 0x6b4226, '#ffe9b0', '🦴'), 2.4, 0.8, 0.1, 0, 1.6, 0.08, {}); G.colBox(0, 0.9, 0, 2.2, 1.8, 0.3); G.pop();
  }

  // ================================================================ volcano crater: glowing lava + smoke
  const [vx, vz] = loc(vo.x, vo.z);
  { const g = new THREE.CircleGeometry(6.5, 24).rotateX(-PI / 2); const lc = new THREE.Color(0xff6a1a), ld = new THREE.Color(0xffc23a);
    const lavaMesh = new Geo(); lavaMesh.add(lava, g, { p: [vx, vo.y + 1.4, vz], paint: (x, y, z) => (Math.sin(x * 1.3) * Math.sin(z * 1.1) > 0.3 ? ld : lc) }); const lg = lavaMesh.group(false, false); lg.position.set(ox, 0, oz); isl.meshes.deco.add(lg); }
  // a few lava rocks on the slopes
  for (let i = 0; i < 10; i++) { const a = r() * TAU, d = 16 + r() * 40; const x = vx + Math.sin(a) * d, z = vz + Math.cos(a) * d; const y = lh(x, z); if (y < 1) continue; G.add(M, new THREE.DodecahedronGeometry(1 + r() * 1.2, 0), { p: [x, y + 0.2, z], r: [r(), r(), r()], color: 0x3e3430 }); }

  // ================================================================ giant footprints (beach -> meadow -> nest)
  { const fpM = vcMat(0.95); const cA = new THREE.Color(0x4f6b2a), cS = new THREE.Color(0xb8996a);
    const trail = []; const bch = L.beach; const pts = [[bch.x - ox, bch.z - oz], [md.x - ox, md.z - oz], [nx + 6, nz - 4]];
    for (let k = 0; k < pts.length - 1; k++) { const [ax, az] = pts[k], [bx, bz] = pts[k + 1]; const len = Math.hypot(bx - ax, bz - az); const ux = (bx - ax) / len, uz = (bz - az) / len; for (let s = 6; s < len - 4; s += 3.4) trail.push([ax + ux * s, az + uz * s, Math.atan2(ux, uz), trail.length % 2 ? 1 : -1]); }
    const foot = []; const pad = new THREE.CircleGeometry(0.75, 10).rotateX(-PI / 2); const toe = new THREE.CircleGeometry(0.32, 7).rotateX(-PI / 2);
    for (const [x, z, yaw, sd] of trail) { const fx = x + Math.cos(yaw) * sd * 0.9, fz = z - Math.sin(yaw) * sd * 0.9; if (lh(fx, fz) < 0.35) continue; foot.push([fx, fz, yaw]); }
    const fpG = new THREE.BufferGeometry(); const parts = [];
    for (const [fx, fz, yaw] of foot) {
      const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(fx, 0, fz);
      parts.push(pad.clone().scale(1, 1, 1.25).applyMatrix4(m)); for (const a of [-0.55, 0, 0.55]) parts.push(toe.clone().scale(0.8, 1, 1.6).applyMatrix4(new THREE.Matrix4().makeRotationY(yaw + a).multiply(new THREE.Matrix4().makeTranslation(0, 0, 1.35)).setPosition(fx + Math.sin(yaw + a) * 1.3, 0, fz + Math.cos(yaw + a) * 1.3)));
    }
    void fpG;
    for (const g of parts) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, lh(p.getX(i), p.getZ(i)) + 0.045); D.add(fpM, g, { paint: (x, y, z) => (lh(x, z) < 1.8 ? cS : cA) }); }
  }

  // ================================================================ prehistoric plants (instanced)
  const avoid = [{ x: md.x, z: md.z, r: 36 }, { x: ns.x, z: ns.z, r: 8 }, { x: dg.x, z: dg.z, r: 17 }];
  const sh = (game.quality?.shadows || 0) > 0;
  scatter(c, DM.cycad(3), { count: 30, seed: 71, avoid, minH: 1.3, maxH: 26, scale: [0.9, 1.5], collider: { r: 0.45, h: 2 }, shadow: sh, name: 'cycad' });
  scatter(c, DM.treeFern(5), { count: 26, seed: 72, avoid, minH: 1.6, maxH: 24, scale: [0.9, 1.4], collider: { r: 0.3, h: 4 }, shadow: sh, name: 'treefern' });
  // a ring of cycads around the meadow edge for the long-necks to munch
  scatter(c, DM.treeFern(9), { count: 10, seed: 73, cx: md.x, cz: md.z, rad: [0.0, 0.3], spread: 1, minH: 1, filter: (x, z) => { const d = Math.hypot(x - md.x, z - md.z); return d > 37 && d < 46; }, scale: [1.2, 1.6], collider: { r: 0.35, h: 5 }, shadow: sh, keep: false, name: 'treefern2' });

  // ================================================================ static meshes
  const gs = G.group(true, true); gs.position.set(ox, 0, oz); isl.meshes.deco.add(gs);
  const ds = D.group(false, true); ds.position.set(ox, 0, oz); isl.meshes.deco.add(ds);
  for (const m of ds.children) { m.material = m.material; m.renderOrder = 1; }
  W.colliders.addLocal(G.cols, ox, 0, oz, 0, 'dino'); W.colliders.addLocal(D.cols, ox, 0, oz, 0, 'dino');

  // ================================================================ the dinosaurs
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
  const mk = (n) => Array.from({ length: n }, () => new THREE.Matrix4());
  // long-necks: mum + baby walk a loop around the meadow edge and stop to munch the tree ferns
  const LN = instanced(DM.longneck(), mk(2), { colors: [DM.DINO.teal, 0x8fe0c0], dynamic: true, anim: true, shadow: sh }); const lnMesh = LN.children[0]; lnMesh.frustumCulled = false; isl.meshes.deco.add(lnMesh);
  const TR = instanced(DM.trike(), mk(3), { colors: [DM.DINO.orange, DM.DINO.purple, DM.DINO.blue], dynamic: true, anim: true, shadow: sh }); const trMesh = TR.children[0]; trMesh.frustumCulled = false; isl.meshes.deco.add(trMesh);
  const RN = instanced(DM.runner(), mk(6), { colors: [DM.DINO.lime, DM.DINO.yellow, DM.DINO.pink, 0x7ad0ff, DM.DINO.coral, 0xc0a0ff], dynamic: true, anim: true }); const rnMesh = RN.children[0]; rnMesh.frustumCulled = false; isl.meshes.deco.add(rnMesh);
  const PT = instanced(DM.ptero(), mk(3), { colors: [DM.DINO.coral, 0xf2b05a, 0x9a7ad8], dynamic: true, anim: true }); const ptMesh = PT.children[0]; ptMesh.frustumCulled = false; isl.meshes.deco.add(ptMesh);
  const ln = [{ a: 0, rad: 30, s: 1, spd: 0.016, ph: 0, stop: 0, munch: 0 }, { a: -0.28, rad: 25, s: 0.5, spd: 0.016, ph: 1, stop: 0, munch: 0, follow: 0 }];
  const tr = [0, 1, 2].map((i) => ({ x: md.x + Math.sin(i * 2.1) * 14, z: md.z + Math.cos(i * 2.1) * 14, yaw: i * 2, tx: md.x, tz: md.z, wait: 2 + i * 3, ph: i, head: 0.5, hop: 0, s: 0.9 + i * 0.12 }));
  const rn = Array.from({ length: 6 }, (_, i) => ({ ox: Math.sin(i * 1.9) * (1.5 + (i % 3)), oz: Math.cos(i * 1.9) * (1.5 + (i % 3)), x: md.x, z: md.z, yaw: 0, ph: i * 1.3, s: 0.85 + (i % 3) * 0.12 }));
  const flock = { a: 1, x: md.x, z: md.z, flee: 0, fx: 0, fz: 0, giggle: 0 };
  const pt = [0, 1, 2].map((i) => ({ a: i * 2.1, rad: 34 + i * 9, h: vo.y + 18 + i * 6, spd: 0.22 - i * 0.03, ph: i }));
  let honkT = 4;
  const push = (x, z, rad) => { const p = game.player.pos; const dx2 = p.x - x, dz2 = p.z - z; const d = Math.hypot(dx2, dz2); if (d < rad && d > 0.01 && p.y < H(x, z) + 6) { p.x = x + dx2 / d * rad; p.z = z + dz2 / d * rad; } return d; };
  const ground = (x, z) => H(x, z);
  const angTo = (a, b) => { let d = b - a; while (d > PI) d -= TAU; while (d < -PI) d += TAU; return d; };
  c.animate({ update: (dt) => {
    const t = game.time; const P = game.player.pos; dt = Math.min(dt, 0.1); honkT -= dt;
    const ia1 = LN.userData.iAnim.array, ia2 = TR.userData.iAnim.array, ia3 = RN.userData.iAnim.array, ia4 = PT.userData.iAnim.array;
    // --- long-necks
    for (let i = 0; i < ln.length; i++) {
      const L2 = ln[i]; const walking = L2.stop <= 0;
      if (walking) { L2.a += L2.spd * dt * (i ? 1.02 : 1); if (i === 0 && Math.sin(L2.a * 3) > 0.985 && L2.munch <= 0) { L2.stop = 9; L2.munch = 1; } }
      else { L2.stop -= dt; if (L2.stop <= 0) L2.munch = -6; }
      if (i === 1) { L2.stop = ln[0].stop; L2.a = ln[0].a - 0.28; }
      L2.munch = Math.min(1, L2.munch + dt * 0.2);
      const x = md.x + Math.sin(L2.a) * (L2.rad + 4), z = md.z + Math.cos(L2.a) * (L2.rad + 4); const yaw = L2.a + PI / 2;
      L2.ph += walking ? dt * 1.6 : 0;
      ia1[i * 3] = L2.ph; ia1[i * 3 + 1] = walking ? 0.55 : 0; ia1[i * 3 + 2] = walking ? Math.sin(t * 0.8 + i) * 0.05 : -0.12 + Math.sin(t * 3.2 + i) * 0.07;
      lnMesh.setMatrixAt(i, _m.compose(_v.set(x, ground(x, z) - 0.1, z), _q.setFromEuler(_e.set(0, yaw + (walking ? 0 : -0.5), 0)), _s.setScalar(L2.s)));
      const d = push(x, z, 3.4 * L2.s);
      if (d < 16 && honkT <= 0) { honkT = 14; sfx(game, 'dinoHonk', _v.set(x, ground(x, z) + 8, z)); game.particles.hearts?.(_v.set(x + Math.sin(yaw) * 6 * L2.s, ground(x, z) + 10 * L2.s, z + Math.cos(yaw) * 6 * L2.s), 4); }
    }
    lnMesh.instanceMatrix.needsUpdate = true; LN.userData.iAnim.needsUpdate = true;
    // --- three-horns: graze, wander, look at the player
    for (let i = 0; i < tr.length; i++) {
      const d0 = tr[i]; const dp = Math.hypot(P.x - d0.x, P.z - d0.z); let moving = false;
      if (dp < 7) { d0.yaw += angTo(d0.yaw, Math.atan2(P.x - d0.x, P.z - d0.z)) * Math.min(1, dt * 2); d0.head += (-0.05 - d0.head) * Math.min(1, dt * 3); }
      else if (d0.wait > 0) { d0.wait -= dt; d0.head += (0.55 - d0.head) * Math.min(1, dt * 2); if (d0.wait <= 0) { const a = r() * TAU, rr = r() * 24; d0.tx = md.x + Math.sin(a) * rr; d0.tz = md.z + Math.cos(a) * rr; } }
      else { const dx2 = d0.tx - d0.x, dz2 = d0.tz - d0.z; const dd = Math.hypot(dx2, dz2); if (dd < 1) d0.wait = 6 + r() * 8; else { const want = Math.atan2(dx2, dz2); d0.yaw += angTo(d0.yaw, want) * Math.min(1, dt * 1.5); d0.x += Math.sin(d0.yaw) * 1.3 * dt; d0.z += Math.cos(d0.yaw) * 1.3 * dt; moving = true; } d0.head += (0 - d0.head) * Math.min(1, dt * 2); }
      d0.ph += moving ? dt * 4.5 : 0; d0.hop = Math.max(0, d0.hop - dt);
      ia2[i * 3] = d0.ph; ia2[i * 3 + 1] = moving ? 0.5 : 0; ia2[i * 3 + 2] = d0.head + (d0.head > 0.3 ? Math.sin(t * 6 + i) * 0.06 : 0);
      const hy = Math.abs(Math.sin(d0.hop * 9)) * d0.hop * 0.8;
      trMesh.setMatrixAt(i, _m.compose(_v.set(d0.x, ground(d0.x, d0.z) + hy, d0.z), _q.setFromEuler(_e.set(0, d0.yaw, 0)), _s.setScalar(d0.s)));
      push(d0.x, d0.z, 1.9 * d0.s);
    }
    trMesh.instanceMatrix.needsUpdate = true; TR.userData.iAnim.needsUpdate = true;
    // --- little runners: a giggling gang that runs laps and scatters from the player
    let near = 1e9; for (const u of rn) near = Math.min(near, Math.hypot(P.x - u.x, P.z - u.z));
    if (near < 9 && flock.flee <= 0) { flock.flee = 2.6; const fd = Math.hypot(flock.x - P.x, flock.z - P.z) || 1; flock.fx = (flock.x - P.x) / fd; flock.fz = (flock.z - P.z) / fd; if (flock.giggle <= 0) { flock.giggle = 6; sfx(game, '_laugh', _v.set(flock.x, ground(flock.x, flock.z) + 1, flock.z), 0.8); } }
    flock.giggle -= dt; let spd;
    if (flock.flee > 0) { flock.flee -= dt; spd = 8.5; let nx2 = flock.x + flock.fx * spd * dt, nz2 = flock.z + flock.fz * spd * dt; if (Math.hypot(nx2 - md.x, nz2 - md.z) > 40) { flock.fx = (md.x - flock.x) / 40; flock.fz = (md.z - flock.z) / 40; const l = Math.hypot(flock.fx, flock.fz) || 1; flock.fx /= l; flock.fz /= l; nx2 = flock.x; nz2 = flock.z; } flock.x = nx2; flock.z = nz2; flock.a = Math.atan2(flock.x - md.x, flock.z - md.z); }
    else { spd = 3.6; flock.a += dt * spd / 22; const tx = md.x + Math.sin(flock.a) * 22, tz = md.z + Math.cos(flock.a) * 22; flock.x += (tx - flock.x) * Math.min(1, dt * 1.5); flock.z += (tz - flock.z) * Math.min(1, dt * 1.5); }
    for (let i = 0; i < rn.length; i++) {
      const u = rn[i]; const tx = flock.x + u.ox, tz = flock.z + u.oz; const dx2 = tx - u.x, dz2 = tz - u.z; const dd = Math.hypot(dx2, dz2);
      const v = Math.min(spd * 1.15, dd * 3); if (dd > 0.05) { u.yaw += angTo(u.yaw, Math.atan2(dx2, dz2)) * Math.min(1, dt * 8); u.x += dx2 / dd * v * dt; u.z += dz2 / dd * v * dt; }
      u.ph += dt * (2 + v * 2.6);
      ia3[i * 3] = u.ph; ia3[i * 3 + 1] = v > 0.3 ? 0.9 : 0; ia3[i * 3 + 2] = -0.15 + Math.sin(u.ph) * 0.12;
      const bob = v > 0.3 ? Math.abs(Math.sin(u.ph)) * 0.12 : 0;
      rnMesh.setMatrixAt(i, _m.compose(_v.set(u.x, ground(u.x, u.z) + bob, u.z), _q.setFromEuler(_e.set(0, u.yaw, 0)), _s.setScalar(u.s)));
    }
    rnMesh.instanceMatrix.needsUpdate = true; RN.userData.iAnim.needsUpdate = true;
    // --- pterosaurs circling the volcano
    for (let i = 0; i < pt.length; i++) {
      const q = pt[i]; q.a += dt * q.spd; const x = vo.x + Math.sin(q.a) * q.rad, z = vo.z + Math.cos(q.a) * q.rad; const flap = Math.sin(t * 0.35 + i * 2) > 0;
      q.ph += flap ? dt * 7 : 0; ia4[i * 3] = flap ? q.ph : 0.4; ia4[i * 3 + 1] = flap ? 1 : 0.1;
      ptMesh.setMatrixAt(i, _m.compose(_v.set(x, q.h + Math.sin(t * 0.5 + i) * 3 + (flap ? Math.sin(q.ph) * 0.25 : 0), z), _q.setFromEuler(_e.set(0, q.a + PI / 2, -0.35)), _s.setScalar(1)));
    }
    ptMesh.instanceMatrix.needsUpdate = true; PT.userData.iAnim.needsUpdate = true;
  } });

  // ================================================================ petting a three-horn
  const pet = W.addInteract({ id: 'dinoPet', x: 0, y: 0, z: 0, r: 3.4, label: 'نوازش سه‌شاخ 🦕', icon: '💚', enabled: () => pet._i >= 0, use: () => {
    const d0 = tr[pet._i]; d0.hop = 1.2; sfx(game, 'dinoHonk', _v.set(d0.x, ground(d0.x, d0.z) + 2, d0.z), 0.7); game.particles.hearts?.(_v.set(d0.x, ground(d0.x, d0.z) + 3, d0.z), 6);
    const st = S(); if (st.petDay !== day(game)) { st.petDay = day(game); game.addXP(15); }
    game.say(['قار! دمش رو تکون داد! دوستت داره! 💚', 'این یکی قلقلکیه! قار قار!', 'دایناسور مهربون! تقریباً به مهربونی من! قار!'][Math.floor(r() * 3)], 3);
  } }); pet._i = -1;
  c.animate({ update: () => { const P = game.player.pos; let best = -1, bd = 4.5; for (let i = 0; i < tr.length; i++) { const d = Math.hypot(P.x - tr[i].x, P.z - tr[i].z); if (d < bd) { bd = d; best = i; } } pet._i = best; if (best >= 0) { pet.x = tr[best].x; pet.z = tr[best].z; pet.y = ground(pet.x, pet.z) + 1; } } });

  // ================================================================ the nest: one egg hatches each day you visit
  const hatchNow = () => {
    hatch.t = 0; sfx(game, 'magic', _v.set(hatch.x, hatch.y, hatch.z));
  };
  W.addInteract({ id: 'dinoNest', x: ox + nx, y: ny + 0.5, z: oz + nz + 3.2, r: 3.4, label: 'تخم‌های دایناسور 🥚', icon: '🥚', use: () => {
    const st = S();
    if (st.hatchDay === day(game)) { talk(game, [['parrot', 'قار! بچه‌دایناسور امروز به دنیا اومده! فردا یه تخم دیگه هم تکون می‌خوره! 🥚']]); return; }
    talk(game, [['parrot', 'هیس! صدا میاد... تق تق تق! یکی از تخم‌ها داره تکون می‌خوره! 🥚✨']], { onDone: hatchNow });
  } });
  const babyM = new THREE.Matrix4(); let babyT = 0;
  c.animate({ update: (dt) => {
    const st = S(); const hatchedToday = st.hatchDay === day(game);
    if (hatch.t >= 0) {
      hatch.t += dt; const tt = hatch.t;
      if (tt < 2.2) { hatch.egg.rotation.z = Math.sin(tt * 22) * 0.12 * (tt / 2.2); hatch.egg.rotation.x = Math.cos(tt * 17) * 0.06; if (Math.random() < 0.2) game.particles.sparkle(_v.set(hatch.x, hatch.y + 1.2, hatch.z), 2, 0xfff2a8); }
      else if (!hatchedToday) {
        st.hatchDay = day(game); sfx(game, 'poof', _v.set(hatch.x, hatch.y + 1, hatch.z)); sfx(game, 'dinoHonk', _v, 0.5); game.particles.confetti?.(_v.set(hatch.x, hatch.y + 1.2, hatch.z), 0.6); game.particles.hearts?.(_v, 8);
        game.addXP(30); game.addGold(15); game.ui.hud?.banner?.('🦖 یه بچه‌دایناسور به دنیا اومد!', 'اسمش رو چی بذاریم؟ «فندق»؟'); game.say('قار! سلام کوچولو! من پیکو هستم! 💚', 4); babyT = 0; hatch.t = -1;
      }
    }
    hatch.egg.visible = !hatchedToday; hatch.baby.visible = hatchedToday;
    if (hatchedToday) {
      babyT += dt; const P = game.player.pos; const k = Math.min(1, babyT / 0.6);
      const a = babyT * 0.9; const rr = 1.0 + Math.sin(babyT * 0.4) * 0.4; const bx = hatch.x + Math.sin(a) * rr, bz = hatch.z + Math.cos(a) * rr; const look = Math.atan2(P.x - bx, P.z - bz);
      const hop = Math.abs(Math.sin(babyT * 7)) * 0.25; const s = 0.42 * (0.4 + 0.6 * k);
      hatch.baby.setMatrixAt(0, babyM.compose(_v.set(bx, hatch.y + 0.15 + hop, bz), _q.setFromEuler(_e.set(0, Math.hypot(P.x - bx, P.z - bz) < 8 ? look : a + PI / 2, 0)), _s.setScalar(s)));
      hatch.baby.instanceMatrix.needsUpdate = true; hatch.ia.array[0] = babyT * 9; hatch.ia.array[1] = 0.8; hatch.ia.array[2] = -0.2 + Math.sin(babyT * 4) * 0.2; hatch.ia.needsUpdate = true;
    } else hatch.egg.rotation.set(0, 0, 0);
  } });

  // ================================================================ fossil dig: three marked spots (treasure system) + professor
  const spots = [[dx + 3.5, dz + 3.2], [dx - 3.8, dz - 2.4], [dx + 1.2, dz - 4.2]];
  let sitesAdded = false;
  const addSites = () => {
    const T = game.sys?.treasure; if (!T || sitesAdded) return; sitesAdded = true;
    spots.forEach(([sx, sz], i) => T.addSite({ id: 'fossil' + i, x: ox + sx, z: oz + sz, kind: 'story', table: 'small', items: { fossil: 1 }, gold: 40, island: 'dino', marked: () => true, onDig: () => {
      const n = spots.filter((_, k) => game.state.digSites['fossil' + k]).length;
      if (n >= spots.length) { game.addXP(150); game.addGold(120); setTimeout(() => { game.ui.hud?.banner?.('🦴 کاوشگر بزرگ!', 'هر سه فسیل پیدا شد! پروفسور خیلی خوشحاله'); game.audio.play('questComplete'); }, 3200); }
      else game.say(['قار! استخون دایناسور! ببرش موزه! 🦴', 'یه فسیل دیگه! پروفسور ذوق می‌کنه! قار!'][n % 2], 4);
    } }));
    if (game.state) T.refreshMarks?.();
  };
  addSites(); c.animate({ update: () => { if (!sitesAdded) addSites(); } });
  { const px = ox + dx + 8.5, pz = oz + dz + 6.5; const py = H(px, pz);
    const ch = new Character({ skin: 0xd9a27a, hair: 0x8a8a8a, hairStyle: 'short', beard: 0x9a9a9a, hat: 'straw', shirt: 0xd8c49a, coat: 0x8a7a5a, pants: 0x6b5a3a, glasses: true, size: 1, scarf: 0xd04a3a }, { name: 'professor' });
    ch.group.position.set(px, py, pz); ch.group.rotation.y = -2.3; ch.group.traverse((o) => { o.castShadow = false; }); isl.meshes.deco.add(ch.group); ch.play('idle');
    c.animate({ update: (dt) => { const cam = game.camera.position; const vis = Math.hypot(cam.x - px, cam.z - pz) < 90; ch.group.visible = vis; if (!vis) return; const P = game.player.pos; const d = Math.hypot(P.x - px, P.z - pz); if (d < 7) ch.group.rotation.y += angTo(ch.group.rotation.y, Math.atan2(P.x - px, P.z - pz)) * Math.min(1, dt * 4); ch.update(dt, 0); } });
    const who = 'پروفسور فسیل‌نیا';
    W.addInteract({ id: 'dinoProf', x: px, y: py, z: pz, r: 2.6, label: 'صحبت با پروفسور 🧑‍🔬', icon: '🦴', use: () => {
      const n = spots.filter((_, k) => game.state.digSites['fossil' + k]).length;
      const lines = [[who, 'به‌به! یه کاوشگر جوون! من سی ساله دارم اینجا استخون دایناسور پیدا می‌کنم. 🦴']];
      if (n < spots.length) lines.push([who, `توی گودال سه تا جای ضربدری هست. با بیل بکنشون (دکمه‌ی حفاری) و هر فسیلی پیدا کردی مال خودت! تا حالا ${['هیچی', 'یکی', 'دوتا'][n]} پیدا کردی.`], [who, 'فسیل‌ها رو ببر موزه‌ی بندر، اونجا یه قفسه‌ی مخصوص دارن!']);
      else lines.push([who, 'هر سه تا فسیل رو پیدا کردی! تو یه دیرین‌شناس واقعی هستی! 🏅'], [who, 'راستی، بچه‌دایناسورها هر روز از تخم درمیان. سری به لونه‌شون بزن.']);
      lines.push(['parrot', 'قار! من از نوه‌های دایناسورهام! جدی می‌گم!']);
      talk(game, lines);
    } });
  }

  // ================================================================ ambience: butterflies, fireflies at night, volcano smoke
  { const b = new Butterflies(12, 10); b.group.position.set(md.x, md.y + 0.8, md.z); isl.meshes.deco.add(b.group); c.animate(b); }
  { const pts = []; for (let i = 0; i < 140; i++) { const a = r() * TAU, d = 20 + r() * isl.r * 0.6; const x = ox + Math.sin(a) * d, z = oz + Math.cos(a) * d; const h = H(x, z); if (h < 1 || h > 20) continue; pts.push({ x, y: h + 0.8 + r() * 3, z }); }
    const gp = glowPoints(game, pts, { colors: [0xd8ff6a, 0xfff07a], size: 0.28, drift: 1.6, twinkle: 3, seed: 21 }); gp.name = 'dinoFireflies'; isl.meshes.deco.add(gp); }
  let smokeT = 0; const smokePos = new THREE.Vector3(vo.x, vo.y + 4, vo.z);
  c.animate({ update: (dt) => { smokeT -= dt; if (smokeT <= 0) { smokeT = 1.4; const cam = game.camera.position; if (Math.hypot(cam.x - vo.x, cam.z - vo.z) < 900) game.particles.volcanoSmoke(smokePos); } } });
  void clamp; void Mb;
}
