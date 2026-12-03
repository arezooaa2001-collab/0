// Free-form sand sculpting: a high-resolution sand heightfield you shape by dragging on the screen.
// No preset shapes — you pile, dig, carve, smooth, flatten and wet the sand yourself. Dry sand slumps to its
// angle of repose, wet sand (darker) holds steep walls so you can build towers. Plus footprints in sand/snow/mud.
import * as THREE from 'three';
import { G } from './ctx.js';
import { heightAt, normalAt, terrainColorAt } from './terrain.js';
import { surfaceAt, SURF, REG } from './world.js';
import { buildSandBar, setMode, toast } from './ui.js';
import { clamp, lerp } from './noise.js';

const SIZE = 10, RES = 112; // metres, cells per side
const H = SIZE / (RES - 1);
const TOOLS = [
  { k: 'raise', i: '⛰️', n: 'انباشتن' }, { k: 'dig', i: '🕳️', n: 'کندن' }, { k: 'carve', i: '✏️', n: 'حکاکی' }, { k: 'pull', i: '🗼', n: 'برج‌کشی' },
  { k: 'smooth', i: '〰️', n: 'صاف' }, { k: 'flat', i: '▭', n: 'تخت' }, { k: 'wet', i: '💧', n: 'خیس' },
];
const _n = new THREE.Vector3();

