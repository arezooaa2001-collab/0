// Region content generators (per chunk). Superblock-wide features are built from the centre chunk.
import * as THREE from 'three';
import { G } from './ctx.js';
import { REG, CHUNK, SB, SBS, CORRIDOR, ROAD_HALF, vSeg, hSeg, roadDist, roadH, terrainH, localCoords, WL, TOUR_R, sbCenter } from './world.js';
import { heightAt, normalAt } from './terrain.js';
import { addCollider } from './physics.js';
import { mat, boxUV, gableRoof, jitterColor } from './geo.js';
import { tower, apartment, house, solid, frame, lbox, shopSign } from './buildings.js';
import { bench } from './roads.js';
import { SP, rockGeo } from './nature.js';
import { pick, range, mulberry32, noise2, smoothstep, clamp } from './noise.js';
import * as F from './features.js';

const mod = (a, n) => ((a % n) + n) % n;
export function isCenterChunk(ch) { return mod(ch.ci, SB) === 1 && mod(ch.cj, SB) === 1; }

export function lotBounds(ch) {
  const x0 = ch.ci * CHUNK, z0 = ch.cj * CHUNK;
  return {
    x0: x0 + (vSeg(ch.ci, ch.cj) ? CORRIDOR : 1), x1: x0 + CHUNK - (vSeg(ch.ci + 1, ch.cj) ? CORRIDOR : 1),
    z0: z0 + (hSeg(ch.ci, ch.cj) ? CORRIDOR : 1), z1: z0 + CHUNK - (hSeg(ch.ci, ch.cj + 1) ? CORRIDOR : 1),
  };
}
function inBuildings(ch, x, z, m = 1) {
  for (const b of ch.buildings) if (x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m) return true;
  return false;
}
function inChunk(ch, x, z) { return x >= ch.ci * CHUNK && x < ch.ci * CHUNK + CHUNK && z >= ch.cj * CHUNK && z < ch.cj * CHUNK + CHUNK; }
export function addTree(ctx, x, z, proto, s = 1, opts = {}) {
  const ch = ctx.ch;
  if (!inChunk(ch, x, z)) return false;
  if (!opts.anywhere) {
    // conifers have wide low skirts: keep them further from the road so they don't hang over the pavement
    if (roadDist(x, z) < CORRIDOR + (proto === SP.pine || proto === SP.snowpine ? 4.5 : 1.5)) return false;
    if (inBuildings(ch, x, z, 1.2)) return false;
    if (ch.excl && ch.excl(x, z)) return false;
  }
  const y = heightAt(x, z);
  if (y < WL + 0.3 && !opts.wet) return false;
  const r = ctx.r;
  ch.trees.push({ x, y: y + (opts.y || 0), z, rot: r() * Math.PI * 2, s: s * (0.8 + r() * 0.45), proto, v: Math.floor(r() * 2) });
  if (proto !== SP.bush) addCollider({ k: 'cyl', x, z, r: 0.35 * s, y0: y - 1, y1: y + 6, walk: false }, ch.key);
  return true;
}
function scatterTrees(ctx, n, protoFn, opts = {}) {
  const { ch, r } = ctx; const b = opts.bounds || lotBounds(ch);
  for (let i = 0; i < n; i++) {
    const x = range(r, b.x0, b.x1), z = range(r, b.z0, b.z1);
    if (opts.mask && !opts.mask(x, z)) continue;
    const p = protoFn(x, z); if (p < 0) continue;
    addTree(ctx, x, z, p, opts.scale || 1, opts);
  }
}
export function rock(ctx, x, z, s, color = 0x7a7570, key = 'stone') {
  const y = heightAt(x, z); const r = ctx.r;
  ctx.bs.add(key, rockGeo(Math.floor(r() * 4)), mat(x, y + s * 0.15, z, r() * 6, s, s, s), jitterColor(color, r, 0.08));
  if (s > 0.6) addCollider({ k: 'cyl', x, z, r: s * 0.85, y0: y - 1, y1: y + s * 0.75, walk: true }, ctx.ch.key);
}
function scatterRocks(ctx, n, sMin, sMax, color, mask) {
  const { ch, r } = ctx; const b = lotBounds(ch);
  for (let i = 0; i < n; i++) {
    const x = range(r, b.x0, b.x1), z = range(r, b.z0, b.z1);
    if (mask && !mask(x, z)) continue;
    if (inBuildings(ch, x, z, 1) || roadDist(x, z) < CORRIDOR + 1) continue;
    rock(ctx, x, z, range(r, sMin, sMax), color);
  }
}
function grassZone(ch, x0, z0, x1, z1, y) { ch.grassZones.push({ x0, z0, x1, z1, y }); }
function lc(ch, x, z) { return localCoords(x, z); }
export function parked(ch, x, z, rot, type) { ch.spawns.parked.push({ x, z, rot, type }); }
function animal(ch, x, z, kind, n = 1) { ch.spawns.animals.push({ x, z, kind, n }); }
function area(ch, b, kind, count) { ch.spawns.areas.push({ ...b, kind, count }); }

