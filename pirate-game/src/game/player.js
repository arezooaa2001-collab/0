// On-foot hero controller: walk/run/jump, rock & ledge climbing, rope climbing, swimming, diving,
// slippery floors, knock-back, footsteps; drives the Character animation.
import * as THREE from 'three';
import { clamp, damp, dampAngle, wrapAngle, lerp } from '../core/util.js';
import { Character } from '../models/character.js';
import { TILE } from '../fx/particles.js';

const R = 0.36, H = 1.7, STEP = 0.45, GRAV = 21;
const _p = new THREE.Vector3(), _p2 = new THREE.Vector3();
// a drop of water falling off the hero after a swim (one reused option object: no allocations)
const DRIP = { pos: _p2, count: 1, tile: TILE.drop, colors: [0xffffff, 0xd8f4ff], size: [0.07, 0.13], speed: [0, 0.25], up: [-0.6, 0], gravity: 12, life: [0.3, 0.55], alpha: 0.85, spin: 0, radius: 0.2, radiusY: 2.6, floor: 0, noScale: true };

export class Player {
  constructor(game, look) {
    this.game = game; this.char = new Character(look, { name: 'hero' }); this.group = this.char.group;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector2(); this.vy = 0; this.heading = 0;
    this.state = 'ground'; this.onGround = true; this.air = 1; this.airMax = 16; this.runToggle = false;
    this.speed = 0; this.climbT = 0; this.climbTarget = null; this.rope = null; this.seq = null;
    this.stepPhase = 0; this.knock = 0; this.action = null; this.actionT = 0; this.lastGround = 0; this.coyote = 0;
    this.surface = 'sand'; this.inWater = false; this.waterY = -99; this.swimDepth = 0; this.wantSurface = false;
    this.slip = false; this.fallStart = 0; this.idleT = 0;
  }
  get space() { return this.game.space; }
  setPos(x, y, z, heading) { this.pos.set(x, y, z); this.visY = y; this.stepOff = 0; if (heading !== undefined) this.heading = heading; this.vel.set(0, 0); this.vy = 0; this.state = 'ground'; this.group.position.copy(this.pos); this.group.rotation.y = this.heading; }

  groundAt(x, z, maxY) {
    const sp = this.space; let g = sp.terrain ? sp.terrain.heightAt(x, z) : (sp.floor ?? 0);
    if (sp.colliders) { const c = sp.colliders.groundAt(x, z, maxY, R * 0.6); if (c > g) { g = c; this._gc = true; } else this._gc = false; }
    return g;
  }
  waterAt(x, z) { const sp = this.space; if (!sp.ocean) return sp.waterLevel ?? -99; return sp.ocean.heightAt(x, z); }

  // action animations that lock movement briefly
  doAction(name, dur, opts = {}) { this.action = name; this.actionT = dur; this.char.play(name, true); if (opts.tool !== undefined) this.char.setTool(opts.tool); }
  busy() { return this.action !== null || this.seq !== null; }

