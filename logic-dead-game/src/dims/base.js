import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { CollisionWorld } from '../core/physics.js';
import { disposeTree, rand } from '../core/util.js';

export class Dimension {
  constructor(id, name) {
    this.id = id; this.name = name; this.root = new THREE.Group(); this.root.name = 'dim:' + id;
    this.col = new CollisionWorld(40); this.gravity = 22; this.spawn = new THREE.Vector3(0, 2, 0); this.spawnYaw = 0;
    this.music = 'city'; this.allowCars = true; this.crowdType = 'citizen'; this.interactables = []; this.zones = [];
    this.waterLevel = -Infinity;
  }
  build() { G.scene.add(this.root); }
  dispose() { disposeTree(this.root); this.col.clear(); this.interactables.length = 0; }
  heightAt(x, z) { return 0; }
  queryBoxes(x0, y0, z0, x1, y1, z1, out) { return this.col.query(x0, y0, z0, x1, y1, z1, out); }
  raycast(o, d, maxD) {
    let best = this.col.raycast(o, d, maxD);
    const steps = 24; for (let i = 1; i <= steps; i++) { const t = maxD * i / steps; if (t > best) break; const y = o.y + d.y * t; if (y < this.heightAt(o.x + d.x * t, o.z + d.z * t) + 0.2) { best = Math.min(best, maxD * (i - 1) / steps); break; } }
    return best;
  }
  addBox(x0, y0, z0, x1, y1, z1, o = {}) { return this.col.add({ min: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], max: [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)], ...o }); }
  addInteract(o) { o.dim = this.id; this.interactables.push(o); return o; }
  randomSpawn(near, r = 60) { const a = rand(0, Math.PI * 2), d = rand(r * 0.3, r); const x = near.x + Math.cos(a) * d, z = near.z + Math.sin(a) * d; return { x, z, y: this.heightAt(x, z) }; }
  regionAt() { return { id: this.id, name: this.name }; }
  zoneAt(p) { for (const z of this.zones) if (p.x > z.min[0] && p.x < z.max[0] && p.y > z.min[1] - 1 && p.y < z.max[1] && p.z > z.min[2] && p.z < z.max[2]) return z; return null; }
  update(dt) { }
  onQuality() { }
}
