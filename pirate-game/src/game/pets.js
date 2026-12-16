// Companion parrot (rides on the hero's shoulder, flies alongside the ship, perches on the rail, talks & dances)
// and the ship pet (cat / monkey / second parrot) living on deck.
import * as THREE from 'three';
import { clamp, lerp } from '../core/util.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Pets {
  constructor(game) { this.name = 'pets'; this.game = game; this.mode = 'shoulder'; this.talkT = 0; this.flyT = 0; this.nextFly = 20; this.pet = null; this.petId = null; }
  get A() { return this.game.opts.animals || {}; }
  init() {
    const A = this.A; if (!A.Parrot) return;
    this.parrot = new A.Parrot(); this.parrot.group.scale.setScalar(1.1); this.parrot.group.name = 'companionParrot';
    this.toShoulder(true);
    this.refresh();
  }
  shoulder() { const c = this.game.player.char; return { parent: c.spine, pos: _v.set(-(c.dims.bodyW + 0.07), c.dims.torsoLen * 0.93, -0.02) }; }
  toShoulder(instant) {
    const P = this.parrot; if (!P) return; const s = this.shoulder();
    if (instant) { s.parent.add(P.group); P.group.position.copy(s.pos); P.group.rotation.set(0, 0, 0); P.group.scale.setScalar(1.1); P.setState('perch'); this.mode = 'shoulder'; return; }
    this.flyTo('shoulder');
  }
  railSpot() { const m = this.game.ship.model; const h = m.helmPos || new THREE.Vector3(0, m.dm.deck, -m.length * 0.3); return { parent: m.root, pos: _v.set(m.beam * 0.36, h.y + 1.05, h.z + 1.6) }; }
  // fly (in world space) from the current spot to a target spot, then parent there
  flyTo(target) {
    const g = this.game; const P = this.parrot; if (!P) return;
    g.scene.attach(P.group); this.mode = 'fly'; this.flyTarget = target; this.flyT = 0; P.setState('fly');
    this.from = P.group.position.clone();
  }
  targetWorld(target, out) {
    const g = this.game;
    if (target === 'shoulder') { const s = this.shoulder(); return s.parent.localToWorld(out.copy(s.pos)); }
    if (target === 'rail') { const s = this.railSpot(); return s.parent.localToWorld(out.copy(s.pos)); }
    if (target === 'circle') { const S = g.ship; const a = g.time * 0.5; const m = S.model; const top = m.mastTops?.[0]?.y || 8; return out.set(S.pos.x + Math.sin(a) * (m.length * 0.6 + 4), top + 3 + Math.sin(g.time * 0.8), S.pos.z + Math.cos(a) * (m.length * 0.6 + 4)); }
    if (target === 'above') { const p = g.player.pos; return out.set(p.x + Math.sin(g.time * 0.7) * 2.5, Math.max(p.y, g.ocean.heightAt(p.x, p.z)) + 3, p.z + Math.cos(g.time * 0.7) * 2.5); }
    return out.copy(g.player.pos);
  }
  attach(ship) {
    // a new ship was spawned: move the deck pet & parrot perch onto it
    if (this.pet && this.pet.group.parent) this.pet.group.parent.remove(this.pet.group);
    if (this.parrot && this.mode === 'rail') { this.game.scene.attach(this.parrot.group); this.mode = 'fly'; this.flyTarget = 'rail'; this.flyT = 0; this.from = this.parrot.group.position.clone(); }
    this.placePet(ship);
  }
  refresh() {
    const A = this.A; const id = this.game.state.pet || null;
    if (id === this.petId) return; this.petId = id;
    if (this.pet?.group.parent) this.pet.group.parent.remove(this.pet.group); this.pet = null;
    if (id === 'cat' && A.Cat) this.pet = new A.Cat();
    else if (id === 'monkey' && A.Monkey) this.pet = new A.Monkey();
    else if (id === 'parrot2' && A.Parrot) { this.pet = new A.Parrot({ body: 0x35c46a, wing: 0xf2c230, tail: 0x2f6fd6 }); this.pet.group.scale.setScalar(1.15); }
    if (this.pet) { this.pet.kind = id; this.petT = 0; this.petX = 0; this.petGoal = 0; this.placePet(this.game.ship); }
  }
  placePet(ship) {
    if (!this.pet || !ship) return; const m = ship.model; m.root.add(this.pet.group);
    const z = m.length * 0.18; this.pet.group.position.set(0, m.dm.deck + (this.pet.kind === 'parrot2' ? 1.1 : 0), z); this.petZ = z;
    if (this.pet.kind === 'parrot2') this.pet.group.position.x = -m.beam * 0.36;
  }
  talk(dur = 4) { this.talkT = dur; }
  reset() { this.toShoulder(true); this.refresh(); }
  load() { this.toShoulder(true); this.refresh(); }

  update(dt) {
    const g = this.game; const P = this.parrot;
    if (P) this.updateParrot(dt, P);
    if (this.pet) this.updatePet(dt);
    if (g.state.pet !== this.petId) this.refresh();
  }
  updateParrot(dt, P) {
    const g = this.game; const pl = g.player; this.talkT = Math.max(0, this.talkT - dt);
    const onShip = g.mode === 'ship'; const swim = pl.state === 'swim' || pl.state === 'dive';
    // desired home for the current situation
    let want = 'shoulder';
    if (onShip) { this.nextFly -= dt; want = this.mode === 'circle' || (this.nextFly < 0 && Math.abs(g.ship.speed) > 3) ? 'circle' : 'rail'; if (this.mode === 'circle') { this.circleT = (this.circleT || 0) + dt; if (this.circleT > 12) { want = 'rail'; this.nextFly = 25 + Math.random() * 30; this.circleT = 0; } } }
    else if (swim) want = 'above';
    else if (g.mode === 'cutscene' && !g.rowing) want = this.mode === 'fly' ? this.flyTarget : this.mode;
    const settled = this.mode === want;
    if (!settled && this.mode !== 'fly') { this.flyTo(want); }
    else if (this.mode === 'fly' && this.flyTarget !== want) { this.flyTarget = want; this.from = P.group.position.clone(); this.flyT = 0; }
    if (this.mode === 'fly') {
      this.flyT += dt; const tgt = this.targetWorld(this.flyTarget, _v2);
      const d = P.group.position.distanceTo(tgt);
      // arc: steer toward target with a lift, slow down when near
      const spd = clamp(d * 2.2, 4, 22); const dir = _v.copy(tgt).sub(P.group.position);
      if (d > 0.05) dir.multiplyScalar(Math.min(1, (spd * dt) / d));
      if (this.flyTarget !== 'circle' && this.flyTarget !== 'above') dir.y += Math.sin(clamp(this.flyT / 1.2, 0, 1) * Math.PI) * dt * 2.5 * clamp(d / 6, 0, 1);
      P.group.position.add(dir);
      const look = Math.atan2(tgt.x - P.group.position.x, tgt.z - P.group.position.z); if (d > 0.3) P.group.rotation.set(0, lerp(P.group.rotation.y, look, 0.2), 0);
      if ((this.flyTarget === 'circle' || this.flyTarget === 'above') && this.flyT > 0.5) { this.mode = this.flyTarget; }
      else if (d < 0.12 || this.flyT > 6) {
        const s = this.flyTarget === 'shoulder' ? this.shoulder() : this.railSpot();
        s.parent.add(P.group); P.group.position.copy(s.pos); P.group.rotation.set(0, this.flyTarget === 'rail' ? -Math.PI / 2 : 0, 0); P.setState('perch'); this.mode = this.flyTarget;
        g.audio.play('parrot', { pos: g.player.pos, vol: 0.4 });
      }
      P.update(dt, spd);
      return;
    }
    if (this.mode === 'circle' || this.mode === 'above') {
      const tgt = this.targetWorld(this.mode, _v2); const prev = _v.copy(P.group.position);
      P.group.position.lerp(tgt, 1 - Math.exp(-dt * 3)); const vx = P.group.position.x - prev.x, vz = P.group.position.z - prev.z;
      if (Math.abs(vx) + Math.abs(vz) > 1e-4) P.group.rotation.y = Math.atan2(vx, vz);
      P.setState(Math.sin(g.time * 0.6) > 0.3 ? 'glide' : 'fly'); P.update(dt, 8); return;
    }
    // perched
    let st = 'perch';
    if (this.talkT > 0) st = 'talk';
    else if (pl.action === 'dance' || (pl.char.anim === 'dance' && this.mode === 'shoulder')) st = 'dance';
    // on the hero's shoulder: wings flutter out to keep balance on jumps, landings and sprints; leans against the run
    if (this.mode === 'shoulder') {
      const c = pl.char; const air = pl.state === 'air' ? 1 : 0; const land = c.landK > 0 && c.landT < 0.35 ? c.landK : 0; const run = c.anim === 'run' ? 0.3 : 0;
      const bT = Math.max(air, land, run, c.brakeK > 0 ? 0.7 : 0); P.balance = (P.balance || 0) + (bT - (P.balance || 0)) * Math.min(1, dt * (bT > (P.balance || 0) ? 14 : 3));
      P.leanX = (P.leanX || 0) + ((c.anim === 'run' ? 0.22 : 0) - (c.leanF || 0) * 1.2 - (P.leanX || 0)) * Math.min(1, dt * 6);
    } else { P.balance = 0; P.leanX = 0; }
    P.setState(st); P.talking = this.talkT > 0; P.update(dt, 0);
    // keep the parrot upright-ish on the shoulder while the hero tilts
    if (this.mode === 'shoulder') { P.group.getWorldQuaternion(_q); }
  }
  updatePet(dt) {
    const g = this.game; const p = this.pet; const m = g.ship.model; this.petT -= dt;
    const d2 = g.camera.position.distanceToSquared(g.ship.pos); if (d2 > 120 * 120) { p.group.visible = false; return; } p.group.visible = true;
    if (p.kind === 'parrot2') { p.setState(this.talkT > 0 ? 'talk' : 'perch'); p.update(dt, 0); return; }
    if (this.petT <= 0) {
      const r = Math.random();
      if (r < 0.4) { this.petGoal = (Math.random() - 0.5) * m.length * 0.45; this.petState = 'walk'; this.petT = 8; }
      else { this.petState = p.kind === 'cat' ? ['sit', 'wash', 'sleep', 'idle'][Math.floor(Math.random() * 4)] : ['sit', 'eat', 'dance', 'laugh'][Math.floor(Math.random() * 4)]; this.petT = 4 + Math.random() * 6; }
      if (g.mode === 'ship' && g.weather.storm > 0.6 && p.kind === 'cat') { this.petState = 'sit'; }
    }
    let moving = false;
    if (this.petState === 'walk') { const dz = this.petGoal - this.petZ; if (Math.abs(dz) < 0.1) { this.petState = 'idle'; this.petT = 2; } else { this.petZ += Math.sign(dz) * Math.min(Math.abs(dz), dt * 0.9); moving = true; p.group.rotation.y = dz > 0 ? 0 : Math.PI; } }
    p.group.position.set(0, m.dm.deck, this.petZ);
    p.setState(moving ? 'walk' : this.petState === 'walk' ? 'idle' : (this.petState || 'idle')); p.update(dt, moving ? 1 : 0);
  }
}
