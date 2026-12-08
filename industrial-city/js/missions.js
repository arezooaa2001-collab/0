import { THREE, G, rand, randi, pick, clamp, shuffle, PI, faNum } from './core.js';
import { T } from './textures.js';
import { M, flat, paint } from './materials.js';
import { carryItemMesh } from './character.js';
import { Audio } from './audio.js';
import { emit } from './particles.js';
import { FreeWork } from './freework.js';

// ---------------------------------------------------------------- objective markers
const mGeo = {};
const matCache = new Map();
function mats(color) {
  if (!matCache.has(color)) {
    const c = new THREE.Color(color);
    matCache.set(color, {
      gem: new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.95 }),
      beam: new THREE.MeshBasicMaterial({ map: T.beam, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0.7 }),
      ring: new THREE.MeshBasicMaterial({ map: T.ring, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }),
    });
  }
  return matCache.get(color);
}
export class Marker {
  constructor(color, scale = 1) {
    if (!mGeo.gem) { mGeo.gem = new THREE.OctahedronGeometry(0.2, 0); mGeo.beam = new THREE.CylinderGeometry(0.3, 0.3, 1, 16, 1, true); mGeo.beam.translate(0, 0.5, 0); mGeo.ring = new THREE.PlaneGeometry(1, 1); mGeo.ring.rotateX(-PI / 2); }
    const m = mats(color);
    this.g = new THREE.Group();
    this.gem = new THREE.Mesh(mGeo.gem, m.gem); this.gem.scale.set(1, 1.5, 1).multiplyScalar(scale);
    this.beam = new THREE.Mesh(mGeo.beam, m.beam); this.beam.scale.set(scale, 4.5 * scale, scale);
    this.ring = new THREE.Mesh(mGeo.ring, m.ring); this.ring.scale.setScalar(1.7 * scale); this.ring.position.y = 0.04;
    for (const o of [this.gem, this.beam, this.ring]) { o.renderOrder = 4; this.g.add(o); }
    G.scene.add(this.g);
    this.t = Math.random() * 6;
  }
  at(x, y, z, gy = 2.4) { this.g.position.set(x, y, z); this.gy = gy; return this; }
  update(dt, near) {
    this.t += dt;
    this.gem.position.y = this.gy + Math.sin(this.t * 2.6) * 0.12;
    this.gem.rotation.y += dt * 2;
    this.ring.rotation.y -= dt * 0.8;
    const s = 1 + Math.sin(this.t * 4) * 0.06;
    this.ring.scale.x = this.ring.scale.z = 1.7 * s * (near ? 0.85 : 1);
    this.beam.visible = !near;
  }
  dispose() { G.scene.remove(this.g); }
}

// ---------------------------------------------------------------- side jobs
const SIDE = [
  { key: 'trash', label: 'جمع کردن زباله', anim: 'crouch', dur: 1.3, pay: [18, 30] },
  { key: 'bolt', label: 'سفت کردن پیچ شل', anim: 'wrench', dur: 1.8, pay: [22, 36] },
  { key: 'oil', label: 'پاک کردن لکه روغن', anim: 'clean', dur: 2.0, pay: [24, 40] },
  { key: 'ext', label: 'بازدید کپسول آتش‌نشانی', anim: 'inspect', dur: 1.6, pay: [20, 34] },
  { key: 'cone', label: 'جابجایی مخروط ترافیکی', anim: 'crouch', dur: 1.2, pay: [16, 28] },
];
let oilGeo = null, boltGeo = null, extGeo = null, coneGeo = null;
function sideProp(key) {
  let m;
  if (key === 'trash') { m = carryItemMesh('trash'); m.position.y = 0.17; }
  else if (key === 'oil') {
    oilGeo = oilGeo || new THREE.CircleGeometry(0.75, 20).rotateX(-PI / 2);
    m = new THREE.Mesh(oilGeo, flat(0x0b0b0c, 0.08, 0.2)); m.position.y = 0.03; m.scale.set(1, 1, 0.7); m.receiveShadow = true;
  } else if (key === 'bolt') {
    boltGeo = boltGeo || new THREE.CylinderGeometry(0.08, 0.08, 0.1, 6);
    m = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 0.6), M.steel); plate.position.y = 0.025; m.add(plate);
    for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) { const b = new THREE.Mesh(boltGeo, M.chrome); b.position.set(x, 0.08, z); b.rotation.x = x > 0 && z > 0 ? 0.4 : 0; m.add(b); }
    m.userData.ownGeo = plate.geometry;
  } else if (key === 'ext') {
    extGeo = extGeo || new THREE.CylinderGeometry(0.11, 0.11, 0.55, 12);
    m = new THREE.Mesh(extGeo, paint(0xd2261f, 0.35, 0.2)); m.position.y = 0.28; m.castShadow = true;
  } else {
    coneGeo = coneGeo || new THREE.ConeGeometry(0.2, 0.6, 12);
    m = new THREE.Mesh(coneGeo, paint(0xff6a00, 0.5, 0)); m.position.y = 0.3; m.rotation.z = 1.35; m.castShadow = true;
  }
  return m;
}

