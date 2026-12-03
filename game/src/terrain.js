// Terrain chunk meshes with height cache, vertex-colour biomes, skirts
import * as THREE from 'three';
import { CHUNK, REG, terrainH, roadDist, ROAD_HALF, CORRIDOR, localCoords, WL, vWalk, hWalk } from './world.js';
import { noise2, fbm, smoothstep, lerp, clamp } from './noise.js';

const heightCaches = new Map(); // key -> {h:Float32Array, n, step, x0, z0}
export function cacheKey(ci, cj) { return ci + ',' + cj; }

// exact interpolation that matches the rendered triangles (lod0 only)
export function heightAt(x, z) {
  const ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK);
  const c = heightCaches.get(ci * 100003 + cj);
  if (!c) return terrainH(x, z);
  const fx = (x - c.x0) / c.step, fz = (z - c.z0) / c.step;
  let ix = Math.floor(fx), iz = Math.floor(fz);
  if (ix >= c.n - 1) ix = c.n - 2; if (iz >= c.n - 1) iz = c.n - 2;
  const tx = fx - ix, tz = fz - iz;
  const W = c.n + 2; // grid with border
  const h = c.h;
  const i00 = (iz + 1) * W + (ix + 1);
  const h00 = h[i00], h10 = h[i00 + 1], h01 = h[i00 + W], h11 = h[i00 + W + 1];
  if (tx + tz <= 1) return h00 + (h10 - h00) * tx + (h01 - h00) * tz;
  return h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
}
export function normalAt(x, z, out = new THREE.Vector3()) {
  const e = 1.0;
  const hl = heightAt(x - e, z), hr = heightAt(x + e, z), hd = heightAt(x, z - e), hu = heightAt(x, z + e);
  return out.set(hl - hr, 2 * e, hd - hu).normalize();
}

const GRASS_BY_REGION = {
  [REG.FOREST]: [0.2, 0.36, 0.13], [REG.JUNGLE]: [0.12, 0.38, 0.12], [REG.PARK]: [0.3, 0.55, 0.18], [REG.FLOWERS]: [0.32, 0.58, 0.2],
  [REG.WINDFARM]: [0.42, 0.58, 0.24], [REG.SWAMP]: [0.26, 0.33, 0.16], [REG.STADIUM]: [0.22, 0.52, 0.18], [REG.CAMP]: [0.33, 0.45, 0.2],
  [REG.MOUNTAIN]: [0.3, 0.42, 0.2], [REG.SUBURB]: [0.3, 0.52, 0.2], [REG.RUINS]: [0.55, 0.52, 0.3], [REG.LAKE]: [0.3, 0.5, 0.2],
};
const DEF_GRASS = [0.34, 0.5, 0.2];

