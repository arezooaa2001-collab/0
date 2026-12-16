// Island height fields, world height queries, sea depth texture and terrain meshes.
import * as THREE from 'three';
import { Noise, clamp, smoothstep, lerp, rng } from '../core/util.js';
import { groundDetail } from '../core/textures.js';
import { shaderTime } from '../core/materials.js';
import { WORLD_SIZE } from './data.js';
import { REGION_TYPES } from './regions/index.js';

export const SEABED = -30;
const CELL = 200;

const BIOMES = {
  port: { sand: 0xf0dca5, wet: 0xcdb27a, grass: 0x78c04e, grass2: 0x4f9d3a, rock: 0x9a938a, under: 0xd8c48c },
  port2: { sand: 0xf3e0ae, wet: 0xd0b57e, grass: 0x86c552, grass2: 0x5aa640, rock: 0xa09a90, under: 0xdcc890 },
  palm: { sand: 0xfbf2d6, wet: 0xe2d2a6, grass: 0x8fd05a, grass2: 0x62b345, rock: 0xb0aa9e, under: 0xf2e6c2 },
  stack: { sand: 0xe8d6a8, wet: 0xc8b07a, grass: 0x8aa860, grass2: 0x6f9450, rock: 0x938c84, under: 0xd5c38f },
  monkey: { sand: 0xf3e2b0, wet: 0xd5bd85, grass: 0x5fb848, grass2: 0x3d9234, rock: 0x8d877c, under: 0xe0cf9a },
  skull: { sand: 0xe6d9b8, wet: 0xc5b388, grass: 0x8e9e58, grass2: 0x6c7d45, rock: 0xbdb8ad, under: 0xd2c39a },
  jungle: { sand: 0xead39c, wet: 0xc8ad74, grass: 0x3f9e3a, grass2: 0x2a7a2e, rock: 0x7f7a70, under: 0xd4bf88 },
  volcano: { sand: 0x6b5d57, wet: 0x4d4440, grass: 0x6e8a3a, grass2: 0x55702f, rock: 0x4a3f3c, under: 0x5e534e, ash: 0x3a3230 },
  ice: { sand: 0xe9f1f8, wet: 0xc6d6e3, grass: 0xf6faff, grass2: 0xe3eef9, rock: 0x9fb4c6, under: 0xc9d9e6, snow: true },
  crystal: { sand: 0xe7dcc4, wet: 0xc4b79a, grass: 0x4fb89a, grass2: 0x3a9a86, rock: 0x857aa8, under: 0xd2c7ae },
  wreck: { sand: 0xf0e4c0, wet: 0xd0bf92, grass: 0x9bbf62, grass2: 0x7ca24f, rock: 0x8f8a80, under: 0xe6d8ac },
  temple: { sand: 0xf0d9a0, wet: 0xcfb576, grass: 0x79b84a, grass2: 0x5a9a3c, rock: 0xb59f78, under: 0xdcc58c },
  secret: { sand: 0xf6e7b6, wet: 0xd8c38a, grass: 0x58c07a, grass2: 0x3a9e62, rock: 0x7d8aa0, under: 0xe2d29c },
  turtle: { sand: 0xfaf0d0, wet: 0xdccca0, grass: 0x9ad063, grass2: 0x74b54d, rock: 0xa8a294, under: 0xf0e3bd },
  twins: { sand: 0xf5e6bb, wet: 0xd6c290, grass: 0x82c654, grass2: 0x5fa842, rock: 0x9a948a, under: 0xe6d6a6 },
  flower: { sand: 0xf6e8c0, wet: 0xd8c594, grass: 0x8ed45e, grass2: 0x6abb4c, rock: 0xa39d93, under: 0xe8d9ab },
  crescent: { sand: 0xfdf6e0, wet: 0xe5d8b0, grass: 0x96d466, grass2: 0x70b850, rock: 0xb2ac9f, under: 0xf6ecca },
  cactus: { sand: 0xe8bd7a, wet: 0xc99a5c, grass: 0xc9b062, grass2: 0xb39a4e, rock: 0xb5684a, under: 0xdcb57e },
  mushroom: { sand: 0xead7b4, wet: 0xc9b28c, grass: 0x6dbb7c, grass2: 0x9a7bc4, rock: 0x8a8298, under: 0xd9c7a2 },
  shell: { sand: 0xfff3e0, wet: 0xe9d6b8, grass: 0xa6d470, grass2: 0x86bd58, rock: 0xc2b8aa, under: 0xf7e9cf },
  lonely: { sand: 0xfbf1d2, wet: 0xdccc9f, grass: 0x8fcf5c, grass2: 0x70b74a, rock: 0xa8a294, under: 0xf0e3bd },
  whalerock: { sand: 0xd9cfb8, wet: 0xb9ab8e, grass: 0x7e9e6a, grass2: 0x5d8150, rock: 0x6f7c8a, under: 0xc9bea2 },
};

