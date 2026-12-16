// «اسب‌سواری» — three friendly horses wait at little stables (Coral Port, Golden Palm Island, Windmill Hills).
// Walk up and mount (✋), steer with the stick, tap 🐎 to gallop, 🦘 to jump and 🛑 to get off. Each stable has a
// show-jumping lane of five striped bars: clear them all in one go (knocked bars reset) for the champion badge
// and a best time. Horses stay where you leave them and trot home when you are far away.
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, wrapAngle } from '../../core/util.js';
import { colorGeo, mtx, fa, puff } from './util.js';
import { moreOf } from './more-data.js';
import { charMaterial } from '../../models/character.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const _bar = new THREE.Object3D(); // scratch transform for the instanced lane bars

// stables: preferred spot on each island (the planner looks around it for a flat, dry lane)
const STABLES = [
  { id: 'port', island: 'port', at: [162, 465], name: 'رخش', look: { body: 0xa0592c, mane: 0x3b2414, sock: 0xf3eee4, blaze: true } },
  { id: 'palm', island: 'palm', at: [-470, -190], name: 'برفی', look: { body: 0xf1ece2, mane: 0xb9b2a8, sock: 0xf1ece2, blaze: false } },
  { id: 'windmill', island: 'windmill', at: [1540, 1515], name: 'شبرنگ', look: { body: 0x3b302c, mane: 0x16110f, sock: 0xf3eee4, blaze: true } },
];
const N_BARS = 5, GAP = 13, LANE0 = 14, BAR_H = 0.95, BAR_W = 2.3;
const GRAV = 18;
const DUST = { tile: 13, color: 0xe6d3a3, size: 0.5, life: 0.7, grow: 2.2, alpha: 0.55, drag: 2 };
const _v = new THREE.Vector3(), _seat = new THREE.Vector3();

export class Horses {
  constructor(fun) {
    this.fun = fun; this.g = fun.game; this.key = 'horses'; this.mode = 'horse'; this.btns = [];
    this.list = []; this.ride = null; this.mountT = 0; this.from = new THREE.Vector3(); this.gallop = false; this.blockT = 0; this.clopT = 0; this.pillKey = null; this.hintT = 0;
  }
  get D() { return moreOf(this.fun).horse; }

