// Traffic AI: cars and bikes follow right-hand lanes on the road grid, turn at intersections along smooth curves,
// obey traffic lights, keep distance, brake and honk for people. Parked cars come from chunk spawn lists.
import * as THREE from 'three';
import { G } from './ctx.js';
import { Vehicle } from './vehicles.js';
import { Human, makeLook } from './human.js';
import { CHUNK, LANE, LANE2, ROAD_HALF, vSeg, hSeg, isHighway, nodeExits, isUrban, chunkType, regionAt, REG } from './world.js';
import { nodeHasSignal, signalState } from './roads.js';
import { clamp, angleDiff, mulberry32 } from './noise.js';
import { GATE } from './ui.js';

const DIRS = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] };
const STOP = ROAD_HALF + 2.2;
let seedN = 1;

function pickType(r, urban, highway) {
  const x = r();
  if (x < 0.04) return 'bike';
  if (urban && x < 0.07) return 'bus';
  if (x < 0.32) return 'sedan'; if (x < 0.5) return 'hatch'; if (x < 0.64) return 'suv'; if (x < 0.75 && urban) return 'taxi';
  if (x < 0.83) return 'van'; if (x < 0.9) return 'pickup'; if (x < 0.95 || highway) return 'sport'; return 'sedan';
}

export class Traffic {
  constructor() { this.cars = []; this.parked = new Map(); this.r = mulberry32(777); this.spawnT = 0; }

  // ---------- spawning ----------
  makeOccupants(v, r, nPass) {
    const look = makeLook(seedN++ * 7919, v.type === 'taxi' || v.type === 'bus' ? 'driver' : r() < 0.3 ? 'business' : 'casual');
    const d = new Human(look); v.seatDriver(d, false); v.detail.add(d.group);
    if (!v.isBike) for (let k = 0; k < nPass; k++) { const h = new Human(makeLook(seedN++ * 104729, r() < 0.2 ? 'kid' : 'casual')); if (!v.addPassenger(h, 1 + k)) break; }
  }
  spawnAt(axis, line, cell, dir, lane, t) {
    const r = this.r; const hw = isHighway(line);
    const ci = axis === 'v' ? line : cell, cj = axis === 'v' ? cell : line;
    const urban = isUrban(chunkType(ci, cj)) || isUrban(chunkType(ci - 1, cj - 1));
    const type = pickType(r, urban, hw);
    const v = new Vehicle(type, { seed: seedN++ });
    const f = axis === 'v' ? [0, dir] : [dir, 0]; const rt = [-f[1], f[0]];
    const off = type === 'bus' ? LANE2 : lane;
    const s = cell * CHUNK + (dir > 0 ? t : CHUNK - t) * 1;
    const base = axis === 'v' ? [line * CHUNK, s] : [s, line * CHUNK];
    v.pos.set(base[0] + rt[0] * off, 0, base[1] + rt[1] * off);
    v.yaw = Math.atan2(f[0], f[1]);
    v.ground(0.016); v.pos.y = v.wheelsH ? v.wheelsH.reduce((a, b) => a + b) / v.wheelsH.length : v.pos.y;
    v.ai = { axis, line, cell, dir, lane: off, path: [], hw, target: hw ? 21 + r() * 5 : 11 + r() * 3, wait: 0, stuck: 0, honk: 0, braking: false, bumped: (o, imp) => { v.ai.angry = 3; if (imp > 3 && G.audio) G.audio.horn(v); } };
    this.extend(v); this.makeOccupants(v, r, type === 'bus' ? 4 + Math.floor(r() * 10) : r() < 0.45 ? Math.floor(r() * 3) + 1 : 0);
    v.speed = Math.min(v.ai.target * 0.6, 10); v.gear = 2; v.knob.x = GATE[2][0]; v.knob.y = GATE[2][1];
    this.cars.push(v); return v;
  }
  trySpawn() {
    const p = G.focus; const r = this.r;
    for (let tries = 0; tries < 6; tries++) {
      const ang = r() * Math.PI * 2, dist = 90 + r() * 140;
      const x = p.x + Math.cos(ang) * dist, z = p.z + Math.sin(ang) * dist;
      const axis = r() < 0.5 ? 'v' : 'h';
      const line = Math.round((axis === 'v' ? x : z) / CHUNK), cell = Math.floor((axis === 'v' ? z : x) / CHUNK);
      if (!(axis === 'v' ? vSeg(line, cell) : hSeg(cell, line))) continue;
      const dir = r() < 0.5 ? 1 : -1; const t = 20 + r() * 70;
      const lane = isHighway(line) && r() < 0.5 ? LANE2 : LANE;
      const s = cell * CHUNK + (dir > 0 ? t : CHUNK - t); const px = axis === 'v' ? line * CHUNK : s, pz = axis === 'v' ? s : line * CHUNK;
      // not right in front of the camera when close
      const cam = G.camera; const dx = px - cam.position.x, dz = pz - cam.position.z; const dd = Math.hypot(dx, dz);
      if (dd < 120) { const fx = -Math.sin(G.camYaw || 0) * 0, cf = new THREE.Vector3(); cam.getWorldDirection(cf); if ((dx * cf.x + dz * cf.z) / dd > 0.3) continue; }
      if (G.vehicles.some((o) => Math.abs(o.pos.x - px) < 16 && Math.abs(o.pos.z - pz) < 16)) continue;
      return this.spawnAt(axis, line, cell, dir, lane, t);
    }
    return null;
  }
  remove(v) {
    const i = this.cars.indexOf(v); if (i >= 0) this.cars.splice(i, 1);
    if (v.driver) { v.driver.dispose(); v.driver = null; } for (const h of v.passengers) h.dispose(); v.passengers = [];
    v.dispose();
  }

