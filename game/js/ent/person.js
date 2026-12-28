// Anybody on two legs: you, the AI players and the friends who joined. Same body, same rules;
// only the source of the intentions (this.in) differs.
import * as THREE from '../vendor/three.js';
import { Avatar } from '../gfx/human.js';
import { clamp, damp, dampAng, lerp, angDiff, smooth, TAU } from '../core/util.js';

const V = THREE.Vector3, RAD = .34, TALL = 1.75; const _v = new V(), _d = new V(), _r = new V(), _f = new V(), _m = new V();
export class Person {
  constructor(g, o) {
    this.g = g; this.id = o.id; this.name = o.name; this.kind = o.kind ?? 'bot'; this.avId = o.av ?? 'h1'; this.color = o.color ?? '#ffffff'; this.p = new V(); this.v = new V(); this.yaw = 0; this.maxHp = 100; this.hp = 100; this.sh = 0; this.st = 'move'; this.alive = true; this.ground = true; this.oy = 0; this.o2 = 1; this.stam = 1; this.heat = 0; this.cool = 0; this.kick = 0; this.kt = 0; this.safe = 3; this.fallV = 0; this.airT = 0; this.jumps = 0;
    this.in = { x: 0, z: 0, up: 0, jump: false, sprint: false, dive: false, fire: false, aim: null, fw: 0, side: 0, lift: 0, boost: false, act: false, brake: false }; this.mods = new Map(); this.perk = o.perk ?? {}; this.score = 0; this.kills = 0; this.av = null; this.veh = null; this.lad = null; this.grap = null; this.dep = -9;
  }
  async body() { this.av = await Avatar.make(this.avId, this.g.base); if (this.dead) return this.av.dispose(); this.av.root.position.copy(this.p); this.g.w.group.add(this.av.root); return this; }
  // timed changes from wishes and perks
  mod(k, v, sec) { if (v === undefined) return (this.mods.get(k)?.v ?? 1) * (this.g.mods[k] ?? 1) * (this.perk[k] ?? 1); this.mods.set(k, { v, t: sec ?? 1e9 }); }
  has(k) { return !!(this.mods.get(k)?.v || this.g.mods[k] || this.perk[k]); }
  get size() { return this.mods.get('size')?.v ?? this.g.mods.size ?? 1; }
  get tall() { return TALL * this.size; }
  place(x, z, y) { const w = this.g.w; this.p.set(x, y ?? w.ph.floor(x, z, 1e4, 0), z); if (y === undefined) this.p.y = w.ph.floor(x, z, w.height(x, z) + 1.2, .6); this.v.set(0, 0, 0); this.st = 'move'; this.ground = true; this.lad = null; this.grap = null; this.kt = 0; }
  chest(out = new V()) { return out.set(this.p.x, this.p.y + 1.25 * this.size * (this.st === 'down' ? .3 : 1), this.p.z); }