  // before decoration: pick each stable's lane (flat, dry, straight) and keep trees out of it
  plan() {
    const g = this.g; const T = g.terrain; const H = (x, z) => T.heightAt(x, z);
    for (const def of STABLES) {
      const isl = g.islands.find((i) => i.id === def.island); if (!isl) continue;
      let best = null;
      for (let k = 0; k < 36; k++) {
        const a0 = (k % 12) * 0.52, d0 = Math.floor(k / 12) * 9; const sx = def.at[0] + Math.sin(a0 + 0.7) * d0, sz = def.at[1] + Math.cos(a0 + 0.7) * d0;
        const h0 = H(sx, sz); if (h0 < 1.2 || T.normalAt(sx, sz).y < 0.93) continue;
        for (let a = 0; a < 6.28; a += 0.26) {
          const fx = Math.sin(a), fz = Math.cos(a); let ok = true, worst = 0, prev = h0;
          for (let d = 4; d <= LANE0 + GAP * (N_BARS - 1) + 12 && ok; d += 2) {
            const h = H(sx + fx * d, sz + fz * d); const side = Math.max(Math.abs(H(sx + fx * d + fz * 3, sz + fz * d - fx * 3) - h), Math.abs(H(sx + fx * d - fz * 3, sz + fz * d + fx * 3) - h));
            if (h < 1.0 || Math.abs(h - prev) > 0.7 || side > 1.0) ok = false; worst = Math.max(worst, Math.abs(h - h0), side); prev = h;
          }
          if (!ok) continue; const score = -worst - d0 * 0.05; if (!best || score > best.score) best = { score, x: sx, z: sz, y: h0, yaw: a };
        }
        if (best && best.score > -1.2) break;
      }
      if (!best) continue;
      const fx = Math.sin(best.yaw), fz = Math.cos(best.yaw); const L = LANE0 + GAP * (N_BARS - 1) + 8;
      isl.keep = isl.keep || []; isl.keep.push({ x: best.x, z: best.z, r: 7 }, { seg: [best.x, best.z, best.x + fx * L, best.z + fz * L], r: 4.5 });
      this.list.push({ def, isl, x: best.x, z: best.z, y: best.y, yaw: best.yaw });
    }
  }
  init() {
    const g = this.g; const W = g.world; const mat = charMaterial();
    this.barMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const barGeo = colorGeo([0, 1, 2, 3, 4, 5].map((i) => ({ geo: new THREE.CylinderGeometry(0.07, 0.07, BAR_W / 6, 8), color: i % 2 ? 0xffffff : 0xd8322a, m: mtx((i - 2.5) * BAR_W / 6, 0, 0, 0, 0, Math.PI / 2) })));
    const standGeo = colorGeo([-1, 1].flatMap((s) => [
      { geo: new THREE.BoxGeometry(0.16, 1.25, 0.16), color: 0xf3eee4, m: mtx(s * (BAR_W / 2 + 0.12), 0.62, 0) },
      { geo: new THREE.BoxGeometry(0.5, 0.08, 0.5), color: 0x2f8fd8, m: mtx(s * (BAR_W / 2 + 0.12), 0.04, 0) },
      { geo: new THREE.SphereGeometry(0.1, 8, 6), color: 0xffc93c, m: mtx(s * (BAR_W / 2 + 0.12), 1.3, 0) },
    ]));
    for (const S of this.list) {
      const fx = Math.sin(S.yaw), fz = Math.cos(S.yaw); const rx = Math.cos(S.yaw), rz = -Math.sin(S.yaw);
      // stable corner: hitching rail, water trough, hay bale, horseshoe sign
      const px = S.x - rx * 3.2, pz = S.z - rz * 3.2;
      const parts = [
        { geo: new THREE.CylinderGeometry(0.11, 0.13, 1.3, 6), color: 0x6b4426, m: mtx(px + fx * 1.4, S.y + 0.6, pz + fz * 1.4) }, { geo: new THREE.CylinderGeometry(0.11, 0.13, 1.3, 6), color: 0x6b4426, m: mtx(px - fx * 1.4, S.y + 0.6, pz - fz * 1.4) },
        { geo: new THREE.BoxGeometry(0.12, 0.12, 3.1), color: 0x8a5a32, m: mtx(px, S.y + 1.12, pz, 0, S.yaw, 0) },
        { geo: new THREE.BoxGeometry(0.9, 0.5, 1.8), color: 0x7a4a28, m: mtx(px - rx * 1.4, S.y + 0.25, pz - rz * 1.4, 0, S.yaw, 0) }, { geo: new THREE.BoxGeometry(0.72, 0.05, 1.6), color: 0x5aa9e6, m: mtx(px - rx * 1.4, S.y + 0.46, pz - rz * 1.4, 0, S.yaw, 0) },
        { geo: new THREE.CylinderGeometry(0.55, 0.55, 1.1, 12), color: 0xe7c25a, m: mtx(px + fx * 2.8 - rx * 0.6, S.y + 0.5, pz + fz * 2.8 - rz * 0.6, Math.PI / 2, S.yaw, 0) },
        { geo: new THREE.CylinderGeometry(0.07, 0.07, 2.2, 6), color: 0x6b4426, m: mtx(px - fx * 2.4, S.y + 1.1, pz - fz * 2.4) },
        { geo: new THREE.BoxGeometry(0.9, 0.7, 0.08), color: 0xffe2a8, m: mtx(px - fx * 2.4, S.y + 2.05, pz - fz * 2.4, 0, S.yaw + Math.PI / 2, 0) },
        { geo: new THREE.TorusGeometry(0.2, 0.05, 6, 12, Math.PI * 1.4), color: 0x8a8f98, m: mtx(px - fx * 2.4 - rx * 0.05, S.y + 2.02, pz - fz * 2.4 - rz * 0.05, 0, S.yaw + Math.PI / 2, Math.PI * 0.8) },
      ];
      S.stable = new THREE.Group(); g.scene.add(S.stable); // stable corner + jumping lane (hidden when far)
      S.post = { x: px + rx * 0.9, z: pz + rz * 0.9, yaw: S.yaw };
      // jumping lane: five striped bars across the lane. The stands are baked into the stable mesh and the bars share
      // one instanced mesh, so a whole stable is 2 draw calls (was 11)
      S.bars = []; const geos = [colorGeo(parts)];
      for (let i = 0; i < N_BARS; i++) {
        const d = LANE0 + i * GAP; const bx = S.x + fx * d, bz = S.z + fz * d; const by = g.terrain.heightAt(bx, bz);
        geos.push(standGeo.clone().applyMatrix4(mtx(bx, by, bz, 0, S.yaw, 0)));
        S.bars.push({ i, x: bx, z: bz, y: by, d, down: 0, fall: 0 });
      }
      const st = new THREE.Mesh(mergeGeometries(geos, false), this.barMat); st.geometry.computeBoundingSphere(); st.castShadow = true; st.receiveShadow = true; S.stable.add(st);
      for (const x of geos) x.dispose();
      S.barMesh = new THREE.InstancedMesh(barGeo, this.barMat, N_BARS); S.barMesh.castShadow = true; S.stable.add(S.barMesh);
      this.resetBars(S); S.barMesh.computeBoundingSphere(); S.barMesh.boundingSphere.radius += 1.5; // room for a falling bar
      // the horse
      S.horse = new HorseModel(S.def.look, mat); g.scene.add(S.horse.group);
      S.h = { x: S.post.x, z: S.post.z, y: S.y, yaw: S.yaw + Math.PI / 2, speed: 0, vy: 0, yOff: 0, air: false, ph: 0, state: 'home', t: Math.random() * 9, graze: 0 };
      S.it = W.addInteract({ id: 'horse:' + S.def.id, x: S.post.x, y: S.y, z: S.post.z, r: 2.8, dy: 3, label: `سوار ${S.def.name} شو`, icon: '🐴', enabled: () => !this.ride, use: () => this.mount(S) });
      this.home(S);
    }
  }
  resetBars(S) { for (const b of S.bars) { b.down = 0; b.fall = 0; this.placeBar(S, b); } S.run = null; }
  placeBar(S, b) { const fall = b.fall; _bar.position.set(b.x + Math.sin(S.yaw) * fall * 0.6, b.y + BAR_H * (1 - fall) + 0.07 * fall, b.z + Math.cos(S.yaw) * fall * 0.6); _bar.rotation.set(0, S.yaw, 0); _bar.updateMatrix(); S.barMesh.setMatrixAt(b.i, _bar.matrix); S.barMesh.instanceMatrix.needsUpdate = true; }
  home(S) { const h = S.h; h.x = S.post.x; h.z = S.post.z; h.y = S.y; h.yaw = S.yaw + Math.PI / 2; h.speed = 0; h.vy = 0; h.yOff = 0; h.air = false; h.state = 'home'; h.along = undefined; S.it.x = h.x; S.it.z = h.z; S.it.y = h.y; this.pose(S, 0); }
  reset() { this.dropRider(); for (const S of this.list) { this.home(S); this.resetBars(S); } }
  load() { this.reset(); }
  abort() { this.dropRider(); }
  wants() { return false; }
  markers() { const F = this.g.state.found || {}; return this.list.filter((S) => F[S.isl.id]).map((S) => ({ x: S.x, z: S.z, icon: '🐴', label: 'اسب‌سواری' })); }