  // ---------- parked ----------
  onChunkReady(ch) {
    const list = [];
    for (const s of ch.spawns.parked) {
      if (this.parked.size > 60 && Math.random() < 0.5) continue;
      let type = s.type; if (type === 'tractor') type = 'jeep';
      if (!type) { const x = this.r(); type = x < 0.07 ? 'bike' : x < 0.35 ? 'sedan' : x < 0.55 ? 'hatch' : x < 0.7 ? 'suv' : x < 0.8 ? 'pickup' : x < 0.88 ? 'van' : x < 0.95 ? 'sport' : 'jeep'; }
      const v = new Vehicle(type, { parked: true, seed: Math.floor(s.x * 31 + s.z * 17) });
      v.pos.set(s.x, 0, s.z); v.yaw = s.rot; v.ground(0.016); v.visuals(0.016); v._settled = true; v.chunkKey = ch.key;
      list.push(v);
    }
    if (list.length) this.parked.set(ch.key, list);
  }
  onChunkUnload(ch) {
    const list = this.parked.get(ch.key); if (!list) return; this.parked.delete(ch.key);
    for (const v of list) { if (v.occupiedByPlayer || v === G.lastVehicle) continue; v.dispose(); }
  }

  // ---------- planning ----------
  // ensure path has enough points ahead: lane run to the next node, then a turn curve
  extend(v) {
    const a = v.ai;
    while (a.path.length < 3 || pathLen(a.path, a.pi || 0) < 60) {
      const f = a.axis === 'v' ? [0, a.dir] : [a.dir, 0]; const rt = [-f[1], f[0]];
      // node at the end of current run
      let ni, nj;
      if (a.axis === 'v') { ni = a.line; nj = a.dir > 0 ? a.cell + 1 : a.cell; } else { nj = a.line; ni = a.dir > 0 ? a.cell + 1 : a.cell; }
      const N = [ni * CHUNK, nj * CHUNK];
      const E = [N[0] - f[0] * STOP + rt[0] * a.lane, N[1] - f[1] * STOP + rt[1] * a.lane];
      a.path.push({ x: E[0], z: E[1], stop: { i: ni, j: nj, axis: a.axis === 'v' ? 'ns' : 'ew' } });
      // choose exit
      const ex = nodeExits(ni, nj); const opts = [];
      for (const k in DIRS) { if (!ex[k]) continue; const d = DIRS[k]; if (d[0] === -f[0] && d[1] === -f[1]) continue; opts.push({ k, d, w: d[0] === f[0] && d[1] === f[1] ? 2.2 : 1 }); }
      let pick;
      if (!opts.length) pick = { k: 'u', d: [-f[0], -f[1]] }; // dead end: U-turn
      else { let tot = 0; for (const o of opts) tot += o.w; let x = this.r() * tot; pick = opts[opts.length - 1]; for (const o of opts) { x -= o.w; if (x <= 0) { pick = o; break; } } }
      const f2 = pick.d; const rt2 = [-f2[1], f2[0]];
      const hw2 = isHighway(f2[0] !== 0 ? nj : ni);
      const lane2 = a.lane === LANE2 && hw2 ? LANE2 : LANE;
      const X = [N[0] + f2[0] * STOP + rt2[0] * lane2, N[1] + f2[1] * STOP + rt2[1] * lane2];
      // control point
      let C;
      const straight = f2[0] === f[0] && f2[1] === f[1];
      if (straight) C = [(E[0] + X[0]) / 2, (E[1] + X[1]) / 2];
      else if (pick.k === 'u') C = [N[0] + f[0] * 4, N[1] + f[1] * 4];
      else C = [N[0] + rt[0] * a.lane + rt2[0] * lane2, N[1] + rt[1] * a.lane + rt2[1] * lane2];
      const n = straight ? 2 : 8;
      for (let k = 1; k <= n; k++) { const t = k / n, u = 1 - t; a.path.push({ x: u * u * E[0] + 2 * u * t * C[0] + t * t * X[0], z: u * u * E[1] + 2 * u * t * C[1] + t * t * X[1], turn: !straight }); }
      // next run
      if (f2[0] !== 0) { a.axis = 'h'; a.line = nj; a.dir = f2[0]; a.cell = f2[0] > 0 ? ni : ni - 1; }
      else { a.axis = 'v'; a.line = ni; a.dir = f2[1]; a.cell = f2[1] > 0 ? nj : nj - 1; }
      a.lane = lane2; a.hw = isHighway(a.line);
      if (a.path.length > 80) break;
    }
  }

