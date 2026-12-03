// Chunk streaming with time-sliced generation and terrain LOD
import * as THREE from 'three';
import { G } from './ctx.js';
import { CHUNK, chunkType, localCoords } from './world.js';
import { buildTerrain, dropHeightCache } from './terrain.js';
import { buildRoads } from './roads.js';
import { BatchSet } from './geo.js';
import { removeChunk as removeColliders } from './physics.js';
import { removeDoorsOf } from './buildings.js';
import { rngFor } from './noise.js';
import { generateRegion, finishChunk } from './regions.js';

export class Chunk {
  constructor(ci, cj) {
    this.ci = ci; this.cj = cj; this.key = ci + ',' + cj; this.type = chunkType(ci, cj);
    this.group = new THREE.Group(); this.detail = new THREE.Group(); this.group.add(this.detail);
    this.trees = []; this.cityTrees = []; this.lights = []; this.seats = []; this.anims = []; this.ownMats = [];
    this.doorList = []; this.signs = []; this.beacons = []; this.buildings = []; this.interact = [];
    this.spawns = { areas: [], parked: [], animals: [], walkers: [], fixed: [] };
    this.lod = -1; this.terrain = null; this.ready = false; this.waterVols = []; this.grassZones = [];
    this.disposables = [];
  }
}

export class ChunkManager {
  constructor(scene, mats, trees, grass) {
    this.scene = scene; this.mats = mats; this.trees = trees; this.grass = grass;
    this.map = new Map(); this.tasks = []; this.R = 3; this.center = { ci: 1e9, cj: 1e9 };
    this.genCount = 0;
  }
  get(ci, cj) { return this.map.get(ci + ',' + cj); }
  lodFor(d) { return d <= 1.5 ? 0 : d <= 2.6 ? 1 : 2; }

  update(px, pz, budgetMs = 5) {
    const ci = Math.floor(px / CHUNK), cj = Math.floor(pz / CHUNK);
    const fx = px / CHUNK - 0.5, fz = pz / CHUNK - 0.5;
    if (ci !== this.center.ci || cj !== this.center.cj) {
      this.center = { ci, cj };
      const R = this.R;
      const want = [];
      for (let dj = -R - 1; dj <= R + 1; dj++) for (let di = -R - 1; di <= R + 1; di++) {
        const a = ci + di, b = cj + dj; const d = Math.hypot(a - fx, b - fz);
        if (d <= R + 0.6) want.push({ a, b, d });
      }
      want.sort((p, q) => p.d - q.d);
      const keep = new Set(want.map((w) => w.a + ',' + w.b));
      for (const [key, ch] of this.map) {
        const d = Math.hypot(ch.ci - fx, ch.cj - fz);
        if (!keep.has(key) && d > R + 1.4) this.unload(ch);
      }
      this.tasks = this.tasks.filter((t) => this.map.has(t.ch.key) || t.kind === 'gen');
      for (const w of want) {
        let ch = this.map.get(w.a + ',' + w.b);
        const lod = this.lodFor(w.d);
        if (!ch) {
          ch = new Chunk(w.a, w.b); this.map.set(ch.key, ch); this.scene.add(ch.group);
          this.tasks.push({ kind: 'gen', ch, lod, d: w.d, it: null });
        } else if (ch.ready && ch.lod !== lod && !this.tasks.some((t) => t.ch === ch)) {
          this.tasks.push({ kind: 'lod', ch, lod, d: w.d });
        }
      }
      this.tasks.sort((p, q) => p.d - q.d);
    }
    // detail visibility by distance
    for (const ch of this.map.values()) {
      const d = Math.hypot(ch.ci - fx, ch.cj - fz);
      ch.detail.visible = d < 1.7;
    }
    const t0 = performance.now();
    while (this.tasks.length && performance.now() - t0 < budgetMs) {
      const t = this.tasks[0];
      if (!this.map.has(t.ch.key)) { this.tasks.shift(); continue; }
      if (t.kind === 'lod') {
        this.setTerrain(t.ch, t.lod); this.tasks.shift(); continue;
      }
      if (!t.it) t.it = this.generate(t.ch, t.lod);
      const res = t.it.next();
      if (res.done) { this.tasks.shift(); this.genCount++; }
    }
  }
  pending() { return this.tasks.length; }

  setTerrain(ch, lod) {
    if (ch.terrain) { ch.group.remove(ch.terrain); ch.terrain.geometry.dispose(); }
    ch.terrain = buildTerrain(ch.ci, ch.cj, lod, this.mats.terrain);
    ch.group.add(ch.terrain); ch.lod = lod;
  }

  *generate(ch, lod) {
    this.setTerrain(ch, 0); // build full res first (for placement accuracy), downgrade later if far
    yield;
    const bs = new BatchSet(), bsIn = new BatchSet();
    const ctx = { bs, bsIn, ch, r: rngFor(ch.ci, ch.cj, 99), y: 0, mats: this.mats };
    buildRoads(ch, bs);
    yield;
    const steps = generateRegion(ctx);
    if (steps && steps.next) { for (const _ of steps) yield; }
    finishChunk(ctx);
    yield;
    bs.build(this.mats, ch.group);
    bsIn.build(this.mats, ch.detail);
    ch.ready = true;
    this.trees.addChunk(ch);
    for (const a of ch.anims) { a.chunk = ch.key; G.animatedObjs.push(a); }
    for (const it of ch.interact) { it.chunk = ch.key; G.interactables.push(it); }
    for (const z of ch.grassZones) this.grass.zones.push(z);
    if (ch.grassZones.length) this.grass.invalidateArea(ch.ci * CHUNK - 10, ch.cj * CHUNK - 10, ch.ci * CHUNK + CHUNK + 10, ch.cj * CHUNK + CHUNK + 10);
    if (lod !== 0) { yield; this.setTerrain(ch, lod); }
    if (G.onChunkReady) G.onChunkReady(ch);
  }

  unload(ch) {
    this.map.delete(ch.key);
    this.scene.remove(ch.group);
    ch.group.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });
    for (const m of ch.ownMats) m.dispose();
    for (const d of ch.disposables) d.dispose && d.dispose();
    removeColliders(ch.key);
    removeDoorsOf(ch.key);
    dropHeightCache(ch.ci, ch.cj);
    this.trees.removeChunk(ch);
    G.animatedObjs = G.animatedObjs.filter((a) => a.chunk !== ch.key);
    G.interactables = G.interactables.filter((a) => a.chunk !== ch.key);
    if (ch.grassZones.length) this.grass.zones = this.grass.zones.filter((z) => !ch.grassZones.includes(z));
    if (G.onChunkUnload) G.onChunkUnload(ch);
  }

  // buildings near point (for interior detection)
  insideBuilding(x, z) {
    const ch = this.get(Math.floor(x / CHUNK), Math.floor(z / CHUNK)); if (!ch) return null;
    for (const b of ch.buildings) if (b.interior && x > b.interior.x0 && x < b.interior.x1 && z > b.interior.z0 && z < b.interior.z1) return b;
    return null;
  }
}