export class Terrain {
  constructor(islands) {
    this.islands = islands;
    this.noise = new Noise(4242);
    this.cells = new Map();
    for (const isl of islands) {
      const r = rng(isl.seed);
      isl.harm = []; for (let k = 2; k <= 6; k++) isl.harm.push({ k, a: (0.16 / k) * (0.5 + r()), p: r() * 6.28 });
      isl.rot = r() * 6.28; isl.elong = (isl.type === 'whalerock') ? 0.45 : (r() - 0.5) * 0.35;
      isl.extent = isl.r * 2.25;
      isl.zones = isl.zones || [];
      isl.paths = isl.paths || [];
      const minX = Math.floor((isl.x - isl.extent) / CELL), maxX = Math.floor((isl.x + isl.extent) / CELL);
      const minZ = Math.floor((isl.z - isl.extent) / CELL), maxZ = Math.floor((isl.z + isl.extent) / CELL);
      for (let cx = minX; cx <= maxX; cx++) for (let cz = minZ; cz <= maxZ; cz++) {
        const k = cx + ',' + cz; if (!this.cells.has(k)) this.cells.set(k, []); this.cells.get(k).push(isl);
      }
    }
  }
  nearbyIslands(x, z) { return this.cells.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || null; }

  // Normalized radial coordinate t (0 center, 1 shoreline) for an island
  radial(isl, x, z) {
    let dx = x - isl.x, dz = z - isl.z;
    const c = Math.cos(isl.rot), s = Math.sin(isl.rot);
    let lx = dx * c - dz * s, lz = dx * s + dz * c;
    lx /= (1 + isl.elong); lz /= (1 - isl.elong * 0.6);
    const d = Math.sqrt(lx * lx + lz * lz); const th = Math.atan2(lz, lx);
    let rr = 1; for (const h of isl.harm) rr += h.a * Math.sin(h.k * th + h.p);
    rr += this.noise.n2(Math.cos(th) * 1.3 + isl.seed, Math.sin(th) * 1.3) * 0.08;
    return { t: d / (isl.r * rr), th, lx, lz };
  }