  // ---------- mount / dismount ----------
  mount(S) {
    const g = this.g; const p = g.player; if (this.ride) return;
    this.ride = S; this.mountT = 0; this.from.copy(p.pos); this.gallop = false; S.h.state = 'ridden'; S.h.speed = 0; S.h.along = undefined;
    this.fun.enterMode(this, 'horse'); p.vel.set(0, 0); p.action = null; p.seq = null; p.char.setTool?.(null); p.char.play('jump', true);
    g.audio.play('funNeigh', { pos: _v.set(S.h.x, S.h.y + 2, S.h.z) }); g.cameraCtl.snapBehind(S.h.yaw, 0.28);
    if (!this.zoomed) { g.cameraCtl.zoom *= 1.3; this.zoomed = true; }
    const D = this.D; D.rides++; this.fun.ach('horse1');
    const tt = this.fun.touchy() ? `سلام ${S.def.name}! 🐴 با جوی‌استیک برو، 🐎 «چهارنعل» رو بزن تا تند بتازه و با 🦘 از روی میله‌های راه‌راه بپر. از هر پنج‌تاش بپری قهرمانی!` : `سلام ${S.def.name}! 🐴 با W A S D برو، Shift چهارنعل، Space پرش. از هر پنج میله‌ی راه‌راه بپر تا قهرمان شی! E پیاده می‌شی.`;
    if (!this.fun.tip('horseRide', tt, 8)) g.toast(`🐴 سوار ${S.def.name} شدی!`, 'green');
  }
  dropRider() {
    const g = this.g; const S = this.ride; if (!S) return; this.ride = null;
    if (this.zoomed) { g.cameraCtl.zoom /= 1.3; this.zoomed = false; }
    g.player.group.rotation.set(0, g.player.heading, 0); this.fun.setPill('horse', null); this.pillKey = null;
    S.h.state = 'free'; S.h.speed = 0; S.h.air = false; S.h.yOff = 0; S.run = null; S.it.x = S.h.x; S.it.z = S.h.z; S.it.y = S.h.y;
  }
  dismount() {
    const g = this.g; const S = this.ride; if (!S) return; const h = S.h; const p = g.player;
    // step off on the left side (or the right if that side is blocked / under water)
    const rx = Math.cos(h.yaw), rz = -Math.sin(h.yaw); let x = h.x + rx * 1.3, z = h.z + rz * 1.3;
    if (g.terrain.heightAt(x, z) < g.ocean.heightAt(x, z) - 0.8 || g.world.colliders.query(x, z, 0.4).length) { x = h.x - rx * 1.3; z = h.z - rz * 1.3; }
    this.dropRider(); const gy = Math.max(g.terrain.heightAt(x, z), g.world.colliders.groundAt(x, z, h.y + 1, 0.3));
    p.setPos(x, gy, z, h.yaw); this.fun.exitMode('foot'); g.audio.play('land'); g.audio.play('funSnort', { pos: _v.set(h.x, h.y + 1.8, h.z), vol: 0.7 });
    g.toast(`🐴 ${S.def.name} همین‌جا منتظرت می‌مونه.`, 'green');
  }

