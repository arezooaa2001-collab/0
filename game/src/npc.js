// Pedestrians: sidewalk walkers that follow a corner graph and cross at intersections (waiting for lights),
// area wanderers (plazas, parks, beach — some go swimming and get wet), fixed actors (fishing, guitar, sunbathing,
// volleyball, skating…), drivers that leave their cars. They avoid each other, dodge cars and react to the player.
import * as THREE from 'three';
import { G } from './ctx.js';
import { Human, makeLook, makeProp } from './human.js';
import { groundAt, collideCircle } from './physics.js';
import { CHUNK, ROAD_HALF, WALK_W, vWalk, hWalk, vSeg, hSeg, REGION_INFO, regionAt, REG, isUrban, chunkType } from './world.js';
import { nodeHasSignal, signalState } from './roads.js';
import { clamp, damp, dampAngle, mulberry32 } from './noise.js';

const SW = ROAD_HALF + WALK_W * 0.5; // sidewalk centre offset
const _res = {}; const _ws = { y: 0 };
let seed = 5000;
const POSES = { stand: 'stand', sit: 'sit', lie: 'lie', fish: 'fish', guitar: 'guitar', play: 'play', dig: 'kneel', skate: 'skate', dance: 'dance', wave: 'wave', talk: 'talk' };

class NPC {
  constructor(look, opts = {}) {
    this.h = new Human(look, { ownMaterial: !!opts.wet }); this.h.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    G.scene.add(this.h.group); this.pos = new THREE.Vector3(); this.yaw = 0; this.speed = 0; this.mode = 'walk'; this.t = 0; this.idle = 0; this.vy = 0;
    this.walkSpeed = 1.05 + Math.random() * 0.55; this.react = 0; this.fallT = 0; this.lodT = 0; this.wetK = 0;
  }
}

export class NPCs {
  constructor() { this.list = []; this.fixed = []; this.chunkAreas = new Map(); this.spawnT = 0; this.r = mulberry32(4242); this.nearRoad = []; this.actors = []; }
  get count() { return this.list.length; }

  // ---------- chunk hooks ----------
  onChunkReady(ch) {
    if (ch.spawns.areas.length) this.chunkAreas.set(ch.key, ch.spawns.areas.map((a) => Object.assign({ used: 0 }, a)));
    for (const f of ch.spawns.fixed) if (f.kind === 'npc') this.fixed.push(Object.assign({ chunk: ch.key, npc: null }, f));
  }
  onChunkUnload(ch) {
    this.chunkAreas.delete(ch.key);
    for (const f of this.fixed) if (f.chunk === ch.key && f.npc) this.kill(f.npc);
    this.fixed = this.fixed.filter((f) => f.chunk !== ch.key);
  }
  kill(n) { G.scene.remove(n.h.group); if (n.h.group.parent) n.h.group.parent.remove(n.h.group); n.h.dispose(); const i = this.list.indexOf(n); if (i >= 0) this.list.splice(i, 1); if (n.fixedSpec) n.fixedSpec.npc = null; }