  baseHeight(isl, x, z) {
    const N = this.noise; const { t, th } = this.radial(isl, x, z);
    const ln = (x - isl.x) / isl.r, lzn = (z - isl.z) / isl.r;
    let y;
    // underwater shelf
    const under = (tt) => { const s = clamp((tt - 1) / 1.2, 0, 1); return 0.25 - (0.25 - SEABED) * Math.pow(s, 1.55) + N.n2(x * 0.02, z * 0.02) * 0.8 * s; };
    const land = (tt, H) => {
      const beach = 0.25 + smoothstep(1.0, 0.8, tt) * 1.3;
      const hill = Math.pow(smoothstep(0.86, 0.12, tt), 1.25);
      const n = N.fbm(ln * 2.2 + isl.seed, lzn * 2.2, 4) * 0.5 + 0.5;
      return beach + (H - 1.5) * hill * (0.55 + 0.6 * n) + N.n2(x * 0.08, z * 0.08) * 0.35 * smoothstep(0.95, 0.7, tt);
    };
    switch (isl.type) {
      case 'volcano': {
        if (t >= 1) { y = under(t); break; }
        const cone = Math.pow(clamp(1 - t / 0.98, 0, 1), 1.35) * isl.h;
        y = Math.max(land(t, 10), cone + N.ridge(ln * 3, lzn * 3, 3) * 6 * smoothstep(0.9, 0.3, t));
        if (t < 0.14) y -= (1 - t / 0.14) * 26; // crater
        break;
      }
      case 'stack': case 'whalerock': {
        if (t >= 1) { y = under(t); break; }
        const pillar = smoothstep(0.98, 0.72, t) * isl.h * (0.85 + 0.15 * N.fbm(ln * 3, lzn * 3, 3));
        y = Math.max(0.4 + smoothstep(1, 0.9, t) * 0.8, pillar);
        break;
      }
      case 'crescent': {
        // ring with a lagoon opening
        const open = Math.cos(th - 0.6);
        const ringIn = 0.52 + (open > 0.72 ? 0.5 : 0);
        if (t >= 1) { y = under(t); break; }
        if (t < ringIn) { y = -3.2 + smoothstep(ringIn - 0.1, ringIn, t) * 3.2 + N.n2(x * 0.05, z * 0.05) * 0.4; break; }
        const tt = 1 - (t - ringIn) / (1 - ringIn) * 0.6; // ridge in middle of ring
        const mid = 1 - Math.abs(((t - ringIn) / (1 - ringIn)) * 2 - 1);
        y = 0.3 + mid * isl.h * 0.6 * (0.6 + 0.4 * N.fbm(ln * 3, lzn * 3, 3)); void tt;
        if (open > 0.72) y = Math.min(y, under(1 + (open - 0.72) * 2) );
        break;
      }
      case 'wreck': {
        // atoll ring with shallow lagoon full of wrecks
        if (t >= 1) { y = under(t); break; }
        if (t < 0.6) { y = -4.5 + N.n2(x * 0.03, z * 0.03) * 1.2; break; }
        const mid = 1 - Math.abs(((t - 0.6) / 0.4) * 2 - 1);
        y = -2 + mid * (isl.h * 0.8) * (0.5 + 0.5 * N.fbm(ln * 4, lzn * 4, 3));
        const gap = Math.cos(th * 3 + 1.0); if (gap > 0.86) y = Math.min(y, -2.5);
        break;
      }
      case 'twins': {
        const ax = isl.x - isl.r * 0.55, bx = isl.x + isl.r * 0.6;
        const ta = Math.hypot(x - ax, z - isl.z + isl.r * 0.2) / (isl.r * 0.55);
        const tb = Math.hypot(x - bx, z - isl.z - isl.r * 0.25) / (isl.r * 0.45);
        const tt = Math.min(ta, tb);
        y = tt >= 1 ? under(1 + (tt - 1) * 0.6) : land(tt, isl.h * (ta < tb ? 1 : 0.7));
        break;
      }
      case 'jungle': {
        if (t >= 1) { y = under(t); break; }
        y = land(t, 16);
        // big mountain with a cliff on the south-east face (waterfall)
        const mx = isl.x - isl.r * 0.18, mz = isl.z - isl.r * 0.12;
        const md = Math.hypot(x - mx, z - mz) / (isl.r * 0.55);
        const ang = Math.atan2(z - mz, x - mx);
        let m = Math.pow(clamp(1 - md, 0, 1), 0.9) * isl.h;
        const cliffSide = smoothstep(0.2, 0.8, Math.cos(ang - 0.85)); // facing +x+z
        const plateau = clamp(1 - md / 0.75, 0, 1);
        m = lerp(m, Math.min(isl.h * 0.78, smoothstep(0.9, 0.62, md) * isl.h * 0.78 + plateau * 4), cliffSide);
        y = Math.max(y, m + N.fbm(ln * 4, lzn * 4, 3) * 2.5 * plateau);
        break;
      }
      case 'temple': {
        if (t >= 1) { y = under(t); break; }
        y = land(t, isl.h * 0.7);
        break;
      }
      case 'ice': {
        if (t >= 1) { y = under(t); break; }
        y = land(t, isl.h) + N.ridge(ln * 2.5, lzn * 2.5, 3) * 7 * smoothstep(0.85, 0.3, t);
        break;
      }
      case 'port': case 'port2': {
        if (t >= 1) { y = under(t); break; }
        y = land(t, isl.h);
        break;
      }
      case 'lonely': {
        y = t >= 1 ? under(t) : 0.25 + smoothstep(1, 0.3, t) * isl.h;
        break;
      }
      default: {
        const R = REGION_TYPES[isl.type];
        if (R && R.shape) { y = R.shape(isl, { t, th, x, z, ln, lzn, N, land, under, smoothstep, clamp, lerp }); break; }
        y = t >= 1 ? under(t) : land(t, isl.h);
      }
    }
    // flatten zones (towns, temples, docks)
    for (const zn of isl.zones) {
      const d = Math.hypot(x - zn.x, z - zn.z);
      if (d < zn.r + (zn.fall || 12)) {
        const w = 1 - smoothstep(zn.r, zn.r + (zn.fall || 12), d);
        if (zn.carve && y < zn.y) continue; // carve zones only cut down (cliffs, gorges)
        y = lerp(y, zn.y, w);
      }
    }
    return y;
  }