  hurt(d, o = {}) {
    if (!this.alive || this.safe > 0 || this.has('god') || this.kind === 'peer' || d <= 0) return 0; if (this.kind === 'me') d *= this.g.diff?.dmg ?? 1; d *= this.mod('armor'); if (this.sh > 0 && o.type !== 'drown') { const q = Math.min(this.sh, d); this.sh -= q; d -= q; }
    this.hp -= d; this.hitT = .22; this.last = o; if (o.push) { this.v.add(o.push); this.ground = false; } this.g.emit('hurt', this, d, o); if (this.hp <= 0) this.die(o); return d;
  }
  heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); }
  die(o = {}) { if (!this.alive) return; this.hp = 0; this.alive = false; this.deadT = 0; this.lad = null; this.grap = null; if (this.veh) this.g.veh.leave(this, true); this.st = 'down'; this.g.emit('died', this, o); }
  knock(vx, vy, vz, t = 1.2) { if (!this.alive || this.safe > 0 || this.has('god')) return; if (this.veh) this.g.veh.leave(this, true); this.lad = null; this.grap = null; this.v.set(vx, vy, vz); this.kt = t; this.ground = false; this.st = 'down'; }
  revive(x, z, y) { this.alive = true; this.hp = this.maxHp; this.sh = this.perk.shield ?? 0; this.safe = 3.5; this.o2 = 1; this.place(x, z, y); this.g.emit('revived', this); }

  step(dt) {
    const g = this.g; for (const [k, m] of this.mods) if ((m.t -= dt) <= 0) this.mods.delete(k); this.safe = Math.max(0, this.safe - dt); this.cool -= dt; this.heat = Math.max(0, this.heat - dt * .42); if (this.over && this.heat < .25) this.over = false; this.kick = damp(this.kick, 0, 14, dt); this.oy = damp(this.oy, 0, 13, dt); this.maxHp = 100 * this.mod('hp'); if (this.hp > this.maxHp) this.hp = this.maxHp; const rg = (this.perk.regen ?? 0) + (this.mods.get('regen')?.v ?? 0); if (rg && this.alive) this.heal(rg * dt);
    if (this.kind === 'peer') return this.follow(dt); if (this.veh) { this.ground = true; this.st = 'sit'; return; }
    const n = Math.min(6, Math.max(1, Math.ceil(this.v.length() * dt / .28))); for (let i = 0; i < n; i++) this.move(dt / n); this.bounds(dt); if (this.in.fire && this.alive && this.kt <= 0 && this.st !== 'climb') this.fire();
  }
  bounds(dt) { const w = this.g.w, lim = w.R0 + 48, d = Math.hypot(this.p.x, this.p.z); this.out = d > w.R0 + 26; if (d > lim) { const k = lim / d; this.p.x *= k; this.p.z *= k; } if (w.env.deadly === 'fall' && this.alive && this.p.y < w.water.level - 5) { this.safe = 0; this.die({ type: 'fall' }); } }

  move(dt) {
    const g = this.g, w = g.w, ph = w.ph, i = this.in, p = this.p, v = this.v, sz = this.size, R = RAD * sz, H = TALL * sz, stp = .55 * Math.max(1, sz), grav = 22 * w.gravity * (g.mods.gravity ?? 1) * (this.mods.get('gravity')?.v ?? 1); const wm = w.water.mode, wl = w.water.level > -500 || w.water.flood.on ? w.water.levelAt(p.x, p.z) : -999, cloud = wm === 4 && !w.water.flood.on; const dep = this.dep = w.env.under || cloud ? -9 : wl - p.y;
    if (!this.alive) { this.deadT += dt; v.x *= Math.exp(-3 * dt); v.z *= Math.exp(-3 * dt); const f = ph.floor(p.x, p.z, p.y, stp); if (dep > .9) { v.y = damp(v.y, 0, 3, dt); p.y = damp(p.y, wl - .55, 2, dt); } else if (p.y > f) { v.y -= grav * dt; p.y = Math.max(f, p.y + v.y * dt); } else v.y = 0; p.x += v.x * dt; p.z += v.z * dt; return; }
    // lava burns and throws you back up
    if (wm === 1 && dep > .02) { this.burn = (this.burn ?? 0) - dt; if (this.burn <= 0) { this.burn = .45; this.hurt(24, { type: 'lava' }); v.y = 9.5; this.ground = false; this.lad = null; w.fx.sparks(_v.set(p.x, wl + .2, p.z), 24, [6, 1.6, .2], 6); g.snd('burn', p, .8); } }
    if (this.has('fly') && this.kt <= 0 && !this.has('nofly')) return this.soar(dt, wl);
    if (this.grap) return this.swing(dt);
    if (this.lad) return this.climb(dt);
    if (this.kt > 0) { this.kt -= dt; this.st = 'down'; } else if (this.st === 'down') this.st = 'move';
    const ctl = this.kt <= 0, swim = dep > 1.22 * sz && wm !== 5; let sp = 6.3 * this.mod('speed'), moving = Math.hypot(i.x, i.z); if (i.sprint && moving > .3 && this.stam > .02 && !swim) { sp *= 1.45; if (!this.has('tireless')) this.stam = Math.max(0, this.stam - dt * .15); } else this.stam = Math.min(1, this.stam + dt * (moving < .2 ? .30 : .17)); if (w.env.under) sp *= .72; if (dep > .5 && !swim) sp *= .62; if (this.has('frozen')) { sp = 0; i.jump = false; }
    if (swim && ctl) {
      this.st = 'swim'; this.ground = false; this.airT = 0; const head = p.y + 1.55 * sz, up = wl - 1.36 * sz; sp = (i.sprint ? 4.8 : 3.4) * this.mod('speed') * (wm === 7 || wm === 6 ? .55 : 1); v.x = damp(v.x, i.x * sp, 4, dt); v.z = damp(v.z, i.z * sp, 4, dt); const want = i.dive ? -2.6 : clamp((w.water.heightAt(p.x, p.z) - 1.36 * sz - p.y) * 3.4, -3, 3.2); v.y = damp(v.y, want, 5, dt); if (i.jump && p.y > up - .35) { v.y = 6.4; this.st = 'air'; i.jump = false; } p.y += v.y * dt; const f = ph.floor(p.x, p.z, p.y, stp); if (p.y < f) { p.y = f; v.y = Math.max(0, v.y); }
      if (head < wl - .1) { this.o2 -= dt / (22 * (this.perk.lungs ?? 1)); if (this.o2 <= 0) { this.o2 = 0; this.hurt(14 * dt, { type: 'drown' }); } } else this.o2 = Math.min(1, this.o2 + dt * .5); p.x += v.x * dt; p.z += v.z * dt; ph.push(p, R, H, stp); if (!this.once) { this.once = true; w.fx.splash(_v.set(p.x, wl, p.z), 1.1); } if (moving > .1) this.yaw = dampAng(this.yaw, Math.atan2(i.x, i.z), 8, dt); this.grabLadder(); return;
    }
    this.once = dep > .4; this.o2 = Math.min(1, this.o2 + dt * .5); if (!ctl) sp = 0; const icy = wm === 5 && Math.abs(dep) < .3 || g.mods.ice, k = !ctl ? (this.ground ? 2.2 : .15) : this.ground ? (icy ? 1.6 : 13) : 2.6; v.x = damp(v.x, i.x * sp, k, dt); v.z = damp(v.z, i.z * sp, k, dt);
    p.x += v.x * dt; p.z += v.z * dt; if (ph.push(p, R, H, stp) && !this.ground && v.y > 0) v.y *= .98;
    let f = ph.floor(p.x, p.z, p.y, stp); const onC = ph.hitC; if (wm === 5 && wl > f) f = wl; const sl = onC || wm === 5 ? 0 : w.t.slopeAt(p.x, p.z);
    if (this.ground) {
      if (sl > 1.15) { const e = .8, gx = (w.height(p.x - e, p.z) - w.height(p.x + e, p.z)) / (2 * e), gz = (w.height(p.x, p.z - e) - w.height(p.x, p.z + e)) / (2 * e), q = Math.min(1.6, sl - 1.1) * 26 * dt; v.x += gx / sl * q; v.z += gz / sl * q; }
      if (i.jump && ctl) { this.leap(); } else if (f >= p.y - .62) { const dy = f - p.y; if (Math.abs(dy) > .02) this.oy = clamp(this.oy - dy, -.6, .6); p.y = f; v.y = 0; if (onC?.vy) p.y += onC.vy * dt; } else { this.ground = false; this.airT = 0; }
    } else {
      this.airT += dt; if (i.jump && ctl && this.jumps < (this.perk.jumps ?? 1) + (this.has('jumps') ? 9 : 0) && this.airT > .12) { this.leap(); w.fx.poof(p, .5); } v.y -= grav * dt; if (v.y < -52) v.y = -52; const y0 = p.y; p.y += v.y * dt; if (v.y > 0) { const c = ph.ceil(p.x, p.z, y0 + H, p.y + H); if (p.y + H > c) { p.y = c - H; v.y = 0; } }
      if (this.v.y < 0) this.grabLadder(); if (p.y <= f && v.y <= .5) { const hit = -v.y; p.y = f; v.y = 0; this.ground = true; this.jumps = 0; if (this.airT > .25) { this.g.emit('land', this, hit); if (this.av && hit > 7) this.av.lt = clamp(hit / 26, .15, .6); w.fx.poof(p, clamp(hit / 26, .2, .7), [.5, .45, .38]); } const lim = 17 * (this.perk.fall ?? 1); if (hit > lim && dep < .5 && !this.has('nofall')) this.hurt((hit - lim) * 6.4, { type: 'fall' }); const bn = this.mods.get('bounce')?.v ?? g.mods.bounce; if (bn && this.alive && ctl) { v.y = Math.min(30, Math.max(hit * .72, 5.5) * Math.sqrt(bn)); this.ground = false; this.airT = .1; p.y += .03; w.fx.poof(p, .5); } }
    }
    if (this.ground && ctl && (this.mods.get('bounce') || g.mods.bounce) && dep < .5) { v.y = 7 * Math.sqrt(this.mods.get('bounce')?.v ?? g.mods.bounce); this.ground = false; this.airT = .1; p.y += .03; }
    this.st = this.kt > 0 ? 'down' : this.ground || this.airT < .09 ? 'move' : 'air'; if (ctl && this.ground) this.grabLadder();
    if (i.aim && (i.fire || this.aimT > 0)) this.yaw = dampAng(this.yaw, Math.atan2(i.aim.x, i.aim.z), 16, dt); else if (moving > .1 && ctl) this.yaw = dampAng(this.yaw, Math.atan2(i.x, i.z), 12, dt); if (dep > .15 && this.ground && moving > .2 && Math.random() < dt * 9) w.fx.p({ x: p.x, y: wl, z: p.z, vx: (Math.random() - .5) * 2, vy: 1.6, vz: (Math.random() - .5) * 2, g: 9, s: .08, s1: .2, life: .4, c: [.8, .88, .9, .6], cell: 6 });
  }
  leap() { if (this.has('nojump')) { this.in.jump = false; return; } this.v.y = 8.5 * Math.sqrt(this.mod('jump')) * (this.g.w.env.under ? .8 : 1); this.ground = false; this.airT = 0; this.jumps++; this.in.jump = false; this.p.y += .02; if (this.av) this.av.once('jump'); this.g.emit('jump', this); }
  soar(dt, wl) { const i = this.in, p = this.p, w = this.g.w, sp = 13 * this.mod('speed') * (i.sprint ? 1.6 : 1); this.lad = null; this.v.x = damp(this.v.x, i.x * sp, 4, dt); this.v.z = damp(this.v.z, i.z * sp, 4, dt); this.v.y = damp(this.v.y, ((i.jumpHeld ? 1 : 0) - (i.dive ? 1 : 0) + (i.lift ?? 0)) * 8, 4, dt); p.addScaledVector(this.v, dt); w.ph.push(p, RAD, this.tall, .4); const f = w.ph.floor(p.x, p.z, p.y, .5), lo = wl > f ? wl + .1 : f; if (p.y < lo) { p.y = lo; this.v.y = Math.max(0, this.v.y); } p.y = Math.min(p.y, 170); this.ground = p.y - f < .05; this.st = this.ground && Math.hypot(i.x, i.z) < .1 ? 'move' : 'fly'; if (Math.hypot(i.x, i.z) > .1) this.yaw = dampAng(this.yaw, Math.atan2(i.x, i.z), 7, dt); }

  grabLadder(force) {
    const L = this.g.w.S.ladders; if (!L || this.kt > 0 || this.noLad > 0 || this.has('noclimb')) { this.noLad -= .02; return false; } const p = this.p, i = this.in;
    for (const l of L) { if (l.off) continue; const nx = Math.sin(l.yaw), nz = Math.cos(l.yaw), dx = p.x - l.x - nx * .42, dz = p.z - l.z - nz * .42; if (dx * dx + dz * dz > (force ? 2.4 : .85) || p.y < l.y0 - 1.1 || p.y > l.y1 + .4) continue; const to = -(i.x * nx + i.z * nz); if (!force && !(to > .35 && p.y < l.y1 - .25) && !(this.st === 'air' && this.v.y < -3 && p.y < l.y1 - .4)) continue; this.ldown = this.st === 'air' && this.v.y < -2 && to < .35; this.lad = l; this.st = 'climb'; this.v.set(0, 0, 0); this.p.y = clamp(p.y, l.y0 + .05, l.y1 - .3); this.oy = 0; this.jumps = 0; this.g.emit('ladder', this); return true; } return false;
  }
  climb(dt) {
    const l = this.lad, i = this.in, p = this.p, nx = Math.sin(l.yaw), nz = Math.cos(l.yaw); if (l.off || this.has('noclimb')) { this.lad = null; this.st = 'air'; return; } if (this.ldown && i.up <= 0) this.ldown = false; const up = this.ldown ? -i.up : i.up; this.st = 'climb'; this.ground = false; const sp = 3.7 * this.mod('climb') * Math.sqrt(this.mod('speed')) * (i.sprint && this.stam > .02 ? 1.3 : 1); if (i.sprint && up > 0) this.stam = Math.max(0, this.stam - dt * .1); this.v.y = damp(this.v.y, up * sp, 14, dt); p.x = damp(p.x, l.x + nx * .43, 16, dt); p.z = damp(p.z, l.z + nz * .43, 16, dt); p.y += this.v.y * dt; this.yaw = dampAng(this.yaw, l.yaw + Math.PI, 16, dt); this.v.x = this.v.z = 0;
    if (i.jump) { i.jump = false; this.lad = null; this.v.set(nx * 5.5, 5, nz * 5.5); this.st = 'air'; this.noLad = .5; this.airT = .1; return; } if (p.y >= l.y1 - .04 && up > 0) { this.lad = null; p.x = l.x - nx * 1.0; p.z = l.z - nz * 1.0; this.oy = -(l.y1 - p.y) - .3; p.y = l.y1 + .02; this.v.set(0, 0, 0); this.st = 'move'; this.ground = true; this.onTop = l.tower; this.g.emit('top', this, l.tower); return; }
    const g = this.g.w.ph.floor(p.x, p.z, p.y, .3); if (p.y <= g + .02 && up <= 0) { this.lad = null; p.y = g; this.st = 'move'; this.ground = true; this.noLad = .3; }
  }
  // grapple: a line to a point that pulls you in
  hook(pt) { this.grap = { p: pt.clone(), t: 0 }; this.lad = null; this.ground = false; this.st = 'air'; const w = this.g.w; w.fx.ribbon({ pts: [new V(), pt.clone()], w: .022, add: false, c: [.12, .12, .13], a: 1, up: r => { if (!this.grap || this.grap.p.distanceToSquared(pt) > .01) { r.dead = true; return; } this.av ? this.av.b.handL.getWorldPosition(r.pts[0]) : this.chest(r.pts[0]); } }); w.fx.sparks(pt, 12, [4, 3.4, 2], 4); this.g.snd('hook', this.p, .8); this.g.emit('hook', this, pt); }
  swing(dt) { const q = this.grap, p = this.p; q.t += dt; _d.subVectors(q.p, _v.set(p.x, p.y + 1.1, p.z)); const L = _d.length(); if (L < 1.5 || q.t > 2.6 || this.in.jump) { this.grap = null; this.v.multiplyScalar(.45); this.v.y = Math.max(this.v.y, 5.5); this.in.jump = false; this.airT = .1; this.st = 'air'; return; } this.v.lerp(_d.multiplyScalar(26 / L), 1 - Math.exp(-7 * dt)); const ox = p.x, oz = p.z; p.addScaledVector(this.v, dt); const hit = this.g.w.ph.push(p, RAD, TALL, .5); const f = this.g.w.ph.floor(p.x, p.z, p.y, .5); if (p.y < f) p.y = f; if (hit && Math.hypot(p.x - ox, p.z - oz) < 3 * dt && q.t > .3) { this.v.y = Math.max(this.v.y, 9); } this.yaw = dampAng(this.yaw, Math.atan2(this.v.x, this.v.z), 8, dt); this.st = 'air'; }

  // energy pistol: heat instead of ammunition
  fire() {
    if (this.cool > 0 || this.over || !this.in.aim) return; const g = this.g, m = this.mod('rate'); g.emit('fired', this); this.cool = .15 / m; this.heat += .062 / this.mod('cooler'); if (this.heat >= 1) { this.over = true; g.emit('overheat', this); } this.kick = 1; this.aimT = 1.2; const d = _d.copy(this.in.aim); const s = (this.kind === 'me' ? .004 : .03) * (1 + this.heat); d.x += (Math.random() - .5) * s; d.y += (Math.random() - .5) * s; d.z += (Math.random() - .5) * s; d.normalize(); const o = this.in.from ? _m.copy(this.in.from) : this.chest(_m).setY(this.p.y + 1.4 * this.size); g.shot(this, o, d, 13 * this.mod('power'));
  }

  // friends: ease towards the last state they sent
  net(s) { this.ns = s; this.nt = 0; if (!this.nseen) { this.nseen = true; this.p.set(s.x, s.y, s.z); this.yaw = s.r; } }
  follow(dt) { const s = this.ns; if (!s) return; this.nt += dt; const px = s.x + (s.vx ?? 0) * Math.min(.25, this.nt), py = s.y + (s.vy ?? 0) * Math.min(.2, this.nt), pz = s.z + (s.vz ?? 0) * Math.min(.25, this.nt); if (Math.hypot(px - this.p.x, pz - this.p.z) > 14) this.p.set(px, py, pz); const ox = this.p.x, oz = this.p.z; this.p.x = damp(this.p.x, px, 11, dt); this.p.y = damp(this.p.y, py, 13, dt); this.p.z = damp(this.p.z, pz, 11, dt); this.yaw = dampAng(this.yaw, s.r, 11, dt); this.v.set(s.vx ?? 0, s.vy ?? 0, s.vz ?? 0); this.st = s.st ?? 'move'; this.ground = this.st === 'move'; if (s.hp !== undefined) this.hp = s.hp; this.alive = this.hp > 0; if (!this.alive) this.st = 'down'; if (s.a) { this.in.aim = (this._na ??= new V()).set(...s.a); this.aimT = .3; } else this.in.aim = null; }

  // put the drawn body where the simulated one is
  draw(dt) {
    const a = this.av, g = this.g; if (!a) return; const cam = g.e.camera.position, d = cam.distanceTo(this.p); a.lod = d < 22 ? 0 : d < 50 ? 1 : d < 100 ? 2 : 3; const far = d > 300, inv = this.has('invisible'); a.root.visible = !far && !this.hide; if (a.scale !== this.size) a.setScale(damp(a.scale, this.size, 5, dt)); if (Math.abs(a.scale - this.size) < .01) a.scale !== this.size && a.setScale(this.size); this.aimT = Math.max(0, (this.aimT ?? 0) - dt);
    if (this.hitT > 0) { this.hitT -= dt; a.glow(0xff2a10, .17 * this.hitT / .22); this.lit = true; } else if (this.safe > 0 && this.alive) { a.glow(0x2ad0ff, .035 + .03 * Math.sin(g.t * 9)); this.lit = true; } else if (this.lit) { a.glow(0, 0); this.lit = false; } const op = inv ? (this.kind === 'me' ? .35 : .06) : this.op ?? 1; if (this._op !== op) { this._op = op; a.fade(op); }
    if (this.mo?.rig && !this.veh) return this.wear(dt); if (this.mo?.rig) this.mo.rig.root.visible = false;
    if (this.veh) return this.g.veh.seat(this, dt);
    const hs = Math.hypot(this.v.x, this.v.z), aim = this.aimT > 0 && this.in.aim && this.alive && ['move', 'air'].includes(this.st), sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); a.root.position.set(this.p.x, this.p.y + this.oy + (this.st === 'down' && this.ground ? .06 : 0), this.p.z); const dy = angDiff(this.py ?? this.yaw, this.yaw) / Math.max(dt, .001); this.py = this.yaw; this.ln = damp(this.ln ?? 0, this.st === 'move' ? clamp(-dy * hs * .010, -.22, .22) : 0, 7, dt); a.root.rotation.set(this.st === 'fly' ? smooth(3, 14, hs) * .9 : 0, this.yaw, this.ln); if (this.kt > 0 && !this.ground) a.root.rotation.x = this.airT * 5;
    const st = this.alive ? this.st : 'down', vz = this.v.x * sn + this.v.z * cs, vx = this.v.x * cs - this.v.z * sn; a.update(dt, st, { speed: this.kind === 'me' && this.st === 'move' && Math.hypot(this.in.x, this.in.z) < .05 ? 0 : hs, up: this.st === 'climb' ? this.v.y : this.v.y, vz: aim ? vz : hs, vx: aim ? vx : 0 }); this.looks(dt); a.hold(aim); a.post(dt, { aim: aim ? this.in.aim : null, kick: this.kick });
    // steps
    if (this.st === 'move' && this.ground && hs > 1) { this.stp = (this.stp ?? 0) + hs * dt; if (this.stp > (hs > 5 ? 2.1 : 1.1)) { this.stp = 0; if (d < 40) g.emit('step', this, hs); if (d < 30 && !g.w.env.under) { const c = g.w.stepCol; if (c && hs > 3.5) g.w.fx.p({ x: this.p.x, y: this.p.y + .05, z: this.p.z, vx: -this.v.x * .08, vy: .5, vz: -this.v.z * .08, s: .18, s1: .7, life: .6, c: [...c, .22], c1: [...c, 0], cell: 1, drag: 2 }); } } }
  }
  // big heads, flat or tall bodies, glowing skin, footprints of fire: all of it only for show
  looks(dt) {
    const a = this.av, g = this.g, q = k => this.mods.get(k)?.v ?? g.mods[k]; const hd = q('head'); if (hd || this.hk) { this.hk = damp(this.hk || 1, hd || 1, 6, dt); a.b.head.scale.setScalar(this.hk); if (!hd && Math.abs(this.hk - 1) < .02) { a.b.head.scale.setScalar(1); this.hk = 0; } } const bd = q('body'); if (bd || this.bk) { this.bk ??= [1, 1, 1]; const t = bd ?? [1, 1, 1]; for (let i = 0; i < 3; i++) this.bk[i] = damp(this.bk[i], t[i], 6, dt); a.root.scale.set(this.bk[0], this.bk[1], this.bk[2]).multiplyScalar(a.scale); if (!bd && this.bk.every(v => Math.abs(v - 1) < .02)) { this.bk = null; a.setScale(a.scale); } }
    const sp = q('spin'); if (sp) a.root.rotation.y += g.t * sp; const gl = q('aura'); if (gl && !(this.hitT > 0)) { a.glow(gl, .32 + .08 * Math.sin(g.t * 4)); this.lit = true; } const tr = q('trail'); if (tr && this.alive && Math.hypot(this.v.x, this.v.z) > 1.4 && Math.random() < dt * 34) { const r = Math.random, c = tr === 'rainbow' ? [1.6 + 1.6 * Math.cos(g.t * 5), 1.6 + 1.6 * Math.cos(g.t * 5 + 2.1), 1.6 + 1.6 * Math.cos(g.t * 5 + 4.2)] : tr; g.w.fx.p({ x: this.p.x + (r() - .5) * .4, y: this.p.y + .1 + r() * .5, z: this.p.z + (r() - .5) * .4, vy: .5 + r(), s: .22, s1: .05, life: .9 + r() * .7, c: [...c, .9], c1: [...c.map(v => v * .4), 0], em: 1, cell: 3 + (r() * 2 | 0), rv: 1 }); }
  }
  // wearing the body of something else: the creature code draws it, this person steers it
  morph(kind, o = {}) { this.mo?.remove(); this.mo = null; this.camK = 0; if (!kind && !o.spec) { if (this.av) this._op = null; return; } const c = this.mo = this.g.crea.shell(kind ?? 'raptor', { ...o, size: o.size ?? 1 }); this.camK = clamp((c.d.h * c.size + c.d.len * c.size * .8) / 1.7, .5, 7); }
  wear(dt) { const c = this.mo, a = this.av, d = c.d; if (a) a.root.visible = false; if (!c.rig) return; c.t += dt; c.p.copy(this.p); if (d.type !== 'g') c.p.y += Math.max(.6, d.h * c.size * .5); c.p.y += this.oy; c.v.copy(this.v); c.yaw = this.yaw; c.spd = d.type === 'g' ? Math.hypot(this.v.x, this.v.z) : Math.max(this.v.length(), 3); c.ground = this.ground; c.st = this.alive ? 'hunt' : 'die'; c.size = this.moS ?? c.size; c.roll = this.alive ? 0 : damp(c.roll, 1.45, 4, dt); c.pitch = d.type !== 'g' && this.st !== 'move' ? damp(c.pitch, -clamp(this.v.y * .05, -.6, .6), 5, dt) : 0; if (this.kick > .8 && c.at === null) { c.at = 0; c.did = true; if (d.atk) c.rig.one?.(...d.atk); } if (c.at !== null && (c.at += dt) > (d.wind ?? .3) + .5) c.at = null; c.show(dt); }
  head(out) { return out.set(this.p.x, this.p.y + (this.veh ? (this.seatY ?? 1.2) + .9 : this.st === 'down' ? .8 : 1.98 * this.size) + this.oy, this.p.z); }
  remove() { this.dead = true; this.mo?.remove(); if (this.veh) this.g.veh.leave(this, true); this.av?.dispose(); this.av = null; }
}