// ---------------------------------------------------------------- mission controller
export class Missions {
  constructor(ui) {
    this.ui = ui;
    this.cur = null; this.pending = []; this.markers = []; this.side = [];
    this.nextT = 4; this.sideT = 3; this.lastTitle = '';
    this.free = new FreeWork(this, ui);
  }
  get rewardMul() { return 1 + 0.15 * (G.save.tools.radio || 0); }
  // new zone: reset everything
  start(K, firstDelay = 5) {
    this.clear();
    this.K = K; this.cur = null; this.pending = [];
    this.nextT = firstDelay; this.sideT = 2;
    this.order = shuffle(K.missions.slice());
    this.free.start(K);
    const zp = G.save.zp;
    if (!zp || zp.zone !== G.zoneIndex) G.save.zp = { zone: G.zoneIndex, done: 0, need: 3, completed: false };
    this.ui.zoneProgress(G.save.zp);
  }
  clear() {
    for (const m of this.markers) m.dispose();
    this.markers = [];
    for (const s of this.side) this.removeSide(s, true);
    this.side = [];
    if (this.cur) for (const s of this.cur.slots) if (s.active) { s.active = false; s.onFix && s.onFix(s); }
    this.cur = null;
    this.free.clear();
  }
  // drop the current mission (the player chose another one on the job board)
  abandon() {
    const m = this.cur; if (!m) return;
    for (const s of m.slots) if (s.active) { s.active = false; s.onFix && s.onFix(s); }
    if (m.src) m.src.active = false; if (m.dst) m.dst.active = false;
    this.cur = null; this.rebuildMarkers();
  }
  // start a mission from the job board right away
  choose(def) {
    if (this.cur && this.cur.def === def) return false;
    if (this.cur) this.abandon();
    const i = this.pending.indexOf(def); if (i >= 0) this.pending.splice(i, 1);
    this.give(def);
    this.nextT = Math.max(this.nextT, 240);
    return true;
  }
  pickDef() {
    if (!this.order.length) this.order = shuffle(this.K.missions.slice());
    let d = this.order.shift();
    if (d.title === this.lastTitle && this.order.length) { this.order.push(d); d = this.order.shift(); }
    this.lastTitle = d.title;
    return d;
  }
  give(def, radio = true) {
    const K = this.K;
    const m = { def, done: 0, slots: [], carried: 0, t0: G.t };
    if (def.kind === 'carry') {
      m.total = def.count;
      m.src = K.slots[def.src][0]; m.dst = K.slots[def.dst][0];
      m.src.active = true; m.dst.active = true;
    } else {
      const all = (K.slots[def.tag] || []).filter((s) => !s.active);
      const pickN = shuffle(all.slice()).slice(0, Math.min(def.count, all.length));
      for (const s of pickN) { s.active = true; s.onActivate && s.onActivate(s); m.slots.push(s); }
      m.total = pickN.length;
    }
    m.reward = Math.round(def.reward * this.rewardMul / 10) * 10;
    m.par = 40 + m.total * 28;
    this.cur = m;
    this.rebuildMarkers();
    if (radio) { Audio.play('radio'); this.ui.toast(def.desc, 'radio', 'بی‌سیم سرکارگر'); }
    this.ui.mission(this.view());
  }
  rebuildMarkers() {
    for (const mk of this.markers) mk.dispose();
    this.markers = [];
    const m = this.cur;
    if (!m) return;
    const col = (this.K.def.color);
    if (m.def.kind === 'carry') {
      const p = G.player;
      const showSrc = (m.done + m.carried + (p ? p.carry.n : 0)) < m.total && (!p || p.carry.n < p.mods().cap);
      if (showSrc) { const mk = new Marker('#38e1ff').at(m.src.look.x, m.src.pos.y, m.src.look.z, 2.2); mk.slot = m.src; this.markers.push(mk); }
      if (p && p.carry.n > 0) { const mk = new Marker('#3ddc84').at(m.dst.look.x, m.dst.pos.y, m.dst.look.z, 2.6); mk.slot = m.dst; this.markers.push(mk); }
    } else {
      for (const s of m.slots) if (s.active) { const mk = new Marker(col).at(s.look.x, s.pos.y, s.look.z, Math.max(2.2, s.look.y - s.pos.y + 1.4)); mk.slot = s; this.markers.push(mk); }
    }
  }
  view() {
    const m = this.cur;
    if (!m) return { title: 'در انتظار ماموریت', desc: 'لازم نیست منتظر بمانی: از «تابلو کارها» هر کاری خواستی انتخاب کن، یا کار آزاد و کارهای کوچک انجام بده.', done: 0, total: 0, reward: null, next: this.nextT, pending: this.pending.length, canRequest: this.nextT > 15 };
    return { title: m.def.title, desc: m.def.desc, done: m.done, total: m.total, reward: m.reward, next: this.nextT, pending: this.pending.length, canRequest: false, carry: m.def.kind === 'carry' ? G.player.carry.n : 0 };
  }
  requestNow() {
    if (this.cur || this.nextT < 15) return false;
    if (G.save.money < 40) { Audio.play('deny'); this.ui.toast('پول کافی نداری.', '', null); return false; }
    this.ui.addMoney(-40);
    this.nextT = 1.5;
    return true;
  }
  // ---------------------------------------------------------------- per-frame
  update(dt, player) {
    this.nextT -= dt;
    if (this.nextT <= 0) {
      this.nextT = rand(300, 360);
      const def = this.pickDef();
      if (!this.cur) this.give(def);
      else if (this.pending.length < 2) { this.pending.push(def); Audio.play('radio'); this.ui.toast('ماموریت تازه رسید: «' + def.title + '». بعد از کار فعلی شروع می‌شود.', 'radio', 'بی‌سیم'); }
    }
    for (const mk of this.markers) {
      const s = mk.slot;
      if (s && s.dynamic) { mk.g.position.set(s.look.x, s.pos.y, s.look.z); mk.g.visible = !s.show || s.show(); }
      const d = Math.hypot(player.pos.x - mk.g.position.x, player.pos.z - mk.g.position.z);
      mk.update(dt, d < 2.2);
    }
    this.free.update(dt, player);
    // side jobs
    this.sideT -= dt;
    if (this.sideT <= 0 && this.side.length < 3) { this.sideT = rand(14, 26); this.spawnSide(player); }
    for (const s of this.side) { s.marker.update(dt, Math.hypot(player.pos.x - s.pos.x, player.pos.z - s.pos.z) < 2); if (s.mesh.userData.spin) s.mesh.rotation.y += dt; }
    // gentle timer UI tick
    this.uiT = (this.uiT || 0) - dt;
    if (this.uiT <= 0) { this.uiT = 0.5; this.ui.mission(this.view()); this.ui.sideList(this.side, player); }
  }
  spawnSide(player) {
    const spots = this.K.freeSpots;
    if (!spots || !spots.length) return;
    for (let k = 0; k < 12; k++) {
      const [x, z] = pick(spots);
      if (Math.hypot(x - player.pos.x, z - player.pos.z) < 8) continue;
      if (this.side.some((s) => Math.hypot(s.pos.x - x, s.pos.z - z) < 8)) continue;
      const unused = SIDE.filter((q) => !this.side.some((o) => o.def === q));
      const d = pick(unused.length ? unused : SIDE);
      const mesh = sideProp(d.key); mesh.position.x += x; mesh.position.z += z; mesh.rotation.y = rand(0, 6);
      G.scene.add(mesh);
      const s = { side: true, def: d, label: d.label, pos: new THREE.Vector3(x, 0, z), look: new THREE.Vector3(x, 0.3, z), mesh, marker: new Marker('#3ddc84', 0.6).at(x, 0, z, 1.4), pay: Math.round(rand(d.pay[0], d.pay[1]) * this.rewardMul) };
      // stand next to the prop, not on it
      const a = rand(0, PI * 2); s.stand = new THREE.Vector3(x + Math.cos(a) * 0.8, 0, z + Math.sin(a) * 0.8);
      this.side.push(s);
      return;
    }
  }
  removeSide(s, silent) {
    G.scene.remove(s.mesh);
    if (s.mesh.userData.ownGeo) s.mesh.userData.ownGeo.dispose();
    if (s.def.key === 'trash') { s.mesh.geometry.dispose(); s.mesh.material.dispose(); }
    s.marker.dispose();
    const i = this.side.indexOf(s); if (i >= 0 && !silent) this.side.splice(i, 1);
  }
  // ---------------------------------------------------------------- interaction
  // best thing to do right here
  findAction(p) {
    const m = this.cur, P = p.pos;
    const near = (s, r = s.radius || 1.8) => Math.hypot(P.x - s.pos.x, P.z - s.pos.z) < r && Math.abs(P.y - s.pos.y) < 1.3;
    if (m && m.def.kind === 'carry') {
      const at = (s) => (s.near ? s.near(P) : near(s));
      const notYet = (s) => ({ label: s.wait, go: () => { Audio.play('deny'); this.ui.toast(s.wait, '', null, 2600); } });
      if (p.carry.n > 0 && p.carry.kind === m.src.item && at(m.dst)) {
        if (m.dst.ready && !m.dst.ready()) return notYet(m.dst);
        return { label: m.dst.label + ' (' + faNum(p.carry.n) + ')', go: () => p.startWork(m.dst, 0.55, 'crouch') };
      }
      const left = m.total - m.done - p.carry.n;
      if (left > 0 && p.carry.n < p.mods().cap && (!p.carry.n || p.carry.kind === m.src.item) && at(m.src)) {
        if (m.src.ready && !m.src.ready()) return notYet(m.src);
        return { label: m.src.label, go: () => p.startWork(m.src, 0.5, 'crouch') };
      }
    }
    if (m && m.def.kind !== 'carry') {
      let best = null, bd = 99;
      for (const s of m.slots) {
        if (!s.active) continue;
        const d = Math.hypot(P.x - s.pos.x, P.z - s.pos.z);
        if (d < s.radius && Math.abs(P.y - s.pos.y) < 1.3 && d < bd) { bd = d; best = s; }
      }
      if (best) {
        if (p.carry.n > 0) return { label: 'اول بار دستت را تحویل بده', go: () => { Audio.play('deny'); this.ui.toast('بار دستت را تحویل بده، یا با دکمهٔ «پس گذاشتن» (کلید G) سر جایش برگردان.', '', null, 3200); } };
        return { label: best.label, go: () => this.beginWork(p, best) };
      }
    }
    const fa = this.free.findAction(p);
    if (fa) return fa;
    for (const s of this.side) {
      if (Math.hypot(P.x - s.pos.x, P.z - s.pos.z) < 1.9 && P.y < 1) {
        if (p.carry.n > 0) continue;
        return { label: s.label + ' (+' + faNum(s.pay) + ')', go: () => this.beginWork(p, s) };
      }
    }
    return null;
  }
  // put what the player carries back where it came from (picked up by mistake, or hands needed
  // for something else): a short crouch, then the load is back at its source
  putBack(p) {
    if (!p.carry.n || p.work || p.action || p.seq || p.seated || p.drive) return false;
    const fx = Math.sin(p.facing || 0), fz = Math.cos(p.facing || 0);
    const t = { pos: p.pos.clone(), look: new THREE.Vector3(p.pos.x + fx * 0.75, p.pos.y + 0.3, p.pos.z + fz * 0.75), onDone: () => this.returnLoad(p) };
    p.startWork(t, 0.45, 'crouch');
    return true;
  }
  returnLoad(p) {
    const n = p.carry.n; if (!n) return;
    const m = this.cur, src = p.carry.from || (m && m.def.kind === 'carry' ? m.src : null);
    if (p.carry.free) this.free.giveBack(p);
    else if (src && src.item === p.carry.kind && src.onReturn) src.onReturn(n);
    p.carry.n = 0; p.carry.kind = null; p.carry.from = null; p.carry.free = false; p.hum.setCarry(null, 0);
    Audio.play('drop'); emit.dust(p.pos.x, p.pos.y + 0.3, p.pos.z, 5, 0.5);
    this.ui.toast(faNum(n) + ' بار سر جایش برگشت. دستت آزاد شد.', 'good', null, 2400);
    this.rebuildMarkers(); this.ui.mission(this.view());
  }
  beginWork(p, s) {
    const dur = s.side ? s.def.dur : s.dur;
    p.startWork(s, dur, s.side ? s.def.anim : s.anim);
    // a flip or backflip that lands right at the job gives a head start
    if (p.work && G.t - (p.flipLandT || -9) < 1.6) {
      p.work.t = dur * 0.35;
      this.ui.toast('ملق سریع! کار ۳۵٪ جلو افتاد', 'good', 'سرعت');
      emit.confetti(p.pos.x, p.pos.y + 1.6, p.pos.z);
    }
  }
  // called by the player when a timed action ends
  workDone(target, p) {
    const m = this.cur;
    if (this.free.workDone(target, p)) return;
    if (target.side) {
      this.ui.addMoney(target.pay, p.pos);
      Audio.play('coin'); emit.coin(target.pos.x, 0.8, target.pos.z);
      this.removeSide(target);
      G.save.stats.side = (G.save.stats.side || 0) + 1;
      return;
    }
    if (!m) return;
    if (m.def.kind === 'carry') {
      if (target === m.src) {
        const left = m.total - m.done - p.carry.n;
        let n = Math.min(left, p.mods().cap - p.carry.n);
        if (n > 0 && m.src.onTake) n = m.src.onTake(n);
        if (n > 0) { p.carry.kind = m.src.item; p.carry.n += n; p.carry.from = m.src; p.carry.free = false; p.hum.setCarry(p.carry.kind, p.carry.n); Audio.play('pickup'); }
        else if (m.src.wait) { Audio.play('deny'); this.ui.toast(m.src.wait, '', null, 2600); }
      } else if (target === m.dst && p.carry.n > 0) {
        if (m.dst.ready && !m.dst.ready()) { Audio.play('deny'); this.ui.toast(m.dst.wait, '', null, 2600); return; }
        if (m.dst.onDrop) m.dst.onDrop(p.carry.n);
        m.done += p.carry.n; p.carry.n = 0; p.carry.kind = null; p.carry.from = null; p.carry.free = false; p.hum.setCarry(null, 0); Audio.play('drop');
        emit.dust(m.dst.look.x, 1, m.dst.look.z, 6, 0.6);
        if (m.done >= m.total) { this.complete(); return; }
        this.ui.toast('تحویل شد: ' + faNum(m.done) + ' از ' + faNum(m.total), 'good', null);
      }
      this.rebuildMarkers(); this.ui.mission(this.view());
      return;
    }
    if (!target.active) return;
    target.active = false; target.onFix && target.onFix(target);
    m.done++;
    Audio.play('clank'); emit.sparks(target.look.x, target.look.y, target.look.z, 8);
    emit.coin(target.look.x, target.look.y + 0.5, target.look.z);
    if (m.done >= m.total) { this.complete(); return; }
    this.ui.toast('انجام شد: ' + faNum(m.done) + ' از ' + faNum(m.total), 'good', null);
    this.rebuildMarkers(); this.ui.mission(this.view());
  }
  complete() {
    const m = this.cur, p = G.player;
    let pay = m.reward, fast = false;
    if (G.t - m.t0 < m.par) { pay = Math.round(pay * 1.25); fast = true; }
    this.ui.addMoney(pay, p.pos);
    Audio.play('complete');
    emit.confetti(p.pos.x, p.pos.y + 2, p.pos.z);
    this.ui.big('ماموریت انجام شد!', '+' + faNum(pay) + ' سکه' + (fast ? ' (پاداش سرعت ۲۵٪)' : ''));
    G.save.stats.missions = (G.save.stats.missions || 0) + 1;
    this.cur = null;
    this.rebuildMarkers();
    const zp = G.save.zp;
    zp.done++;
    this.ui.zoneProgress(zp);
    if (!zp.completed && zp.done >= zp.need) {
      zp.completed = true;
      const bonus = Math.round((1500 + 250 * (G.save.stats.zonesDone || 0)) * this.rewardMul / 50) * 50;
      G.save.stats.zonesDone = (G.save.stats.zonesDone || 0) + 1;
      setTimeout(() => {
        this.ui.addMoney(bonus, p.pos);
        Audio.play('big');
        this.ui.big('کار این بخش تمام شد!', 'پاداش ویژه: +' + faNum(bonus) + ' سکه. ماشین اعزام در راه است...');
        emit.confetti(p.pos.x, p.pos.y + 2, p.pos.z);
        G.trip && G.trip.call(rand(18, 28));
      }, 2600);
    }
    if (this.pending.length) { const d = this.pending.shift(); setTimeout(() => { if (!this.cur && this.K === G.zone) this.give(d); }, 4500); }
    this.ui.mission(this.view());
    G.saveNow && G.saveNow();
  }
  // everything worth pointing at, nearest first
  targets(p) {
    const out = [];
    for (const mk of this.markers) if (mk.g.visible) out.push({ x: mk.g.position.x, y: mk.g.position.y + 1, z: mk.g.position.z, main: true });
    if (G.save.tools.scanner) for (const s of this.side) out.push({ x: s.pos.x, y: 0.8, z: s.pos.z, side: true });
    for (const o of this.free.targets(p)) out.push(o);
    for (const o of out) o.d = Math.hypot(o.x - p.pos.x, o.z - p.pos.z);
    out.sort((a, b) => a.d - b.d);
    return out;
  }
}