const tmpC = [0, 0, 0];
function colorAt(x, z, h, ny, t, lx, lz, out) {
  const rd = roadDist(x, z);
  const n1 = noise2(x * 0.05, z * 0.05), n2 = noise2(x * 0.013 + 9, z * 0.013 - 3);
  let r, g, b;
  const gc = GRASS_BY_REGION[t] || DEF_GRASS;
  // base grass with variation
  r = gc[0] * (1 + n1 * 0.12 + n2 * 0.15); g = gc[1] * (1 + n1 * 0.08 + n2 * 0.1); b = gc[2] * (1 + n2 * 0.1);
  // dry patches
  const dry = smoothstep(0.35, 0.75, n2) * 0.45;
  r = lerp(r, 0.55, dry * 0.6); g = lerp(g, 0.5, dry * 0.4); b = lerp(b, 0.25, dry * 0.4);
  let sand = 0, rock = 0, snow = 0, dirt = 0;
  switch (t) {
    case REG.DESERT: sand = 1; break;
    case REG.SNOW: snow = 1; break;
    case REG.BEACH: sand = 1 - smoothstep(2.6, 3.8, h + (lz < 70 ? 0 : -3)); break;
    case REG.LAKE: case REG.CAMP: case REG.PARK: sand = 1 - smoothstep(0.4, 1.2, h); break;
    case REG.PORT: sand = 1 - smoothstep(0.2, 0.8, h); break;
    case REG.MOUNTAIN: snow = smoothstep(118, 135, h + n1 * 10); break;
    case REG.VOLCANO: dirt = 1; break;
    case REG.CANYON: dirt = smoothstep(25, 34, h) * 0.6; sand = 1 - smoothstep(0.5, 2, h); break;
    case REG.RUINS: dirt = 0.35; break;
    case REG.SWAMP: dirt = 1 - smoothstep(0.1, 0.6, h); break;
    case REG.FARM: {
      const fx = Math.floor((lx + 400) / 34), fz = Math.floor((lz + 400) / 26);
      const k = Math.abs(fx * 7 + fz * 13) % 4;
      const stripe = Math.sin((k % 2 ? lx : lz) * 2.2) * 0.5 + 0.5;
      const cols = [[0.78, 0.66, 0.3], [0.36, 0.55, 0.2], [0.45, 0.33, 0.2], [0.6, 0.62, 0.25]];
      const c = cols[k];
      r = c[0] * (0.88 + stripe * 0.2); g = c[1] * (0.88 + stripe * 0.2); b = c[2] * (0.88 + stripe * 0.2);
      break;
    }
    default: break;
  }
  if (h < WL + 0.4) sand = Math.max(sand, t === REG.SWAMP ? 0 : 1 - smoothstep(WL - 0.2, WL + 0.4, h));
  rock = smoothstep(0.78, 0.6, ny);
  if (t === REG.VOLCANO) { // basalt + ash
    r = 0.2 + n1 * 0.03; g = 0.17 + n1 * 0.03; b = 0.16;
    const lava = smoothstep(60, 85, h) * (1 - smoothstep(0.85, 0.95, ny));
    r = lerp(r, 0.13, lava); g = lerp(g, 0.11, lava); b = lerp(b, 0.1, lava);
  }
  if (sand > 0) {
    const wet = 1 - smoothstep(WL - 0.1, WL + 0.9, h);
    let sr = 0.86 + n1 * 0.04, sg = 0.75 + n1 * 0.04, sb = 0.52 + n1 * 0.03;
    if (t === REG.DESERT) { sr = 0.88 + n2 * 0.05; sg = 0.68 + n2 * 0.05; sb = 0.4; }
    sr = lerp(sr, 0.58, wet); sg = lerp(sg, 0.5, wet); sb = lerp(sb, 0.36, wet);
    r = lerp(r, sr, sand); g = lerp(g, sg, sand); b = lerp(b, sb, sand);
  }
  if (dirt > 0 && t !== REG.VOLCANO) { r = lerp(r, 0.42 + n1 * 0.04, dirt); g = lerp(g, 0.33 + n1 * 0.03, dirt); b = lerp(b, 0.22, dirt); }
  if (t === REG.CANYON) rock = Math.max(rock, smoothstep(2, 6, h) * (1 - smoothstep(30, 36, h)) * 0.9);
  if (rock > 0) {
    let rr = 0.44 + n1 * 0.05, rg = 0.41 + n1 * 0.05, rb = 0.38 + n1 * 0.04;
    if (t === REG.CANYON || t === REG.DESERT) { rr = 0.62 + n1 * 0.06; rg = 0.4 + n1 * 0.04; rb = 0.26; }
    if (t === REG.VOLCANO) { rr = 0.14; rg = 0.12; rb = 0.11; }
    // strata
    const st = Math.sin(h * 1.7 + n1 * 2) * 0.05;
    r = lerp(r, rr + st, rock); g = lerp(g, rg + st, rock); b = lerp(b, rb + st, rock);
  }
  if (snow > 0) { const s = snow * (t === REG.SNOW ? 1 : smoothstep(0.55, 0.75, ny) * 0.6 + 0.4); r = lerp(r, 0.92, s); g = lerp(g, 0.94, s); b = lerp(b, 0.98, s); }
  // shoulders / sidewalks
  if (rd < CORRIDOR + 1.5) {
    const k = 1 - smoothstep(CORRIDOR - 1, CORRIDOR + 1.5, rd);
    r = lerp(r, 0.4, k * 0.6); g = lerp(g, 0.37, k * 0.6); b = lerp(b, 0.32, k * 0.6);
  }
  // tour trail (dirt road)
  if (t === REG.FOREST || t === REG.MOUNTAIN) {
    const R = t === REG.FOREST ? 112 : 150; const d = Math.abs(Math.hypot(lx, lz) - R);
    const k = 1 - smoothstep(2.5, 4.5, d);
    r = lerp(r, 0.47, k); g = lerp(g, 0.38, k); b = lerp(b, 0.27, k);
  }
  // authored in sRGB; vertex colours are linear
  out[0] = Math.pow(clamp(r, 0, 1), 2.2); out[1] = Math.pow(clamp(g, 0, 1), 2.2); out[2] = Math.pow(clamp(b, 0, 1), 2.2);
  return out;
}