  // ctl: { mx, mz (world move vector, |m|<=1), run, jump, dive, surface }
  update(dt, ctl) {
    const g = this.game; const ch = this.char; const sp = this.space;
    if (this.seq) { this.seq(dt); this.sync(dt); return; }
    if (this.actionT > 0) { this.actionT -= dt; if (this.actionT <= 0) { this.action = null; if (!this.keepTool) ch.setTool(null); } }
    let mx = ctl.mx || 0, mz = ctl.mz || 0; const mag = Math.min(1, Math.hypot(mx, mz)); this.lastMag = mag;
    if (this.action && this.action !== 'sword') { mx = 0; mz = 0; }
    if (this.knock > 0) { this.knock -= dt; mx = mz = 0; }
    const running = (ctl.run || this.runToggle) && mag > 0.2;
    const water = this.waterAt(this.pos.x, this.pos.z); this.waterY = water;
    const ground = this.groundAt(this.pos.x, this.pos.z, this.pos.y + STEP);
    const deep = water - ground; // water depth at this spot

    // ----- state transitions -----
    if (this.state === 'ground' || this.state === 'air') {
      if (deep > 1.25 && this.pos.y < water - 1.0) { this.enterSwim(); }
    }
    if (this.state === 'swim' && deep < 1.15) { this.state = 'ground'; this.pos.y = ground; g.audio?.play('land'); this.wetT = 5; }

    if (this.state === 'climb') { this.updateClimb(dt, mx, mz, ctl); this.sync(dt); return; }
    if (this.state === 'rope') { this.updateRope(dt, mz, mx, ctl); this.sync(dt); return; }

    // ----- horizontal movement -----
    const swim = this.state === 'swim' || this.state === 'dive';
    let maxV = swim ? (running ? 4.2 : 2.8) : running ? 7.2 : 3.6;
    if (this.state === 'dive') maxV *= 0.9;
    const slippery = sp.slippery ? sp.slippery(this.pos.x, this.pos.z) : false; this.slip = slippery && this.onGround;
    const accel = this.slip ? 1.3 : swim ? 4 : this.onGround ? 14 : 4;
    const tvx = mx * maxV, tvz = mz * maxV;
    this.vel.x = damp(this.vel.x, tvx, accel, dt); this.vel.y = damp(this.vel.y, tvz, accel, dt);
    if (this.knock > 0) { this.vel.multiplyScalar(Math.exp(-dt * 2)); }
    const sp2 = this.vel.length(); this.speed = sp2;
    if (mag > 0.1 && this.knock <= 0) this.heading = dampAngle(this.heading, Math.atan2(mx, mz), this.slip ? 4 : 12, dt);
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.y * dt;

    // slope / ledge check (terrain + colliders) — climbable when too steep
    if (!swim && this.onGround && sp2 > 0.3) {
      const gN = this.groundAt(nx, nz, this.pos.y + STEP);
      const rise = gN - this.pos.y; const run = Math.hypot(nx - this.pos.x, nz - this.pos.z) || 1e-4;
      if (rise / run > 1.6 && rise > 0.12) {
        // too steep: probe a bit further to see the ledge height
        const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
        let top = gN; for (let d = 0.5; d <= 1.6; d += 0.35) top = Math.max(top, this.groundAt(this.pos.x + fx * d, this.pos.z + fz * d, this.pos.y + 30));
        this.climbT += dt;
        if (this.climbT > 0.22 && top - this.pos.y < 40) { this.startClimb(fx, fz); this.sync(dt); return; }
        this.vel.multiplyScalar(0.2);
      } else { this.climbT = 0; this.pos.x = nx; this.pos.z = nz; }
    } else { this.pos.x = nx; this.pos.z = nz; if (!sp2) this.climbT = 0; }

    // walls / props (colliders)
    if (sp.colliders) {
      const hit = sp.colliders.push(this.pos, R, H, swim ? 0.1 : STEP);
      if (hit && hit.climb && this.onGround && mag > 0.5 && hit.y1 - this.pos.y < 6) {
        this.climbT += dt; if (this.climbT > 0.3) { this.startClimb(Math.sin(this.heading), Math.cos(this.heading), hit); this.sync(dt); return; }
      }
    }
    if (sp.bounds) sp.bounds(this.pos);

    // ----- vertical -----
    const gHere = this.groundAt(this.pos.x, this.pos.z, this.pos.y + STEP); this.groundY = gHere;
    if (this.state === 'swim') {
      this.air = Math.min(1, this.air + dt * 0.5);
      const target = water - 1.12; this.pos.y = damp(this.pos.y, target, 6, dt); this.vy = 0; this.onGround = false;
      if (ctl.dive && deep > 2.2) { this.state = 'dive'; this.swimDepth = 0; g.audio?.play('dive'); g.onDive?.(true); g.particles?.splash(_p.set(this.pos.x, water, this.pos.z), 0.6); }
      if (ctl.jump && deep < 1.6) { this.vy = 6; this.state = 'air'; }
    } else if (this.state === 'dive') {
      this.air -= dt / this.airMax;
      const floor = gHere + 0.6; const want = this.wantSurface || ctl.jump || this.air <= 0 ? water - 1.12 : Math.max(floor, water - 10);
      const vs = want < this.pos.y ? -3.2 : 3.6;
      this.pos.y = clamp(this.pos.y + vs * dt, Math.min(want, this.pos.y), Math.max(want, this.pos.y));
      if (this.air <= 0 || ctl.jump) this.wantSurface = true;
      if (this.wantSurface && this.pos.y >= water - 1.2) { this.state = 'swim'; this.wantSurface = false; g.onDive?.(false); g.audio?.play('splash'); }
      if (this.air <= 0 && !this._airWarn) { this._airWarn = true; g.onAirOut?.(); }
      if (this.air > 0.3) this._airWarn = false;
      if (Math.random() < dt * 3) g.particles?.bubbles(_p.set(this.pos.x, this.pos.y + 1.6, this.pos.z), 2);
    } else {
      const ceil = sp.colliders ? sp.colliders.ceilingAt(this.pos.x, this.pos.z, this.pos.y + 1.0) : Infinity;
      this.vy -= GRAV * dt; this.pos.y += this.vy * dt;
      if (this.pos.y + H > ceil && this.vy > 0) { this.vy = 0; this.pos.y = ceil - H; }
      this.coyote -= dt;
      if (this.pos.y <= gHere + 0.02 || (this.onGround && this.pos.y - gHere < 0.5 && this.vy <= 0)) {
        if (!this.onGround) this.landed(-this.vy);
        if (!this.onGround && this.fallStart - gHere > 2.5) { g.audio?.play('land'); g.particles?.dust(_p.set(this.pos.x, gHere + 0.1, this.pos.z), this.dustColor(), 6); }
        if (!this.onGround && this.waterY > gHere + 0.04 && this.fallStart - gHere > 0.6) g.particles?.splash(_p.set(this.pos.x, this.waterY, this.pos.z), 0.35);
        this.pos.y = gHere; this.vy = 0; this.onGround = true; this.state = 'ground'; this.coyote = 0.12;
      } else { if (this.onGround) this.fallStart = this.pos.y; this.onGround = false; this.state = 'air'; this.fallStart = Math.max(this.fallStart, this.pos.y); }
      if (ctl.jump && (this.onGround || this.coyote > 0) && !this.action) { this.vy = 7.4; this.onGround = false; this.state = 'air'; this.coyote = 0; this.fallStart = this.pos.y; g.audio?.play('jump'); ch.play('jump', true); }
      // fell out of the world (interiors) — reset
      if (this.pos.y < gHere - 30) this.pos.y = gHere;
    }

    // ----- animation -----
    this.animate(dt, sp2, running);
    this.sync(dt);
  }

