// «شهر غرق‌شده‌ی مرجان» — the sunken coral city: marble ruins on a shallow reef (3–9 m deep) seen through crystal-clear
// water — an avenue of columns and arches, a temple whose pediment still peeks above the waves, a sunken amphitheatre,
// dolphin & mermaid statues, glowing corals and anemones, kelp, light shafts and fish schools. A rocky islet with a
// broken watchtower has a diving pier: jump off the board and you dive straight down. Four sunken chests to open.
import * as THREE from 'three';
import { rng, lerp, smoothstep } from '../../core/util.js';
import { FishSchool } from '../../models/animals.js';
import { Geo, vcMat, glowMat, instanced, scatter, glowPoints, registerNight, regionState, trackNight, sfx, NIGHT, PI, TAU } from './packb.js';
import * as SM from './sunken-models.js';

// layout in island-local coordinates (shared by shape / plan / decorate)
function layout(isl) {
  const a1 = Math.atan2(-isl.x, 420 - isl.z); const P = (a, d) => ({ x: Math.sin(a) * d, z: Math.cos(a) * d });
  return { a1, plaza: P(a1, 64), amph: P(a1 + 1.8, 66), temple: P(a1 - 1.75, 62), tower: P(a1 + PI, 6), pier: P(a1 + 0.55, 19), pierA: a1 + 0.55 };
}
export const biome = { sand: 0xf3e3c0, wet: 0xd8c49a, grass: 0x8fbf6a, grass2: 0x6aa458, rock: 0x9a958c, under: 0xc9b98c };
export const veg = [['palm', 5, 'beachland', [0.8, 1.1]], ['grass', 24, 'land'], ['bush', 8, 'land'], ['shell', 16, 'beach'], ['starfish', 8, 'beach'], ['rock', 10, 'any', [0.8, 1.6]], ['coral', 40, 'shallow'], ['seaweed', 30, 'shallow']];

export function shape(isl, c) {
  const L = layout(isl); const lx = c.x - isl.x, lz = c.z - isl.z; const d = Math.hypot(lx, lz);
  let reef = -5.3 + c.N.fbm(lx * 0.03, lz * 0.03, 3) * 1.3;
  const da = Math.hypot(lx - L.amph.x, lz - L.amph.z); if (da < 26) reef = lerp(-8.6, reef, smoothstep(5, 26, da));
  reef = lerp(reef, -30, smoothstep(0.95, 2.0, c.t));
  const k = 1 - d / 24; const islet = k > 0 ? 0.4 + 6.4 * Math.pow(k, 0.6) + c.N.n2(lx * 0.25, lz * 0.25) * 0.9 * k : 0.4 + k * 12;
  return Math.max(islet, reef);
}

export function plan(c) {
  const { isl, H } = c; const L = layout(isl); const W = (p) => ({ x: isl.x + p.x, z: isl.z + p.z });
  const pl = W(L.plaza); c.zone(pl.x, pl.z, 13, -4.7, 10); c.L('plaza', { ...pl, y: -4.7 });
  const tp = W(L.temple); c.zone(tp.x, tp.z, 11, -5.2, 8); c.L('temple', { ...tp, y: -5.2, yaw: L.a1 - 1.75 + PI });
  const am = W(L.amph); c.L('amph', { ...am, y: H(am.x, am.z), yaw: Math.atan2(isl.x - am.x, isl.z - am.z) });
  const tw = W(L.tower); const ty = H(tw.x, tw.z); c.zone(tw.x, tw.z, 5, ty, 4); c.L('tower', { ...tw, y: ty });
  const pr = W(L.pier); c.L('pier', { ...pr, y: H(pr.x, pr.z), yaw: L.pierA });
  c.L('islet', { x: isl.x, z: isl.z, y: H(isl.x, isl.z) });
  isl.keep.push({ x: tw.x, z: tw.z, r: 8 }, { x: pr.x, z: pr.z, r: 6 });
}