export function buildTerrain(ci, cj, lod, material) {
  const step = lod === 0 ? 2 : lod === 1 ? 4 : 8;
  const n = CHUNK / step + 1; const W = n + 2;
  const x0 = ci * CHUNK, z0 = cj * CHUNK;
  const H = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) H[j * W + i] = terrainH(x0 + (i - 1) * step, z0 + (j - 1) * step);
  const c = localCoords(x0 + CHUNK / 2, z0 + CHUNK / 2);
  const skirtN = (n - 1) * 4;
  const total = n * n + (skirtN + 1) * 2;
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3), C = new Float32Array(total * 3);
  const idx = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i; const hi = (j + 1) * W + (i + 1);
    const x = x0 + i * step, z = z0 + j * step, h = H[hi];
    P[k * 3] = x - x0; P[k * 3 + 1] = h; P[k * 3 + 2] = z - z0;
    const nx = H[hi - 1] - H[hi + 1], nz = H[hi - W] - H[hi + W], ny = 2 * step;
    const l = Math.hypot(nx, ny, nz);
    N[k * 3] = nx / l; N[k * 3 + 1] = ny / l; N[k * 3 + 2] = nz / l;
    const lc = localCoords(x, z);
    colorAt(x, z, h, ny / l, lc.t, lc.lx, lc.lz, tmpC);
    C[k * 3] = tmpC[0]; C[k * 3 + 1] = tmpC[1]; C[k * 3 + 2] = tmpC[2];
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
    // tris (00,01,10) & (10,01,11) -> matches heightAt split along tx+tz=1
    idx.push(a, d, b, b, d, e);
  }
  // skirts
  let v = n * n;
  const edge = [];
  for (let i = 0; i < n - 1; i++) edge.push(i);                     // south row z=0
  for (let j = 0; j < n - 1; j++) edge.push(j * n + (n - 1));       // east
  for (let i = n - 1; i > 0; i--) edge.push((n - 1) * n + i);       // north
  for (let j = n - 1; j > 0; j--) edge.push(j * n);                 // west
  edge.push(0);
  const top0 = v;
  for (let e = 0; e < edge.length; e++) {
    const k = edge[e];
    P[v * 3] = P[k * 3]; P[v * 3 + 1] = P[k * 3 + 1]; P[v * 3 + 2] = P[k * 3 + 2];
    N[v * 3] = N[k * 3]; N[v * 3 + 1] = N[k * 3 + 1]; N[v * 3 + 2] = N[k * 3 + 2];
    C[v * 3] = C[k * 3] * 0.8; C[v * 3 + 1] = C[k * 3 + 1] * 0.8; C[v * 3 + 2] = C[k * 3 + 2] * 0.8;
    v++;
  }
  const bot0 = v;
  for (let e = 0; e < edge.length && v < total; e++) {
    const k = edge[e];
    P[v * 3] = P[k * 3]; P[v * 3 + 1] = P[k * 3 + 1] - (lod === 0 ? 1.5 : 4); P[v * 3 + 2] = P[k * 3 + 2];
    N[v * 3] = N[k * 3]; N[v * 3 + 1] = N[k * 3 + 1]; N[v * 3 + 2] = N[k * 3 + 2];
    C[v * 3] = C[k * 3] * 0.6; C[v * 3 + 1] = C[k * 3 + 1] * 0.6; C[v * 3 + 2] = C[k * 3 + 2] * 0.6;
    v++;
  }
  const ne = Math.min(edge.length, (total - top0) / 2);
  for (let e = 0; e < ne - 1; e++) {
    const a = top0 + e, b = top0 + e + 1, c2 = bot0 + e, d = bot0 + e + 1;
    idx.push(a, b, c2, b, d, c2);
  }
  const g = new THREE.BufferGeometry();
  const used = Math.min(v, total);
  g.setAttribute('position', new THREE.BufferAttribute(P.subarray(0, used * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N.subarray(0, used * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(C.subarray(0, used * 3), 3));
  g.setIndex(idx);
  g.computeBoundingSphere(); g.computeBoundingBox();
  const mesh = new THREE.Mesh(g, material);
  mesh.position.set(x0, 0, z0);
  mesh.receiveShadow = true; mesh.castShadow = lod === 0;
  mesh.matrixAutoUpdate = false; mesh.updateMatrix();
  if (lod === 0) heightCaches.set(ci * 100003 + cj, { h: H, n, step, x0, z0 });
  else heightCaches.delete(ci * 100003 + cj);
  return mesh;
}
// ground colour exactly as the terrain mesh computes it (used by the sand-sculpting patch so its edges vanish)
const _tn = new THREE.Vector3();
export function terrainColorAt(x, z, out = [0, 0, 0]) {
  const h = heightAt(x, z); normalAt(x, z, _tn); const lc = localCoords(x, z);
  colorAt(x, z, h, _tn.y, lc.t, lc.lx, lc.lz, out); return out;
}
export function dropHeightCache(ci, cj) { heightCaches.delete(ci * 100003 + cj); }