// ===== URBAN =====
function genDowntown(ctx, neon = false) {
  const { ch, r } = ctx; const b = lotBounds(ch);
  const W = b.x1 - b.x0, D = b.z1 - b.z0;
  const depth = neon ? 18 : 22;
  ctx.y = heightAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  const sides = [
    { along: 'x', a0: b.x0, a1: b.x1, at: b.z0 + depth / 2 + 1, rot: Math.PI },
    { along: 'x', a0: b.x0, a1: b.x1, at: b.z1 - depth / 2 - 1, rot: 0 },
    { along: 'z', a0: b.z0 + depth + 3, a1: b.z1 - depth - 3, at: b.x0 + depth / 2 + 1, rot: -Math.PI / 2 },
    { along: 'z', a0: b.z0 + depth + 3, a1: b.z1 - depth - 3, at: b.x1 - depth / 2 - 1, rot: Math.PI / 2 },
  ];
  for (const s of sides) {
    let a = s.a0 + 1;
    while (s.a1 - a > 12) {
      let w = Math.min(s.a1 - a - 1, range(r, 16, 30));
      if (s.a1 - a - w < 12) w = s.a1 - a - 1;
      const c = a + w / 2;
      const x = s.along === 'x' ? c : s.at, z = s.along === 'x' ? s.at : c;
      ctx.y = heightAt(x, z);
      const kind = r();
      const floors = neon ? Math.floor(range(r, 5, 18)) : Math.floor(kind < 0.55 ? range(r, 10, 34) : range(r, 4, 9));
      if (kind < 0.55 || neon) tower(ctx, x, z, w - 1.5, depth, floors, s.rot, neon ? pick(r, [0, 2, 4]) : pick(r, [0, 0, 1, 2, 4]));
      else apartment(ctx, x, z, w - 1.5, depth, floors, s.rot);
      if (neon) F.neonStrips(ctx, x, z, w - 1.5, depth, floors * 3.5 + 4, s.rot);
      a += w + 0.5;
    }
  }
  // courtyard: plaza or parking
  const cx0 = b.x0 + depth + 4, cx1 = b.x1 - depth - 4, cz0 = b.z0 + depth + 4, cz1 = b.z1 - depth - 4;
  const cx = (cx0 + cx1) / 2, cz = (cz0 + cz1) / 2; ctx.y = heightAt(cx, cz);
  if (cx1 - cx0 < 10 || cz1 - cz0 < 10) return;
  if (r() < 0.55 || neon) {
    const g = new THREE.PlaneGeometry(cx1 - cx0, cz1 - cz0); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (cx1 - cx0) / 2, uv.getY(i) * (cz1 - cz0) / 2);
    ctx.bs.add('walk', g, mat(cx, ctx.y + 0.04, cz), neon ? 0x8a80a0 : 0xd8d0c4);
    F.fountain(ctx, cx, cz, neon);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const tx = cx + sx * (cx1 - cx0) * 0.32, tz = cz + sz * (cz1 - cz0) * 0.32;
      lbox(ctx, frame(tx, ctx.y, tz, 0), 'stone', 0, 0.22, 0, 4.4, 0.44, 4.4, 0x9a948c, { col: true });
      const gp = new THREE.PlaneGeometry(4, 4); gp.rotateX(-Math.PI / 2);
      ctx.bs.add('grassPatch', gp, mat(tx, ctx.y + 0.45, tz), 0x4a7a2a);
      grassZone(ch, tx - 2, tz - 2, tx + 2, tz + 2, ctx.y + 0.44);
      addTree(ctx, tx, tz, pick(r, [SP.oak, SP.cherry, SP.birch]), 0.9, { anywhere: true, y: 0.44 });
      bench(ctx.bs, tx + sx * -3.3, ctx.y + 0.04, tz, sx > 0 ? -Math.PI / 2 : Math.PI / 2, ch);
    }
    area(ch, { x0: cx0, z0: cz0, x1: cx1, z1: cz1 }, 'plaza', neon ? 6 : 4);
  } else {
    const g = new THREE.PlaneGeometry(cx1 - cx0, cz1 - cz0); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (cx1 - cx0) / 6, uv.getY(i) * (cz1 - cz0) / 6);
    ctx.bs.add('asphalt', g, mat(cx, ctx.y + 0.05, cz), 0xffffff);
    for (let x = cx0 + 3; x < cx1 - 3; x += 3) {
      for (const zz of [cz0 + 3, cz1 - 3]) {
        const lg = new THREE.PlaneGeometry(0.12, 5); lg.rotateX(-Math.PI / 2);
        ctx.bs.add('marking', lg, mat(x - 1.5, ctx.y + 0.07, zz), 0xffffff);
        if (r() < 0.55) parked(ch, x, zz, zz < cz ? 0 : Math.PI, null);
      }
    }
  }
}

