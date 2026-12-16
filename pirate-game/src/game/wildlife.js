// Ambient wildlife: island colonies (crabs, turtles, monkeys, penguins, butterflies, skeletons, chickens),
// sea life (dolphin escorts, whales, gull flocks, fish schools, jellyfish), volcano smoke/lava.
// Colonies spawn lazily near the player and keep their models for reuse. Exposes subjects() for photo mode.
import * as THREE from 'three';
import { clamp, wrapAngle, rng } from '../core/util.js';

const _v = new THREE.Vector3();

export class Wildlife {
  constructor(game) { this.name = 'wildlife'; this.game = game; this.colonies = []; this.sea = []; this.dolphins = null; this.escortT = 40; this.subj = []; }
  get A() { return this.game.opts.animals || {}; }
  init() {
    const g = this.game; const A = this.A; const W = g.world;
    const isl = (id) => W.islandById(id);
    const add = (id, kind, n, opts = {}) => { const i = isl(id); if (i) this.colonies.push({ isl: i, kind, n, opts, list: null, active: false }); };
    if (A.Crab) { add('palm', 'crab', 4); add('shell', 'crab', 5, { colors: [0xe0452a, 0xf08a3a, 0xd23a6a] }); add('port', 'crab', 2); add('twins', 'crab', 3); add('cactus', 'crab', 2); add('wreck', 'crab', 3); add('crescent', 'crab', 2); }
    if (A.Turtle) { add('turtle', 'turtle', 6, { golden: 1 }); add('palm', 'turtle', 1); add('crescent', 'turtle', 2); }
    if (A.Monkey) { add('monkey', 'monkey', 7); add('jungle', 'monkey', 3); }
    if (A.Penguin) add('ice', 'penguin', 9);
    if (A.Butterflies) { add('flower', 'butterflies', 3); add('jungle', 'butterflies', 2); add('mushroom', 'butterflies', 2); add('port', 'butterflies', 1); }
    if (A.Skeleton) add('skull', 'skeleton', 3);
    if (A.Chicken) add('port', 'chicken', 4);
    if (A.Goat) { add('port', 'goat', 2); add('cactus', 'goat', 2); }
    if (A.Cat) add('port', 'cat', 2);
    // gulls: over the port, the gull rock, palm beach; plus one flock that follows the player ship
    if (A.GullFlock) {
      for (const [id, n, h] of [['port', 8, 10], ['gull', 12, 22], ['palm', 5, 6], ['twins', 5, 4], ['shell', 4, 3]]) { const i = isl(id); if (i) this.addSea({ kind: 'gulls', model: new A.GullFlock(n), x: i.x, z: i.z, y: h, range: 700 }); }
      this.shipGulls = new A.GullFlock(4); this.shipGulls.group.scale.setScalar(0.6); g.scene.add(this.shipGulls.group);
    }
    // whales: two gentle giants on long loops
    if (A.Whale) {
      for (const [cx, cz, r] of [[-1250, -350, 320], [1050, -1150, 360]]) { const w = new A.Whale(); w.onSpout = (p) => g.particles.spout(p || _v.copy(w.group.position).setY(2)); this.addSea({ kind: 'whale', model: w, cx, cz, r, a: Math.random() * 6.28, spd: 2.2, range: 900, photo: 'whale', photoRange: 140 }); }
    }
    // fish schools in shallow lagoons (visible through clear water); rainbow fish in the crescent lagoon
    if (A.FishSchool) {
      const shallow = ['palm', 'turtle', 'crescent', 'shell', 'twins', 'flower', 'port', 'lonely', 'wreck', 'cactus'];
      for (const id of shallow) { const i = isl(id); if (!i) continue; for (let k = 0; k < 2; k++) { const p = this.shallowPoint(i, k * 2.4 + i.seed); if (p) this.addSea({ kind: 'school', model: new A.FishSchool({ count: 12, radius: 5 }), x: p.x, z: p.z, y: -1.6, wander: 8, range: 260 }); } }
      const c = isl('crescent'); if (c) { const m = new A.FishSchool({ count: 16, colors: [0xff4d4d, 0xffa64a, 0xffe14a, 0x6be36b, 0x4ac8ff, 0x8a5cff], radius: 4 }); this.addSea({ kind: 'school', model: m, x: c.x, z: c.z, y: -1.2, wander: 10, range: 260, photo: 'rainbowFish', photoRange: 40 }); }
    }
    if (A.Jellyfish) {
      for (const [id, n, col] of [['crystal', 5, 0xb48cff], ['wreck', 4, 0x7fd8ff], ['ice', 3, 0x9fe8ff]]) { const i = isl(id); if (!i) continue; for (let k = 0; k < n; k++) { const p = this.shallowPoint(i, k * 1.7 + 3, 1.25); if (p) this.addSea({ kind: 'jelly', model: new A.Jellyfish(col), x: p.x, z: p.z, y: -1.2 - Math.random() * 1.5, wander: 3, range: 220 }); } }
    }
    if (A.Dolphin) { this.dolphins = []; for (let i = 0; i < 3; i++) { const d = new A.Dolphin(i === 1 ? 0x8ab8e0 : 0x6aa8d8); d.onSplash = (p, big) => g.particles.splash(p, big ? 0.8 : 0.5); d.group.visible = false; g.scene.add(d.group); this.dolphins.push({ m: d, off: (i - 1) * 7, side: i % 2 ? 1 : -1, lag: 6 + i * 4 }); } }
    this.volcano = isl('volcano');
    // build every colony now (hidden) so nothing is created mid-game (spawning one cost ~100 ms)
    for (const c of this.colonies) { this.spawnColony(c); for (const a of c.list) a.m.group.visible = false; }
  }
  addSea(o) { o.model.group.visible = false; this.game.scene.add(o.model.group); o.on = false; o.t = Math.random() * 30; this.sea.push(o); return o; }
  shallowPoint(isl, seed, out = 1.12) {
    const T = this.game.terrain;
    for (let k = 0; k < 12; k++) { const a = seed + k * 0.83; const x = isl.x + Math.sin(a) * isl.r * out, z = isl.z + Math.cos(a) * isl.r * out; const h = T.heightAt(x, z); if (h < -2.2 && h > -7) return { x, z }; }
    return null;
  }
  landPoint(isl, r) {
    const T = this.game.terrain;
    for (let k = 0; k < 20; k++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * isl.r * 0.85; const x = isl.x + Math.sin(a) * d, z = isl.z + Math.cos(a) * d; const h = T.heightAt(x, z);
      if (h > 0.6 && h < isl.h * 0.6 && T.normalAt(x, z, _v).y > 0.8) return { x, z, y: h };
    }
    return { x: isl.x, z: isl.z, y: T.heightAt(isl.x, isl.z) };
  }
  // beach point (for crabs / turtles / penguins) near the waterline
  beachPoint(isl, r) {
    const T = this.game.terrain;
    for (let k = 0; k < 24; k++) { const a = r() * 6.283; for (let f = 1.05; f > 0.4; f -= 0.05) { const x = isl.x + Math.sin(a) * isl.r * f, z = isl.z + Math.cos(a) * isl.r * f; const h = T.heightAt(x, z); if (h > 0.35) { if (h < 3) return { x, z, y: h }; break; } } }
    return this.landPoint(isl, r);
  }
  spawnColony(c) {
    const g = this.game; const A = this.A; const r = rng(c.isl.seed * 31 + c.kind.length * 7); c.list = [];
    for (let i = 0; i < c.n; i++) {
      let m = null; const beach = c.kind === 'crab' || c.kind === 'turtle' || c.kind === 'penguin';
      const p = beach ? this.beachPoint(c.isl, r) : this.landPoint(c.isl, r);
      if (c.kind === 'crab') m = new A.Crab(c.opts.colors ? c.opts.colors[i % c.opts.colors.length] : undefined);
      else if (c.kind === 'turtle') m = new A.Turtle({ golden: i < (c.opts.golden || 0) });
      else if (c.kind === 'monkey') m = new A.Monkey();
      else if (c.kind === 'penguin') m = new A.Penguin();
      else if (c.kind === 'butterflies') m = new A.Butterflies(8, 6);
      else if (c.kind === 'skeleton') m = new A.Skeleton({ hat: i % 2 === 0 });
      else if (c.kind === 'chicken') m = new A.Chicken();
      else if (c.kind === 'goat') m = new A.Goat();
      else if (c.kind === 'cat') m = new A.Cat();
      if (!m) continue;
      const a = { m, kind: c.kind, x: p.x, z: p.z, y: p.y, h: r() * 6.28, home: { x: p.x, z: p.z }, target: null, t: r() * 5, state: 'idle', golden: c.kind === 'turtle' && i < (c.opts.golden || 0), beach };
      if (c.kind === 'butterflies') a.y += 1.2;
      m.group.position.set(a.x, a.y, a.z); m.group.rotation.y = a.h; g.scene.add(m.group); c.list.push(a);
    }
  }
  setColony(c, on) {
    if (on && !c.list) this.spawnColony(c);
    if (!c.list) return; c.active = on; for (const a of c.list) a.m.group.visible = on;
  }
  // ---------- per-animal behaviour ----------
  stepAnimal(a, c, dt, pl, near) {
    const g = this.game; const T = g.terrain; const m = a.m; a.t -= dt;
    const dpl = Math.hypot(a.x - pl.x, a.z - pl.z);
    if (a.kind === 'butterflies') { m.update(dt); return; }
    // flee / react when the player runs close
    if (dpl < 3.2 && g.mode !== 'ship' && !a.fled) { a.fled = 3; if (a.kind === 'monkey') { m.setState('laugh'); a.state = 'laugh'; a.t = 2; g.audio.play('monkey', { pos: m.group.position }); } else if (a.kind === 'penguin') { m.setState('flap'); a.state = 'flap'; a.t = 1.5; g.audio.play('penguin', { pos: m.group.position }); } else if (a.kind === 'crab') { a.target = { x: a.x + (a.x - pl.x) * 2, z: a.z + (a.z - pl.z) * 2 }; a.state = 'walk'; a.t = 3; } else if (a.kind === 'chicken' || a.kind === 'cat') { a.target = { x: a.x + (a.x - pl.x) * 3, z: a.z + (a.z - pl.z) * 3 }; a.state = 'walk'; a.t = 3; } }
    if (a.kind === 'skeleton' && dpl < 7 && g.mode !== 'ship' && a.state !== 'wave') { a.state = 'wave'; a.t = 2.5; a.h = Math.atan2(pl.x - a.x, pl.z - a.z); }
    if (a.fled) a.fled = Math.max(0, a.fled - dt);
    if (a.t <= 0) {
      // choose next state
      const r = Math.random();
      if (a.kind === 'skeleton') { a.target = null; a.state = ['idle', 'dance', 'laugh', 'dance'][Math.floor(Math.random() * 4)]; a.t = 3 + Math.random() * 5; }
      else if (r < 0.55) { const ang = Math.random() * 6.28, d = 3 + Math.random() * (a.kind === 'turtle' ? 6 : 9); a.target = { x: a.home.x + Math.sin(ang) * d, z: a.home.z + Math.cos(ang) * d }; a.state = a.kind === 'penguin' && Math.random() < 0.25 ? 'slide' : 'walk'; a.t = 8; }
      else { a.target = null; a.state = a.kind === 'monkey' ? ['sit', 'eat', 'dance', 'sit'][Math.floor(Math.random() * 4)] : a.kind === 'cat' ? ['sit', 'wash', 'sleep'][Math.floor(Math.random() * 3)] : a.kind === 'chicken' ? (Math.random() < 0.6 ? 'peck' : 'idle') : a.kind === 'goat' ? (Math.random() < 0.6 ? 'eat' : 'idle') : 'idle'; a.t = 2 + Math.random() * 5; }
    }
    let moving = false;
    if (a.target && (a.state === 'walk' || a.state === 'slide')) {
      const dx = a.target.x - a.x, dz = a.target.z - a.z; const d = Math.hypot(dx, dz);
      if (d < 0.4) { a.target = null; a.t = Math.min(a.t, 0.5 + Math.random()); a.state = 'idle'; }
      else {
        let spd = { crab: 1.1, turtle: 0.35, monkey: 1.6, penguin: a.state === 'slide' ? 3 : 0.7, skeleton: 0.9, chicken: 1.3, goat: 0.9, cat: 1.4 }[a.kind] || 1;
        // crabs scuttle in stop-and-go bursts; chickens trot in little spurts
        if (a.kind === 'crab' || a.kind === 'chicken') { const k = Math.max(0, Math.sin(g.time * (a.kind === 'crab' ? 3.4 : 2.2) + a.home.x * 1.7)); spd *= 0.2 + k * 1.9; if (k < 0.12) a.paused = true; else a.paused = false; }
        let want = Math.atan2(dx, dz); if (a.kind === 'crab') want -= Math.PI / 2; // crabs walk sideways
        a.h += clamp(wrapAngle(want - a.h), -dt * 3, dt * 3);
        const mx = a.kind === 'crab' ? Math.cos(a.h) * -1 : Math.sin(a.h), mz = a.kind === 'crab' ? Math.sin(a.h) : Math.cos(a.h);
        const nx = a.x + mx * spd * dt, nz = a.z + mz * spd * dt; const nh = T.heightAt(nx, nz);
        // stay on land (penguins may dip into the sea briefly)
        if (nh > (a.kind === 'penguin' ? -0.6 : 0.25) && nh < c.isl.h * 0.75) { a.x = nx; a.z = nz; moving = true; } else { a.target = null; a.state = 'idle'; a.t = 0.5; }
      }
    }
    a.y = Math.max(T.heightAt(a.x, a.z), a.kind === 'penguin' ? g.ocean.heightAt(a.x, a.z) - 0.25 : -99);
    m.group.position.set(a.x, a.y, a.z); m.group.rotation.y = a.h;
    // near animals stand along the slope they are on (pitch and roll follow the ground)
    if (near && a.kind !== 'skeleton') {
      const r = a.kind === 'goat' ? 0.45 : 0.25; const fx = Math.sin(a.h) * r, fz = Math.cos(a.h) * r;
      const hf = T.heightAt(a.x + fx, a.z + fz), hb = T.heightAt(a.x - fx, a.z - fz), hr = T.heightAt(a.x + fz, a.z - fx), hl = T.heightAt(a.x - fz, a.z + fx);
      const kk = Math.min(1, dt * 6); const sea = a.y > hf + 0.05;
      a.tp = (a.tp || 0) + ((sea ? 0 : clamp(-Math.atan2(hf - hb, r * 2), -0.45, 0.45)) - (a.tp || 0)) * kk; a.tr = (a.tr || 0) + ((sea ? 0 : clamp(Math.atan2(hr - hl, r * 2), -0.35, 0.35)) - (a.tr || 0)) * kk;
      if (m.group.rotation.order !== 'YXZ') m.group.rotation.order = 'YXZ';
      m.group.rotation.x = a.tp; m.group.rotation.z = a.tr;
    }
    if (m.setMoving) m.setMoving(moving && !a.paused);
    if (m.setState) { const st = moving ? (a.kind === 'penguin' && a.state === 'slide' ? 'slide' : 'walk') : a.state === 'walk' || a.state === 'slide' ? (a.kind === 'monkey' || a.kind === 'cat' ? 'sit' : 'idle') : a.state; if (a.kind !== 'crab' && a.kind !== 'turtle') m.setState(st); }
    if (m.setLOD) m.setLOD(!near);
    m.update(dt, moving ? 1 : 0);
    if (Math.random() < dt * 0.02 && dpl < 30) { const s = { monkey: 'monkey', penguin: 'penguin', crab: 'crab', chicken: 'click' }[a.kind]; if (s) g.audio.play(s, { pos: m.group.position, vol: 0.6 }); }
  }