class Patch {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz; this.x0 = cx - SIZE / 2; this.z0 = cz - SIZE / 2;
    this.base = new Float32Array(RES * RES); this.d = new Float32Array(RES * RES); this.wet = new Float32Array(RES * RES); this.tmp = new Float32Array(RES * RES);
    this.bc = new Float32Array(RES * RES * 3); const tc = [0, 0, 0];
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
      const k = j * RES + i; this.base[k] = heightAt(this.x0 + i * H, this.z0 + j * H);
      terrainColorAt(this.x0 + i * H, this.z0 + j * H, tc); this.bc[k * 3] = tc[0]; this.bc[k * 3 + 1] = tc[1]; this.bc[k * 3 + 2] = tc[2];
    }
    const g = new THREE.PlaneGeometry(SIZE, SIZE, RES - 1, RES - 1); g.rotateX(-Math.PI / 2);
    // PlaneGeometry rows go from -z to +z after rotation? ensure index mapping via positions
    const pos = g.attributes.position; this.map = new Int32Array(pos.count);
    for (let v = 0; v < pos.count; v++) { const i = Math.round((pos.getX(v) + SIZE / 2) / H), j = Math.round((pos.getZ(v) + SIZE / 2) / H); this.map[v] = j * RES + i; }
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3));
    const uv = g.attributes.uv; for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) * SIZE * 0.5, uv.getY(v) * SIZE * 0.5);
    this.geo = g;
    // same material and colours as the ground around it: the patch is indistinguishable until you shape it
    this.mesh = new THREE.Mesh(g, G.mats.terrain); this.mesh.position.set(cx, 0, cz); this.mesh.receiveShadow = true; this.mesh.castShadow = true;
    G.scene.add(this.mesh);
    this.dirty = [0, 0, RES - 1, RES - 1]; this.active = 2; this.sync(true);
  }
  h(i, j) { const k = j * RES + i; return this.base[k] + this.d[k]; }
  sample(x, z) {
    const fx = clamp((x - this.x0) / H, 0, RES - 1.001), fz = clamp((z - this.z0) / H, 0, RES - 1.001); const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j;
    return lerp(lerp(this.h(i, j), this.h(i + 1, j), tx), lerp(this.h(i, j + 1), this.h(i + 1, j + 1), tx), tz);
  }
  inside(x, z, m = 0) { return x > this.x0 + m && x < this.x0 + SIZE - m && z > this.z0 + m && z < this.z0 + SIZE - m; }
  mark(i0, j0, i1, j1) { const d = this.dirty; if (!d) this.dirty = [i0, j0, i1, j1]; else { d[0] = Math.min(d[0], i0); d[1] = Math.min(d[1], j0); d[2] = Math.max(d[2], i1); d[3] = Math.max(d[3], j1); } this.active = 3; }
  brush(x, z, tool, rad, dt, ref) {
    const ci = (x - this.x0) / H, cj = (z - this.z0) / H; const R = rad / H;
    const i0 = Math.max(1, Math.floor(ci - R)), i1 = Math.min(RES - 2, Math.ceil(ci + R)), j0 = Math.max(1, Math.floor(cj - R)), j1 = Math.min(RES - 2, Math.ceil(cj + R));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dd = Math.hypot(i - ci, j - cj) / R; if (dd >= 1) continue; const k = j * RES + i;
      const f = tool === 'carve' ? Math.max(0, 1 - dd * dd) : Math.pow(Math.cos(dd * Math.PI / 2), 2);
      // feather towards the patch border so it always meets the beach
      const edge = Math.min(i, j, RES - 1 - i, RES - 1 - j) / 6; const ek = clamp(edge, 0, 1);
      switch (tool) {
        case 'raise': this.d[k] += f * dt * 0.9 * ek; this.wet[k] = Math.max(this.wet[k], 0.15); break;
        case 'pull': this.d[k] += Math.pow(f, 3) * dt * 2.6 * ek; this.wet[k] = Math.max(this.wet[k] * 0.98, 0.6 * f); break;
        case 'dig': this.d[k] = Math.max(-0.7, this.d[k] - f * dt * 0.8); break;
        case 'carve': this.d[k] = Math.max(-0.5, this.d[k] - f * dt * 0.45); this.wet[k] = Math.max(this.wet[k], 0.5 * f); break;
        case 'wet': this.wet[k] = Math.min(1, this.wet[k] + f * dt * 2.5); break;
        case 'smooth': { const avg = (this.d[k - 1] + this.d[k + 1] + this.d[k - RES] + this.d[k + RES]) * 0.25; this.d[k] = lerp(this.d[k], avg, Math.min(1, f * dt * 12)); break; }
        case 'flat': { const tgt = ref - this.base[k]; this.d[k] = lerp(this.d[k], tgt, Math.min(1, f * dt * 6) * ek); break; }
      }
      if (this.d[k] > 2.6) this.d[k] = 2.6;
    }
    this.mark(i0 - 2, j0 - 2, i1 + 2, j1 + 2);
  }
  // sand slumps to its angle of repose; wet sand holds much steeper slopes
  relax(dt) {
    if (!this.dirty) return; const d = this.dirty; const i0 = Math.max(1, d[0] - 2), j0 = Math.max(1, d[1] - 2), i1 = Math.min(RES - 2, d[2] + 2), j1 = Math.min(RES - 2, d[3] + 2);
    let moved = 0;
    for (let it = 0; it < 2; it++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * RES + i; const hk = this.base[k] + this.d[k];
      for (const o of [1, RES]) {
        const k2 = k + o; const h2 = this.base[k2] + this.d[k2]; const w = Math.min(this.wet[k], this.wet[k2]);
        const maxD = H * lerp(0.68, 6, w * w); const diff = hk - h2;
        if (Math.abs(diff) > maxD) { const mv = (Math.abs(diff) - maxD) * 0.25 * Math.sign(diff); this.d[k] -= mv; this.d[k2] += mv; moved += Math.abs(mv); }
      }
    }
    if (moved < 1e-4) this.active--;
    this.mark(i0, j0, i1, j1);
  }
  sync(all) {
    const d = this.dirty; if (!d) return;
    const pos = this.geo.attributes.position, nor = this.geo.attributes.normal, col = this.geo.attributes.color;
    const i0 = all ? 0 : d[0], j0 = all ? 0 : d[1], i1 = all ? RES - 1 : d[2], j1 = all ? RES - 1 : d[3];
    for (let v = 0; v < pos.count; v++) {
      const k = this.map[v]; const i = k % RES, j = (k / RES) | 0; if (i < i0 || i > i1 || j < j0 || j > j1) continue;
      pos.setY(v, this.base[k] + this.d[k] + 0.012);
      const hl = this.h(Math.max(0, i - 1), j), hr = this.h(Math.min(RES - 1, i + 1), j), hd = this.h(i, Math.max(0, j - 1)), hu = this.h(i, Math.min(RES - 1, j + 1));
      _n.set(hl - hr, 2 * H, hd - hu).normalize(); nor.setXYZ(v, _n.x, _n.y, _n.z);
      const w = this.wet[k]; const lift = clamp(this.d[k] * 0.15, -0.1, 0.1);
      const c = (1 - w * 0.45) * (1 + lift); col.setXYZ(v, this.bc[k * 3] * c, this.bc[k * 3 + 1] * c * (1 - w * 0.03), this.bc[k * 3 + 2] * c * (1 - w * 0.08));
    }
    pos.needsUpdate = true; nor.needsUpdate = true; col.needsUpdate = true;
    this.geo.computeBoundingSphere(); this.dirty = null;
  }
  dry(dt) { if (Math.random() > 0.05) return; let any = false; for (let k = 0; k < this.wet.length; k++) if (this.wet[k] > 0.05) { this.wet[k] -= dt * 20 * 0.004; any = true; } if (any) this.mark(0, 0, RES - 1, RES - 1); }
  dispose() { G.scene.remove(this.mesh); this.geo.dispose(); }
}

