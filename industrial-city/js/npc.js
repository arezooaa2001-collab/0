import { THREE, G, rand, randi, pick, clamp, damp, dampAngle, angDiff, smooth, PI, CHAT_LINES } from './core.js';
import { Humanoid, randomLook } from './character.js';
import { moveBody, standSpot, STAND_OFF } from './physics.js';
import { labelCanvas, bubbleCanvas } from './textures.js';
import { SeatSeq } from './vehicles.js';
import { emit } from './particles.js';
import { Audio } from './audio.js';

const bubbleCache = new Map();
function bubbleTex(text) {
  if (!bubbleCache.has(text)) { const t = new THREE.CanvasTexture(bubbleCanvas(text)); t.colorSpace = THREE.SRGBColorSpace; bubbleCache.set(text, t); }
  return bubbleCache.get(text);
}
const _v = new THREE.Vector3();

// nearest collider surface point to face while working
function faceTarget(x, z) {
  let best = null, bd = 3.2;
  for (const c of G.colliders) {
    if (c.dyn || c.tag === 'veh' || c.y1 < 0.4) continue;
    const dx = x - c.x, dz = z - c.z;
    if (Math.abs(dx) > c.br + bd || Math.abs(dz) > c.br + bd) continue;
    let px, pz, d;
    if (c.t === 1) { const l = Math.hypot(dx, dz) || 1; d = l - c.r; px = c.x + (dx / l) * c.r; pz = c.z + (dz / l) * c.r; }
    else {
      const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c;
      const qx = clamp(lx, -c.hx, c.hx), qz = clamp(lz, -c.hz, c.hz);
      d = Math.hypot(lx - qx, lz - qz);
      px = c.x + qx * c.c + qz * c.s; pz = c.z - qx * c.s + qz * c.c;
    }
    if (d < bd) { bd = d; best = [px, pz]; }
  }
  return best;
}

