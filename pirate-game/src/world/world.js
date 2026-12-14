// World manager: island terrain meshes with distance LOD, outdoor colliders, interactables, discovery,
// shoreline helpers, surface types and progressive (streamed) island decoration.
import * as THREE from 'three';
import { clamp } from '../core/util.js';
import { Colliders } from '../game/colliders.js';
import { terrainMaterial, terrainMaterialLow } from './terrain.js';
import { REGION_TYPES } from './regions/index.js';

export class World {
  constructor(game) {
    this.game = game; this.terrain = game.terrain; this.islands = this.terrain.islands;
    this.colliders = new Colliders(); this.interactables = []; this.ropes = [];
    this.byId = new Map(this.islands.map((i) => [i.id, i]));
    this.root = new THREE.Group(); this.root.name = 'world'; game.scene.add(this.root);
    this.decorQueue = []; this.decorated = new Set(); this.decorFn = null; this.updaters = [];
    this.stormWall = null;
    const mat = terrainMaterial(), matLow = terrainMaterialLow();
    for (const isl of this.islands) {
      const near = this.terrain.buildMesh(isl, 0); near.material = mat; near.receiveShadow = true; near.castShadow = false;
      const far = this.terrain.buildMesh(isl, 1); far.material = matLow; far.receiveShadow = false;
      const g = new THREE.Group(); g.name = 'island:' + isl.id; g.add(near, far); far.visible = false;
      const deco = new THREE.Group(); deco.name = 'deco:' + isl.id; g.add(deco);
      isl.meshes = { group: g, near, far, deco }; this.root.add(g);
      if (isl.hidden) g.visible = false;
    }
  }
  islandById(id) { return this.byId.get(id); }
  setDecorator(fn) { this.decorFn = fn; }
  // Interactables: { id, x, y, z, r, label, icon, modes:['foot'], enabled()->bool, use() }
  addInteract(o) { const it = { r: 2.2, icon: '✋', modes: ['foot'], enabled: null, ...o }; this.interactables.push(it); return it; }
  removeInteract(it) { const i = this.interactables.indexOf(it); if (i >= 0) this.interactables.splice(i, 1); }
  nearestInteract(pos, mode, list = this.interactables) {
    let best = null, bd = 1e9;
    for (const it of list) {
      if (it.modes && !it.modes.includes(mode)) continue; if (it.enabled && !it.enabled()) continue;
      const dx = it.x - pos.x, dz = it.z - pos.z; const d = dx * dx + dz * dz; const r = it.r;
      if (d < r * r && d < bd && Math.abs((it.y ?? pos.y) - pos.y) < (it.dy ?? 3)) { bd = d; best = it; }
    }
    return best;
  }
  shipObstacle(x, z, r) { return this.colliders.shipBlock(x, z, r); }
  onUpdate(fn) { this.updaters.push(fn); }