  // Pre-compute height grids (call after zones are defined)
  precompute() {
    for (const isl of this.islands) {
      const ext = isl.r * 1.75; // grid covers shore shelf
      const segs = clamp(Math.round((ext * 2) / 3.4), 48, 200);
      const n = segs + 1; const cs = (ext * 2) / segs;
      const h = new Float32Array(n * n);
      const x0 = isl.x - ext, z0 = isl.z - ext;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = this.baseHeight(isl, x0 + i * cs, z0 + j * cs);
      isl.grid = { h, n, segs, cs, x0, z0, ext };
    }
  }
  gridHeight(isl, x, z) {
    const g = isl.grid; const fx = (x - g.x0) / g.cs, fz = (z - g.z0) / g.cs;
    if (fx < 0 || fz < 0 || fx >= g.segs || fz >= g.segs) return null;
    const ix = Math.floor(fx), iz = Math.floor(fz); const u = fx - ix, v = fz - iz; const n = g.n;
    const h00 = g.h[iz * n + ix], h10 = g.h[iz * n + ix + 1], h01 = g.h[(iz + 1) * n + ix], h11 = g.h[(iz + 1) * n + ix + 1];
    if (u + v < 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
    return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }
  heightAt(x, z) {
    const list = this.nearbyIslands(x, z);
    let y = SEABED;
    if (list) for (const isl of list) {
      if (isl.grid) { const g = this.gridHeight(isl, x, z); if (g !== null) { if (g > y) y = g; continue; } }
      const dx = x - isl.x, dz = z - isl.z;
      if (dx * dx + dz * dz < isl.extent * isl.extent) { const b = this.baseHeight(isl, x, z); if (b > y) y = b; }
    }
    return y;
  }
  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 0.8; const hl = this.heightAt(x - e, z), hr = this.heightAt(x + e, z), hd = this.heightAt(x, z - e), hu = this.heightAt(x, z + e);
    return out.set(hl - hr, 2 * e, hd - hu).normalize();
  }
  islandAt(x, z, pad = 1.0) {
    const list = this.nearbyIslands(x, z); if (!list) return null;
    let best = null, bt = 1e9;
    for (const isl of list) { const d = Math.hypot(x - isl.x, z - isl.z) / isl.r; if (d < pad * 2.2 && d < bt) { bt = d; best = isl; } }
    return best;
  }
  nearestIsland(x, z) {
    let best = null, bd = 1e9;
    for (const isl of this.islands) { const d = Math.hypot(x - isl.x, z - isl.z) - isl.r; if (d < bd) { bd = d; best = isl; } }
    return { island: best, dist: bd };
  }

