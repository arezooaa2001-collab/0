// Birds: sparrows that perch on real branch points of nearby trees, chirp, hop, peck on the ground,
// fly between trees along arcs and scatter when you come close; gulls and crows soar overhead. All instanced.
import * as THREE from 'three';
import { G } from './ctx.js';
import { heightAt } from './terrain.js';
import { REG } from './world.js';
import { clamp, damp, dampAngle, lerp, mulberry32 } from './noise.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _w = new THREE.Matrix4();
function merged(parts) {
  const P = [], N = [], C = [], I = []; let o = 0;
  for (const [g0, m, col] of parts) {
    const g = g0.index ? g0 : g0; g.applyMatrix4(m); const c = new THREE.Color(col);
    const pos = g.attributes.position, nor = g.attributes.normal;
    for (let i = 0; i < pos.count; i++) { P.push(pos.getX(i), pos.getY(i), pos.getZ(i)); N.push(nor.getX(i), nor.getY(i), nor.getZ(i)); C.push(c.r, c.g, c.b); }
    const idx = g.index ? g.index.array : [...Array(pos.count).keys()]; for (const k of idx) I.push(k + o); o += pos.count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); return g;
}
const M = (x, y, z, sx, sy, sz, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(sx, sy, sz));

export class Birds {
  constructor(scene) {
    this.N = 64; this.r = mulberry32(31337);
    const body = merged([
      [new THREE.SphereGeometry(1, 10, 8), M(0, 0.05, 0, 0.045, 0.045, 0.075, -0.25), 0xffffff],
      [new THREE.SphereGeometry(1, 8, 6), M(0, 0.1, 0.06, 0.034, 0.034, 0.036), 0xffffff],
      [new THREE.ConeGeometry(0.012, 0.03, 6).rotateX(Math.PI / 2), M(0, 0.095, 0.105, 1, 1, 1), 0x333333],
      [new THREE.BoxGeometry(0.05, 0.008, 0.07), M(0, 0.06, -0.09, 1, 1, 1, 0.35), 0xd8d8d8],
      [new THREE.SphereGeometry(1, 5, 4), M(0.025, 0.11, 0.08, 0.007, 0.007, 0.007), 0x000000],
      [new THREE.SphereGeometry(1, 5, 4), M(-0.025, 0.11, 0.08, 0.007, 0.007, 0.007), 0x000000],
      [new THREE.CylinderGeometry(0.004, 0.004, 0.04, 4), M(0.015, 0.0, 0.0, 1, 1, 1), 0x8a6a40],
      [new THREE.CylinderGeometry(0.004, 0.004, 0.04, 4), M(-0.015, 0.0, 0.0, 1, 1, 1), 0x8a6a40],
    ]);
    const wing = new THREE.SphereGeometry(1, 8, 4); wing.scale(0.06, 0.008, 0.045); wing.translate(0.055, 0, -0.01);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    const wmat = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
    this.body = new THREE.InstancedMesh(body, mat, this.N); this.wl = new THREE.InstancedMesh(wing, wmat, this.N); const w2 = wing.clone(); w2.scale(-1, 1, 1); this.wr = new THREE.InstancedMesh(w2, wmat, this.N);
    for (const m of [this.body, this.wl, this.wr]) { m.frustumCulled = false; m.count = 0; m.castShadow = true; scene.add(m); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    this.list = []; this.perches = []; this.perchT = 0; this.flock = [];
  }
  spawn(kind) {
    const r = this.r; const p = G.focus;
    const col = { sparrow: [0x8a6a48, 0x9a7a50, 0x7a5a3a, 0xa08060][Math.floor(r() * 4)], gull: 0xf4f4f4, crow: 0x1a1a1e, pigeon: 0x8a8e98 }[kind];
    const b = { kind, pos: new THREE.Vector3(), yaw: r() * 6.28, state: 'perch', t: r() * 3, chirpT: 1 + r() * 6, flap: 0, scale: kind === 'gull' ? 3.4 : kind === 'crow' ? 2.4 : kind === 'pigeon' ? 1.8 : 1, col: new THREE.Color(col), hop: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), ctrl: new THREE.Vector3(), ft: 0, dur: 1 };
    if (kind === 'gull' || kind === 'crow') { b.state = 'soar'; b.cx = p.x + (r() - 0.5) * 120; b.cz = p.z + (r() - 0.5) * 120; b.R = 15 + r() * 30; b.a = r() * 6.28; b.alt = 25 + r() * 30; b.pos.set(b.cx, heightAt(b.cx, b.cz) + b.alt, b.cz); }
    else { const per = this.pickPerch(p.x, p.z, 45); if (per) { b.perch = per; b.pos.set(per.x, per.y, per.z); } else { b.state = 'ground'; const a = r() * 6.28, d = 6 + r() * 30; b.pos.set(p.x + Math.cos(a) * d, 0, p.z + Math.sin(a) * d); b.pos.y = heightAt(b.pos.x, b.pos.z); } }
    this.list.push(b); return b;
  }
  pickPerch(x, z, R) {
    const c = this.perches.filter((q) => !q.taken && Math.hypot(q.x - x, q.z - z) < R); if (!c.length) return null;
    const q = c[Math.floor(this.r() * c.length)]; q.taken = true; return q;
  }
  flyTo(b, target, flee) {
    if (b.perch) { b.perch.taken = false; b.perch = null; }
    b.state = 'fly'; b.from.copy(b.pos); b.ft = 0;
    if (target) { b.to.set(target.x, target.y, target.z); b.perch = target; target.taken = true; }
    else { const a = this.r() * 6.28; b.to.set(b.pos.x + Math.cos(a) * 25, b.pos.y + 6, b.pos.z + Math.sin(a) * 25); b.to.y = Math.max(b.to.y, heightAt(b.to.x, b.to.z) + 0.05); b.landGround = true; }
    const d = b.from.distanceTo(b.to); b.dur = clamp(d / (flee ? 7 : 5), 0.6, 6);
    b.ctrl.addVectors(b.from, b.to).multiplyScalar(0.5); b.ctrl.y += Math.min(8, d * 0.35) + 1;
    if (flee && G.audio && this.r() < 0.5) G.audio.chirp(b.pos.x, b.pos.y, b.pos.z);
  }
  update(dt) {
    const q = G.q; const p = G.focus; const reg = G.region; const pl = G.player;
    const want = Math.min(this.N, q ? q.birds : 18);
    this.perchT -= dt;
    if (this.perchT <= 0) {
      this.perchT = 2; const fresh = G.trees.perchesNear(p.x, p.z, 55, []);
      // keep taken perches stable
      const taken = this.perches.filter((x) => x.taken); this.perches = taken.concat(fresh.filter((f) => !taken.some((t) => Math.abs(t.x - f.x) < 0.01 && Math.abs(t.z - f.z) < 0.01)));
    }
    const sea = reg === REG.BEACH || reg === REG.PORT || reg === REG.LAKE;
    if (this.list.length < want && this.r() < 0.3) { const k = this.r(); this.spawn(k < (sea ? 0.35 : 0.08) ? (sea ? 'gull' : 'crow') : (reg === REG.DOWNTOWN || reg === REG.BAZAAR) && k < 0.4 ? 'pigeon' : 'sparrow'); }
    const pp = pl.vehicle ? pl.vehicle.pos : pl.pos; const plSpeed = pl.vehicle ? Math.abs(pl.vehicle.speed) : Math.hypot(pl.vel.x, pl.vel.z);
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i]; const d = Math.hypot(b.pos.x - p.x, b.pos.z - p.z);
      if (d > 110 || (this.list.length > want + 4 && d > 50)) { if (b.perch) b.perch.taken = false; this.list.splice(i, 1); continue; }
      const dpl = Math.hypot(b.pos.x - pp.x, b.pos.z - pp.z) + Math.max(0, b.pos.y - pp.y - 2) * 0.6;
      const scareR = b.kind === 'pigeon' ? 2.5 : 4 + plSpeed * 0.6;
      if (b.state === 'perch' || b.state === 'ground') {
        b.t -= dt; b.chirpT -= dt;
        if (b.chirpT <= 0) { b.chirpT = (G.night > 0.6 ? 12 : 1.5) + this.r() * 6; if (G.audio && b.kind === 'sparrow' && d < 40) G.audio.chirp(b.pos.x, b.pos.y, b.pos.z); b.sing = 0.5; }
        if (b.sing > 0) b.sing -= dt;
        // hop / turn
        if (this.r() < dt * 0.8) b.yaw += (this.r() - 0.5) * 2.2;
        if (b.state === 'ground') { if (this.r() < dt * 1.2) { b.hop = 0.18; } if (b.hop > 0) { b.hop -= dt; b.pos.x += Math.sin(b.yaw) * dt * 0.8; b.pos.z += Math.cos(b.yaw) * dt * 0.8; } b.pos.y = heightAt(b.pos.x, b.pos.z) + (b.hop > 0 ? Math.sin(b.hop / 0.18 * Math.PI) * 0.04 : 0); }
        if (dpl < scareR) { this.flyTo(b, this.pickPerch(b.pos.x + (b.pos.x - pp.x) * 2, b.pos.z + (b.pos.z - pp.z) * 2, 30), true); G.stats.birdsScared++; if (G.missions && G.stats.birdsScared % 5 === 0) G.missions.bump(); }
        else if (b.t <= 0) { b.t = 6 + this.r() * 20; if (this.r() < 0.5) this.flyTo(b, this.r() < 0.75 ? this.pickPerch(b.pos.x, b.pos.z, 35) : null, false); }
      } else if (b.state === 'fly') {
        b.ft += dt / b.dur; const t = Math.min(1, b.ft); const u = 1 - t;
        _p.set(u * u * b.from.x + 2 * u * t * b.ctrl.x + t * t * b.to.x, u * u * b.from.y + 2 * u * t * b.ctrl.y + t * t * b.to.y, u * u * b.from.z + 2 * u * t * b.ctrl.z + t * t * b.to.z);
        const dx = _p.x - b.pos.x, dz = _p.z - b.pos.z; if (Math.abs(dx) + Math.abs(dz) > 1e-4) b.yaw = Math.atan2(dx, dz);
        b.vy = (_p.y - b.pos.y) / Math.max(dt, 1e-3); b.pos.copy(_p);
        if (t >= 1) { b.state = b.landGround ? 'ground' : 'perch'; b.landGround = false; b.t = 5 + this.r() * 15; }
      } else if (b.state === 'soar') {
        b.a += dt * 7 / b.R; b.pos.set(b.cx + Math.cos(b.a) * b.R, heightAt(b.cx, b.cz) + b.alt + Math.sin(b.a * 2) * 2, b.cz + Math.sin(b.a) * b.R); b.yaw = b.a + Math.PI; b.cx += Math.sin(G.time * 0.05 + i) * dt * 0.5;
        b.chirpT -= dt; if (b.chirpT <= 0) { b.chirpT = 6 + this.r() * 12; if (G.audio && d < 70) G.audio.chirp(b.pos.x, b.pos.y, b.pos.z, b.kind); }
      }
      if (n >= this.N) continue;
      // matrices
      const flying = b.state === 'fly' || b.state === 'soar';
      const flap = flying ? (b.state === 'soar' ? Math.sin(G.time * 3 + i) * 0.25 + 0.1 : Math.sin(G.time * 38 + i) * 1.0) : (b.sing > 0 ? Math.sin(G.time * 30) * 0.15 - 1.25 : -1.3);
      _e.set(flying ? -0.15 : (b.sing > 0 ? -0.3 : 0), b.yaw, b.state === 'soar' ? 0.35 : 0, 'YXZ'); _q.setFromEuler(_e); _s.setScalar(b.scale);
      _m.compose(b.pos, _q, _s); this.body.setMatrixAt(n, _m); this.body.setColorAt(n, b.col);
      _w.makeRotationZ(flap).setPosition(0.035, 0.07, 0); this.wl.setMatrixAt(n, _p.set(0, 0, 0) && _m.clone().multiply(_w)); this.wl.setColorAt(n, b.col);
      _w.makeRotationZ(-flap).setPosition(-0.035, 0.07, 0); this.wr.setMatrixAt(n, _m.clone().multiply(_w)); this.wr.setColorAt(n, b.col);
      n++;
    }
    for (const m of [this.body, this.wl, this.wr]) { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
}