  // surface under the player for footstep sounds / dust
  surfaceAt(x, z, y) {
    const isl = this.terrain.islandAt(x, z); if (!isl) return 'sand';
    const R = REGION_TYPES[isl.type]; if (R && R.surface) { const s = R.surface(x, z, y, isl); if (s) return s; }
    if (isl.type === 'ice') return 'snow';
    if (isl.type === 'volcano' || isl.type === 'stack' || isl.type === 'whalerock') return y > 2 ? 'stone' : 'sand';
    for (const p of isl.paths) { if (distSeg(x, z, p) < p.w * 0.8) return 'stone'; }
    if (y < 1.8) return 'sand';
    return isl.type === 'cactus' ? 'sand' : 'grass';
  }
  // walk from (fx,fz) toward the island centre until land; returns {x,z,y,dir} at the waterline
  shorePoint(isl, fx, fz, level = 0.35) {
    let dx = isl.x - fx, dz = isl.z - fz; const d0 = Math.hypot(dx, dz) || 1; dx /= d0; dz /= d0;
    // march in from just outside this island (never across other islands on the way, e.g. from the port)
    const d = Math.min(d0, isl.r * 1.6 + 30); fx = isl.x - dx * d; fz = isl.z - dz * d;
    let x = fx, z = fz; let last = { x, z };
    for (let s = 0; s < d; s += 1.5) { x = fx + dx * s; z = fz + dz * s; const h = this.terrain.heightAt(x, z); if (h > level) return { x, z, y: h, dx, dz, water: last }; last = { x, z }; }
    return { x: isl.x, z: isl.z, y: this.terrain.heightAt(isl.x, isl.z), dx, dz, water: last };
  }
  // A dry, not-too-steep landing spot slightly inland from the shore point
  landingSpot(isl, fx, fz) {
    const s = this.shorePoint(isl, fx, fz, 0.6);
    let x = s.x + s.dx * 2.5, z = s.z + s.dz * 2.5;
    for (let i = 0; i < 8; i++) { const h = this.terrain.heightAt(x, z); if (h > 0.5 && !this.colliders.query(x, z, 0.5).length) break; x += s.dx; z += s.dz; }
    return { x, z, y: this.terrain.heightAt(x, z), dx: s.dx, dz: s.dz, water: s.water };
  }
  // ring of shore points around an island (for beaches, docks, wildlife)
  shoreRing(isl, n = 24) { const out = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; out.push(this.shorePoint(isl, isl.x + Math.sin(a) * isl.r * 2, isl.z + Math.cos(a) * isl.r * 2)); } return out; }

  update(dt, cam, viewDist) {
    const g = this.game;
    for (const isl of this.islands) {
      const m = isl.meshes; if (isl.hidden && !isl.revealed) { m.group.visible = false; continue; }
      const d = Math.hypot(cam.x - isl.x, cam.z - isl.z) - isl.r * 1.75;
      const vis = d < viewDist * 1.05; m.group.visible = vis;
      if (!vis) continue;
      const nearLod = d < Math.max(380, viewDist * 0.4);
      m.near.visible = nearLod; m.far.visible = !nearLod;
      m.deco.visible = d < viewDist * 0.75;
      // progressive decoration: queue islands as they come into range
      if (this.decorFn && d < Math.min(900, viewDist * 0.8) && !this.decorated.has(isl.id) && !this.decorQueue.includes(isl)) this.decorQueue.push(isl);
    }
    // build at most one island's decoration per frame-ish (time budget)
    if (this.decorQueue.length && this.decorFn) {
      this.decorQueue.sort((a, b) => Math.hypot(cam.x - a.x, cam.z - a.z) - Math.hypot(cam.x - b.x, cam.z - b.z));
      const isl = this.decorQueue.shift(); this.decorated.add(isl.id);
      try { this.decorFn(isl); } catch (e) { console.error('decor', isl.id, e); }
    }
    for (const f of this.updaters) f(dt, cam);
    // per-island LOD hooks
    for (const isl of this.islands) if (isl.onLod && isl.meshes.group.visible) isl.onLod(Math.hypot(cam.x - isl.x, cam.z - isl.z), cam);
    void g; void clamp;
  }
  // decorate everything near a point immediately (used at start / after teleports so nothing pops in)
  decorateNear(x, z, radius) {
    if (!this.decorFn) return;
    for (const isl of this.islands) { if (this.decorated.has(isl.id)) continue; if (Math.hypot(x - isl.x, z - isl.z) - isl.r < radius) { this.decorated.add(isl.id); try { this.decorFn(isl); } catch (e) { console.error('decor', isl.id, e); } } }
  }
}
function distSeg(x, z, p) {
  const vx = p.x2 - p.x1, vz = p.z2 - p.z1; const wx = x - p.x1, wz = z - p.z1; const l2 = vx * vx + vz * vz || 1;
  const t = clamp((wx * vx + wz * vz) / l2, 0, 1); return Math.hypot(wx - vx * t, wz - vz * t);
}