  // Sea-floor height texture for the water shader: value = (h + 30) / 40
  buildDepthTexture(size = 1024) {
    const data = new Uint8Array(size * size * 4);
    const W = WORLD_SIZE * 2; const step = W / size;
    const base = Math.round(((SEABED + 30) / 40) * 255);
    for (let j = 0; j < size; j++) {
      const z = -WORLD_SIZE + (j + 0.5) * step;
      for (let i = 0; i < size; i++) {
        const x = -WORLD_SIZE + (i + 0.5) * step;
        const list = this.nearbyIslands(x, z);
        let v = base;
        if (list) { const h = this.heightAt(x, z); v = Math.round(clamp((h + 30) / 40, 0, 1) * 255); }
        const o = (j * size + i) * 4; data[o] = v; data[o + 1] = v; data[o + 2] = v; data[o + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    this.depthTex = tex; this.depthSize = size;
    return tex;
  }

  biomeOf(isl) { return BIOMES[isl.type] || REGION_TYPES[isl.type]?.biome || BIOMES.palm; }

  // Build a terrain mesh from the island grid. lod 0 = full, 1 = low
  buildMesh(isl, lod = 0) {
    const g = isl.grid; const step = lod === 0 ? 1 : Math.max(2, Math.round(g.segs / 36));
    const segs = Math.floor(g.segs / step); const n = segs + 1;
    const pos = new Float32Array(n * n * 3), colr = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
    const B = this.biomeOf(isl);
    const cSand = new THREE.Color(B.sand), cWet = new THREE.Color(B.wet), cGrass = new THREE.Color(B.grass), cGrass2 = new THREE.Color(B.grass2), cRock = new THREE.Color(B.rock), cUnder = new THREE.Color(B.under);
    const cDeep = new THREE.Color(0x4a7e8c), cSnow = new THREE.Color(0xf7fbff), cAsh = new THREE.Color(B.ash || B.rock), cPath = new THREE.Color(0xc9a46a), cMoss = new THREE.Color(0x5d8c3a);
    const c = new THREE.Color(); const N = this.noise;
    const H = (i, j) => g.h[Math.min(g.segs, j * step) * g.n + Math.min(g.segs, i * step)];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = g.x0 + i * step * g.cs, z = g.z0 + j * step * g.cs; const y = H(i, j);
      const k = j * n + i; pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; uv[k * 2] = x / 6; uv[k * 2 + 1] = z / 6;
      // slope
      const hx = H(Math.min(i + 1, segs), j) - H(Math.max(i - 1, 0), j), hz = H(i, Math.min(j + 1, segs)) - H(i, Math.max(j - 1, 0));
      const slope = Math.sqrt(hx * hx + hz * hz) / (2 * step * g.cs);
      const curv = (H(Math.min(i + 1, segs), j) + H(Math.max(i - 1, 0), j) + H(i, Math.min(j + 1, segs)) + H(i, Math.max(j - 1, 0))) * 0.25 - y;
      const nz = N.fbm(x * 0.03, z * 0.03, 3) * 0.5 + 0.5; const nz2 = N.n2(x * 0.15, z * 0.15) * 0.5 + 0.5;
      if (y < -0.4) {
        c.copy(cUnder).lerp(cDeep, smoothstep(-1, -14, y));
        c.multiplyScalar(0.92 + nz2 * 0.16);
      } else if (y < 0.55) c.copy(cWet).lerp(cSand, smoothstep(-0.4, 0.55, y));
      else {
        const grassAmt = smoothstep(1.2 + nz * 1.2, 2.6 + nz * 1.6, y) * (1 - smoothstep(0.55, 0.95, slope));
        c.copy(cSand).lerp(nz2 > 0.5 ? cGrass : cGrass2, grassAmt);
        if (grassAmt > 0.5) c.lerp(nz > 0.55 ? cGrass2 : cGrass, Math.abs(nz - 0.5) * 1.2);
        const rockAmt = smoothstep(0.55, 1.0, slope) + (isl.type === 'volcano' ? smoothstep(16, 30, y) : 0);
        c.lerp(cRock, clamp(rockAmt, 0, 1));
        if (rockAmt > 0.3 && curv > 0.05 && !B.snow) c.lerp(cMoss, 0.25);
        if (B.snow) { c.lerp(cSnow, smoothstep(2, 6, y) * (1 - smoothstep(0.8, 1.3, slope) * 0.6)); }
        if (isl.type === 'volcano') c.lerp(cAsh, smoothstep(30, 60, y) * 0.7);
        if (isl.type === 'mushroom' && grassAmt > 0.4) c.lerp(new THREE.Color(0x9a7bc4), smoothstep(0.55, 0.8, nz) * 0.6);
        // paths painted by builders
        for (const p of isl.paths) { const d = distToSeg(x, z, p); if (d < p.w) c.lerp(cPath, (1 - d / p.w) * 0.85 * (0.8 + nz2 * 0.2)); }
        c.multiplyScalar(0.9 + nz2 * 0.14);
      }
      // cavity darkening
      c.multiplyScalar(clamp(1 + curv * 0.35, 0.75, 1.1));
      colr[k * 3] = c.r; colr[k * 3 + 1] = c.g; colr[k * 3 + 2] = c.b;
    }
    const idx = new (n * n > 65535 ? Uint32Array : Uint16Array)(segs * segs * 6); let o = 0;
    for (let j = 0; j < segs; j++) for (let i = 0; i < segs; i++) {
      const a = j * n + i, b = a + 1, cc = a + n, d = cc + 1;
      // triangles (00,01,10) and (01,11,10)  -> matches gridHeight
      idx[o++] = a; idx[o++] = cc; idx[o++] = b; idx[o++] = cc; idx[o++] = d; idx[o++] = b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, lod === 0 ? terrainMaterial() : terrainMaterialLow());
    mesh.receiveShadow = lod === 0; mesh.castShadow = false;
    mesh.name = 'terrain:' + isl.id;
    return mesh;
  }
}

function distToSeg(x, z, p) {
  const dx = p.x2 - p.x1, dz = p.z2 - p.z1; const l2 = dx * dx + dz * dz;
  let t = l2 ? ((x - p.x1) * dx + (z - p.z1) * dz) / l2 : 0; t = clamp(t, 0, 1);
  return Math.hypot(x - (p.x1 + dx * t), z - (p.z1 + dz * t));
}

let _tm = null, _tml = null;
// uCaus: shallow-water caustics strength (set per frame from quality fx >= 2 and the sun; 0 = skipped by a uniform branch)
// uDetail: rock strata on steep slopes + broad tint patches in grass (1 on medium and up, set per frame)
export const terrainFx = { uCaus: { value: 0 }, uDetail: { value: 0 } };
export function terrainMaterial() {
  if (_tm) return _tm;
  _tm = new THREE.MeshStandardMaterial({ vertexColors: true, map: groundDetail(), roughness: 0.93, metalness: 0 });
  // wet sand: a darker, glossier band above the waterline that follows the ocean's swash; caustics on the shallow sea floor
  _tm.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shaderTime; sh.uniforms.uCaus = terrainFx.uCaus; sh.uniforms.uDetail = terrainFx.uDetail;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTW; varying float vNY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vTW = (modelMatrix * vec4(transformed, 1.0)).xyz; vNY = normalize(mat3(modelMatrix) * objectNormal).y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uTime, uCaus, uDetail; varying vec3 vTW; varying float vNY;
      float causticF(vec2 p, float t){
        vec2 q = p + vec2(sin(p.y * 1.3 + t), sin(p.x * 1.1 - t * 0.8)) * 0.6;
        float a = sin(q.x * 2.1 + t * 0.7) + sin(q.y * 2.3 - t * 0.6);
        vec2 r = p * 1.7 + vec2(sin(p.y * 0.9 - t * 0.7), sin(p.x * 1.4 + t * 0.6)) * 0.5;
        float b = sin(r.x * 1.9 - t * 0.5) + sin(r.y * 1.6 + t * 0.8);
        return pow(clamp(1.0 - abs(a + b) * 0.45, 0.0, 1.0), 4.0);
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (uDetail > 0.5) {
        float steep = 1.0 - smoothstep(0.5, 0.8, vNY);
        if (steep > 0.01) { // layered rock: wavy strata with warm/cool bands
          float sy = vTW.y * 1.15 + sin(vTW.x * 0.19 + vTW.z * 0.23) * 0.8 + sin((vTW.x - vTW.z) * 0.045) * 2.2;
          float b1 = sin(sy) * 0.5 + 0.5, b2 = sin(sy * 2.9 + 1.7) * 0.5 + 0.5;
          diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(1.1, 1.02, 0.9), vec3(0.86, 0.9, 0.98), b1) * (0.88 + 0.2 * b2), steep);
        }
        float gk = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * 5.0, 0.0, 1.0) * smoothstep(0.6, 0.85, vNY);
        if (gk > 0.01) { // sunny and shady patches in the grass
          float mv = sin(vTW.x * 0.21 + sin(vTW.z * 0.17) * 1.6) * sin(vTW.z * 0.19 + sin(vTW.x * 0.15) * 1.4);
          diffuseColor.rgb *= mix(vec3(1.0), mv > 0.0 ? vec3(1.12, 1.07, 0.8) : vec3(0.86, 0.95, 1.02), abs(mv) * gk * 0.8);
        }
      }
      float wl = 0.1 + 0.3 * (sin(uTime * 0.75 + (vTW.x + vTW.z) * 0.04) * 0.5 + 0.5);
      float wet = (1.0 - smoothstep(wl, wl + 0.3, vTW.y)) * smoothstep(-1.2, -0.3, vTW.y);
      float wsat = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
      wet *= 0.35 + 0.65 * smoothstep(0.05, 0.3, wsat); // wet sand turns deeper and warmer; snow barely changes
      diffuseColor.rgb *= mix(vec3(1.0), diffuseColor.rgb * 0.5 + 0.42, wet);
      // under water the light loses red first, then green: sand turns turquoise, then teal, with depth
      if (vTW.y < 0.0) diffuseColor.rgb *= exp(vec3(0.3, 0.06, 0.045) * vTW.y);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n      roughnessFactor = mix(roughnessFactor, 0.45, wet * 0.75);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (uDetail > 0.5) { // relief up close (medium+): grain & pebbles from the detail texture, wind ripples on dry beaches
        float fd = 1.0 - smoothstep(18.0, 45.0, length(vViewPosition));
        if (fd > 0.0) {
          float e = 1.0 / 512.0; float h0 = texture2D(map, vMapUv).r;
          vec3 gW = vec3(texture2D(map, vMapUv + vec2(e, 0.0)).r - h0, 0.0, texture2D(map, vMapUv + vec2(0.0, e)).r - h0) * 5.0;
          float flt = smoothstep(0.88, 0.97, vNY);
          float sandy = flt * smoothstep(0.35, 0.9, vTW.y) * (1.0 - smoothstep(2.5, 4.5, vTW.y)) * clamp((diffuseColor.r - diffuseColor.b) * 4.0 - 0.2, 0.0, 1.0) * (1.0 - wet);
          if (sandy > 0.01) {
            vec2 rp = vTW.xz + vec2(sin(vTW.z * 0.31), sin(vTW.x * 0.27)) * 1.3;
            float ph = dot(rp, vec2(0.83, 0.55)) * 2.6; float c = cos(ph);
            gW.xz += vec2(0.83, 0.55) * c * (0.5 + 0.5 * c) * 0.32 * sandy;
          }
          normal = normalize(normal - mat3(viewMatrix) * gW * fd);
        }
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (uCaus > 0.001 && vTW.y < 0.1) {
        float dz = -vTW.y; float ck = smoothstep(0.05, 0.7, dz) * (1.0 - smoothstep(2.5, 8.0, dz));
        if (ck > 0.0) totalEmissiveRadiance += diffuseColor.rgb * causticF(vTW.xz * 0.55, uTime * 0.9) * ck * uCaus;
      }`);
  };
  _tm.customProgramCacheKey = () => 'terrainWet';
  return _tm;
}
export function terrainMaterialLow() {
  if (_tml) return _tml;
  _tml = new THREE.MeshLambertMaterial({ vertexColors: true });
  return _tml;
}