  // ---------- spawning ----------
  outfitFor(kind, r) {
    if (kind === 'beach' || kind === 'lake') return r() < 0.7 ? 'swim' : r() < 0.5 ? 'casual' : 'kid';
    if (kind === 'camp' || kind === 'tour') return 'hiker';
    if (G.region === REG.SNOW) return 'winter';
    const x = r(); return x < 0.15 ? 'business' : x < 0.25 ? 'sport' : x < 0.33 ? 'kid' : 'casual';
  }
  spawnSidewalk() {
    const p = G.focus; const r = this.r;
    for (let k = 0; k < 6; k++) {
      const a = r() * Math.PI * 2, d = 45 + r() * 70; const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      const i = Math.round(x / CHUNK), j = Math.round(z / CHUNK);
      const reg = regionAt(x, z); if (!REGION_INFO[reg].urban && r() > 0.2) continue;
      if (r() > REGION_INFO[reg].peds + 0.1) continue;
      const sx = r() < 0.5 ? 1 : -1, sz = r() < 0.5 ? 1 : -1;
      const c = { i, j, sx, sz };
      const nb = this.neighbours(c); if (!nb.length) continue;
      const n = new NPC(makeLook(seed++ * 13, this.outfitFor('street', r)));
      const cp = cornerPos(c), np = cornerPos(nb[0]); const t = r();
      n.pos.set(cp[0] + (np[0] - cp[0]) * t, 0, cp[1] + (np[1] - cp[1]) * t); n.pos.y = groundAt(n.pos.x, n.pos.z, 200);
      n.mode = 'street'; n.from = c; n.to = nb[0]; n.cross = nb[0].cross;
      this.list.push(n); return n;
    }
  }
  spawnArea() {
    const p = G.focus; const cands = [];
    for (const arr of this.chunkAreas.values()) for (const a of arr) {
      const cx = (a.x0 + a.x1) / 2, cz = (a.z0 + a.z1) / 2; const d = Math.hypot(cx - p.x, cz - p.z);
      if (d < 130 && a.used < a.count * (G.q.peds / 22 + 0.3)) cands.push(a);
    }
    if (!cands.length) return null;
    const a = cands[Math.floor(this.r() * cands.length)]; a.used++;
    const r = this.r; const wet = a.kind === 'beach' || a.kind === 'lake';
    const n = new NPC(makeLook(seed++ * 17, this.outfitFor(a.kind, r)), { wet });
    n.area = a; n.mode = 'area'; n.pos.set(a.x0 + r() * (a.x1 - a.x0), 0, a.z0 + r() * (a.z1 - a.z0)); n.pos.y = groundAt(n.pos.x, n.pos.z, 300);
    n.target = null; n.idle = r() * 4; n.swimmer = wet && r() < 0.35;
    if (a.kind === 'fun' || (G.region === REG.NEON && r() < 0.3)) n.dancer = r() < 0.4;
    this.list.push(n); return n;
  }
  spawnFixed(f) {
    const r = this.r; const n = new NPC(makeLook(seed++ * 19, f.outfit || 'casual'), { wet: f.outfit === 'swim' });
    n.mode = 'fixed'; n.fixedSpec = f; f.npc = n;
    n.pos.set(f.x, f.y !== undefined ? f.y : groundAt(f.x, f.z, 400), f.z); n.yaw = f.rot || 0;
    const pose = POSES[f.pose] || 'stand'; n.pose = pose; n.h.setState(pose); n.h.w = { [pose]: 1 };
    if (f.pose === 'fish') n.h.attach('haR', makeProp('rod'), 'rod');
    if (f.pose === 'guitar') n.h.attach('chest', makeProp('guitar'), 'guitar');
    if (f.pose === 'dig') n.h.attach('haR', makeProp('shovel'), 'shovel');
    if (f.pose === 'sit') n.pos.y = (f.y !== undefined ? f.y : n.pos.y) - 0.48 + 0.04;
    if (f.pose === 'skate') { n.skA = Math.atan2(f.z - f.cz, f.x - f.cx); n.skR = Math.hypot(f.x - f.cx, f.z - f.cz); n.pos.y = groundAt(f.x, f.z, 50) + 0.02; }
    if (f.pose === 'lie' && f.outfit === 'swim') { n.h.wetH = 0.3; }
    this.list.push(n); return n;
  }
  // a driver that leaves a car the player took
  adopt(h, v) {
    const n = new NPC(h.look); n.h.dispose(); G.scene.remove(n.h.group); n.h = h;
    if (h.group.parent) h.group.parent.remove(h.group); G.scene.add(h.group); h.ik = {}; h.group.scale.setScalar(h.look.height);
    const e = v.exitPoint(); const side = v.isBike ? 0.9 : 1;
    n.pos.set(e.x, groundAt(e.x, e.z, v.pos.y + 2), e.z); n.yaw = v.yaw + Math.PI / 2 * side; h.setState('ground'); h.w = { ground: 1 };
    n.mode = 'flee'; n.fleeFrom = v.pos.clone(); n.t = 6; n.react = 2; n.walkSpeed = 1.6;
    this.list.push(n);
    if (G.audio) G.audio.door('car', v.pos.x, v.pos.z);
    return n;
  }

