import { THREE, G, clamp, damp, dampAngle, angDiff, smooth, lerp, PI } from './core.js';
import { Humanoid } from './character.js';
import { moveBody, GRAVITY, standSpot, STAND_OFF } from './physics.js';
import { TERRAIN, terrainAt } from './terrain.js';
import { Audio } from './audio.js';
import { emit, FX } from './particles.js';
import { M, paint } from './materials.js';
import { GEO } from './build.js';

const WALK = 3.1, RUN = 6.8, JUMP = 8.2, FLIP_VY = 7.4, FLIP_FWD = 8.8, BACK_VY = 10.4, BACK_BWD = 2.8;
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
// launch speed that reaches `extra` metres higher than v would
const higher = (v, extra) => Math.sqrt(v * v + 2 * GRAVITY * extra);
// body radius: standing, while the arms swing up at take-off, and while tucked and turning
const R_BODY = 0.28, R_FLIP = 0.54;
const R_REACH = (type) => (type === 'flip' ? 0.8 : 0.66);

export class Player {
  constructor(look) {
    this.hum = new Humanoid(Object.assign({}, look, { big: true })); this.root = this.hum.root; this.hum.onStep = this.onStep = (s, sp, run) => this.footfall(s, sp, run);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.r = 0.28; this.h = 1.8; this.grounded = true; this.groundY = 0;
    // a person scrambles up a steep grassy bank (slowly); only a near-vertical face stops them
    this.climbMax = 2.75;
    this.jet = { fuel: 1, on: 0, t: 0, out: false };
    this.facing = 0; this.running = false; this.action = null;
    this.carry = { kind: null, n: 0 };
    this.work = null; this.seq = null; this.seated = null; this.vehicle = null;
    this.emote = null; this.emoteT = 0;
    this.seqSpeed = 0; this.seatSit = 0; this.sway = 0;
    this.visY = 0; this.stepAcc = 0; this.turnRate = 0; this.landed = 0;
    this.airTime = 0;
    this.perch = null; this.swingT = 0; this.faceAt = null; this.fly = null; this.boostT = 0;
  }
  setLook(look) {
    const old = this.hum, parent = old.root.parent;
    const h = new Humanoid(Object.assign({}, look, { big: true })); h.onStep = this.onStep;
    h.root.position.copy(old.root.position); h.root.rotation.copy(old.root.rotation);
    if (parent) parent.add(h.root);
    old.dispose();
    this.hum = h; this.root = h.root;
    if (this.carry.n) h.setCarry(this.carry.kind, this.carry.n);
  }
  get busy() { return !!(this.seq || this.seated); }
  place(x, y, z, yaw) {
    if (this.root.parent !== G.scene) G.scene.attach(this.root);
    this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.facing = yaw; this.visY = y; this.grounded = true;
    this.root.position.copy(this.pos); this.root.rotation.set(0, yaw, 0);
    this.action = null; this.r = R_BODY;
  }
  mods() {
    const t = G.save.tools;
    const e = G.save.energy ?? 100, ef = e < 10 ? 0.8 : e < 25 ? 0.9 : e > 85 ? 1.05 : 1;
    return { speed: (1 + 0.08 * (t.boots || 0)) * ef, spring: 1 + 0.08 * (t.spring || 0), cap: 1 + (t.gloves || 0) };
  }
  // sitting on something the player built (chairs, sofas, benches, swings)
  unperch() {
    const P = this.perch; if (!P) return;
    this.perch = null; this.seatSit = 0; this.root.rotation.x = 0;
    if (P.inst && P.inst.st.sitters) P.inst.st.sitters[P.k] = false;
    const y = P.out ? P.out.y : P.inst ? P.inst.y : P.oy;
    if (P.out) { this.pos.set(P.out.x, y, P.out.z); if (P.out.yaw != null) this.facing = P.out.yaw; this.root.rotation.y = this.facing; }
    else this.pos.set(P.x + Math.sin(P.yaw) * 0.12, y, P.z + Math.cos(P.yaw) * 0.12);
    this.vel.set(0, 0, 0); this.visY = y; this.grounded = true;
    this.root.position.copy(this.pos);
    if (P.onLeave) P.onLeave(this);
  }
  jump() {
    if (this.perch) { if (!this.perch.lock) this.unperch(); return false; }
    if (!this.grounded && !this.busy && !this.action && this.ab && (this.ab.wallJump(this) || this.ab.airJump(this))) return true;
    if (this.slide) { if (this.ab && this.ab.lowCeil(this)) return false; this.slide = null; this.h = 1.8; }
    if (this.busy || this.action || !this.grounded) return false;
    this.work = null; this.emote = null;
    const v0 = JUMP * this.mods().spring * (this.buffT > 0 ? 1.18 : 1) * (this.hover ? 1.12 : 1);
    this.vel.y = G.save.settings.jumpPlus ? higher(v0, 1) : v0; this.grounded = false;
    Audio.play('jump'); emit.dust(this.pos.x, this.pos.y, this.pos.z, 5, 0.7);
    return true;
  }
  flip(type) {
    if (this.busy || this.action || !this.grounded) return false;
    if (this.carry.n > 0) return false;
    this.work = null; this.emote = null;
    this.action = { type, t: 0, launched: false, air: 0, flight: 0.6 };
    return true;
  }
  startWork(target, dur, anim) {
    if (this.busy || this.action) return;
    this.work = { target, t: 0, dur, anim };
    this.emote = null; this.vel.x = this.vel.z = 0;
    // step back (or in) to a spot where the work pose does not go through the thing being worked on
    const L = target.look || target.pos;
    const spot = standSpot(L.x, L.z, this.pos.x, this.pos.z, this.pos.y, STAND_OFF[anim] || 0.5);
    if (spot) this.work.approach = { x: spot.x, z: spot.z, t: 0 };
    Audio.work(anim);
  }
  endFlip() {
    const A = this.action; this.action = null; this.landed = 1; this.flipLandT = G.t; this.r = R_BODY;
    const st = G.save.stats; if (A.type === 'flip') st.flips = (st.flips || 0) + 1; else st.backflips = (st.backflips || 0) + 1;
    G.game && G.game.tricks && G.game.tricks.add(A.type === 'flip' ? 'flip' : 'back');
    emit.dust(this.pos.x, this.pos.y, this.pos.z, 10, 1.2);
  }
  cancelWork() { if (this.work) { this.work = null; Audio.work(null); } }
  // the jetpack on the worker's back: two tanks, a frame, nozzles; rebuilt with a new look
  jetGear() {
    const chest = this.hum.B.chest;
    if (this.jetModel && this.jetModel.parent === chest) { this.jetModel.visible = true; return; }
    if (!this.jetModel) {
      const g = new THREE.Group(), red = paint(0xb8231c, 0.3, 0.6);
      const part = (geo, mat, x, y, z, sx, sy, sz, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
      part(GEO.box, M.darkSteel, 0, 0.1, -0.16, 0.3, 0.4, 0.05);
      for (const sx of [-0.095, 0.095]) {
        part(GEO.cyl(14), red, sx, 0.12, -0.25, 0.075, 0.42, 0.075);
        part(GEO.sph, red, sx, 0.33, -0.25, 0.075, 0.06, 0.075);
        part(GEO.cyl(12), M.chrome, sx, -0.12, -0.25, 0.055, 0.08, 0.055);
        part(GEO.cyl(12), M.darkSteel, sx, -0.19, -0.25, 0.045, 0.08, 0.06);
        part(GEO.box, M.black, sx * 1.6, 0.18, -0.06, 0.04, 0.5, 0.03, 0.12);
      }
      part(GEO.box, M.chrome, 0, 0.3, -0.25, 0.12, 0.04, 0.05);
      part(GEO.box, M.screen, 0, 0.02, -0.19, 0.08, 0.05, 0.01);
      this.jetNoz = [new THREE.Object3D(), new THREE.Object3D()];
      this.jetNoz[0].position.set(-0.095, -0.25, -0.25); this.jetNoz[1].position.set(0.095, -0.25, -0.25);
      g.add(this.jetNoz[0], this.jetNoz[1]);
      // the flames: two glowing cones per nozzle, bright enough to bloom
      const flame = (r, h, cr, cg, cb, o) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(cr, cg, cb), transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }); const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 12, 1, true), m); c.rotation.x = PI; c.position.y = -h / 2; c.renderOrder = 3; return c; };
      this.jetFl = this.jetNoz.map((n) => {
        const f = new THREE.Group(); f.add(flame(0.075, 0.62, 2.6, 0.9, 0.18, 0.75), flame(0.042, 0.34, 3.2, 2.6, 1.6, 0.9));
        f.visible = false; n.add(f); return f;
      });
      this.jetModel = g;
    }
    chest.add(this.jetModel); this.jetModel.visible = true;
  }
  jetFx(dt) {
    const J = this.jet, q = G.quality === 'low' ? 0.5 : 1;
    for (const f of this.jetFl || []) { f.visible = true; const k = J.on * (0.8 + Math.random() * 0.4); f.scale.set(0.85 + Math.random() * 0.3, k, 0.85 + Math.random() * 0.3); }
    for (const n of this.jetNoz) {
      n.getWorldPosition(_w);
      for (let i = 0; i < 3 * q; i++) FX.add.spawn(_w.x, _w.y, _w.z, (Math.random() - 0.5) * 0.6, -7 - Math.random() * 4, (Math.random() - 0.5) * 0.6, 0.16 + Math.random() * 0.12, 0.42 * J.on, 0.06, 1, 0.55 + Math.random() * 0.25, 0.15, 0.9, 0.4, 0);
      FX.add.spawn(_w.x, _w.y - 0.05, _w.z, 0, -5, 0, 0.08, 0.22, 0.05, 0.7, 0.85, 1, 0.8, 0, 0);
      if (Math.random() < 0.35 * q) FX.smoke.spawn(_w.x, _w.y - 0.3, _w.z, (Math.random() - 0.5) * 0.8, -2.5 - Math.random(), (Math.random() - 0.5) * 0.8, 1 + Math.random() * 0.8, 0.3, 1.6, 0.55, 0.55, 0.57, 0.35, 1.2, -0.4);
    }
    // blasting the ground close below
    if (this.pos.y - (this.groundY || 0) < 3 && Math.random() < 0.5) emit.dust(this.pos.x, this.groundY || 0, this.pos.z, 2, 1.4);
  }
  // a boot comes down: sound and dust just when it does
  footfall(side, speed, run) {
    if (!this.grounded || this.action || this.hover || this.seated || this.seq || this.perch || this.wallrun) return;
    Audio.play(this.groundY > 0.3 ? 'stepMetal' : 'step', lerp(0.6, 1, run));
    if (G.quality === 'low') return;
    const s = Math.sin(this.facing), c = Math.cos(this.facing), x = this.pos.x + c * side * 0.09 + s * 0.3, z = this.pos.z - s * side * 0.09 + c * 0.3, y = Math.max(this.pos.y, 0);
    G.steps && G.steps.add(x, y, z, this.facing, side, speed, run);
  }
  doEmote(name) { if (this.busy || this.action || this.work) return; this.emote = name; this.emoteT = name === 'dance' ? 6 : 3; }

  update(dt, input, camYaw, onWorkDone) {
    const h = this.hum;
    // ---------- scripted seat sequences ----------
    if (this.seq) {
      const done = this.seq.update(dt);
      if (done) {
        const mode = this.seq.mode, seat = this.seq.seat;
        this.seq = null;
        if (mode === 'sit') { this.seated = seat; }
        else {
          this.seated = null;
          // back to the world: keep the exact world transform
          this.root.getWorldPosition(_v);
          const yaw = this.facing + this.vehicle.group.rotation.y;
          G.scene.attach(this.root);
          this.pos.copy(_v); this.vel.set(0, 0, 0); this.facing = yaw; this.visY = _v.y; this.grounded = true;
          this.root.rotation.set(0, yaw, 0);
        }
      }
    }
    if (this.perch) {
      const P = this.perch;
      if (Math.hypot(input.x, input.y) > 0.5 && !P.lock) this.unperch();
      else {
        this.seatSit = P.stand ? 0 : Math.min(1, this.seatSit + dt * 3.5);
        if (!P.swing) { this.pos.set(P.x, P.y, P.z); this.root.position.copy(this.pos); }
        this.root.rotation.y = P.yaw;
        this.vel.set(0, 0, 0); this.facing = P.yaw; this.visY = this.pos.y; this.grounded = true;
        h.update(dt, { speed: 0, sit: smooth(this.seatSit), grounded: true, lookYaw: Math.sin(G.t * 0.3) * 0.4, emote: P.emote || null });
        return;
      }
    }
    if (this.seq || this.seated) {
      h.update(dt, { speed: this.seqSpeed, sit: this.seatSit, grounded: true, sway: this.sway, lookYaw: this.seated ? Math.sin(G.t * 0.3) * 0.4 : 0 });
      return;
    }
    const m = this.mods();
    let ix = input.x, iy = input.y;
    const mag = Math.min(1, Math.hypot(ix, iy));
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let dx = fx * iy + rx * ix, dz = fz * iy + rz * ix;
    const dl = Math.hypot(dx, dz); if (dl > 1e-4) { dx /= dl; dz /= dl; }
    if (this.work && mag > 0.35) this.cancelWork();
    if (this.emote && mag > 0.2) this.emote = null;
    if (this.emote) { this.emoteT -= dt; if (this.emoteT <= 0) this.emote = null; }
    const flying = this.fly != null;
    let maxSp = (this.running ? RUN : WALK) * m.speed * (this.carry.n ? 0.86 : 1) * (flying ? 1.5 : 1);
    let lam = this.grounded || flying ? 11 : 2.2;
    // energy drink, hoverboard, ice underfoot
    if (this.buffT > 0) { this.buffT -= dt; maxSp *= 1.3; if (G.quality !== 'low' && Math.random() < 0.3) emit.trail(this.pos.x, this.pos.y + 0.9, this.pos.z, 0.3, 1, 0.5); }
    if (this.hover) { maxSp *= this.running ? 1.75 : 2.1; if (this.grounded) lam = 4.2; }
    if (this.slip && this.grounded) lam = 0.9;
    // uphill on a hillside: slower the steeper it gets, down to a scramble
    if (this.grounded && !flying && TERRAIN.list.length && mag > 0.05) {
      const p = this.pos, h0 = terrainAt(p.x, p.z, p.y);
      if (h0 > -Infinity && h0 > p.y - 0.3) {
        const h1 = terrainAt(p.x + dx * 0.6, p.z + dz * 0.6, p.y + 2);
        const s = h1 > -Infinity ? (h1 - h0) / 0.6 : 0;
        if (s > 0.45) maxSp *= clamp(1 - (s - 0.45) * 0.32, 0.3, 1);
      }
    }
    let tx = dx * maxSp * mag, tz = dz * maxSp * mag;
    let flipInfo = null;
    // ---------- flips ----------
    const A = this.action;
    if (A) {
      A.t += dt;
      const crouchT = A.type === 'flip' ? 0.11 : 0.15;
      if (!A.launched) {
        tx *= 0.2; tz *= 0.2; lam = 14;
        flipInfo = { dir: A.type === 'flip' ? 1 : -1, rot: 0, tuck: 0, crouch: smooth(Math.min(1, A.t / crouchT)), reach: 0 };
        // step off walls while crouching, so the arm swing and the turn never reach into them
        this.r = R_BODY + (R_REACH(A.type) - R_BODY) * smooth(Math.min(1, A.t / crouchT));
        if (A.t >= crouchT) {
          A.launched = true;
          const f = A.type === 'flip';
          const v0 = (f ? FLIP_VY : BACK_VY) * m.spring, vy = G.save.settings.flipPlus ? higher(v0, 1) : v0;
          this.vel.y = vy; this.grounded = false;
          const sx = Math.sin(this.facing), sz = Math.cos(this.facing);
          const hv = f ? FLIP_FWD * m.speed : -BACK_BWD;
          this.vel.x = sx * hv; this.vel.z = sz * hv;
          A.flight = (2 * vy) / (GRAVITY * (G.grav || 1));
          Audio.play('flip'); emit.dust(this.pos.x, this.pos.y, this.pos.z, 8, 1);
        }
      } else {
        A.air += dt;
        const p = clamp(A.air / (A.flight * 0.9), 0, 1);
        const rot = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        const tuck = smooth(clamp(p * 3.2, 0, 1)) * smooth(clamp((1 - p) * 3.6, 0, 1));
        const reach = clamp(1 - A.air / 0.16, 0, 1);
        flipInfo = { dir: A.type === 'flip' ? 1 : -1, rot, tuck, crouch: 0, reach };
        // the turning body reaches out further than the standing one: keep it that far from walls
        const grow = 1 - smooth(clamp((p - 0.88) / 0.12, 0, 1));
        this.r = R_BODY + (R_FLIP + (R_REACH(A.type) - R_FLIP) * (1 - smooth(clamp((A.air - 0.26) / 0.14, 0, 1))) - R_BODY) * grow;
        // keep the launch momentum, allow light steering
        tx = this.vel.x + dx * mag * 1.5; tz = this.vel.z + dz * mag * 1.5; lam = 1.2;
        if (G.quality !== 'low' && p > 0.1 && p < 0.9) { h.B.handR.getWorldPosition(_w); emit.trail(_w.x, _w.y, _w.z, 1, 0.8, 0.4); h.B.footL.getWorldPosition(_w); emit.trail(_w.x, _w.y, _w.z, 0.5, 0.8, 1); }
        if (this.grounded && A.air > 0.1) { this.endFlip(); flipInfo = null; }
        if (A.air > 3) { this.action = null; this.r = R_BODY; }
      }
    }
    // launched by a pad: keep the momentum, steer a little
    if (this.boostT > 0) {
      this.boostT -= dt;
      if (this.grounded && this.airTime === 0 && this.boostT < 1.45) this.boostT = 0;
      else { tx = this.vel.x + dx * mag * 2; tz = this.vel.z + dz * mag * 2; lam = 1.2; if (G.quality !== 'low') emit.trail(this.pos.x, this.pos.y + 1, this.pos.z, 1, 0.7, 0.3); }
    }
    // ---------- velocity & facing ----------
    if (this.work) {
      tx = 0; tz = 0;
      const ap = this.work.approach;
      if (ap) {
        ap.t += dt;
        const ax = ap.x - this.pos.x, az = ap.z - this.pos.z, ad = Math.hypot(ax, az);
        if (ad < 0.03 || ap.t > 1.4) this.work.approach = null;
        else { const sp = Math.min(1.6, ad * 6 + 0.25); tx = (ax / ad) * sp; tz = (az / ad) * sp; lam = 16; }
      }
    }
    // ---------- jetpack: hold jump in the air to fly ----------
    const J = this.jet, jlv = G.save.tools.jetpack || 0;
    if (jlv > 0) {
      this.jetGear();
      const dur = jlv > 1 ? 11 : 6;
      if (this.grounded) { J.fuel = Math.min(1, J.fuel + dt / 3.2); J.out = false; }
      const want = this.jetHold && !flying && !A && !this.work && !(this.boostT > 0) && !this.grounded && this.airTime > 0.2 && J.fuel > 0 && this.carry.n === 0 && this.pos.y < 95;
      J.on = want ? Math.min(1, J.on + dt * 7) : Math.max(0, J.on - dt * 6);
      if (J.on > 0) {
        J.fuel = Math.max(0, J.fuel - (dt / dur) * J.on); J.t += dt;
        tx = dx * maxSp * mag * 1.9; tz = dz * maxSp * mag * 1.9; lam = 2.6;
        if (J.fuel <= 0 && !J.out) { J.out = true; G.ui && G.ui.toast('سوخت جت‌پک تمام شد! روی زمین که بنشینی دوباره پر می‌شود.', 'warn', null, 2600); }
        if (J.t > 1 && G.game && G.game.achieve) { G.game.achieve('jet'); if (this.pos.y > 40) G.game.achieve('jethigh'); }
      }
      Audio.jet(J.on);
    } else if (this.jetModel) { this.jetModel.visible = false; }
    this.vel.x = damp(this.vel.x, tx, lam, dt); this.vel.z = damp(this.vel.z, tz, lam, dt);
    if (J.on > 0) { this.vel.y += (GRAVITY * (G.grav || 1) + (6.5 - this.vel.y) * 3.2) * J.on * dt; this.jetFx(dt); }
    else if (this.jetFl && this.jetFl[0].visible) for (const f of this.jetFl) f.visible = false;
    const prevFacing = this.facing;
    if (this.work) {
      const L = this.work.target.look || this.work.target.pos;
      this.facing = dampAngle(this.facing, Math.atan2(L.x - this.pos.x, L.z - this.pos.z), 10, dt);
    } else if (mag > 0.1 && !(A && A.launched)) this.facing = dampAngle(this.facing, Math.atan2(dx, dz), A ? 6 : 12, dt);
    else if (this.faceAt != null && !A) this.facing = dampAngle(this.facing, this.faceAt, 12, dt);
    this.turnRate = damp(this.turnRate, angDiff(prevFacing, this.facing) / Math.max(dt, 1e-3), 8, dt);
    // ---------- physics ----------
    const wasG = this.grounded;
    this.landV = 0;
    // standing on something that moves (a running conveyor, a box riding it)
    const gc = this.grounded ? this.groundC : null;
    if (gc && (gc.vx || gc.vz) && G.colliders.includes(gc)) { this.pos.x += (gc.vx || 0) * dt; this.pos.z += (gc.vz || 0) * dt; }
    if (flying) {
      // flying while building: no gravity, up and down by hand
      const gk = GRAVITY * (G.grav || 1) * dt;
      this.vel.y = this.fly * 7 + gk;
      if (this.pos.y > 70 && this.fly > 0) this.vel.y = gk;
      this.action = null;
    }
    if (this.ab) this.ab.phys(this, dt, dx, dz, mag);
    moveBody(this, dt, G.colliders, this.inVehicleSkip);
    if (this.pos.y < -20) { this.pos.set(G.zone.spawn.x, 0, G.zone.spawn.z); this.vel.set(0, 0, 0); }
    if (!wasG && this.grounded) {
      const k = clamp(-(this.landV || -4) / 14, 0.25, 1);
      if (this.airTime > 0.18) { this.landed = Math.max(this.landed, k); Audio.play('land', k); emit.dust(this.pos.x, this.pos.y, this.pos.z, Math.round(4 + k * 8), 0.6 + k); }
      if (this.action && this.action.launched) { this.endFlip(); flipInfo = null; }
    }
    this.airTime = this.grounded ? 0 : this.airTime + dt;
    // smooth visual height on steps, but not while jumping
    if (this.grounded && Math.abs(this.pos.y - this.visY) < 0.5) this.visY = damp(this.visY, this.pos.y, 22, dt); else this.visY = this.pos.y;
    this.hoverH = damp(this.hoverH || 0, this.hover ? 0.32 + Math.sin(G.t * 3) * 0.04 : 0, 8, dt);
    this.root.position.set(this.pos.x, this.visY + this.hoverH, this.pos.z);
    this.root.rotation.y = this.facing;
    // ---------- work progress ----------
    if (this.work) {
      const W = this.work, tool = G.save.tools;
      let mul = 1 + 0.2 * (tool.wrench || 0);
      if ((tool.drill || 0) && (W.anim === 'wrench' || W.anim === 'drill')) mul *= 1.8;
      if (!W.approach) W.t += dt * mul;
      W.target.busyWork = true;
      h.B.handR.getWorldPosition(_w);
      if (W.anim === 'weld' && Math.random() < 0.6) emit.weld(_w.x, _w.y, _w.z);
      if (W.anim === 'spray') for (let i = 0; i < 3; i++) emit.water(_w.x, _w.y, _w.z, Math.sin(this.facing) * 6, Math.cos(this.facing) * 6, 0.25);
      if (W.anim === 'drill' && Math.random() < 0.3) emit.sparks(_w.x, _w.y, _w.z, 1);
      if (W.t >= W.dur) { W.target.busyWork = false; this.work = null; Audio.work(null); onWorkDone && onWorkDone(W.target); }
    }
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const runBlend = clamp((hs - WALK * m.speed) / ((RUN - WALK) * m.speed), 0, 1);
    const wr = !!this.wallrun, still = this.hover || this.glide || this.grap || this.slide || this.dash;
    const pose = this.glide ? 'glide' : this.grap ? 'hang' : this.slide ? 'slide' : this.dash ? 'dash' : this.spin ? 'spin' : this.hover && !A ? 'surf' : this.fling ? 'flail' : this.emote;
    h.update(dt, {
      speed: wr ? 7.5 : still ? 0 : hs, run: wr ? 1 : runBlend, grounded: wr || this.grounded || (A && !A.launched) || !!this.glide || !!this.grap || !!this.slide || !!this.dash || (this.hover && !A), vy: this.vel.y,
      flip: flipInfo, carry: this.carry.n > 0, work: this.work && !this.work.approach ? this.work.anim : this.swingT > 0 && mag < 0.2 && !A ? 'hammer' : null,
      emote: pose, landed: this.hover ? 0 : this.landed, turn: this.turnRate,
    });
    this.landed = 0;
    if (this.swingT > 0) { this.swingT -= dt; if (this.swingT <= 0) this.faceAt = null; }
  }
}