  swimOff(S) {
    const g = this.g; const p = g.player; const h = S.h; const w = g.ocean.heightAt(h.x, h.z);
    this.dropRider(); p.setPos(h.x, w - 1.12, h.z, h.yaw); p.enterSwim(); this.fun.exitMode('foot'); this.home(S);
    g.particles.splash(_v.set(h.x, w, h.z), 1.2); g.audio.play('bigSplash'); g.toast(`🐴 شالاپ! ${S.def.name} شناکنان برگشت اصطبل.`, 'info');
  }

  // ---------- update ----------
  update(dt, blocked) {
    const g = this.g; if (!this.list.length) return; const cam = g.camera.position; const p = g.player;
    this.blockT = Math.max(0, this.blockT - dt);
    for (const S of this.list) {
      const h = S.h; h.t += dt;
      // a horse left somewhere trots home once the player is far and it is out of sight
      if (h.state === 'free' && (Math.hypot(p.pos.x - h.x, p.pos.z - h.z) > 140 || g.mode === 'ship' || g.inInterior) && (Math.hypot(cam.x - h.x, cam.z - h.z) > 120 || g.inInterior)) this.home(S);
      // knocked bars stand up again after a moment
      for (const b of S.bars) if (b.down > 0) { b.down -= dt; b.fall = Math.min(1, b.fall + dt * 4); if (b.down <= 0) b.fall = 0; this.placeBar(S, b); }
      const near = Math.abs(cam.x - h.x) + Math.abs(cam.z - h.z) < 340; S.horse.group.visible = near || this.ride === S; S.stable.visible = near || Math.abs(cam.x - S.x) + Math.abs(cam.z - S.z) < 420;
      if (this.ride === S) continue;
      if (near) { S.horse.idle(dt, h); this.pose(S, dt); }
    }
    // first visit tip
    if (g.mode === 'foot' && !g.inInterior && !this.fun.S.tips.horse) {
      this.hintT -= dt; if (this.hintT <= 0) { this.hintT = 0.6; for (const S of this.list) if (Math.hypot(p.pos.x - S.h.x, p.pos.z - S.h.z) < 40) { this.fun.tip('horse', this.fun.touchy() ? `یه اسب مهربون! 🐴 اسمش ${S.def.name}ه. برو کنارش و ✋ رو بزن تا سوارش شی.` : `یه اسب مهربون! 🐴 اسمش ${S.def.name}ه. برو کنارش و E رو بزن تا سوارش شی.`, 6); break; } }
    }
    const S = this.ride; if (!S || g.mode !== this.mode) return;
    if (this.mountT < 0.55) { this.updateMount(dt, S); return; }
    this.updateRide(dt, blocked, S);
  }
  updateMount(dt, S) {
    const g = this.g; const p = g.player; this.mountT += dt; const u = clamp(this.mountT / 0.55, 0, 1);
    this.pose(S, dt); this.seat(S, _seat);
    p.pos.lerpVectors(this.from, _seat, u); p.pos.y += Math.sin(u * Math.PI) * 1.0; p.heading = dampAngle(p.heading, S.h.yaw, 8, dt);
    p.char.update(dt, 0); p.group.position.copy(p.pos); p.group.rotation.set(0, p.heading, 0);
    if (u >= 1) g.audio.play('funSnort', { vol: 0.6 });
  }
  updateRide(dt, blocked, S) {
    const g = this.g; const I = g.input; const p = g.player; const h = S.h; const T = g.terrain; const C = g.world.colliders; const D = this.D;
    let mx = 0, mz = 0, mag = 0;
    if (!blocked) { const mv = I.move(); const yaw = g.cameraCtl.yaw; mx = -Math.cos(yaw) * mv.x + Math.sin(yaw) * mv.y; mz = Math.sin(yaw) * mv.x + Math.cos(yaw) * mv.y; mag = mv.mag; }
    // gallop: a toggle on touch screens (so a thumb stays free for jumping), held Shift on keyboards
    if (!blocked && I.pressed.has('gallop')) { this.gallop = !this.gallop; if (this.gallop) g.audio.play('funNeigh', { vol: 0.6 }); }
    const gal = this.gallop || (!g.input.usingTouch && I.held.has('run'));
    g.touch.setOn('gallop', gal);
    const turn = h.air ? 0.6 : gal ? 2.2 : 3.2;
    if (mag > 0.15) h.yaw = dampAngle(h.yaw, Math.atan2(mx, mz), turn, dt);
    let target = mag > 0.15 ? (gal ? 12.5 : lerp(2, 6.5, mag)) : 0;
    const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    // terrain: refuse deep water and cliffs ahead
    const ax = h.x + fx * 1.8, az = h.z + fz * 1.8; const gA = T.heightAt(ax, az); const wA = g.ocean.heightAt(ax, az);
    let block = false;
    if (wA - gA > 0.9) { block = true; if (this.blockT <= 0 && h.speed > 1) { this.blockT = 3; g.audio.play('funNeigh'); g.toast(`🐴 ${S.def.name} از آب عمیق می‌ترسه!`, 'info'); } }
    else if (!h.air && gA - h.y > 1.1) block = true;
    if (block) target = 0;
    h.speed = damp(h.speed, target, block ? 8 : target > h.speed ? 1.4 : 2.4, dt);
    let nx = h.x + fx * h.speed * dt, nz = h.z + fz * h.speed * dt;
    if (block && h.speed < 0.6) { nx = h.x; nz = h.z; }
    _v.set(nx, h.y, nz); if (C.push(_v, 0.75, 2.0, 0.55)) h.speed *= 0.92; h.x = _v.x; h.z = _v.z;
    g.outdoorSpace?.bounds?.(_v.set(h.x, 0, h.z)); h.x = _v.x; h.z = _v.z;
    // ground & jumps
    const gr = Math.max(T.heightAt(h.x, h.z), C.groundAt(h.x, h.z, h.y + h.yOff + 0.6, 0.5));
    if (!blocked && !h.air && (I.pressed.has('hJump') || I.pressed.has('jump') || I.pressed.has('space'))) {
      h.air = true; h.vy = gal ? 6.6 : 5.8; g.audio.play('jump'); g.audio.play('funSnort', { vol: 0.5 }); g.vibrate(15);
    }
    if (h.air) {
      h.vy -= GRAV * dt; h.yOff += h.vy * dt;
      if (h.y + h.yOff <= gr && h.vy < 0) { h.air = false; h.y = gr; h.yOff = 0; h.vy = 0; g.audio.play('land'); g.cameraCtl.shake(0.08); g.vibrate(20); for (let i = 0; i < 6; i++) puff(g.particles, DUST, h.x + (Math.random() - 0.5) * 1.5, gr + 0.1, h.z + (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2); }
    } else if (gr < h.y - 0.6) { h.air = true; h.vy = 0; h.yOff = 0; } // ran off a ledge
    else h.y = damp(h.y, gr, 14, dt);
    if (h.air && h.yOff < -30) { h.air = false; h.yOff = 0; h.y = gr; }
    // jumped off a cliff into deep water: the rider swims, the horse paddles home
    if (!h.air && g.ocean.heightAt(h.x, h.z) - h.y > 1.7) { this.swimOff(S); return; }
    // wading splashes, hoof beats, dust at a gallop
    const wd = g.ocean.heightAt(h.x, h.z) - h.y;
    this.clopT -= dt * Math.max(0.5, h.speed / 3);
    if (!h.air && h.speed > 0.8 && this.clopT <= 0) {
      this.clopT = gal ? 0.33 : 0.5; g.audio.play('funHoof', { vol: 0.5 + Math.min(0.4, h.speed * 0.04), pitch: wd > 0.05 ? 0.7 : 0.9 + Math.random() * 0.2 });
      if (wd > 0.05) g.particles.wade?.(_v.set(h.x, h.y + wd, h.z), 1.2); else if (gal) for (let i = 0; i < 2; i++) puff(g.particles, DUST, h.x - fx * 1.2, h.y + 0.1, h.z - fz * 1.2, (Math.random() - 0.5) * 1.5, 0.6, (Math.random() - 0.5) * 1.5);
    }
    this.bars(dt, S);
    this.pose(S, dt);
    // rider
    this.seat(S, _seat); p.pos.copy(_seat); p.heading = h.yaw; p.speed = h.speed; p.state = 'ground'; p.onGround = true; p.vy = 0;
    p.char.play('sit'); p.char.update(dt, 0); this.riderPose(S);
    p.group.position.copy(p.pos); p.group.rotation.set(-S.horse.body.rotation.x * 0.7, h.yaw, 0, 'YXZ');
    // records & status
    D.dist += h.speed * dt; if (D.dist >= 2000) this.fun.ach('horseFar');
    if (S.run) { const tt = Math.floor((g.time - S.run.t0) * 10); const key = S.run.n * 100000 + tt; if (key !== this.pillKey) { this.pillKey = key; this.fun.setPill('horse', `🏇 مانع ${fa(S.run.n)}/${fa(N_BARS)} · ⏱️ ${fa((tt / 10).toFixed(1))}`); } }
    else if (this.pillKey !== null) { this.pillKey = null; this.fun.setPill('horse', null); }
    if (!blocked && (I.pressed.has('hOff') || I.pressed.has('interact') || I.pressed.has('disembark')) && !h.air) this.dismount();
  }
  // show jumping: crossing a bar's line high enough clears it, on the ground knocks it down
  bars(dt, S) {
    const g = this.g; const h = S.h; const fx = Math.sin(S.yaw), fz = Math.cos(S.yaw);
    const along = (h.x - S.x) * fx + (h.z - S.z) * fz, side = (h.x - S.x) * fz - (h.z - S.z) * fx; const prev = h.along ?? along; h.along = along;
    if (Math.abs(side) > BAR_W / 2 + 0.4) return;
    for (const b of S.bars) {
      if (!((prev < b.d && along >= b.d) || (prev > b.d && along <= b.d))) continue;
      if (b.down > 0) continue;
      const fwd = along > prev;
      if (h.yOff > BAR_H - 0.45) {
        // a clean jump: continues the run in order (forward lane only)
        if (fwd && S.run && S.run.n === b.i) S.run.n++; else if (fwd && b.i === 0) S.run = { n: 1, t0: g.time }; else continue;
        g.particles.stars?.(_v.set(b.x, b.y + 1.4, b.z), 8); g.audio.play('funStar', { vol: 0.6, pitch: 0.9 + S.run.n * 0.08 });
        if (S.run.n >= N_BARS) this.finish(S); else g.toast(`🏇 پرش ${fa(S.run.n)} از ${fa(N_BARS)}!`, 'green');
      } else {
        b.down = 3; b.fall = 0.01; g.audio.play('funKnock', { pos: _v.set(b.x, b.y + 1, b.z) }); g.cameraCtl.shake(0.12); h.speed *= 0.4;
        if (S.run) g.toast('🐴 اوه! میله افتاد؛ از اول امتحان کن!', 'red'); S.run = null; this.fun.setPill('horse', null); this.pillKey = null;
      }
    }
  }
  finish(S) {
    const g = this.g; const D = this.D; const t = Math.round((g.time - S.run.t0) * 10) / 10; S.run = null; this.fun.setPill('horse', null); this.pillKey = null;
    const first = !D.courses[S.def.id]; D.courses[S.def.id] = (D.courses[S.def.id] || 0) + 1;
    const best = !D.best[S.def.id] || t < D.best[S.def.id]; if (best) D.best[S.def.id] = t;
    const gold = first ? 150 : 30; g.addGold(gold); g.addXP?.(first ? 80 : 20); this.fun.ach('horseCourse');
    g.ui.hud?.banner?.('🏇 قهرمان پرش!', `${fa(t.toFixed(1))} ثانیه${best ? ' — رکورد تازه!' : ''} (+${fa(gold)} سکه)`); g.audio.play('achievement'); g.audio.play('funNeigh');
    g.particles.confetti(_v.set(S.h.x, S.h.y + 3, S.h.z), 1);
  }

  // ---------- body ----------
  pose(S, dt) {
    const h = S.h; const m = S.horse; m.group.position.set(h.x, h.y + h.yOff, h.z); m.group.rotation.set(0, h.yaw, 0);
    if (this.ride === S || h.speed > 0.05) m.gait(dt, h);
  }
  seat(S, out) {
    const m = S.horse; m.group.updateMatrixWorld(true); m.body.localToWorld(out.set(0, 0.74, -0.05));
    const ch = this.g.player.char; return out.setY(out.y - ch.dims.legLen * ch.scaleGroup.scale.y * 0.5 + 0.02);
  }
  riderPose(S) {
    const ch = this.g.player.char; const h = S.h; const bounce = Math.sin(h.ph * 2) * Math.min(1, h.speed / 6);
    ch.hipL.rotation.z = 0.6; ch.hipR.rotation.z = -0.6; ch.hipL.rotation.x = -1.2; ch.hipR.rotation.x = -1.2; ch.kneeL.rotation.x = 1.25; ch.kneeR.rotation.x = 1.25;
    ch.spine.rotation.x = 0.12 + Math.min(0.3, h.speed * 0.025) + bounce * 0.05; ch.shL.rotation.x = -0.9; ch.shR.rotation.x = -0.9; ch.elL.rotation.x = -0.7; ch.elR.rotation.x = -0.7;
    if (h.air) { ch.shL.rotation.x = -2.4; ch.shR.rotation.x = -2.4; ch.shL.rotation.z = 0.5; ch.shR.rotation.z = -0.5; }
  }
  save(S) { if (!this.ride || !S.pos) return; const h = this.ride.h; Object.assign(S.pos, { mode: 'foot', x: h.x, y: h.y, z: h.z }); }
  onBack() { return false; }
}

// ---------------------------------------------------------------- a chunky cartoon horse (~2.4 m long)
// origin on the ground under the belly, +z forward; body / neck / head / tail / legs (upper + lower) are pivots
class HorseModel {
  constructor(look, mat) {
    const B = look.body, M = look.mane, root = new THREE.Group(); this.group = root; this.t = Math.random() * 5;
    const mesh = (parts, parent) => { const m = new THREE.Mesh(colorGeo(parts), mat); m.castShadow = true; parent.add(m); return m; };
    const piv = (parent, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
    this.body = piv(root, 0, 1.28, 0);
    mesh([
      { geo: new THREE.SphereGeometry(1, 16, 12), color: B, m: mtx(0, 0, 0, 0, 0, 0, 0.52, 0.56, 1.12) },
      { geo: new THREE.SphereGeometry(1, 12, 10), color: B, m: mtx(0, 0.05, 0.72, 0, 0, 0, 0.48, 0.55, 0.5) },
      { geo: new THREE.SphereGeometry(1, 12, 10), color: B, m: mtx(0, 0.08, -0.72, 0, 0, 0, 0.5, 0.52, 0.5) },
      { geo: new THREE.BoxGeometry(0.86, 0.1, 0.95), color: 0xc83a2a, m: mtx(0, 0.5, -0.05) },
      { geo: new THREE.BoxGeometry(0.66, 0.16, 0.62), color: 0x6b3a1c, m: mtx(0, 0.6, -0.05) },
      { geo: new THREE.BoxGeometry(0.5, 0.2, 0.12), color: 0x5a3018, m: mtx(0, 0.72, 0.24) }, { geo: new THREE.BoxGeometry(0.56, 0.24, 0.12), color: 0x5a3018, m: mtx(0, 0.74, -0.34) },
      { geo: new THREE.BoxGeometry(0.04, 0.5, 0.05), color: 0x2a2420, m: mtx(0.47, 0.3, -0.05) }, { geo: new THREE.BoxGeometry(0.04, 0.5, 0.05), color: 0x2a2420, m: mtx(-0.47, 0.3, -0.05) },
      { geo: new THREE.TorusGeometry(0.08, 0.025, 5, 10), color: 0xb9bec6, m: mtx(0.48, 0.02, -0.05, 0, Math.PI / 2, 0) }, { geo: new THREE.TorusGeometry(0.08, 0.025, 5, 10), color: 0xb9bec6, m: mtx(-0.48, 0.02, -0.05, 0, Math.PI / 2, 0) },
    ], this.body);
    this.neck = piv(this.body, 0, 0.22, 0.95); this.neck.rotation.x = -0.55;
    mesh([
      { geo: new THREE.CylinderGeometry(0.2, 0.3, 0.95, 10), color: B, m: mtx(0, 0.42, 0) },
      { geo: new THREE.BoxGeometry(0.1, 0.95, 0.24), color: M, m: mtx(0, 0.47, -0.2, -0.05, 0, 0) },
    ], this.neck);
    this.head = piv(this.neck, 0, 0.88, 0.02); this.head.rotation.x = 1.25;
    const ear = (s) => ({ geo: new THREE.ConeGeometry(0.07, 0.22, 6), color: B, m: mtx(s * 0.1, 0.12, -0.05, -0.25, 0, s * -0.2) });
    const hp = [
      { geo: new THREE.SphereGeometry(1, 12, 10), color: B, m: mtx(0, 0, 0.12, 0, 0, 0, 0.21, 0.2, 0.3) },
      { geo: new THREE.CylinderGeometry(0.15, 0.19, 0.42, 10), color: B, m: mtx(0, -0.06, 0.38, Math.PI / 2, 0, 0) },
      { geo: new THREE.SphereGeometry(1, 12, 10), color: 0xd8b89a, m: mtx(0, -0.08, 0.6, 0, 0, 0, 0.17, 0.15, 0.13) },
      { geo: new THREE.SphereGeometry(0.03, 6, 4), color: 0x3a2a22, m: mtx(0.07, -0.05, 0.71) }, { geo: new THREE.SphereGeometry(0.03, 6, 4), color: 0x3a2a22, m: mtx(-0.07, -0.05, 0.71) },
      { geo: new THREE.SphereGeometry(0.06, 10, 8), color: 0xffffff, m: mtx(0.17, 0.06, 0.2) }, { geo: new THREE.SphereGeometry(0.06, 10, 8), color: 0xffffff, m: mtx(-0.17, 0.06, 0.2) },
      { geo: new THREE.SphereGeometry(0.038, 8, 6), color: 0x1a1412, m: mtx(0.2, 0.065, 0.23) }, { geo: new THREE.SphereGeometry(0.038, 8, 6), color: 0x1a1412, m: mtx(-0.2, 0.065, 0.23) },
      { geo: new THREE.SphereGeometry(0.012, 4, 3), color: 0xffffff, m: mtx(0.225, 0.085, 0.245) }, { geo: new THREE.SphereGeometry(0.012, 4, 3), color: 0xffffff, m: mtx(-0.225, 0.085, 0.245) },
      ear(1), ear(-1), { geo: new THREE.BoxGeometry(0.08, 0.1, 0.18), color: M, m: mtx(0, 0.18, 0.08) },
      { geo: new THREE.TorusGeometry(0.17, 0.018, 4, 12), color: 0x5a3018, m: mtx(0, -0.06, 0.42, 0, Math.PI / 2, 0) },
    ];
    if (look.blaze) hp.push({ geo: new THREE.BoxGeometry(0.07, 0.03, 0.36), color: 0xf3eee4, m: mtx(0, 0.13, 0.36, -0.28, 0, 0) });
    mesh(hp, this.head);
    this.tail = piv(this.body, 0, 0.3, -1.08); this.tail.rotation.x = 0.55;
    mesh([{ geo: new THREE.ConeGeometry(0.17, 0.95, 8), color: M, m: mtx(0, -0.42, 0, Math.PI, 0, 0) }], this.tail);
    this.legs = [];
    for (const [sd, fr] of [[1, 1], [-1, 1], [1, 0], [-1, 0]]) {
      const up = piv(this.body, sd * 0.26, -0.2, fr ? 0.66 : -0.7); const sock = (fr && sd > 0) || (!fr && sd < 0) ? look.sock : B;
      mesh([{ geo: new THREE.CylinderGeometry(fr ? 0.13 : 0.16, 0.1, 0.55, 8), color: B, m: mtx(0, -0.24, 0) }], up);
      const lo = piv(up, 0, -0.5, 0);
      mesh([{ geo: new THREE.CylinderGeometry(0.075, 0.07, 0.42, 7), color: sock, m: mtx(0, -0.2, 0) }, { geo: new THREE.CylinderGeometry(0.09, 0.11, 0.13, 8), color: 0x2e2620, m: mtx(0, -0.46, 0.02) }], lo);
      this.legs.push({ sd, fr, up, lo });
    }
  }
  // walking / trotting / galloping legs from h.speed, tucked legs in a jump
  gait(dt, h) {
    const sp = h.speed; const gal = sp > 8.5; const trot = sp > 3.2 && !gal;
    const stride = gal ? 4.6 : trot ? 2.3 : 1.3; h.ph += (sp / stride) * Math.PI * 2 * dt;
    const off = gal ? [0.45, 0.55, 0, 0.1] : trot ? [0, 0.5, 0.5, 0] : [0.25, 0.75, 0, 0.5];
    const amp = Math.min(1, sp / 2) * (gal ? 0.75 : trot ? 0.55 : 0.38);
    for (let i = 0; i < 4; i++) {
      const L = this.legs[i]; const a = h.ph + off[i] * Math.PI * 2;
      if (h.air) { L.up.rotation.x = L.fr ? -0.95 : 0.75; L.lo.rotation.x = L.fr ? 1.6 : -0.3; continue; }
      L.up.rotation.x = -Math.sin(a) * amp; L.lo.rotation.x = Math.max(0, Math.cos(a)) * amp * (L.fr ? 1.6 : 1.1);
    }
    const b = this.body; const bob = gal ? 0.11 : trot ? 0.06 : 0.025;
    b.position.y = 1.28 + (h.air ? 0 : Math.abs(Math.sin(h.ph)) * bob * Math.min(1, sp / 2));
    b.rotation.x = h.air ? clamp(-h.vy * 0.06, -0.3, 0.35) : gal ? Math.sin(h.ph) * 0.07 : 0;
    this.neck.rotation.x = -0.55 + (gal ? Math.sin(h.ph + 1) * 0.12 + 0.18 : trot ? Math.sin(h.ph * 2) * 0.05 : Math.sin(h.ph) * 0.06);
    this.head.rotation.x = 1.25; this.tail.rotation.x = 0.55 + Math.min(0.6, sp * 0.06); this.tail.rotation.z = Math.sin(h.ph) * 0.1;
  }
  // standing: tail swish, ear twitch and slow grazing
  idle(dt, h) {
    this.t += dt; const t = this.t; h.graze = damp(h.graze, Math.sin(t * 0.21) > 0.55 ? 1 : 0, 1.2, dt);
    for (const L of this.legs) { L.up.rotation.x = damp(L.up.rotation.x, 0, 6, dt); L.lo.rotation.x = damp(L.lo.rotation.x, 0, 6, dt); }
    this.body.position.y = 1.28 + Math.sin(t * 1.4) * 0.008; this.body.rotation.x = 0;
    this.neck.rotation.x = -0.55 + h.graze * 1.35 + Math.sin(t * 0.8) * 0.03; this.head.rotation.x = 1.25 - h.graze * 0.3 + (h.graze > 0.8 ? Math.sin(t * 6) * 0.05 : 0);
    this.tail.rotation.x = 0.55; this.tail.rotation.z = Math.sin(t * 2.3) * (Math.sin(t * 0.37) > 0.4 ? 0.35 : 0.06);
  }
}
void wrapAngle;