function genSuburb(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch);
  const sides = [
    { along: 'x', a0: b.x0, a1: b.x1, at: b.z0, dir: 1, rot: Math.PI },
    { along: 'x', a0: b.x0, a1: b.x1, at: b.z1, dir: -1, rot: 0 },
  ];
  for (const s of sides) {
    let a = s.a0 + 2;
    while (s.a1 - a > 16) {
      const lotW = range(r, 17, 22);
      const w = range(r, 9, 12), d = range(r, 8, 10);
      const c = a + lotW / 2;
      const setback = 7;
      const zc = s.at + s.dir * (setback + d / 2);
      ctx.y = heightAt(c, zc);
      house(ctx, c - 2, zc, w, d, s.rot);
      // front lawn
      const lz0 = Math.min(s.at, s.at + s.dir * setback), lz1 = Math.max(s.at, s.at + s.dir * setback);
      grassZone(ch, a, lz0 + 0.5, a + lotW - 5, lz1 - 0.5);
      // driveway + parked car
      const dx = c + w / 2 + 0.8;
      const dg = new THREE.PlaneGeometry(3.4, setback + d); dg.rotateX(-Math.PI / 2);
      ctx.bs.add('asphalt', dg, mat(dx, ctx.y + 0.04, s.at + s.dir * (setback + d) / 2), 0xa0a0a0);
      if (r() < 0.7) parked(ch, dx, s.at + s.dir * (setback * 0.6 + 2.6), s.rot === 0 ? Math.PI : 0, null);
      // fence between lots + mailbox
      const fx = a + lotW - 0.3;
      F.fence(ctx, fx, s.at + s.dir * 1.0, fx, s.at + s.dir * 26, 0xf4f4f4);
      const mbz = s.at + s.dir * 1.0;
      lbox(ctx, frame(dx - 2.2, heightAt(dx - 2.2, mbz), mbz, 0), 'paint', 0, 0.55, 0, 0.08, 1.1, 0.08, 0x5a4a3a);
      lbox(ctx, frame(dx - 2.2, heightAt(dx - 2.2, mbz), mbz, 0), 'paint', 0, 1.15, 0, 0.3, 0.25, 0.45, pick(r, [0x2a4a8a, 0xc03030, 0x2a2a2a]));
      // yard tree / bushes
      addTree(ctx, a + 3, s.at + s.dir * 3.5, pick(r, [SP.oak, SP.cherry, SP.birch, SP.autumn]), 0.85);
      for (let k = 0; k < 3; k++) addTree(ctx, c - 2 - w / 2 + 1 + k * (w - 2) / 2, s.at + s.dir * (setback - 0.9), SP.bush, 0.8);
      // backyard pool sometimes
      if (r() < 0.3) F.pool(ctx, c - 2, s.at + s.dir * (setback + d + 7), 5, 3.4);
      a += lotW;
    }
  }
  // central green with playground
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  grassZone(ch, b.x0 + 4, cz - 14, b.x1 - 4, cz + 14);
  ctx.y = heightAt(cx, cz);
  F.playground(ctx, cx, cz);
  area(ch, { x0: cx - 20, z0: cz - 10, x1: cx + 20, z1: cz + 10 }, 'park', 5);
  for (let k = 0; k < 6; k++) addTree(ctx, range(r, b.x0 + 5, b.x1 - 5), range(r, cz - 12, cz + 12), pick(r, [SP.oak, SP.birch, SP.autumn]));
}

function genBazaar(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch);
  const center = isCenterChunk(ch);
  const sides = [
    { along: 'x', a0: b.x0, a1: b.x1, at: b.z0 + 8, rot: Math.PI }, { along: 'x', a0: b.x0, a1: b.x1, at: b.z1 - 8, rot: 0 },
    { along: 'z', a0: b.z0 + 18, a1: b.z1 - 18, at: b.x0 + 8, rot: -Math.PI / 2 }, { along: 'z', a0: b.z0 + 18, a1: b.z1 - 18, at: b.x1 - 8, rot: Math.PI / 2 },
  ];
  for (const s of sides) {
    let a = s.a0 + 1;
    while (s.a1 - a > 10) {
      const w = Math.min(s.a1 - a - 1, range(r, 10, 16)); const c = a + w / 2;
      const x = s.along === 'x' ? c : s.at, z = s.along === 'x' ? s.at : c;
      ctx.y = heightAt(x, z);
      F.persianBuilding(ctx, x, z, w - 1, 14, s.rot);
      a += w + 0.4;
    }
  }
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; ctx.y = heightAt(cx, cz);
  const g = new THREE.PlaneGeometry(b.x1 - b.x0 - 34, b.z1 - b.z0 - 34); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 30, uv.getY(i) * 30);
  ctx.bs.add('walk', g, mat(cx, ctx.y + 0.04, cz), 0xe8c8a0);
  if (center) F.grandDome(ctx, cx, cz);
  else {
    F.persianPool(ctx, cx, cz);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; F.stall(ctx, cx + Math.cos(a) * 22, cz + Math.sin(a) * 22, -a + Math.PI / 2); }
  }
  area(ch, { x0: cx - 28, z0: cz - 28, x1: cx + 28, z1: cz + 28 }, 'plaza', 7);
}