export function decorate(c) {
  const { game, isl } = c; const W = game.world; const L = isl.landmarks; const H = (x, z) => game.terrain.heightAt(x, z);
  const r = rng(isl.seed * 3 + 11); const ox = isl.x, oz = isl.z; const LY = layout(isl); const S = () => regionState(game, 'sunken');
  trackNight(game);
  game.ocean?.setClearZone?.(0, ox, oz, isl.r * 1.08, 1);
  const G = new Geo(); const D = new Geo();
  const lh = (lx, lz) => H(ox + lx, oz + lz);
  const P = (a, d) => [Math.sin(a) * d, Math.cos(a) * d];
  const a1 = LY.a1; const px = Math.cos(a1), pz = -Math.sin(a1); // perpendicular to the avenue
  // ================================================================ avenue of columns + arches (islet -> plaza -> beyond)
  for (let d = 34, i = 0; d <= 96; d += 8, i++) {
    if (Math.abs(d - 64) < 12) continue;
    for (const sd of [-1, 1]) {
      const [ax, az] = P(a1, d); const x = ax + px * sd * 5.5, z = az + pz * sd * 5.5; const y = lh(x, z); const k = (i * 7 + (sd > 0 ? 3 : 0)) % 5;
      if (k === 4) SM.column(G, x + 1.5, y + 0.15, z, 3.4, { lying: true, yaw: r() * TAU, seed: i });
      else SM.column(G, x, y - 0.2, z, d < 40 ? 6.6 : k === 2 ? 2.2 : 3.6, { seed: i * 2 + sd, broken: k === 2 || d < 40 && sd > 0 });
    }
  }
  for (const d of [44, 86]) { const [ax, az] = P(a1, d); SM.arch(G, ax, lh(ax, az) - 0.3, az, a1 + PI / 2, 9, 4.2, d); }
  // ================================================================ plaza: mermaid + two dolphins
  { const [x, z] = [L.plaza.x - ox, L.plaza.z - oz]; const y = L.plaza.y;
    G.add(SM.stone(), new THREE.CylinderGeometry(12, 12, 0.25, 32), { p: [x, y + 0.02, z], paint: (xx, yy, zz) => (Math.floor(Math.hypot(xx, zz) / 2) % 2 ? new THREE.Color(SM.SEA.marble) : new THREE.Color(0xc8bea8)) });
    SM.mermaidStatue(G, x, y + 0.2, z, a1 + PI);
    for (const sd of [-1, 1]) SM.dolphinStatue(G, x + px * sd * 6.5, y + 0.2, z + pz * sd * 6.5, a1 + PI + sd * 0.5, 1.1); }
  // ================================================================ temple + amphitheatre
  SM.templeFront(G, L.temple.x - ox, L.temple.y, L.temple.z - oz, L.temple.yaw);
  { const am = L.amph; const ay = am.y; SM.amphitheatre(G, am.x - ox, ay, am.z - oz, am.yaw, 5); }
  // ================================================================ islet: broken tower + diving pier
  { const tw = L.tower; SM.brokenTower(G, tw.x - ox, tw.y - 0.2, tw.z - oz, a1); }
  const pier = { yaw: L.pier.yaw }; const wood = vcMat(0.85), lampG = glowMat('pierLamp', 0.6, 2.8); registerNight(game, lampG);
  { const [sx, sz] = [L.pier.x - ox, L.pier.z - oz]; const deckY = Math.max(L.pier.y, 1.2) + 0.22; const len = 14; const yaw = pier.yaw;
    G.push(sx, deckY, sz, yaw);
    for (let i = 0; i < len / 0.5; i++) G.box(wood, 2.4, 0.16, 0.44, 0, 0, i * 0.5 + 0.25, { color: i % 2 ? 0xa8763e : 0x96683a });
    for (let i = 0; i <= 3; i++) for (const sd of [-1, 1]) { const zz = i * (len / 3); G.cyl(wood, 0.13, 0.15, 9, sd * 1.1, -4.5, Math.min(len - 0.2, zz), { color: 0x6b4a2a, seg: 6 }); }
    for (const sd of [-1, 1]) G.box(wood, 0.1, 0.1, len, sd * 1.15, 0.9, len / 2, { color: 0x8a5a2a });
    for (let i = 0; i <= 4; i++) for (const sd of [-1, 1]) G.box(wood, 0.1, 0.9, 0.1, sd * 1.15, 0.45, i * len / 4, { color: 0x8a5a2a });
    // the diving board: springy plank past the end + a striped post with a lantern
    G.box(wood, 0.8, 0.12, 3.0, 0, 0.2, len + 1.3, { color: 0x3fa0d8 }); G.box(wood, 0.3, 0.3, 0.3, 0, 0.05, len + 0.1, { color: 0x6b4a2a });
    G.cyl(wood, 0.08, 0.08, 2.6, 1.15, 1.3, len - 0.1, { color: 0xffffff, seg: 6, paint: (x, y) => (Math.sin(y * 9) > 0 ? new THREE.Color(0xff5a5a) : new THREE.Color(0xffffff)) });
    G.sph(lampG, 0.22, 1.15, 2.75, len - 0.1, { color: 0xffc36a });
    G.colBox(0, -0.1, len / 2, 2.4, 0.3, len); G.colBox(0, 0.1, len + 1.3, 0.8, 0.3, 3.0); for (const sd of [-1, 1]) G.colBox(sd * 1.2, 0.6, len / 2, 0.15, 1.0, len);
    const tip = G.pt(0, 0.3, len + 2.6); G.pop();
    pier.tip = { x: tip.x + ox, y: tip.y, z: tip.z + oz }; pier.deckY = deckY; }
  // ================================================================ build static meshes
  const gs = G.group(true, true); gs.position.set(ox, 0, oz); isl.meshes.deco.add(gs);
  if (D.groups.size) { const ds = D.group(false, true); ds.position.set(ox, 0, oz); isl.meshes.deco.add(ds); }
  W.colliders.addLocal(G.cols, ox, 0, oz, 0, 'sunken');

  // ================================================================ reef life (instanced): corals, anemones, kelp, brain coral, rubble
  const avoid = [{ x: L.plaza.x, z: L.plaza.z, r: 13 }, { x: L.temple.x, z: L.temple.z, r: 10 }, { x: L.amph.x, z: L.amph.z, r: 18 }];
  const reefOpt = { avoid, minH: -10, maxH: -2.4, minNy: 0.7, keep: false };
  registerNight(game, SM.coralGlow(), SM.anemoneMat());
  scatter(c, SM.branchCoral(4), { ...reefOpt, count: 110, seed: 91, scale: [1.1, 2.4], colors: [0xff7aa8, 0xffa24a, 0xb48cff, 0x5fe0d0, 0xfff07a], name: 'coralB' });
  scatter(c, SM.anemone(2), { ...reefOpt, count: 60, seed: 92, scale: [1.0, 1.8], colors: [0x6af0ff, 0xff7ad8, 0x9aff7a], name: 'anemone' });
  scatter(c, SM.kelp(3), { ...reefOpt, count: 36, seed: 93, scale: [0.8, 1.3], name: 'kelp' });
  scatter(c, SM.brainCoral(), { ...reefOpt, count: 40, seed: 94, scale: [1.0, 2.2], colors: [0xffb07a, 0xd08aff, 0x7ad0ff], name: 'brain' });
  for (const [lm, r0, r1, n] of [[L.plaza, 12.5, 18, 30], [L.temple, 10, 16, 22], [L.amph, 16, 24, 24]]) {
    const f = (x, z) => { const d = Math.hypot(x - lm.x, z - lm.z); return d > r0 && d < r1; };
    scatter(c, SM.branchCoral(7), { ...reefOpt, avoid: null, count: n, seed: 96 + n, cx: lm.x, cz: lm.z, rad: [0, 0.16], filter: f, scale: [1.2, 2.6], colors: [0xff6a9a, 0xffb04a, 0xc08aff, 0x4ae0d0, 0xfff07a, 0xff7a5a], name: 'garden' });
    scatter(c, SM.anemone(5), { ...reefOpt, avoid: null, count: Math.round(n / 2), seed: 97 + n, cx: lm.x, cz: lm.z, rad: [0, 0.16], filter: f, scale: [1.2, 2], colors: [0x6af0ff, 0xff7ad8, 0xffe14a], name: 'garden2' });
  }
  { const rb = new Geo(); rb.add(SM.stone(), new THREE.BoxGeometry(1, 0.6, 0.7), { paint: SM.worn(3, 0.3) }); scatter(c, rb.parts(), { ...reefOpt, count: 50, seed: 95, scale: [0.6, 1.6], tilt: true, sink: 0.15, name: 'rubble' }); }
  // ================================================================ fish schools, light shafts, plankton glow
  for (const [p, n, cols] of [[L.plaza, 18, [0xffd24a, 0x4ac8ff]], [L.amph, 14, [0xff7a5a, 0xffffff]], [L.temple, 16, [0x8fef6a, 0xb48cff, 0x4ac8ff]]]) {
    const f = new FishSchool({ count: n, colors: cols, radius: 7 }); f.group.position.set(p.x, -2.6, p.z); isl.meshes.deco.add(f.group); c.animate(f);
  }
  const shafts = new THREE.Group(); shafts.name = 'lightShafts';
  { const g = []; const sm = SM.shaftMaterial(); for (let i = 0; i < 14; i++) { const a = r() * TAU, d = 20 + r() * 80; const x = ox + Math.sin(a) * d, z = oz + Math.cos(a) * d; const w = 1.6 + r() * 2.2; const pl = new THREE.PlaneGeometry(w, 9, 1, 1).translate(0, -4.5, 0); pl.rotateY(r() * PI).rotateZ(0.12).translate(x, 0, z); g.push(pl); }
    for (const p of g) shafts.add(new THREE.Mesh(p, sm)); }
  const shaftMesh = mergeShafts(shafts); isl.meshes.deco.add(shaftMesh);
  { const pts = []; for (let i = 0; i < 220; i++) { const a = r() * TAU, d = 26 + Math.sqrt(r()) * 100; const x = ox + Math.sin(a) * d, z = oz + Math.cos(a) * d; const h = H(x, z); if (h > -2.5) continue; pts.push({ x, y: h + 0.4 + r() * Math.min(3.5, -h - 1.2), z }); }
    const gp = glowPoints(game, pts, { colors: [0x7ff6ff, 0x9affd8, 0xd8a8ff], size: 0.22, drift: 0.8, twinkle: 1.6, day: 0.35, seed: 41 }); gp.name = 'plankton'; isl.meshes.deco.add(gp); }
  let bubT = 0;
  c.animate({ update: (dt) => { shaftMesh.visible = game.underwater || game.player.state === 'dive'; shaftMesh.material.uniforms.uK.value = 1 - NIGHT.value * 0.95; bubT -= dt; if (bubT <= 0 && shaftMesh.visible) { bubT = 0.6; const a = Math.random() * TAU, d = Math.random() * 10; const p = game.player.pos; _v.set(p.x + Math.sin(a) * d, H(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d) + 0.3, p.z + Math.cos(a) * d); if (_v.y < -1.5) game.particles.bubbles(_v, 2); } } });

  // ================================================================ sunken chests (treasure system, saved in state.opened)
  const chestSpots = [[L.amph.x, L.amph.z, 'sunkenAmph'], [L.temple.x + Math.sin(L.temple.yaw) * 6, L.temple.z + Math.cos(L.temple.yaw) * 6, 'sunkenTemple'], [L.plaza.x + px * 3 + Math.sin(a1) * 4, L.plaza.z + pz * 3 + Math.cos(a1) * 4, 'sunkenPlaza'], [ox + P(a1, 86)[0], oz + P(a1, 86)[1], 'sunkenArch']];
  let chestsAdded = false;
  const addChests = () => { const T = game.sys?.treasure; if (!T || chestsAdded) return; chestsAdded = true;
    chestSpots.forEach(([x, z, id], i) => T.addSunken({ id, x, z, table: 'sunken', gold: i === 0 ? 150 : 60, items: i === 0 ? { pearl: 2 } : null }));
    if (game.state) for (const s of T.sunken) if (s.id.startsWith('sunken')) s.group.visible = !game.state.opened[s.id]; };
  addChests(); c.animate({ update: () => { if (!chestsAdded) addChests(); } });

  // ================================================================ the diving board: jump and dive straight down
  let diving = 0;
  W.addInteract({ id: 'sunkenDive', x: pier.tip.x - Math.sin(pier.yaw) * 1.2, y: pier.tip.y, z: pier.tip.z - Math.cos(pier.yaw) * 1.2, r: 1.6, label: 'شیرجه بزن! 🤿', icon: '🤿', use: () => {
    const p = game.player; if (p.state !== 'ground') return;
    p.heading = pier.yaw; p.vel.set(Math.sin(pier.yaw) * 5, Math.cos(pier.yaw) * 5); p.vy = 8.5; p.onGround = false; p.state = 'air'; p.fallStart = p.pos.y; p.char.play('jump', true);
    sfx(game, 'boing', p.pos, 0.6); diving = 3;
    const st = S(); if (!st.dove) { st.dove = Date.now(); game.say('قار! شیرجه‌ی قهرمانی! زیر آب رو نگاه کن! 🐠', 4); }
  } });
  c.animate({ update: (dt) => {
    if (diving <= 0) return; diving -= dt; const p = game.player;
    if (p.state === 'air') { p.vel.set(Math.sin(pier.yaw) * 4, Math.cos(pier.yaw) * 4); }
    if (p.state === 'swim') { p.state = 'dive'; p.swimDepth = 0; p.wantSurface = false; game.onDive?.(true); sfx(game, 'bigSplash', p.pos); sfx(game, 'dive', p.pos, 0.7); game.particles.splash(_v.set(p.pos.x, 0, p.pos.z), 1.4); diving = 0; }
  } });
  void SM.eye;
}
const _v = new THREE.Vector3();
function mergeShafts(group) {
  const geos = group.children.map((m) => m.geometry); const mat = group.children[0].material;
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2); const idx = []; let o = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o * 3); uv.set(g.attributes.uv.array, o * 2); for (const i of g.index.array) idx.push(i + o); o += g.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 4; m.visible = false; return m;
}