export class Sand {
  constructor() { this.patches = []; this.patch = null; this.tool = 'raise'; this.size = 1; this.stroke = null; this.handT = 0; }
  canStart(p) {
    if (![REG.BEACH, REG.LAKE, REG.DESERT].includes(G.region)) return false;
    const ws = G.water.surfaceAt(p.x, p.z); if (ws && ws.y > p.y + 0.05) return false;
    return surfaceAt(p.x, p.z, p.y, normalAt(p.x, p.z, _n).y) === SURF.SAND && _n.y > 0.9;
  }
  start(player) {
    const fx = Math.sin(player.yaw), fz = Math.cos(player.yaw);
    const cx = player.pos.x + fx * 3.2, cz = player.pos.z + fz * 3.2;
    let pt = this.patches.find((q) => Math.hypot(q.cx - cx, q.cz - cz) < 6);
    if (!pt) { pt = new Patch(cx, cz); this.patches.push(pt); if (this.patches.length > 4) this.patches.shift().dispose(); }
    this.patch = pt; this.player = player; player.mode = 'sand'; player.vel.set(0, 0, 0);
    player.yaw = Math.atan2(pt.cx - player.pos.x, pt.cz - player.pos.z);
    player.human.setState('kneel'); player.human.setFirstPerson(false);
    setMode('sand');
    buildSandBar(TOOLS, (k) => { if (k === 'size') { this.size = (this.size + 1) % 3; toast('اندازه قلم: ' + ['کوچک', 'متوسط', 'بزرگ'][this.size], 900); } else this.tool = k; }, () => this.exit());
    if (G.camRig) { G.camRig.pitch = 0.62; G.camRig.yaw = player.yaw; G.camRig.zoom = 1.05; }
    G.banner('🏖️ ساختن با شن', 'روی شن انگشتت را بکش؛ هر چیزی که می‌خواهی بساز. 💧 شنِ خیس دیوارهای بلند نگه می‌دارد.', 3500);
  }
  exit() {
    const p = this.player; if (!p) return; p.mode = 'walk'; p.human.setState('ground'); p.human.setFirstPerson(G.cameraMode === 'fp'); setMode('walk'); this.stroke = null; this.player = null;
    if (G.camRig) G.camRig.zoom = 1;
  }
  radius() { return [0.18, 0.4, 0.8][this.size] * (this.tool === 'carve' ? 0.45 : this.tool === 'pull' ? 0.7 : 1); }
  // ray-march the heightfield from the camera through the touch point
  pick(e) {
    const pt = this.patch; if (!pt) return null; const cam = G.camera; const r = G.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0.5).unproject(cam);
    const dir = ndc.sub(cam.position).normalize(); const o = cam.position.clone();
    for (let t = 0.2; t < 25; t += 0.04) { const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t; if (!pt.inside(x, z)) { if (t > 3 && y < heightAt(x, z)) return null; continue; } const h = pt.sample(x, z); if (y <= h) return new THREE.Vector3(x, h, z); }
    return null;
  }
  pointerDown(e) { const hit = this.pick(e); if (!hit) return false; this.stroke = { p: hit, ref: hit.y, last: performance.now() }; G.stats.sand++; if (G.missions && G.stats.sand % 20 === 0) G.missions.bump(); return true; }
  pointerMove(e) { if (!this.stroke) return; const hit = this.pick(e); if (hit) this.stroke.p = hit; }
  pointerUp() { this.stroke = null; }
  update(dt) {
    const p = this.player;
    for (const pt of this.patches) { if (pt.active > 0) pt.relax(dt); if (pt === this.patch) pt.dry(dt); pt.sync(false); }
    if (!p) return;
    const pt = this.patch; const h = p.human;
    if (this.stroke) {
      const s = this.stroke.p; pt.brush(s.x, s.z, this.tool, this.radius(), dt, this.stroke.ref);
      this.handT = Math.min(1, this.handT + dt * 6);
      if (this.tool === 'wet' && G.particles && Math.random() < 0.5) G.particles.emit('drip', s.x, s.y + 0.4, s.z, 0, -1, 0, 2, 0.15);
      if ((this.tool === 'dig' || this.tool === 'carve') && G.particles && Math.random() < 0.3) G.particles.emit('sand', s.x, s.y + 0.05, s.z, 0, 1.2, 0, 2, 0.2);
      // face the work and move the hand there
      const dx = s.x - p.pos.x, dz = s.z - p.pos.z; const dd = Math.hypot(dx, dz);
      p.yaw = Math.atan2(dx, dz);
      if (dd > 1.0) { const k = Math.min(dt * 1.6, dd - 1.0); p.pos.x += dx / dd * k; p.pos.z += dz / dd * k; }
    } else this.handT = Math.max(0, this.handT - dt * 4);
    p.pos.y = pt.inside(p.pos.x, p.pos.z) ? pt.sample(p.pos.x, p.pos.z) : heightAt(p.pos.x, p.pos.z);
    h.group.position.copy(p.pos); h.group.rotation.set(0, p.yaw, 0); h.setState('kneel');
    h.ik = {};
    if (this.handT > 0.01 && this.stroke) {
      const s = this.stroke.p; const target = new THREE.Vector3(s.x, s.y + 0.05, s.z);
      const sh = p.pos.clone(); sh.y += 0.95; const v = target.clone().sub(sh); const L = v.length(); if (L > 0.62) target.copy(sh).addScaledVector(v, 0.62 / L);
      h.ik.handR = { pos: target, pole: new THREE.Vector3(-Math.cos(p.yaw), -1, Math.sin(p.yaw)), fing: new THREE.Vector3(Math.sin(p.yaw), -0.8, Math.cos(p.yaw)).normalize(), palm: new THREE.Vector3(0, -1, 0), curl: this.tool === 'carve' ? 1.1 : 0.4 };
    }
    h.update(dt, G.time);
  }
}