// ===== NATURE =====
function genForest(ctx) {
  const { ch, r } = ctx; const c = lc(ch, ch.ci * CHUNK + 60, ch.cj * CHUNK + 60);
  const trailR = TOUR_R[REG.FOREST];
  ch.excl = (x, z) => { const l = lc(ch, x, z); return Math.abs(Math.hypot(l.lx, l.lz) - trailR) < 6 || Math.hypot(l.lx, l.lz + trailR) < 14; };
  scatterTrees(ctx, 300, (x, z) => { const n = noise2(x * 0.01, z * 0.01); const k = r(); return k < 0.12 ? SP.bush : n > 0.25 ? (k < 0.7 ? SP.pine : SP.birch) : n < -0.3 ? (k < 0.6 ? SP.autumn : SP.oak) : (k < 0.6 ? SP.oak : k < 0.8 ? SP.birch : SP.pine); });
  scatterRocks(ctx, 18, 0.4, 2.2, 0x7a7470);
  for (let k = 0; k < 6; k++) { const b = lotBounds(ch); F.log(ctx, range(r, b.x0, b.x1), range(r, b.z0, b.z1), r() * 6); }
  for (let k = 0; k < 14; k++) { const b = lotBounds(ch); F.mushroom(ctx, range(r, b.x0, b.x1), range(r, b.z0, b.z1)); }
  const kinds = ['lion', 'tiger', 'deer', 'rabbit', 'bear', 'wolf', 'fox', 'elephant', 'zebra', 'giraffe', 'boar', 'squirrel'];
  for (let k = 0; k < 3; k++) { const b = lotBounds(ch); animal(ch, range(r, b.x0 + 10, b.x1 - 10), range(r, b.z0 + 10, b.z1 - 10), pick(r, kinds), k === 0 ? 2 : 1); }
  if (isCenterChunk(ch)) {
    const [sx, sz] = sbCenter(c.I, c.J);
    F.tourStation(ctx, sx, sz - trailR, 'forest');
    F.trailRibbon(ctx, sx, sz, trailR);
    F.campfire(ctx, sx + 30, sz + 20);
    animal(ch, sx + 40, sz - 40, 'lion', 3); animal(ch, sx - 50, sz + 30, 'tiger', 2); animal(ch, sx - 30, sz - 50, 'elephant', 2);
  } else F.trailRibbon(ctx, ...sbCenter(c.I, c.J), trailR);
}

function genMountain(ctx) {
  const { ch, r } = ctx; const c = lc(ch, ch.ci * CHUNK + 60, ch.cj * CHUNK + 60);
  const [sx, sz] = sbCenter(c.I, c.J);
  const trailR = TOUR_R[REG.MOUNTAIN];
  ch.excl = (x, z) => { const l = lc(ch, x, z); return Math.abs(Math.hypot(l.lx, l.lz) - trailR) < 6 || Math.hypot(l.lx, l.lz + 160) < 22 || (Math.abs(l.lx + 14) < 4 && l.lz > -160 && l.lz < -10); };
  scatterTrees(ctx, 170, (x, z) => { const h = heightAt(x, z); if (h > 75) return -1; const n = normalAt(x, z); if (n.y < 0.75) return -1; return r() < 0.75 ? SP.pine : SP.birch; });
  scatterRocks(ctx, 40, 0.5, 3.2, 0x8a847c);
  F.trailRibbon(ctx, sx, sz, trailR);
  if (isCenterChunk(ch)) {
    F.summit(ctx, sx, sz);
    F.gearHut(ctx, sx + 12, sz - 166);
    F.tourStation(ctx, sx - 6, sz - trailR, 'mountain');
    F.cableCar(ctx, sx - 14, sz - 160, sx - 6, sz - 14);
    animal(ch, sx + 60, sz - 90, 'goat', 3); animal(ch, sx - 80, sz + 60, 'bear', 1);
  }
  animal(ch, ch.ci * CHUNK + 60, ch.cj * CHUNK + 60, 'deer', 1);
}