  // ---------- sidewalk graph ----------
  neighbours(c) {
    const { i, j, sx, sz } = c; const out = [];
    // along the horizontal sidewalk (z = j*CH + sz*SW) to the next node in sx direction
    const hi = sx > 0 ? i : i - 1; if (hWalk(hi, j) || isUrban(chunkType(hi, sz > 0 ? j : j - 1))) if (hSeg(hi, j)) out.push({ i: i + sx, j, sx: -sx, sz, w: 2 });
    const vj = sz > 0 ? j : j - 1; if (vWalk(i, vj) || isUrban(chunkType(sx > 0 ? i : i - 1, vj))) if (vSeg(i, vj)) out.push({ i, j: j + sz, sx, sz: -sz, w: 2 });
    // crossings at this node
    if (vSeg(i, sz > 0 ? j : j - 1)) out.push({ i, j, sx: -sx, sz, cross: 'ew', w: 0.7 }); // crossing the vertical road -> moving in x
    if (hSeg(sx > 0 ? i : i - 1, j)) out.push({ i, j, sx, sz: -sz, cross: 'ns', w: 0.7 });
    return out;
  }
  pickNext(n) {
    const nb = this.neighbours(n.to).filter((c) => !(c.i === n.from.i && c.j === n.from.j && c.sx === n.from.sx && c.sz === n.from.sz));
    if (!nb.length) return this.neighbours(n.to)[0] || null;
    let tot = 0; for (const c of nb) tot += c.w; let x = this.r() * tot; for (const c of nb) { x -= c.w; if (x <= 0) return c; } return nb[0];
  }