// ---------- footprints ----------
export class Footprints {
  constructor(scene) {
    this.N = 300; this.i = 0; this.age = new Float32Array(this.N).fill(999);
    const g = new THREE.PlaneGeometry(0.11, 0.26); g.rotateX(-Math.PI / 2);
    const c = document.createElement('canvas'); c.width = 32; c.height = 64; const x = c.getContext('2d'); const gr = x.createRadialGradient(16, 36, 2, 16, 36, 16); gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.beginPath(); x.ellipse(16, 40, 11, 20, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(16, 14, 9, 10, 0, 0, 7); x.fill();
    const tex = new THREE.CanvasTexture(c);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.32, depthWrite: false, color: 0x5a4a30, polygonOffset: true, polygonOffsetFactor: -4 }), this.N);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; scene.add(this.mesh); this.m = new THREE.Matrix4(); this.pos = [];
  }
  add(x, z, yaw, surf) {
    let y = heightAt(x, z); if (G.sand) for (const p of G.sand.patches) if (p.inside(x, z)) y = p.sample(x, z);
    this.m.makeRotationY(yaw).setPosition(x, y + 0.025, z); this.mesh.setMatrixAt(this.i, this.m); this.mesh.instanceMatrix.needsUpdate = true; this.age[this.i] = 0;
    this.i = (this.i + 1) % this.N; this.mesh.count = Math.max(this.mesh.count, this.i);
    this.mesh.material.color.setHex(surf === SURF.SNOW ? 0x8090a8 : surf === SURF.MUD ? 0x2a2014 : 0x6a5434);
  }
}