function genBeach(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch);
  for (let i = 0; i < 26; i++) {
    const x = range(r, b.x0, b.x1), z = range(r, b.z0, b.z1); const l = lc(ch, x, z); const h = heightAt(x, z);
    if (l.lz > 70) addTree(ctx, x, z, r() < 0.5 ? SP.palm : SP.oak);
    else if (h > 1.4 && l.lz > 30) addTree(ctx, x, z, SP.palm, 1.1);
  }
  // umbrellas, towels, chairs on sand
  for (let i = 0; i < 16; i++) {
    const x = range(r, b.x0 + 4, b.x1 - 4), z = range(r, b.z0, b.z1); const l = lc(ch, x, z); const h = heightAt(x, z);
    if (l.lz < 18 || l.lz > 64 || h < 0.6) continue;
    F.umbrella(ctx, x, z, r);
  }
  const c = lc(ch, b.x0, b.z0);
  if (isCenterChunk(ch)) {
    const [sx, sz] = sbCenter(c.I, c.J);
    F.pier(ctx, sx + 40, sz + 22, 80);
    F.lifeguard(ctx, sx - 30, sz + 30);
    F.volleyball(ctx, sx - 70, sz + 45);
    F.kiosk(ctx, sx + 10, sz + 62, 'بستنی');
    F.boatDock(ctx, sx - 10, sz + 10);
    F.sandcastle(ctx, sx - 12, sz + 36, 1.0); F.sandcastle(ctx, sx + 22, sz + 40, 0.8);
  }
  area(ch, b, 'beach', 9);
}

function genLake(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch);
  scatterTrees(ctx, 70, () => (r() < 0.2 ? SP.bush : pick(r, [SP.oak, SP.birch, SP.pine, SP.autumn])), { mask: (x, z) => heightAt(x, z) > 1.5 });
  scatterRocks(ctx, 10, 0.4, 1.5, 0x8a8580, (x, z) => heightAt(x, z) > 0.5 && heightAt(x, z) < 2);
  const c = lc(ch, b.x0, b.z0);
  if (isCenterChunk(ch)) {
    const [sx, sz] = sbCenter(c.I, c.J);
    F.gazebo(ctx, sx, sz);
    F.pier(ctx, sx, sz - 112, 22, Math.PI);
    F.boatDock(ctx, sx + 6, sz - 98);
    for (let k = 0; k < 4; k++) F.picnicTable(ctx, sx - 20 + k * 12, sz - 128);
    animal(ch, sx + 30, sz + 20, 'duck', 6);
  }
  area(ch, b, 'lake', 3);
  animal(ch, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 'deer', 1);
}

function genDesert(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch);
  for (let i = 0; i < 40; i++) { const x = range(r, b.x0, b.x1), z = range(r, b.z0, b.z1); addTree(ctx, x, z, SP.cactus, range(r, 0.7, 1.3)); }
  scatterRocks(ctx, 20, 0.6, 3.5, 0xb07a50);
  if (r() < 0.6) F.mesa(ctx, range(r, b.x0 + 20, b.x1 - 20), range(r, b.z0 + 20, b.z1 - 20), r);
  const c = lc(ch, b.x0, b.z0);
  if (isCenterChunk(ch)) {
    const [sx, sz] = sbCenter(c.I, c.J);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; addTree(ctx, sx + Math.cos(a) * 22, sz + Math.sin(a) * 22, SP.palm, 1.1, { anywhere: true }); }
    F.pyramid(ctx, sx + 70, sz + 70, 46);
    F.bedouinTent(ctx, sx - 35, sz + 10); F.bedouinTent(ctx, sx - 30, sz - 18);
    animal(ch, sx - 40, sz - 40, 'camel', 4);
  }
  animal(ch, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 'camel', 1);
}

function genSnow(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch);
  scatterTrees(ctx, 140, () => (r() < 0.85 ? SP.snowpine : SP.dead), { mask: (x, z) => heightAt(x, z) > 1 });
  scatterRocks(ctx, 12, 0.5, 2, 0xdfe6ee);
  for (let k = 0; k < 3; k++) F.snowman(ctx, range(r, b.x0 + 5, b.x1 - 5), range(r, b.z0 + 5, b.z1 - 5));
  const c = lc(ch, b.x0, b.z0);
  if (isCenterChunk(ch)) {
    const [sx, sz] = sbCenter(c.I, c.J);
    F.iceLake(ctx, sx + 55, sz + 45, 52);
    F.logCabin(ctx, sx - 40, sz - 30);
    animal(ch, sx + 55, sz + 45, 'penguin', 6); animal(ch, sx - 60, sz + 60, 'polarbear', 2);
  }
  animal(ch, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 'wolf', 1);
}

function genPark(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch);
  const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  F.pathRibbon(ctx, sx - 170, sz, sx + 170, sz, 3.2); F.pathRibbon(ctx, sx, sz - 170, sx, sz + 170, 3.2);
  F.pathRing(ctx, sx, sz, 90, 2.6);
  ch.excl = (x, z) => Math.abs(x - sx) < 4 || Math.abs(z - sz) < 4 || Math.abs(Math.hypot(x - sx, z - sz) - 90) < 3.5 || Math.hypot(x - sx - 45, z - sz + 35) < 34;
  scatterTrees(ctx, 60, () => pick(r, [SP.oak, SP.oak, SP.cherry, SP.birch, SP.autumn, SP.bush]));
  for (let k = 0; k < 8; k++) { const a = r() * 6.28; const x = sx + Math.cos(a) * 92.5, z = sz + Math.sin(a) * 92.5; if (inChunk(ch, x, z)) bench(ctx.bs, x, heightAt(x, z), z, -a - Math.PI / 2, ch); }
  if (isCenterChunk(ch)) {
    ctx.y = heightAt(sx, sz);
    F.fountain(ctx, sx, sz, false, 1.6);
    F.statue(ctx, sx - 40, sz + 40);
    F.playground(ctx, sx - 45, sz - 45);
    F.kiosk(ctx, sx + 14, sz + 14, 'فلافل');
    F.flowerBed(ctx, sx + 30, sz + 50, 14);
    animal(ch, sx + 45, sz - 35, 'duck', 6);
    animal(ch, sx + 10, sz - 20, 'squirrel', 3);
  }
  area(ch, b, 'park', 7);
}