  enterSwim() { if (this.state === 'swim' || this.state === 'dive') return; this.state = 'swim'; this.vy = 0; this.game.audio?.play('splash'); this.game.particles?.splash(_p.set(this.pos.x, this.waterY, this.pos.z), 0.8); this.game.onSwim?.(); }

  startClimb(fx, fz, hit = null) { this.state = 'climb'; this.climbDir = { x: fx, z: fz }; this.climbHit = hit; this.climbT = 0; this.vy = 0; this.char.play('climb', true); this.game.audio?.play('rope'); }
  updateClimb(dt, mx, mz, ctl) {
    const d = this.climbDir; const push = mx * d.x + mz * d.z; const sp = this.space;
    if (ctl.jump) { // let go: hop backwards
      this.state = 'air'; this.vy = 4; this.vel.set(-d.x * 3, -d.z * 3); this.pos.x -= d.x * 0.3; this.pos.z -= d.z * 0.3; return;
    }
    const ahead = this.groundAt(this.pos.x + d.x * 0.7, this.pos.z + d.z * 0.7, this.pos.y + 1.2);
    if (push > 0.2) {
      this.pos.y += 2.2 * dt * push; this.char.update(0, 0);
      if (ahead <= this.pos.y + 0.05) { // reached the top: step onto it
        this.pos.x += d.x * 0.75; this.pos.z += d.z * 0.75; this.pos.y = Math.max(this.pos.y, ahead); this.state = 'ground'; this.onGround = true; this.char.play('jump', true); this.game.audio?.play('land'); return;
      }
    } else if (push < -0.3) { this.pos.y -= 2.5 * dt; }
    const below = this.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.1);
    if (this.pos.y <= below + 0.01 && push < 0.2) { this.pos.y = below; this.state = 'ground'; return; }
    this.heading = dampAngle(this.heading, Math.atan2(d.x, d.z), 10, dt);
    this.char.play('climb'); this.char.update(push > 0.2 || push < -0.3 ? dt : dt * 0.05, 0);
    if (sp.colliders) sp.colliders.push(this.pos, R * 0.7, H, 30);
  }

  // ropes: {x,z,y0,y1,top:{x,y,z}} vertical segments
  grabRope(rope) { this.rope = rope; this.state = 'rope'; this.pos.x = rope.x; this.pos.z = rope.z; this.vy = 0; this.char.play('climb', true); this.game.audio?.play('rope'); }
  updateRope(dt, mz, mx, ctl) {
    const r = this.rope; const v = (this.game.input.held.has('up') ? 1 : 0) - (this.game.input.held.has('down') ? 1 : 0) || this.game.input.joy.y || 0;
    this.pos.y = clamp(this.pos.y + v * 2.4 * dt, r.y0, r.y1);
    this.pos.x = damp(this.pos.x, r.x, 10, dt); this.pos.z = damp(this.pos.z, r.z, 10, dt);
    if (this.pos.y >= r.y1 - 0.01 && r.top && v > 0) { this.pos.set(r.top.x, r.top.y, r.top.z); this.state = 'ground'; this.rope = null; return; }
    if ((this.pos.y <= r.y0 + 0.01 && v < 0) || ctl.jump) { this.state = 'air'; this.rope = null; this.vy = 2; return; }
    this.heading = r.face ?? this.heading;
    this.char.play('climb'); this.char.update(Math.abs(v) > 0.1 ? dt : dt * 0.05, 0);
  }

  // touch-down: the body squashes by how hard it landed (softer while running on), the camera dips with it
  landed(v) {
    const k = clamp((v - 2.5) / 9, 0, 1); if (k < 0.04 || this.action) return;
    this.char.land(k * (this.speed > 4 ? 0.65 : 1)); if (k > 0.3) this.game.cameraCtl?.kick?.(k);
  }
  // feet on uneven ground: ground height under each foot relative to the hero, smoothed (Character.ik)
  feet(dt, a) {
    const ch = this.char; const ik = ch.ik || (ch.ik = { l: 0, r: 0, w: 0 });
    const on = (this.game.quality?.life ?? 1) > 0 && this.onGround && this.state === 'ground' && !this.action && this.knock <= 0;
    const wT = !on ? 0 : a === 'idle' ? 1 : a === 'walk' ? 0.35 : a === 'run' ? 0.15 : 0;
    ik.w += (wT - ik.w) * Math.min(1, dt * 8);
    if (ik.w < 0.01) { ik.l *= 0.8; ik.r *= 0.8; return; }
    ik.on = true;
    const h = this.heading, sx = Math.cos(h), sz = -Math.sin(h), fx = Math.sin(h) * 0.05, fz = Math.cos(h) * 0.05;
    const off = ch.dims.bodyW * 0.48 * (ch.look.size || 1); const y0 = this.pos.y, top = y0 + STEP;
    const gl = this.footGround(this.pos.x + sx * off + fx, this.pos.z + sz * off + fz, top) - y0;
    const gr = this.footGround(this.pos.x - sx * off + fx, this.pos.z - sz * off + fz, top) - y0;
    const k = Math.min(1, dt * 14); ik.l += (clamp(gl, -0.35, 0.35) - ik.l) * k; ik.r += (clamp(gr, -0.35, 0.35) - ik.r) * k;
  }
  footGround(x, z, maxY) { const sp = this.space; let g = sp.terrain ? sp.terrain.heightAt(x, z) : (sp.floor ?? 0); if (sp.colliders) { const c = sp.colliders.groundAt(x, z, maxY, 0.06); if (c > g) g = c; } return g; }
  // where the hero looks: the thing it can use, the nearest person in front, else where the camera looks
  lookTarget(dt, a) {
    const ch = this.char; const g = this.game;
    if (this.state !== 'ground' && this.state !== 'air') { ch.lookAt = null; this.lookHas = false; return; }
    this.lookCD = (this.lookCD || 0) - dt;
    if (this.lookCD <= 0) {
      this.lookCD = 0.3; const p = this.pos; this._lb = 36; this.lookHas = false;
      const it = g.nearInteract; if (it && Number.isFinite(it.x)) this.lookConsider(it.x, (it.y ?? p.y) + 0.9, it.z, 0.45);
      const inside = g.inInterior ? g.interior?.id : null;
      const npcs = g.sys?.npcs?.list; if (npcs) for (const n of npcs) { if ((inside ? n.where !== inside : n.where !== 'outdoor') || !n.group.visible) continue; const P = n.group.position; this.lookConsider(P.x, P.y + 1.45, P.z, 0.8); }
      if (!inside) {
        const tl = g.sys?.townlife?.all; if (tl) for (const P of tl) { if (P.hidden || P.ch._lod !== 0) continue; this.lookConsider(P.x, P.y + P.yOff + (P.kid ? 1.0 : 1.45), P.z, 1); }
        const pp = g.sys?.people?.list; if (pp) for (const n of pp) { if (n.char._lod !== 0) continue; this.lookConsider(n.x, n.y + 1.4, n.z, 0.8); }
      }
    }
    const pt = this.lookPt || (this.lookPt = new THREE.Vector3()); let goal = this.lookHas ? this.lookGoal : null;
    if (!goal && g.camera && a === 'idle') {
      // nothing around: idle heroes glance where the player is looking
      const d = g.camera.getWorldDirection(_p); goal = _p.set(this.pos.x + d.x * 10, this.pos.y + 1.5 + d.y * 6, this.pos.z + d.z * 10);
    }
    if (!goal) { ch.lookAt = null; return; }
    if (!ch.lookAt) pt.copy(goal); else pt.lerp(goal, Math.min(1, dt * 5));
    ch.lookAt = pt; ch.lookAtW = this.lookHas ? 1 : 0.6;
  }

  // nearest look candidate in front of the hero (weighted squared distance)
  lookConsider(x, y, z, w) {
    const p = this.pos; const dx = x - p.x, dz = z - p.z, d2 = dx * dx + dz * dz;
    if (d2 > 0.3 && d2 * w < this._lb && dx * Math.sin(this.heading) + dz * Math.cos(this.heading) > -0.25 * Math.sqrt(d2)) { this._lb = d2 * w; (this.lookGoal || (this.lookGoal = new THREE.Vector3())).set(x, y, z); this.lookHas = true; }
  }

  animate(dt, sp, running) {
    const ch = this.char; const g = this.game;
    ch.vy = this.onGround ? 0 : this.vy;
    if (this.action) { ch.lookAt = null; this.feet(dt, 'action'); ch.update(dt, sp); return; }
    let a = 'idle';
    if (this.state === 'swim') a = sp > 0.4 ? 'swim' : 'tread';
    else if (this.state === 'dive') a = 'dive';
    else if (!this.onGround) a = this.vy > 0 ? 'jump' : (this.pos.y - (this.groundY ?? this.pos.y) > 1.2 ? 'fall' : 'jump');
    else if (this.knock > 0) a = 'hit';
    else if (sp > 0.35) a = this.slip ? 'fall' : running && sp > 4.5 ? 'run' : 'walk';
    else if (this.pose) a = this.pose;
    if (sp > 0.35 || !this.onGround) this.pose = null;
    // let go of the stick mid-sprint: a quick brake
    if (this.lastA === 'run' && a !== 'run' && this.onGround && sp > 4 && this.lastMag < 0.2) ch.brake(clamp((sp - 3) / 4, 0.3, 1));
    this.lastA = a;
    ch.play(a);
    this.feet(dt, a); this.lookTarget(dt, a);
    const sw0 = ch.swimP;
    ch.update(dt, sp);
    // a hand enters the water at the front of each stroke: a small splash on that side
    if (a === 'swim' && Math.floor(ch.swimP / Math.PI) !== Math.floor(sw0 / Math.PI) && (g.camera?.position.distanceToSquared(this.pos) ?? 0) < 900) {
      const side = Math.floor(ch.swimP / Math.PI) & 1 ? -1 : 1; const h = this.heading;
      g.particles?.splash(_p.set(this.pos.x + Math.sin(h) * 0.85 + Math.cos(h) * 0.22 * side, this.waterY, this.pos.z + Math.cos(h) * 0.85 - Math.sin(h) * 0.22 * side), 0.2);
    }
    // footsteps
    if (this.onGround && sp > 0.5 && (a === 'walk' || a === 'run')) {
      const ph = Math.floor(ch.phase / Math.PI);
      if (ph !== this.stepPhase) {
        this.stepPhase = ph; const surf = this.surfaceHere();
        g.audio?.play('foot' + surf[0].toUpperCase() + surf.slice(1), { volume: running ? 0.8 : 0.55 });
        // the planted foot: kick up a puff of sand / snow / dust, or a little splash when wading
        const side = (ph & 1) ? 1 : -1; const fx = this.pos.x + Math.cos(this.heading) * 0.12 * side, fz = this.pos.z - Math.sin(this.heading) * 0.12 * side;
        if (this.waterY > this.pos.y + 0.04) g.particles?.wade(_p.set(fx, this.waterY, fz), running ? 1.2 : 0.8);
        else if (this.wetT > 2) g.particles?.wade(_p.set(fx, this.pos.y + 0.02, fz), 0.45); // still dripping: wet footprints
        else if (surf === 'sand' || surf === 'snow') g.particles?.footDust(_p.set(fx, this.pos.y + 0.05, fz), surf === 'snow' ? 0xffffff : 0xe8d6a8, running ? 2 : 1, running ? 1 : 0.8);
        else if (surf === 'grass' && running) g.particles?.footDust(_p.set(fx, this.pos.y + 0.05, fz), 0xb7c97a, 1, 0.8);
      }
    }
    // fresh out of the water: drops keep falling off the clothes for a few seconds
    if (this.wetT > 0) {
      this.wetT -= dt; this.dripT = (this.dripT || 0) - dt * (0.6 + this.wetT * 1.6);
      if (this.dripT <= 0 && this.state === 'ground' && (g.camera?.position.distanceToSquared(this.pos) ?? 1e9) < 400) { this.dripT = 0.12 + Math.random() * 0.1; DRIP.floor = this.pos.y; _p2.set(this.pos.x, this.pos.y + 0.85, this.pos.z); g.particles?.emit(DRIP); }
    }
    if (this.state === 'swim' && sp > 0.5 && Math.random() < dt * 1.2) g.particles?.splash(_p.set(this.pos.x - Math.sin(this.heading) * 0.9, this.waterY, this.pos.z - Math.cos(this.heading) * 0.9), 0.15); // kick froth
  }
  surfaceHere() {
    if (this._gc) return this.space.surface || 'wood';
    if (!this.space.terrain) return this.space.surface || 'stone';
    return this.game.world?.surfaceAt(this.pos.x, this.pos.z, this.pos.y) || 'sand';
  }
  dustColor() { const s = this.surfaceHere(); return s === 'snow' ? 0xffffff : s === 'grass' ? 0xb7c97a : s === 'stone' ? 0xbbb2a5 : 0xe6d3a3; }

  knockBack(fromX, fromZ, power = 6) {
    const dx = this.pos.x - fromX, dz = this.pos.z - fromZ; const d = Math.hypot(dx, dz) || 1;
    this.vel.set(dx / d * power, dz / d * power); this.vy = 5; this.onGround = false; this.state = 'air'; this.knock = 0.7; this.char.play('hit', true);
    this.game.particles?.hitBonk(_p.set(this.pos.x, this.pos.y + 1.8, this.pos.z)); this.game.audio?.play('hit');
  }

  sync(dt) {
    this.group.position.copy(this.pos);
    // stairs, kerbs and rocks: the body eases up or down a step instead of popping (visual only)
    // (only sudden steps are eased: a smooth slope is followed exactly)
    const step = this.pos.y - (this.visY ?? this.pos.y); this.visY = this.pos.y;
    const grounded = this.onGround && this.state === 'ground'; const was = this._wasG; this._wasG = grounded;
    if (grounded && was && Math.abs(step) > 0.07 && Math.abs(step) < 0.6) this.stepOff = (this.stepOff || 0) - step;
    this.stepOff = grounded && Math.abs(this.stepOff || 0) < 0.6 ? (this.stepOff || 0) * Math.exp(-(dt || 0) * 14) : 0;
    this.group.position.y += this.stepOff;
    // swimming the crawl the body lies along the surface (the rig pivots at the feet, so lift it); treading water stays upright
    this.swimLift = damp(this.swimLift || 0, this.state === 'swim' && this.char.anim === 'swim' ? 0.62 : 0, 4, dt || 0);
    if (this.state === 'swim') this.group.position.y += Math.sin(this.game.time * 2.2) * 0.04 + this.swimLift;
    this.group.rotation.y = this.heading;
  }
}
export const PLAYER_RADIUS = R;
export { wrapAngle, lerp };