  // ---------- driving ----------
  drive(v, dt) {
    const a = v.ai; const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    if (a.pi === undefined) a.pi = 0;
    // advance path index
    while (a.pi < a.path.length - 1) {
      const p = a.path[a.pi]; const dx = p.x - v.pos.x, dz = p.z - v.pos.z;
      if (dx * fx + dz * fz < 1.5 || Math.hypot(dx, dz) < 2) { if (p.stop) a.passed = p.stop; a.pi++; } else break;
    }
    if (a.pi > 20) { a.path.splice(0, a.pi); a.pi = 0; }
    this.extend(v);
    // lookahead target
    const Ld = 4 + Math.abs(v.speed) * 0.45 + (v.T && v.T.bus ? 3 : 0);
    let tx = a.path[a.path.length - 1].x, tz = a.path[a.path.length - 1].z; let acc = 0; let px = v.pos.x, pz = v.pos.z; let turnAhead = false;
    for (let k = a.pi; k < a.path.length; k++) {
      const q = a.path[k]; const seg = Math.hypot(q.x - px, q.z - pz);
      if (acc + seg >= Ld) { const t = (Ld - acc) / seg; tx = px + (q.x - px) * t; tz = pz + (q.z - pz) * t; break; }
      acc += seg; px = q.x; pz = q.z; if (q.turn && acc < 25) turnAhead = true;
    }
    for (let k = a.pi; k < Math.min(a.path.length, a.pi + 6); k++) if (a.path[k].turn) turnAhead = true;
    const lx = tx - v.pos.x, lz = tz - v.pos.z; const alpha = angleDiff(v.yaw, Math.atan2(lx, lz));
    const delta = Math.atan2(2 * v.wb * Math.sin(alpha), Math.max(3, Math.hypot(lx, lz)));
    const spd = Math.abs(v.speed); const maxSteer = Math.max(0.11, 0.62 - (0.51 * Math.min(1, spd / 38)));
    v.steer = clamp(delta / (maxSteer * (v.isBike ? 0.75 : 1)), -1, 1);
    // target speed
    let target = a.target; if (turnAhead) target = Math.min(target, v.isBike ? 8 : 7);
    if (a.angry > 0) { a.angry -= dt; }
    // traffic light: next stop point
    for (let k = a.pi; k < Math.min(a.path.length, a.pi + 4); k++) {
      const q = a.path[k]; if (!q.stop) continue;
      const d = Math.hypot(q.x - v.pos.x, q.z - v.pos.z);
      if (nodeHasSignal(q.stop.i, q.stop.j)) {
        const st = signalState(q.stop.i, q.stop.j, q.stop.axis);
        if (st === 'r' || (st === 'y' && d > 9)) target = Math.min(target, Math.max(0, (d - 1.5) * 0.55));
      }
      break;
    }
    // vehicles ahead
    let gapMin = 1e9;
    for (const o of G.vehicles) {
      if (o === v) continue; const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z; const d2 = dx * dx + dz * dz; if (d2 > 1600) continue;
      const along = dx * fx + dz * fz; if (along < 0) continue; const lat = Math.abs(dx * fz - dz * fx);
      const need = (v.W + o.W) * 0.5 + 0.4;
      if (lat < need) { const gap = along - (v.L + o.L) * 0.5; if (gap < gapMin) gapMin = gap; }
    }
    // people ahead (player and pedestrians)
    const peds = G.npcs ? G.npcs.nearRoad : []; const pl = G.player;
    const checkP = (x, z) => { const dx = x - v.pos.x, dz = z - v.pos.z; const along = dx * fx + dz * fz; if (along < 0 || along > 22) return; const lat = Math.abs(dx * fz - dz * fx); if (lat < v.W * 0.5 + 0.9) { const gap = along - v.L * 0.5 - 0.6; if (gap < gapMin) { gapMin = gap; a.honkPerson = true; } } };
    a.honkPerson = false;
    if (pl && pl.mode === 'walk') checkP(pl.pos.x, pl.pos.z);
    for (const h of peds) checkP(h.pos.x, h.pos.z);
    if (gapMin < 1e8) target = Math.min(target, Math.max(0, (gapMin - 2.5) * 0.7));
    // speed control
    const err = target - v.speed;
    v.throttle = clamp(err * 0.35, 0, 1); v.brake = clamp(-err * 0.28, 0, 1); if (target < 0.3 && v.speed < 1.2) { v.brake = 1; v.throttle = 0; }
    v.handbrake = false; a.braking = v.brake > 0.1;
    // auto gearbox via the real gear lever (NPC hand shifts when near)
    if (!v.isBike) {
      if (!v.shift) {
        if (v.gear < 1) v.requestGear(1);
        else if (v.rpm > 5600 && v.gear < 5) v.requestGear(v.gear + 1);
        else if (v.rpm < 1800 && v.gear > 1) v.requestGear(v.gear - 1);
      }
    } else { if (v.gear < 1) v.gear = 1; else if (v.rpm > 6000 && v.gear < 5) { v.gear++; v.footShift = 0.3; } else if (v.rpm < 2200 && v.gear > 1) v.gear--; }
    // stuck / honk
    if (target < 0.5 && gapMin < 6) { a.wait += dt; if ((a.honkPerson && a.wait > 2.5) || a.wait > 9) { a.honk -= dt; if (a.honk <= 0 && G.audio) { G.audio.horn(v); a.honk = 3 + this.r() * 3; } } } else a.wait = 0;
    if (spd < 0.5 && target > 3) a.stuck += dt; else a.stuck = 0;
    v.physics(dt);
  }