function genPort(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch);
  const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  // quay edge wall + bollards
  const qz = sz - 29.5;
  if (qz > ch.cj * CHUNK && qz < ch.cj * CHUNK + CHUNK) {
    const x0 = Math.max(b.x0, sx - 150), x1 = Math.min(b.x1, sx + 150);
    if (x1 > x0) {
      lbox(ctx, frame((x0 + x1) / 2, -5, qz, 0), 'stone', 0, 2.5 + 2.6 / 2, 0, x1 - x0, 10.6, 1.2, 0x8a8a86, { col: true });
      for (let x = x0 + 4; x < x1; x += 12) { ctx.bs.add('metal', new THREE.CylinderGeometry(0.22, 0.28, 0.7, 10), mat(x, heightAt(x, qz + 1.5) + 0.35, qz + 1.2), 0x2a2a2a); }
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = range(r, b.x0 + 10, b.x1 - 10), z = range(r, b.z0 + 10, b.z1 - 10); const l = lc(ch, x, z);
    if (l.lz < -18 || inBuildings(ch, x, z, 6)) continue;
    ctx.y = heightAt(x, z);
    if (r() < 0.5) F.containerStack(ctx, x, z, r); else F.warehouse(ctx, x, z, r);
  }
  if (isCenterChunk(ch)) {
    F.crane(ctx, sx - 40, sz - 24); F.crane(ctx, sx + 30, sz - 24);
    F.ship(ctx, sx - 5, sz - 52);
    F.lighthouse(ctx, sx + 150, sz - 160);
  }
  area(ch, b, 'port', 2);
}