  update(dt) {
    const g = this.game; if (g.inInterior) return;
    const cam = g.camera.position; const pl = g.mode === 'ship' ? g.ship.pos : g.player.pos; this.subj.length = 0;
    // colonies on/off by distance
    for (const c of this.colonies) {
      const d = Math.hypot(cam.x - c.isl.x, cam.z - c.isl.z) - c.isl.r;
      const want = c.active ? d < 380 : d < 260; if (want !== c.active) this.setColony(c, want);
      if (!c.active) continue;
      for (const a of c.list) {
        const d2 = (a.x - cam.x) ** 2 + (a.z - cam.z) ** 2; if (d2 > 160 * 160) { a.m.group.visible = false; continue; } a.m.group.visible = true;
        this.stepAnimal(a, c, dt, pl, d2 < 35 * 35);
        if (a.kind === 'monkey' || a.kind === 'penguin' || a.kind === 'crab' || a.kind === 'turtle') this.subj.push({ kind: a.golden ? 'goldTurtle' : a.kind, pos: a.m.group.position, range: 45 });
      }
    }
    // sea creatures
    for (const s of this.sea) {
      const ref = s.kind === 'whale' ? { x: s.cx, z: s.cz } : s; const d = Math.hypot(cam.x - ref.x, cam.z - ref.z) - (s.r || 0);
      const on = d < s.range; if (on !== s.on) { s.on = on; s.model.group.visible = on; } if (!on) continue;
      s.t += dt; const G = s.model.group;
      if (s.kind === 'whale') {
        s.a += dt * s.spd / s.r; const x = s.cx + Math.sin(s.a) * s.r, z = s.cz + Math.cos(s.a) * s.r;
        // keep whales off the shallows
        G.position.set(x, g.ocean.heightAt(x, z) * 0.6, z); G.rotation.y = s.a + Math.PI / 2;
        if (s.model.visibleAbove !== false) this.subj.push({ kind: 'whale', pos: G.position, range: s.photoRange });
      } else if (s.kind === 'gulls') G.position.set(s.x, s.y, s.z);
      else if (s.kind === 'school' || s.kind === 'jelly') {
        const w = s.wander || 4; const x = s.x + Math.sin(s.t * 0.13) * w, z = s.z + Math.cos(s.t * 0.11) * w;
        G.position.set(x, s.y + Math.sin(s.t * 0.7) * 0.2, z); G.rotation.y = s.t * 0.12;
        if (s.photo) this.subj.push({ kind: s.photo, pos: G.position, range: s.photoRange });
      }
      s.model.update(dt);
    }
    // gulls follow the ship at sea
    if (this.shipGulls) { const S = g.ship.pos; const land = g.terrain.nearestIsland(S.x, S.z).dist; const show = g.mode === 'ship' && land < 400; this.shipGulls.group.visible = show; if (show) { this.shipGulls.group.position.set(S.x, 8, S.z); this.shipGulls.update(dt); } }
    this.updateDolphins(dt);
    this.updateVolcano(dt, cam);
  }
  // a pod of dolphins escorts the ship now and then in open water
  updateDolphins(dt) {
    const g = this.game; if (!this.dolphins) return; const S = g.ship; this.escortT -= dt;
    const open = g.terrain.nearestIsland(S.pos.x, S.pos.z).dist > 120 && g.weather.storm < 0.6;
    if (!this.escorting && this.escortT <= 0 && g.mode === 'ship' && Math.abs(S.speed) > 4 && open) { this.escorting = 35 + Math.random() * 20; for (const d of this.dolphins) d.m.group.visible = true; g.audio.play('dolphin'); }
    if (this.escorting) {
      this.escorting -= dt; const fx = Math.sin(S.heading), fz = Math.cos(S.heading); const sx = Math.cos(S.heading), sz = -Math.sin(S.heading);
      for (const d of this.dolphins) {
        const ahead = 10 + d.off + Math.sin(g.time * 0.4 + d.lag) * 6; const side = d.side * (S.model.beam * 0.5 + 4 + Math.sin(g.time * 0.3 + d.lag) * 2);
        const tx = S.pos.x + fx * ahead + sx * side, tz = S.pos.z + fz * ahead + sz * side; const G = d.m.group;
        if (!d.init) { G.position.set(tx - fx * 30, 0, tz - fz * 30); d.init = true; }
        G.position.x += (tx - G.position.x) * Math.min(1, dt * 1.2); G.position.z += (tz - G.position.z) * Math.min(1, dt * 1.2); G.position.y = g.ocean.heightAt(G.position.x, G.position.z);
        G.rotation.y = S.heading; d.m.update(dt);
        this.subj.push({ kind: 'dolphin', pos: G.position, range: 60 });
      }
      if (this.escorting <= 0 || !open || g.mode !== 'ship') { this.escorting = 0; this.escortT = 90 + Math.random() * 120; for (const d of this.dolphins) { d.m.group.visible = false; d.init = false; } }
    }
  }
  updateVolcano(dt, cam) {
    const v = this.volcano; if (!v) return; const g = this.game; const d = Math.hypot(cam.x - v.x, cam.z - v.z); if (d > 1400) return;
    const top = _v.set(v.x, v.h - 14, v.z);
    this.vT = (this.vT || 0) - dt; if (this.vT <= 0) { this.vT = d < 500 ? 0.35 : 0.8; g.particles.volcanoSmoke(top); }
    this.lT = (this.lT || 0) - dt; if (this.lT <= 0) { this.lT = 2 + Math.random() * 5; if (d < 700) { g.particles.lava(_v.set(v.x, v.h - 16, v.z)); if (d < 400) g.audio.play('rockRoll', { vol: 0.3 }); } }
  }
  subjects() { return this.subj; }
  reset() { this.escortT = 40; }
}