  // ---------- update ----------
  update(dt) {
    const p = G.focus; const q = G.q; const cam = G.camera.position;
    const budget = Math.round(q.peds * (G.loading ? 0.5 : 1));
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.25;
      const reg = G.region; const urban = REGION_INFO[reg].urban;
      const free = this.list.filter((n) => n.mode !== 'fixed').length;
      if (free < budget) { if (urban && this.r() < 0.6) this.spawnSidewalk(); else if (!this.spawnArea() && urban) this.spawnSidewalk(); }
      for (const f of this.fixed) { const d = Math.hypot(f.x - p.x, f.z - p.z); if (!f.npc && d < 110) { this.spawnFixed(f); break; } }
    }
    this.nearRoad.length = 0; this.actors.length = 0; this.actors.push(G.player.pos);
    const pl = G.player;
    for (let k = this.list.length - 1; k >= 0; k--) {
      const n = this.list[k]; const d = Math.hypot(n.pos.x - p.x, n.pos.z - p.z);
      if ((n.mode !== 'fixed' && d > 150) || (n.mode === 'fixed' && d > 160)) { this.kill(n); continue; }
      const dc = n.pos.distanceTo(cam);
      n.h.group.visible = dc < 95;
      if (n.mode === 'street' || n.mode === 'flee') this.nearRoad.push(n);
      if (dc < 40 && n.mode !== 'fixed') this.actors.push(n.pos);
      this.think(n, dt, pl);
      // animation LOD
      n.lodT -= dt; const every = dc < 30 ? 0 : dc < 60 ? 0.05 : 0.12;
      n.h.group.position.copy(n.pos); n.h.group.rotation.set(0, n.yaw, 0);
      if (n.h.group.visible && n.lodT <= 0) { n.lodT = every; n.h.update(Math.max(dt, every), G.time); n.h.updateWet(Math.max(dt, every), G.sky.rain > 0.3 ? 0.7 : 0); }
    }
    G.doorActors = this.actors;
  }

  think(n, dt, pl) {
    const h = n.h; const r = this.r;
    if (n.mode === 'fixed') { this.fixedUpdate(n, dt, pl); return; }
    // knocked down by a car
    if (n.fallT > 0) { n.fallT -= dt; h.setState(n.fallT > 1.2 ? 'fallen' : 'ground'); h.speed = 0; return; }
    const hit = G.traffic && G.traffic.hitTest(n.pos.x, n.pos.z, 0.35);
    if (hit) {
      if (hit.spd > 7) { n.fallT = 3.2; n.pos.x += hit.nx * 1.2; n.pos.z += hit.nz * 1.2; n.yaw = Math.atan2(-hit.nx, -hit.nz); if (G.audio) G.audio.crash(n.pos.x, n.pos.z, 3); G.stats.knocked = (G.stats.knocked || 0) + 1; return; }
      n.pos.x += hit.nx * dt * 6; n.pos.z += hit.nz * dt * 6; n.react = 1.5;
    }
    let tx = null, tz = null, want = n.walkSpeed;
    if (n.mode === 'street') {
      const tp = cornerPos(n.to);
      // wait at crossing for the light
      if (n.to.cross && !n.crossing) {
        const dd = Math.hypot(tp[0] - n.pos.x, tp[1] - n.pos.z) ;
        const fp = cornerPos(n.from); const dFrom = Math.hypot(fp[0] - n.pos.x, fp[1] - n.pos.z);
        if (dFrom < 1.2 && nodeHasSignal(n.to.i, n.to.j)) {
          // pedestrians crossing in x go with the ns-axis traffic stopped => when ew light is red for cars... use: cross 'ew' needs cars on 'ns' stopped
          const carsAxis = n.to.cross === 'ew' ? 'ns' : 'ew';
          if (signalState(n.to.i, n.to.j, carsAxis) !== 'r') { want = 0; tx = tp[0]; tz = tp[1]; }
          else n.crossing = true;
        } else if (dFrom < 1.2) n.crossing = true;
        void dd;
      }
      tx = tp[0]; tz = tp[1];
      if (Math.hypot(tx - n.pos.x, tz - n.pos.z) < 0.6) { n.from = n.to; n.to = this.pickNext(n) || n.from; n.crossing = false; }
      if (n.crossing) want *= 1.25;
    } else if (n.mode === 'area') {
      const a = n.area;
      if (!n.target) {
        n.idle -= dt; want = 0;
        if (n.idle <= 0) {
          if (n.swimmer && r() < 0.5 && G.water) { // head towards the water
            const wx = a.x0 + r() * (a.x1 - a.x0), wz = a.z0 + r() * (a.z1 - a.z0); n.target = { x: wx, z: wz + (G.region === REG.BEACH ? -30 - r() * 30 : 0) };
          } else n.target = { x: a.x0 + r() * (a.x1 - a.x0), z: a.z0 + r() * (a.z1 - a.z0) };
          n.act = null;
        }
      } else {
        tx = n.target.x; tz = n.target.z;
        if (Math.hypot(tx - n.pos.x, tz - n.pos.z) < 0.8 || n.t > 25) { n.target = null; n.t = 0; n.idle = 3 + r() * 9; n.act = n.dancer ? 'dance' : r() < 0.25 ? 'talk' : r() < 0.15 ? 'wave' : null; }
        n.t += dt;
      }
    } else if (n.mode === 'flee') {
      n.t -= dt; const dx = n.pos.x - n.fleeFrom.x, dz = n.pos.z - n.fleeFrom.z; const L = Math.hypot(dx, dz) || 1; tx = n.pos.x + dx / L * 5; tz = n.pos.z + dz / L * 5; want = 3.2;
      if (n.t <= 0) { n.mode = 'area'; n.area = { x0: n.pos.x - 15, x1: n.pos.x + 15, z0: n.pos.z - 15, z1: n.pos.z + 15, kind: 'street' }; n.target = null; n.idle = 2; }
    }
    // react to player: stop, look and wave when close
    const pdx = pl.pos.x - n.pos.x, pdz = pl.pos.z - n.pos.z; const pd = Math.hypot(pdx, pdz);
    h.ik = {};
    if (pd < 4.5 && pl.mode === 'walk') { h.ik.lookAt = new THREE.Vector3(pl.pos.x, pl.pos.y + 1.6, pl.pos.z); if (pd < 2.2 && n.react <= 0 && r() < dt * 0.5) { n.act = 'wave'; n.actT = 2; n.react = 8; } }
    if (n.react > 0) n.react -= dt;
    // move
    let mvx = 0, mvz = 0;
    if (tx !== null && want > 0) { const dx = tx - n.pos.x, dz = tz - n.pos.z; const L = Math.hypot(dx, dz) || 1; mvx = dx / L; mvz = dz / L; }
    // separation from others + player
    if (want > 0) {
      for (const o of this.nearRoad) { if (o === n) continue; const dx = n.pos.x - o.pos.x, dz = n.pos.z - o.pos.z; const d2 = dx * dx + dz * dz; if (d2 < 0.7 && d2 > 1e-4) { mvx += dx / d2 * 0.15; mvz += dz / d2 * 0.15; } }
      if (pd < 1.0 && pd > 0.01) { mvx -= pdx / pd * 0.6; mvz -= pdz / pd * 0.6; }
    }
    const ml = Math.hypot(mvx, mvz); const sp = want * Math.min(1, ml);
    n.speed = damp(n.speed, sp, 6, dt);
    if (ml > 0.05) n.yaw = dampAngle(n.yaw, Math.atan2(mvx, mvz), 6, dt);
    if (n.speed > 0.01) {
      const nx = n.pos.x + Math.sin(n.yaw) * n.speed * dt, nz = n.pos.z + Math.cos(n.yaw) * n.speed * dt;
      const c = collideCircle(nx, nz, 0.28, n.pos.y + 0.4, n.pos.y + 1.7, _res); n.pos.x = c.x; n.pos.z = c.z;
      if (c.hit && n.mode === 'area') n.target = null;
    }
    const gy = groundAt(n.pos.x, n.pos.z, n.pos.y + 0.6, 0.1);
    // water: wade / swim
    const ws = G.water.surfaceAt(n.pos.x, n.pos.z, _ws); const depth = ws ? ws.y - gy : 0;
    if (ws && depth > 1.2) { n.pos.y = damp(n.pos.y, ws.y - 1.32, 4, dt); h.setState('swim'); h.speed = n.speed; n.h.soak(depth + 0.5); if (Math.random() < dt) G.water.ripple(n.pos.x, n.pos.z, 1); if (n.mode === 'area' && n.t > 12) n.target = null; }
    else {
      n.pos.y = gy; if (ws && depth > 0.05) n.h.soak(depth);
      if (n.act && !n.target && want === 0) { h.setState(n.act); }
      else if (n.actT > 0) { n.actT -= dt; h.setState(n.act || 'ground'); }
      else h.setState('ground');
      h.speed = n.speed;
    }
  }
  fixedUpdate(n, dt, pl) {
    const f = n.fixedSpec; const h = n.h;
    if (f.pose === 'skate') { n.skA += dt * 2.6 / Math.max(3, n.skR); n.pos.x = f.cx + Math.cos(n.skA) * n.skR; n.pos.z = f.cz + Math.sin(n.skA) * n.skR; n.yaw = n.skA + Math.PI; h.speed = 2.6; }
    const d = Math.hypot(pl.pos.x - n.pos.x, pl.pos.z - n.pos.z);
    h.ik = {};
    if (d < 5 && (n.pose === 'stand' || n.pose === 'sit' || n.pose === 'fish')) h.ik.lookAt = new THREE.Vector3(pl.pos.x, pl.pos.y + 1.6, pl.pos.z);
    if (n.pose === 'stand' && d < 3 && n.react <= 0 && Math.random() < dt) { n.waveT = 2; n.react = 10; }
    if (n.react > 0) n.react -= dt;
    if (n.waveT > 0) { n.waveT -= dt; h.setState('wave'); } else h.setState(n.pose);
  }
}
function cornerPos(c) { return [c.i * CHUNK + c.sx * SW, c.j * CHUNK + c.sz * SW]; }