function genAirport(ctx) {
  const { ch } = ctx; const b = lotBounds(ch); const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  if (isCenterChunk(ch)) F.airport(ctx, sx, sz);
  ch.excl = () => true;
}
function genFunpark(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch); const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  const g = new THREE.PlaneGeometry(b.x1 - b.x0, b.z1 - b.z0); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 30, uv.getY(i) * 30);
  ctx.bs.add('walk', g, mat((b.x0 + b.x1) / 2, heightAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) + 0.03, (b.z0 + b.z1) / 2), 0xe8d8c8);
  if (isCenterChunk(ch)) F.funpark(ctx, sx, sz);
  else for (let k = 0; k < 5; k++) F.stall(ctx, range(r, b.x0 + 8, b.x1 - 8), range(r, b.z0 + 8, b.z1 - 8), r() * 6);
  scatterTrees(ctx, 10, () => SP.palm, { mask: (x, z) => Math.hypot(x - sx, z - sz) > 110 });
  area(ch, b, 'fun', 8);
}
function genStadium(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch); const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  ch.excl = (x, z) => Math.hypot((x - sx) / 1.3, z - sz) < 95;
  if (isCenterChunk(ch)) F.stadium(ctx, sx, sz);
  scatterTrees(ctx, 25, () => pick(r, [SP.oak, SP.birch]));
  area(ch, b, 'park', 2);
}
function genFarm(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch); const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  if (isCenterChunk(ch)) {
    ctx.y = heightAt(sx, sz);
    F.barn(ctx, sx + 10, sz + 15); F.silo(ctx, sx + 28, sz + 22); F.windmill(ctx, sx - 40, sz + 30);
    ctx.y = heightAt(sx - 15, sz - 20); house(ctx, sx - 15, sz - 20, 10, 9, 0);
    F.fence(ctx, sx - 30, sz + 50, sx + 50, sz + 50, 0x8a6a4a); F.fence(ctx, sx + 50, sz + 50, sx + 50, sz - 10, 0x8a6a4a);
    animal(ch, sx + 25, sz + 35, 'cow', 4); animal(ch, sx - 10, sz + 40, 'sheep', 5); animal(ch, sx + 5, sz + 2, 'chicken', 6);
    F.scarecrow(ctx, sx + 70, sz - 50);
    parked(ch, sx + 2, sz + 6, 0.3, 'tractor');
  }
  for (let k = 0; k < 8; k++) F.hayBale(ctx, range(r, b.x0, b.x1), range(r, b.z0, b.z1), r() * 6);
  scatterTrees(ctx, 14, () => pick(r, [SP.oak, SP.autumn]), { mask: (x, z) => (Math.abs(lc(ch, x, z).lx) % 34) < 3 });
  animal(ch, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 'sheep', 2);
}
function genFlowers(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch); const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  scatterTrees(ctx, 30, () => (r() < 0.7 ? SP.cherry : SP.bush));
  if (isCenterChunk(ch)) { F.gazebo(ctx, sx, sz); F.windmill(ctx, sx + 60, sz - 40); F.greenhouse(ctx, sx - 50, sz + 40); for (let k = 0; k < 4; k++) F.beehive(ctx, sx + 30 + k * 2, sz + 30); }
  animal(ch, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 'butterfly', 10);
  area(ch, b, 'picnic', 3);
}
function genVolcano(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch); const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  scatterTrees(ctx, 25, () => SP.dead, { mask: (x, z) => heightAt(x, z) < 50 });
  scatterRocks(ctx, 30, 0.5, 3, 0x2a2624);
  if (isCenterChunk(ch)) { F.lava(ctx, sx, sz); F.observatory(ctx, sx + 110, sz - 120); }
  for (let k = 0; k < 6; k++) { const x = range(r, b.x0, b.x1), z = range(r, b.z0, b.z1); F.lavaRock(ctx, x, z, r); }
}
function genJungle(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch); const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  ch.excl = (x, z) => Math.hypot(x - sx, z - sz) < 26;
  scatterTrees(ctx, 260, () => { const k = r(); return k < 0.45 ? SP.jungle : k < 0.65 ? SP.palm : SP.bush; });
  for (let k = 0; k < 10; k++) F.vine(ctx, range(r, b.x0, b.x1), range(r, b.z0, b.z1), r);
  if (isCenterChunk(ch)) { ctx.y = heightAt(sx, sz); F.temple(ctx, sx, sz); animal(ch, sx + 30, sz - 30, 'monkey', 4); animal(ch, sx - 30, sz + 30, 'tiger', 1); }
  animal(ch, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 'monkey', 2);
  animal(ch, (b.x0 + b.x1) / 2 + 20, (b.z0 + b.z1) / 2, 'parrot', 4);
}
function genCanyon(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch); const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  scatterTrees(ctx, 40, () => pick(r, [SP.pine, SP.dead, SP.bush]), { mask: (x, z) => heightAt(x, z) > 32 && normalAt(x, z).y > 0.85 });
  scatterRocks(ctx, 25, 0.5, 3, 0xa07050);
  if (isCenterChunk(ch)) { F.waterfall(ctx, sx - 110, sz); F.ropeBridge(ctx, sx + 30, sz - 34, sx + 30, sz + 34); F.rockArch(ctx, sx + 120, sz + 70); }
}
function genRace(ctx) {
  const { ch } = ctx; const b = lotBounds(ch); const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  if (isCenterChunk(ch)) F.raceTrack(ctx, sx, sz);
  ch.excl = () => true;
}
function genWindfarm(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch);
  for (let k = 0; k < 3; k++) { const x = range(r, b.x0 + 15, b.x1 - 15), z = range(r, b.z0 + 15, b.z1 - 15); if (normalAt(x, z).y > 0.9) F.turbine(ctx, x, z, r); }
  scatterTrees(ctx, 12, () => pick(r, [SP.oak, SP.bush]));
  animal(ch, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 'sheep', 4);
}
function genCamp(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch); const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  scatterTrees(ctx, 90, () => pick(r, [SP.pine, SP.pine, SP.oak, SP.birch, SP.bush]), { mask: (x, z) => Math.hypot(x - sx, z - sz) > 40 && heightAt(x, z) > 1.2 });
  if (isCenterChunk(ch)) {
    ctx.y = heightAt(sx, sz);
    F.campfire(ctx, sx, sz, true);
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.3; F.tent(ctx, sx + Math.cos(a) * 16, sz + Math.sin(a) * 16, -a, r); }
    F.caravan(ctx, sx - 30, sz - 8); F.picnicTable(ctx, sx + 22, sz - 20);
    F.pier(ctx, sx + 50, sz + 15, 14, 0);
  }
  area(ch, b, 'camp', 2);
}
function genRuins(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch); const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  scatterTrees(ctx, 18, () => pick(r, [SP.oak, SP.dead, SP.bush]), { mask: (x, z) => Math.hypot(x - sx, z - sz) > 85 });
  scatterRocks(ctx, 16, 0.4, 1.5, 0xcdb38a);
  if (isCenterChunk(ch)) F.ruins(ctx, sx, sz);
  area(ch, b, 'tour', 2);
}
function genStunt(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch); const c = lc(ch, b.x0, b.z0); const [sx, sz] = sbCenter(c.I, c.J);
  const g = new THREE.PlaneGeometry(b.x1 - b.x0, b.z1 - b.z0); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 20, uv.getY(i) * 20);
  ctx.bs.add('asphalt', g, mat((b.x0 + b.x1) / 2, heightAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) + 0.04, (b.z0 + b.z1) / 2), 0xb0a8a0);
  for (let k = 0; k < 2; k++) F.ramp(ctx, range(r, b.x0 + 15, b.x1 - 15), range(r, b.z0 + 15, b.z1 - 15), pick(r, [0, Math.PI / 2, Math.PI, -Math.PI / 2]), range(r, 1.5, 3.5));
  if (isCenterChunk(ch)) { F.ramp(ctx, sx, sz - 30, 0, 5, 14); F.ramp(ctx, sx, sz + 30, Math.PI, 5, 14); F.loopRing(ctx, sx - 50, sz); F.containerStack(ctx, sx, sz, mulberry32(4)); }
}
function genSwamp(ctx) {
  const { ch, r } = ctx; const b = lotBounds(ch);
  scatterTrees(ctx, 70, () => (r() < 0.6 ? SP.dead : SP.bush), { wet: true });
  for (let k = 0; k < 30; k++) { const x = range(r, b.x0, b.x1), z = range(r, b.z0, b.z1); if (heightAt(x, z) < -0.05) F.lilyPad(ctx, x, z, r); }
  F.boardwalk(ctx, b, r);
  animal(ch, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 'frog', 4);
}
function genGeneric(ctx) { scatterTrees(ctx, 30, () => pick(ctx.r, [SP.oak, SP.birch, SP.bush])); }