export class Worker {
  constructor(i, job, color, look) {
    this.i = i; this.name = G.npcNames[i % G.npcNames.length];
    this.hum = new Humanoid(look || randomLook()); this.root = this.hum.root;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.r = 0.27; this.h = 1.78; this.grounded = true; this.groundY = 0;
    this.facing = rand(-PI, PI); this.speed = rand(1.3, 1.65);
    this.state = 'idle'; this.timer = rand(0.5, 3);
    this.path = null; this.pi = 0; this.target = null; this.anim = null; this.spotI = randi(0, 5);
    this.seq = null; this.seated = null; this.vehicle = null; this.seqSpeed = 0; this.seatSit = 0; this.sway = 0;
    this.stuckT = 0; this.lastP = new THREE.Vector3(); this.emote = null; this.emoteT = 0; this.greeted = 0;
    this.chatW = 0; this.lookYaw = 0; this.visY = 0;
    this.fixed = false; this.plan = null; this.acts = []; this.act = null; this.carryN = 0; this.carryKind = null; this._pout = [0, 0, 0];
    this.color = color;
    // floating name + task label
    this.labelCv = null;
    this.labelMat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, opacity: 0.95 });
    this.label = new THREE.Sprite(this.labelMat); this.label.scale.set(1.7, 0.425, 1); this.label.position.y = 2.32; this.label.renderOrder = 5;
    this.root.add(this.label);
    this.bubbleMat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false });
    this.bubble = new THREE.Sprite(this.bubbleMat); this.bubble.scale.set(1.9, 0.475, 1); this.bubble.position.y = 2.82; this.bubble.visible = false; this.bubble.renderOrder = 6;
    this.root.add(this.bubble); this.bubbleT = 0;
    this.setJob(job);
  }
  setTask(text) {
    if (this.taskText === text) return;
    this.taskText = text;
    const old = this.labelMat.map;
    const t = new THREE.CanvasTexture(labelCanvas(this.name, text, this.color)); t.colorSpace = THREE.SRGBColorSpace;
    this.labelMat.map = t; this.labelMat.needsUpdate = true;
    if (old) old.dispose();
  }
  setJob(job) { this.job = job; this.setTask(job ? job.title : 'استراحت'); }
  say(text, dur = 3.2) { this.bubbleMat.map = bubbleTex(text); this.bubbleMat.needsUpdate = true; this.bubble.visible = true; this.bubbleT = dur; const P = G.player; if (P && Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z) < 10) Audio.play('chat'); }
  place(x, z, yaw, y = 0) {
    if (this.root.parent !== G.scene) G.scene.attach(this.root);
    this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.facing = yaw ?? this.facing; this.visY = y;
    this.root.position.copy(this.pos); this.root.rotation.set(0, this.facing, 0);
    this.state = 'idle'; this.timer = rand(0.3, 2); this.path = null;
  }
  goTo(x, z, then, anim) {
    const p = G.nav.path(this.pos.x, this.pos.z, x, z);
    if (!p) { this.state = 'idle'; this.timer = rand(1, 3); return false; }
    this.path = p; this.pi = 0; this.state = 'walk'; this.then = then; this.anim = anim; this.target = [x, z];
    this.stuckT = 0; this.lastP.copy(this.pos); this.repaths = 0;
    return true;
  }
  nextJob() {
    const r = Math.random();
    if (this.job && r < 0.78) {
      const s = this.job.spots[this.spotI++ % this.job.spots.length];
      const jx = s[0] + rand(-0.35, 0.35), jz = s[1] + rand(-0.35, 0.35);
      // don't share a spot with another worker
      if (G.npcs.some((n) => n !== this && n.target && Math.hypot(n.target[0] - jx, n.target[1] - jz) < 1.1)) { this.wander(); return; }
      this.goTo(jx, jz, 'work', s[2]);
    } else this.wander();
  }
  wander() {
    const fs = G.zone.freeSpots;
    if (fs && fs.length) { const s = pick(fs); this.goTo(s[0], s[1], 'look'); }
    else { this.state = 'idle'; this.timer = rand(2, 4); }
  }
  // ----- vehicle -----
  board(veh) {
    this.vehicle = veh;
    const e = veh.entry[0];
    veh.toWorld(e[0], 0, e[2], _v);
    this.state = 'toVeh'; this.setTask('سوار شدن به ' + (veh.type === 'bus' ? 'اتوبوس' : 'کامیون'));
    this.cancelWork();
    const p = G.nav.path(this.pos.x, this.pos.z, _v.x, _v.z);
    this.path = p || [[_v.x, _v.z]]; this.pi = 0; this.stuckT = 0; this.lastP.copy(this.pos);
  }
  enterVehicle() {
    const veh = this.vehicle;
    const seats = veh.freeSeats();
    if (!seats.length) { this.vehicle = null; this.setJob(this.job); this.state = 'idle'; this.timer = 2; return; }
    // fill from the back so the aisle stays clear, but not perfectly ordered
    seats.sort((a, b) => (veh.type === 'bus' ? a.z - b.z : Math.abs(b.z) - Math.abs(a.z)) + rand(-0.8, 0.8));
    const seat = seats[0];
    seat.reserved = true;
    this.seq = new SeatSeq(this, veh, seat, 'sit', veh.entry.slice(1));
    this.state = 'seq';
    veh.passengers.push(this);
  }
  exitVehicle(extraLocal) {
    if (!this.seated) return;
    this.seq = new SeatSeq(this, this.vehicle, this.seated, 'stand', extraLocal);
    this.seated = null; this.state = 'seq';
  }
  cancelWork() { this.anim = null; this.workT = 0; }
  setCarryItem(kind, n = 1) { this.carryKind = kind || null; this.carryN = kind ? n : 0; this.hum.setCarry(this.carryKind, this.carryN); }

  // ----- station work: a fixed worker runs a plan, a queue of small acts -----
  // {go:[x,z]} walk there on the nav grid, {walk:[[x,z],...]} walk straight through points,
  // either can carry face: yaw for when it arrives; {face: yaw}; {anim, dur} work pose for a
  // while; {dur} wait; {until: fn, max} wait for a condition (on timeout the queue is dropped);
  // {carry: kind|null, n}; {fn} run once (returning false drops the rest); {say}; {task};
  // {sit: seconds} sit down where it stands (a sofa or bench behind it) and get up again.
  setPlan(plan, title) { this.plan = plan; this.fixed = true; this.job = null; this.acts = []; this.act = null; this.state = 'plan'; this.setTask(title || plan.title || 'کار'); }
  actStart(A) {
    A.el = 0; A.st = 0; A.stuck = 0;
    this.anim = A.anim || null;
    if (A.carry !== undefined) this.setCarryItem(A.carry, A.n || 1);
    if (A.say) this.say(A.say);
    if (A.task) this.setTask(A.task);
    if (A.go) { const p = G.nav.path(this.pos.x, this.pos.z, A.go[0], A.go[1]); this.path = p || [[A.go[0], A.go[1]]]; this.pi = 0; }
    else if (A.walk) { this.path = A.walk.map((q) => [q[0], q[1]]); this.pi = 0; }
    this.lastP.copy(this.pos);
    if (A.fn && A.fn(this) === false) this.acts.length = 0;
  }
  runPlan(dt) {
    const out = this._pout; out[0] = 0;
    let A = this.act;
    for (let guard = 0; !A && guard < 12; guard++) {
      if (!this.acts.length) { const nx = this.plan.next(this); this.acts = nx && nx.length ? nx : [{ dur: 1 }]; }
      A = this.acts.shift(); this.act = A; this.actStart(A);
      if (!(A.go || A.walk || A.face != null || A.dur != null || A.until || A.sit)) { this.act = A = null; }
    }
    if (!A) return out;
    A.el += dt;
    let done = false;
    if (A.go || A.walk) {
      const wp = this.path && this.path[this.pi];
      if (!wp) done = true;
      else {
        const dx = wp[0] - this.pos.x, dz = wp[1] - this.pos.z, d = Math.hypot(dx, dz), last = this.pi === this.path.length - 1;
        if (d < (last ? 0.1 : 0.35)) { this.pi++; if (this.pi >= this.path.length) done = true; }
        else { out[0] = last ? Math.min(this.speed, d * 2.6 + 0.22) : this.speed; out[1] = dx / d; out[2] = dz / d; }
        // stuck: try a new path, then give the act up
        A.st += dt;
        if (!done && A.st > 1.4) {
          const fin = this.path[this.path.length - 1];
          if (this.pos.distanceTo(this.lastP) < 0.25 && Math.hypot(fin[0] - this.pos.x, fin[1] - this.pos.z) < 0.75) done = true;   // close enough; someone else is on the spot
          else if (this.pos.distanceTo(this.lastP) < 0.25) {
            A.stuck++;
            if (A.stuck >= 3) { done = true; G.npcStuck = (G.npcStuck || 0) + 1; if (G.debugStuck) G.debugStuck.push([this.name || '', this.job && this.job.title, this.plan && this.plan.title, +this.pos.x.toFixed(1), +this.pos.z.toFixed(1), this.path[this.path.length - 1]]); }
            else if (A.go) { const t = this.path[this.path.length - 1], p = G.nav.path(this.pos.x + rand(-0.4, 0.4), this.pos.z + rand(-0.4, 0.4), t[0], t[1]); if (p) { this.path = p; this.pi = 0; } }
          }
          A.st = 0; this.lastP.copy(this.pos);
        }
      }
      if (done && A.face != null) { this.act = { face: A.face }; this.actStart(this.act); return out; }
    } else if (A.face != null) {
      this.facing = dampAngle(this.facing, A.face, 9, dt);
      if (Math.abs(angDiff(this.facing, A.face)) < 0.06 || A.el > 1.0) { this.facing = A.face; done = true; }
    } else if (A.until) {
      if (A.until(this)) done = true;
      else if (A.el > (A.max || 1e9)) { this.acts.length = 0; done = true; }
    } else if (A.sit) {
      if (A.el >= A.sit) done = true;
    } else if (A.dur != null && A.el >= A.dur) done = true;
    if (done) { this.act = null; this.anim = null; }
    return out;
  }

  update(dt, player) {
    const h = this.hum;
    this.bubbleT -= dt; if (this.bubbleT <= 0) this.bubble.visible = false;
    // distance culling of labels
    const dP = player ? Math.hypot(player.pos.x - this.root.position.x, player.pos.z - this.root.position.z) : 99;
    const inVeh = !!(this.seq || this.seated);
    this.label.visible = dP < 22 && !(inVeh && G.trip && G.trip.state === 'travel');
    // ---------- scripted ----------
    if (this.seq) {
      if (this.seq.update(dt)) {
        const mode = this.seq.mode; const seat = this.seq.seat; this.seq = null;
        if (mode === 'sit') { this.seated = seat; this.state = 'seated'; }
        else {
          // left the vehicle: back in the world
          this.root.getWorldPosition(_v);
          const yaw = this.facing + this.vehicle.group.rotation.y;
          G.scene.attach(this.root);
          const vi = this.vehicle.passengers.indexOf(this); if (vi >= 0) this.vehicle.passengers.splice(vi, 1);
          this.vehicle = null;
          this.pos.set(_v.x, 0, _v.z); this.facing = yaw; this.root.rotation.set(0, yaw, 0); this.vel.set(0, 0, 0);
          this.state = 'idle'; this.timer = rand(0.2, 1.2); this.setJob(this.job);
        }
      }
    }
    if (this.seq || this.seated) {
      if (this.seated && Math.random() < dt * 0.02 && G.trip && G.trip.state === 'travel') this.say(pick(['چقدر راه مونده؟', 'منطقه جدید، کار جدید!', 'یه چرت بزنم...', 'جاده قشنگیه!', 'راننده تند نرو!']));
      this.lookYaw = this.seated ? Math.sin(G.t * 0.25 + this.i) * 0.5 : 0;
      h.update(dt, { speed: this.seqSpeed, sit: this.seatSit, grounded: true, sway: this.sway, lookYaw: this.lookYaw, chat: this.bubble.visible });
      return;
    }
    // ---------- brain ----------
    let want = 0, wx = 0, wz = 0;
    switch (this.state) {
      case 'idle':
        this.timer -= dt;
        if (this.timer <= 0) this.nextJob();
        break;
      case 'plan': { const o = this.runPlan(dt); want = o[0]; wx = o[1]; wz = o[2]; break; }
      case 'work':
        if (this.stepTo) {
          const st = this.stepTo, dx = st.x - this.pos.x, dz = st.z - this.pos.z, d = Math.hypot(dx, dz);
          st.t += dt;
          if (d < 0.04 || st.t > 1.5) this.stepTo = null;
          else { want = Math.min(1.2, d * 5 + 0.2); wx = dx / d; wz = dz / d; break; }
        }
        this.timer -= dt;
        if (this.timer <= 0) { this.anim = null; this.state = 'idle'; this.timer = rand(0.4, 2.2); if (Math.random() < 0.15) this.say(pick(['تموم شد!', 'این یکی درست شد.', 'بریم سراغ بعدی.', 'هوف، خسته شدم!'])); }
        else if (this.anim === 'weld' && Math.random() < 0.5) { h.B.handR.getWorldPosition(_v); emit.weld(_v.x, _v.y, _v.z); }
        else if (this.anim === 'drill' && Math.random() < 0.12) { h.B.handR.getWorldPosition(_v); emit.sparks(_v.x, _v.y, _v.z, 1); }
        break;
      case 'look':
        this.timer -= dt; this.lookYaw = Math.sin(G.t * 0.8 + this.i) * 0.7;
        if (this.timer <= 0) { this.lookYaw = 0; this.state = 'idle'; this.timer = rand(0.2, 1); }
        break;
      case 'chat': {
        this.timer -= dt;
        const o = this.partner;
        if (o) this.facing = dampAngle(this.facing, Math.atan2(o.pos.x - this.pos.x, o.pos.z - this.pos.z), 6, dt);
        if (this.timer <= 0 || !o || o.state !== 'chat') { this.state = 'idle'; this.timer = rand(0.5, 1.5); this.partner = null; }
        break;
      }
      case 'waitDoor': {
        const v = this.vehicle;
        if (!v || !v.parked) { this.vehicle = null; this.state = 'idle'; this.timer = 1; this.setJob(this.job); break; }
        v.toWorld(v.entry[1][0], 0, v.entry[1][2], _v);
        this.facing = dampAngle(this.facing, Math.atan2(_v.x - this.pos.x, _v.z - this.pos.z), 6, dt);
        if (G.t >= (v.nextEntry || 0)) { v.nextEntry = G.t + 1.7; this.enterVehicle(); }
        break;
      }
      case 'walk': case 'toVeh': {
        const wp = this.path && this.path[this.pi];
        if (!wp) { this.arrive(); break; }
        const dx = wp[0] - this.pos.x, dz = wp[1] - this.pos.z, d = Math.hypot(dx, dz);
        const last = this.pi === this.path.length - 1;
        if (d < (last ? 0.25 : 0.6)) { this.pi++; if (this.pi >= this.path.length) this.arrive(); break; }
        const sp = this.state === 'toVeh' ? this.speed * 2.15 : this.speed;
        want = last ? Math.min(sp, d * 2 + 0.3) : sp; wx = dx / d; wz = dz / d;
        // stuck detection
        this.stuckT += dt;
        if (this.stuckT > 1.6) {
          if (this.pos.distanceTo(this.lastP) < 0.35) {
            this.repaths++;
            if (this.repaths > 3) { if (this.state === 'toVeh') { this.path = [[this.path[this.path.length - 1][0], this.path[this.path.length - 1][1]]]; this.pi = 0; this.pos.x += wx * 0.4; this.pos.z += wz * 0.4; } else { this.state = 'idle'; this.timer = 1; this.path = null; } }
            else { const t = this.path[this.path.length - 1]; const p = G.nav.path(this.pos.x + rand(-0.5, 0.5), this.pos.z + rand(-0.5, 0.5), t[0], t[1]); if (p) { this.path = p; this.pi = 0; } }
          }
          this.stuckT = 0; this.lastP.copy(this.pos);
        }
        break;
      }
    }
    if (this.seq) return; // just stepped into a vehicle: the seat sequence owns the transform now
    // greet / react to the player
    const planBusy = this.fixed && (this.carryN > 0 || want > 0.1 || this.anim);
    if (player && dP < 3.2 && this.state !== 'toVeh' && G.t > this.greeted && !player.busy && !planBusy) {
      this.greeted = G.t + rand(40, 80);
      if (this.state === 'idle' || this.state === 'look' || Math.random() < 0.3) { this.emote = 'wave'; this.emoteT = 1.8; this.say(pick(this.lines || CHAT_LINES)); }
    }
    if (player && player.emote === 'wave' && dP < 9 && !this.emote && this.state !== 'toVeh' && !planBusy && Math.random() < dt * 2) { this.emote = 'wave'; this.emoteT = 1.6; }
    if (player && player.emote === 'dance' && dP < 9 && !this.emote && this.state !== 'toVeh' && this.state !== 'work' && !this.fixed && Math.random() < dt * 0.6) { this.emote = 'dance'; this.emoteT = 4; }
    if (this.emote) { this.emoteT -= dt; if (this.emoteT <= 0) this.emote = null; }
    if (this.emote && (this.state === 'walk' || this.state === 'plan')) want *= 0.0;
    // separation from other people
    let sx = 0, sz = 0;
    const others = G.npcs;
    for (const o of others) {
      if (o === this || o.seq || o.seated) continue;
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < 0.64 && d2 > 1e-6) { const d = Math.sqrt(d2); sx += (dx / d) * (0.8 - d) * 4; sz += (dz / d) * (0.8 - d) * 4; }
    }
    if (player && !player.busy) { const dx = this.pos.x - player.pos.x, dz = this.pos.z - player.pos.z, d = Math.hypot(dx, dz); if (d < 0.75 && d > 1e-4) { sx += (dx / d) * (0.75 - d) * 5; sz += (dz / d) * (0.75 - d) * 5; } }
    // sitting (sofa, bench): ease down and back up, stay put meanwhile
    const SA = this.state === 'plan' && this.act && this.act.sit ? this.act : null;
    this.sitV = SA ? Math.min(smooth(clamp(SA.el / 1.1, 0, 1)), smooth(clamp((SA.sit - SA.el) / 1.0, 0, 1))) : 0;
    if (this.sitV > 0) { want = 0; sx = sz = 0; }
    const tx = wx * want + sx, tz = wz * want + sz;
    this.vel.x = damp(this.vel.x, tx, 8, dt); this.vel.z = damp(this.vel.z, tz, 8, dt);
    if (this.state === 'work' && this.face != null) this.facing = dampAngle(this.facing, this.face, 6, dt);
    else if (want > 0.1) this.facing = dampAngle(this.facing, Math.atan2(wx, wz), 7, dt);
    if (SA) {
      // seated: slide back onto the seat and up again, no physics meanwhile
      if (!SA.p0) SA.p0 = [this.pos.x, this.pos.z];
      if (SA.at) { this.pos.x = SA.p0[0] + (SA.at[0] - SA.p0[0]) * this.sitV; this.pos.z = SA.p0[1] + (SA.at[1] - SA.p0[1]) * this.sitV; }
      this.vel.set(0, 0, 0); this.grounded = true;
    } else moveBody(this, dt, G.colliders);
    if (this.grounded && Math.abs(this.pos.y - this.visY) < 0.5) this.visY = damp(this.visY, this.pos.y, 18, dt); else this.visY = this.pos.y;
    this.root.position.set(this.pos.x, this.visY, this.pos.z);
    this.root.rotation.y = this.facing;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    h.update(dt, {
      speed: hs, run: clamp((hs - 2) / 3, 0, 1), grounded: this.grounded, vy: this.vel.y,
      work: (this.state === 'work' || this.state === 'plan') && !this.emote && !this.stepTo ? this.anim : null, emote: this.emote, emoteT: this.emoteT,
      carry: this.carryN > 0, phone: !!(this.job && this.job.phone) && !this.carryN,
      lookYaw: this.lookYaw, chat: this.bubble.visible, sit: this.sitV,
    });
  }
  arrive() {
    if (this.state === 'toVeh') { this.state = 'waitDoor'; return; }
    this.path = null;
    if (this.then === 'work' && this.anim) {
      this.state = 'work'; this.timer = rand(7, 16);
      // surveyors on the sidewalk look along the street, not at a wall
      if (this.anim === 'phone') { this.face = this.facing + (Math.random() < 0.5 ? 0 : PI); this.stepTo = null; return; }
      const f = faceTarget(this.pos.x, this.pos.z);
      this.face = f ? Math.atan2(f[0] - this.pos.x, f[1] - this.pos.z) : this.facing;
      // keep the pose clear of what is being worked on
      this.stepTo = f ? standSpot(f[0], f[1], this.pos.x, this.pos.z, this.pos.y, STAND_OFF[this.anim] || 0.5) : null;
      if (this.stepTo) this.stepTo.t = 0;
    } else {
      // chance to chat with a nearby idle colleague
      const o = G.npcs.find((n) => n !== this && (n.state === 'look' || n.state === 'idle') && !n.seated && !n.seq && n.pos.distanceTo(this.pos) < 5);
      if (o && Math.random() < 0.55) {
        this.state = 'chat'; this.partner = o; this.timer = rand(4, 7);
        o.state = 'chat'; o.partner = this; o.timer = this.timer + 0.3; o.path = null;
        this.say(pick(CHAT_LINES)); setTimeout(() => o.bubbleMat && o.say(pick(['آره والا!', 'دقیقاً!', 'باشه، حواسم هست.', 'ممنون رفیق!', 'خسته نباشی!'])), 1500);
      } else { this.state = 'look'; this.timer = rand(1.5, 4); }
    }
  }
  dispose() {
    if (this.labelMat.map) this.labelMat.map.dispose();
    this.labelMat.dispose(); this.bubbleMat.dispose();
    this.hum.dispose();
  }
}