  update(dt) {
    const want = G.q ? G.q.traffic : 8;
    const p = G.focus;
    this.spawnT -= dt;
    if (this.cars.length < want && this.spawnT <= 0) { this.trySpawn(); this.spawnT = G.loading ? 0 : 0.4; }
    const cam = G.camera.position;
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const v = this.cars[i];
      if (v.occupiedByPlayer) { this.cars.splice(i, 1); continue; }
      if (!v.ai) { this.cars.splice(i, 1); v.parked = true; continue; }
      const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
      if (d > 300 || (v.ai.stuck > 25 && d > 60)) { this.remove(v); continue; }
      const dc = v.pos.distanceTo(cam);
      v.near = dc < 40; v.setDetail(dc < 45); v.setLod(dc > 60);
      v.group.visible = dc < G.viewDist * 0.9;
      // far cars: cheaper (still physical, so they stay on the road)
      this.drive(v, dt);
    }
    // parked vehicles near the camera may be pushed or settled
    for (const list of this.parked.values()) for (const v of list) {
      if (v.occupiedByPlayer) continue;
      const dc = v.pos.distanceTo(cam); v.setDetail(dc < 40); v.setLod(dc > 50); v.near = dc < 32;
      v.idleUpdate(dt);
    }
    if (G.lastVehicle && !G.lastVehicle.occupiedByPlayer) G.lastVehicle.idleUpdate(dt);
  }
  // pedestrians pushed / knocked by moving vehicles
  hitTest(x, z, r) {
    for (const v of G.vehicles) {
      const spd = Math.abs(v.speed); if (spd < 2.5) continue;
      const dx = x - v.pos.x, dz = z - v.pos.z; if (dx * dx + dz * dz > 30) continue;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); const along = dx * fx + dz * fz, lat = dx * fz - dz * fx;
      if (Math.abs(along) < v.L / 2 + r && Math.abs(lat) < v.W / 2 + r) return { v, nx: Math.sign(lat || 1) * fz, nz: -Math.sign(lat || 1) * fx, spd };
    }
    return null;
  }
}
function pathLen(path, from) { let L = 0; for (let k = from + 1; k < path.length; k++) L += Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z); return L; }