export function generateRegion(ctx) {
  const t = ctx.ch.type;
  switch (t) {
    case REG.DOWNTOWN: return genDowntown(ctx);
    case REG.NEON: return genDowntown(ctx, true);
    case REG.SUBURB: return genSuburb(ctx);
    case REG.BAZAAR: return genBazaar(ctx);
    case REG.FOREST: return genForest(ctx);
    case REG.MOUNTAIN: return genMountain(ctx);
    case REG.BEACH: return genBeach(ctx);
    case REG.LAKE: return genLake(ctx);
    case REG.DESERT: return genDesert(ctx);
    case REG.SNOW: return genSnow(ctx);
    case REG.PARK: return genPark(ctx);
    case REG.PORT: return genPort(ctx);
    case REG.AIRPORT: return genAirport(ctx);
    case REG.FUNPARK: return genFunpark(ctx);
    case REG.STADIUM: return genStadium(ctx);
    case REG.FARM: return genFarm(ctx);
    case REG.FLOWERS: return genFlowers(ctx);
    case REG.VOLCANO: return genVolcano(ctx);
    case REG.JUNGLE: return genJungle(ctx);
    case REG.CANYON: return genCanyon(ctx);
    case REG.RACE: return genRace(ctx);
    case REG.WINDFARM: return genWindfarm(ctx);
    case REG.CAMP: return genCamp(ctx);
    case REG.RUINS: return genRuins(ctx);
    case REG.STUNT: return genStunt(ctx);
    case REG.SWAMP: return genSwamp(ctx);
    default: return genGeneric(ctx);
  }
}

// city street trees and grass beds around them
export function finishChunk(ctx) {
  const { ch, r } = ctx;
  for (const t of ch.cityTrees) {
    const gp = new THREE.PlaneGeometry(1.8, 1.8); gp.rotateX(-Math.PI / 2);
    ctx.bs.add('grassPatch', gp, mat(t.x, t.y + 0.02, t.z), 0x4a7a2a);
    lbox(ctx, frame(t.x, t.y, t.z, 0), 'stone', 0, 0.06, 0.95, 2.0, 0.14, 0.12, 0x8a8580);
    lbox(ctx, frame(t.x, t.y, t.z, 0), 'stone', 0, 0.06, -0.95, 2.0, 0.14, 0.12, 0x8a8580);
    lbox(ctx, frame(t.x, t.y, t.z, 0), 'stone', 0.95, 0.06, 0, 0.12, 0.14, 1.8, 0x8a8580);
    lbox(ctx, frame(t.x, t.y, t.z, 0), 'stone', -0.95, 0.06, 0, 0.12, 0.14, 1.8, 0x8a8580);
    ch.grassZones.push({ x0: t.x - 0.9, z0: t.z - 0.9, x1: t.x + 0.9, z1: t.z + 0.9, y: t.y });
    ch.trees.push({ x: t.x, y: t.y, z: t.z, rot: r() * 6.28, s: 0.65 + r() * 0.2, proto: pick(r, [SP.oak, SP.birch, SP.cherry, SP.oak]), v: Math.floor(r() * 2) });
    addCollider({ k: 'cyl', x: t.x, z: t.z, r: 0.25, y0: t.y, y1: t.y + 5, walk: false }, ch.key);
  }
  // beacons (blinking red lights on tall buildings)
  if (ch.beacons.length) F.beacons(ctx, ch.beacons);
  if (ch.lights.length) F.lightGlows(ctx, ch.lights);
}
